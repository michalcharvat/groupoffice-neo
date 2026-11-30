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
 * `trackEnded` {kind} when a captured device stops on its own (unplugged, permission revoked); the events of
 * the peer connections follow the same way.
 *
 * Shown with GO.component.Video (`stream: 'local'`).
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
     * @summary Turns the captured tracks of one kind on or off (mute, camera off).
     * @param {String} kind 'audio' or 'video'
     * @param {Boolean} enabled
     * @returns {Promise<Boolean>} false without a session or such a track
     */
    async setTrackEnabled(kind, enabled) {
        const windowId = this.#windowId,
              addon    = windowId && this.addon;

        // the addon may still be loading in the owner window
        return !!addon?.setTrackEnabled && addon.setTrackEnabled({token: this.#token, kind, enabled, windowId}).catch(() => false)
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
