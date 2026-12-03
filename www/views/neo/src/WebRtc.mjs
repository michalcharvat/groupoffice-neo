import client from './jmap/Client.mjs';
import {t}   from './Translate.mjs';

/** Main thread addon, src/main/addon/WebRtc.mjs */
const ADDON = 'WS/WebRtc';

/**
 * @summary App worker side of the browser media of a call (sf/webrtc huddles, voice input). Streams exist only in
 * the browser window that captured them, so the capture runs in the main thread addon GO.main.addon.WebRtc and
 * this helper keeps the session: its **owner window**, a token per session and the events.
 *
 * One session per App worker. It ends, and every capture of the owner window stops, on stop(), when the owner
 * window goes (pagehide, closed), on logout and on another user (userChanged), also while the browser's permission
 * prompt is still open: the capture then resolves as `{ok: false, code: 'aborted'}` and its stream is stopped
 * when it comes.
 *
 *     const result = await WebRtc.capture({windowId: me.windowId, audio: true, video: true});
 *
 *     result.ok || Notify.error(WebRtc.errorText(result.code));
 *     WebRtc.setTrackEnabled('audio', false);  // mute
 *     WebRtc.on('ended', ({reason}) => ...);
 *     WebRtc.stop();
 *
 * Error codes: `insecure` (no HTTPS), `noMediaDevices` (browser without getUserMedia), `denied`, `notFound`,
 * `inUse`, `failed`, `aborted` (stopped meanwhile), `busy` (a session runs in another window), `ownerGone`.
 *
 * Events (on()): `ended` {reason, windowId} with reason `stopped`, `failed` (the first capture failed), `windowLeft`, `logout` or `userChanged`;
 * `trackEnded` {kind} when a captured device stops on its own (unplugged, permission revoked).
 *
 * Peer connections, by a key the caller chooses (a user id), in the owner window after a capture; they send the
 * local tracks. ICE servers are data from the module (`[{urls, username, credential}]`), SDP goes as strings:
 *
 *     await WebRtc.createPeer(userId, iceServers);
 *     const sdp = await WebRtc.createOffer(userId);              // or, for an incoming offer:
 *     await WebRtc.setRemoteDescription(userId, 'offer', sdp);  // then createAnswer(userId)
 *     WebRtc.on('iceCandidate', ({key, candidate}) => signal(key, candidate));
 *     WebRtc.addIceCandidate(userId, candidate);                // waits in the addon for the remote description
 *     WebRtc.closePeer(userId);                                 // closePeer() closes all
 *
 * Their events: `iceCandidate` {key, candidate: {candidate, sdpMid, sdpMLineIndex, usernameFragment}},
 * `track` {key, kind} (the remote stream shows in a GO.component.Video with `stream: key`), `connectionState`
 * {key, state} (RTCPeerConnection.connectionState). stop() closes every peer.
 *
 * Devices and screen share. The active video source (the shared screen, else the camera) is what the preview,
 * new peers and setTrackEnabled('video') use; mute and camera off survive a switch:
 *
 *     await WebRtc.videoInputCount() > 1 && showSwitchButton();
 *     await WebRtc.switchCamera();                     // the next camera, {ok} or {ok: false, code}; `failed`: peer keys that refused it
 *     await WebRtc.bindScreenShare(button.id);         // false: the browser can't share; else each click toggles
 *     // trackId names the share: an end may follow a newer share's start (it ended before it was announced)
 *     let shared = null;  // trackId of the current share
 *     WebRtc.on('screenShareStarted', ({trackId, failed}) => {shared = trackId; button.pressed = true});  // failed: peers that can't see it (audio-only call)
 *     WebRtc.on('screenShareEnded', ({trackId, reason, failed}) => trackId === shared && (button.pressed = false));  // 'stopped' or 'ended' (browser); failed: peers without the camera
 *     WebRtc.on('screenShareFailed', ({code}) => ...);  // a cancelled picker is 'denied'; 'noVideo': no peer can see it
 *
 * The share button's click is handled in the owner window (getDisplayMedia() needs the click's user
 * activation), so give it no handler of its own. A peer of an audio-only call has no video sender: switching then
 * changes only the preview and later peers, and sharing is refused when no peer could see it.
 *
 * Shown with GO.component.Video (`stream: 'local'` or a peer key).
 */
class WebRtc {
    #token     = 0
    #windowId  = null
    #listeners = {}
    #listening = false
    /** whether the session has a capture */
    #hasCaptured = false
    /** main views that forward the addon's "webRtc" DOM events */
    #receivers = new WeakSet()

    /**
     * @summary The browser window of the session, null without one
     * @returns {String|null}
     */
    get ownerWindowId() {
        return this.#windowId
    }

    /**
     * @summary The token of the running session, null without one
     * @returns {Number|null}
     */
    get token() {
        return this.#windowId ? this.#token : null
    }

    /**
     * @summary Proxy of the main thread addon in this worker.
     * @returns {Object}
     */
    get addon() {
        return Neo.ns('GO.main.addon.WebRtc')
    }

    /**
     * @summary Listens to an event of this class.
     * @param {String} event
     * @param {Function} fn
     * @returns {Function} removes the listener
     */
    on(event, fn) {
        (this.#listeners[event] ??= new Set()).add(fn);
        return () => this.#listeners[event].delete(fn)
    }

    /**
     * @summary Calls the listeners of an event; one that throws does not stop the others.
     * @param {String} event
     * @param {Object} data
     */
    fire(event, data) {
        this.#listeners[event]?.forEach(fn => {
            try {
                fn(data)
            } catch (e) {
                console.error('WebRtc: listener of ' + event, e)
            }
        })
    }

    /**
     * @summary Ends the session when its window goes or the session's user does. Registered on the first
     * capture: the worker's events exist only by then (and tests replace them before).
     */
    #listen() {
        let me = this;

        if (me.#listening) {
            return
        }

        me.#listening = true;

        // goWindowLeft (apps/go/app.mjs, Neo.php on pagehide) also for a window whose app is still booting;
        // neo's disconnect when the page unloads. Anonymous handlers are never removed (see Window.mjs).
        ['goWindowLeft', 'disconnect'].forEach(event => Neo.currentWorker.on(event, ({windowId}) => {
            windowId && windowId === me.#windowId && me.stop('windowLeft')
        }));
        client.on('logout',      () => me.stop('logout'));
        client.on('userChanged', () => me.stop('userChanged'))
    }

    /**
     * @summary Wires the main view of a window to forward the addon's events (once per view).
     * @param {String} windowId
     * @returns {String|null} the receiver's element id
     */
    #receiver(windowId) {
        let me       = this,
            mainView = Neo.apps?.[windowId]?.mainView;

        if (!mainView) {
            return null
        }

        if (!me.#receivers.has(mainView)) {
            me.#receivers.add(mainView);
            mainView.addDomListeners({webRtc: data => me.onAddonEvent(windowId, data)})
        }

        return mainView.id
    }

    /**
     * @summary An event of the addon: fired when it belongs to the running session.
     * @param {String} windowId
     * @param {Object} data {token, event, …}
     */
    onAddonEvent(windowId, data) {
        const {event, token, path, id, type, ...rest} = data || {};

        if (event && windowId === this.#windowId && token === this.#token) {
            this.fire(event, rest)
        }
    }

    /**
     * @summary Captures camera and / or microphone in a window as the stream `'local'`, starting the session
     * there. Again in the owner window: the new capture replaces the old one; of overlapping captures the last
     * one called wins.
     * @param {Object} data
     * @param {String} data.windowId the window that will own the session
     * @param {Boolean} [data.audio=true]
     * @param {Boolean} [data.video=true]
     * @returns {Promise<Object>} {ok: true, audio, video, token} with the kinds captured and the session's token
     * (for stop()), or {ok: false, code}
     */
    async capture({windowId, audio = true, video = true}) {
        let me = this;

        me.#listen();

        if (me.#windowId && me.#windowId !== windowId) {
            return {ok: false, code: 'busy'}
        }

        const token = me.#windowId ? me.#token : ++me.#token;

        me.#windowId = windowId;

        try {
            await Neo.Main.importAddon({name: ADDON, windowId});

            const receiverId = me.#receiver(windowId);

            if (me.#token !== token || me.#windowId !== windowId) {
                return {ok: false, code: 'aborted'}
            }

            if (!receiverId) {
                me.stop('windowLeft');
                return {ok: false, code: 'ownerGone'}
            }

            const result = await me.addon.capture({token, receiverId, audio, video, windowId});

            // stopped while the prompt was open: the addon stops the stream when it comes
            if (me.#token !== token || me.#windowId !== windowId) {
                return {ok: false, code: 'aborted'}
            }

            // a failed first capture leaves no session; a failed new one keeps the running stream, and one
            // overtaken by a newer capture of this session (aborted) leaves the session to that one
            !result?.ok && result?.code !== 'aborted' && !me.#hasCaptured && me.stop('failed');
            result?.ok && (me.#hasCaptured = true);

            return result?.ok ? {...result, token} : (result || {ok: false, code: 'failed'})
        } catch (e) {
            // the reply was lost: the window went meanwhile
            const gone = me.#token !== token || me.#windowId !== windowId;

            gone || me.stop('windowLeft');
            e !== Neo.isDestroyed && !gone && console.error('WebRtc: capture', e);

            return {ok: false, code: gone ? 'aborted' : 'ownerGone'}
        }
    }

    /**
     * @summary Calls a method of the addon in the owner window with the session's token.
     * @param {String} method
     * @param {Object} args
     * @param {*} fallback the result without a session, while the addon is still loading, when the window went
     * or when the session ended before the reply came
     * @returns {Promise<*>}
     */
    async #call(method, args, fallback) {
        const windowId = this.#windowId,
              token    = this.#token,
              addon    = windowId && this.addon;

        // the addon may still be loading in the owner window
        if (!addon?.[method]) {
            return fallback
        }

        const result = await addon[method]({...args, token, windowId}).catch(() => fallback);

        // an SDP of an ended session must not reach the caller's next call
        return token === this.#token && windowId === this.#windowId ? result : fallback
    }

    /**
     * @summary Turns the captured tracks of one kind on or off (mute, camera off).
     * @param {String} kind 'audio' or 'video'
     * @param {Boolean} enabled
     * @returns {Promise<Boolean>} false without a session or such a track
     */
    async setTrackEnabled(kind, enabled) {
        return !!await this.#call('setTrackEnabled', {kind, enabled}, false)
    }

    /**
     * @summary The number of cameras of the owner window's device.
     * @returns {Promise<Number>} 0 without a session
     */
    async videoInputCount() {
        return await this.#call('videoInputCount', {}, 0) || 0
    }

    /**
     * @summary Switches the camera to the next video input; mute and camera off stay.
     * @returns {Promise<Object>} {ok: true} or {ok: false, code} (`notFound` with fewer than two cameras)
     */
    async switchCamera() {
        return await this.#call('switchCamera', {}, null) || {ok: false, code: 'aborted'}
    }

    /**
     * @summary Makes a button in the owner window share the screen on click and stop on the next click. Call it
     * once the button is rendered; it holds until the session ends.
     * @param {String} buttonId the button's element id
     * @returns {Promise<Boolean>} false without a session or when the browser can't share a screen
     */
    async bindScreenShare(buttonId) {
        return !!await this.#call('bindScreenShare', {id: buttonId}, false)
    }

    /**
     * @summary Opens a peer connection that sends the local tracks; one of the same key is closed first.
     * @param {String} key the peer (a user id), not 'local'
     * @param {Object[]} [iceServers=[]] RTCIceServer objects {urls, username, credential}
     * @returns {Promise<Boolean>} false without a session or with a bad key or ICE server list
     */
    async createPeer(key, iceServers = []) {
        return !!await this.#call('createPeer', {key: String(key), iceServers}, false)
    }

    /**
     * @summary Creates the offer of a peer and sets it as its local description.
     * @param {String} key
     * @returns {Promise<String|null>} the SDP, null when it failed
     */
    async createOffer(key) {
        return this.#call('createOffer', {key: String(key)}, null)
    }

    /**
     * @summary Creates the answer to a peer's offer (setRemoteDescription() first) and sets it as the local
     * description.
     * @param {String} key
     * @returns {Promise<String|null>} the SDP, null when it failed
     */
    async createAnswer(key) {
        return this.#call('createAnswer', {key: String(key)}, null)
    }

    /**
     * @summary Sets the offer or answer of a peer; the ICE candidates that came before it are added then.
     * @param {String} key
     * @param {String} type 'offer' or 'answer'
     * @param {String} sdp
     * @returns {Promise<Boolean>}
     */
    async setRemoteDescription(key, type, sdp) {
        return !!await this.#call('setRemoteDescription', {key: String(key), type, sdp}, false)
    }

    /**
     * @summary Adds an ICE candidate of a peer; before its remote description it waits in a queue of the peer.
     * @param {String} key
     * @param {Object} candidate {candidate, sdpMid, sdpMLineIndex, usernameFragment}
     * @returns {Promise<Boolean>} false without the peer
     */
    async addIceCandidate(key, candidate) {
        return !!await this.#call('addIceCandidate', {key: String(key), candidate}, false)
    }

    /**
     * @summary Closes a peer connection and drops its stream; the capture keeps running.
     * @param {String|null} [key] null or left out: every peer
     * @returns {Promise<void>}
     */
    async closePeer(key = null) {
        await this.#call('closePeer', {key: key === null ? null : String(key)}, undefined)
    }

    /**
     * @summary Ends the session: every capture of the owner window stops and `ended` fires. Idempotent.
     * The owner window is told also when it seems gone: a cancelled unload (beforeunload) keeps the page alive.
     * @param {String} [reason='stopped']
     * @param {Number|null} [token] only the session of this token (capture()'s result): a late stop of an old
     * call leaves a newer one running
     */
    stop(reason = 'stopped', token = null) {
        let me       = this,
            windowId = me.#windowId;

        if (!windowId || (token !== null && token !== me.#token)) {
            return
        }

        token = me.#token;

        // a capture still waiting for its answer sees the new token
        me.#token++;
        me.#windowId    = null;
        me.#hasCaptured = false;

        try {
            me.addon?.stopAll?.({token, windowId}).catch?.(() => {})
        } catch (e) {
            // the window's port is gone
        }
        me.fire('ended', {reason, windowId})
    }

    /**
     * @summary The text for an error code of capture().
     * @param {String} code
     * @returns {String}
     */
    errorText(code) {
        switch (code) {
            case 'insecure':
                return t('The camera and the microphone need a secure (HTTPS) connection')
            case 'noMediaDevices':
                return t('This browser cannot use the camera and the microphone')
            case 'denied':
                return t('Access to the camera or the microphone was denied')
            case 'notFound':
                return t('No camera or microphone was found')
            case 'inUse':
                return t('The camera or the microphone is used by another application')
            default:
                return t('The camera or the microphone could not be started')
        }
    }
}

export default new WebRtc();
