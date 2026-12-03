import Base      from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';
import DomAccess from '../../../node_modules/neo.mjs/src/main/DomAccess.mjs';
import DomEvents from '../../../node_modules/neo.mjs/src/main/DomEvents.mjs';

/**
 * @summary Maps a getUserMedia() rejection to an error code of GO.WebRtc.
 * @param {Error} e
 * @returns {String}
 */
function errorCode(e) {
    switch (e?.name) {
        case 'NotAllowedError':
        case 'SecurityError':
            return 'denied'
        case 'NotFoundError':
        case 'OverconstrainedError':
            return 'notFound'
        case 'NotReadableError':
            return 'inUse'
        case 'AbortError':
            return 'aborted'
        default:
            return 'failed'
    }
}

/**
 * @summary Main thread side of GO.WebRtc (src/WebRtc.mjs): media streams exist only in a browser window, so
 * this addon owns every capture of a call and the `<video>` elements showing them. The App worker gets track
 * states and events, never a stream.
 *
 * One session per window, identified by the worker's token: a call of an older token can't stop or change a
 * newer session. A capture that resolves after its session was stopped (the permission prompt was still open)
 * is stopped at once.
 *
 * Events go to the App worker as the custom DOM event "webRtc" {token, event, …} on the receiver component
 * (the window's main view, passed by the worker as `receiverId`).
 *
 * Streams are kept by key: `'local'` for the capture, the peer key for what a peer connection receives. A video
 * shows the stream of its key as soon as it exists.
 *
 * Peer connections are kept by a key the worker chooses (a user id). They send the local tracks, take ICE servers
 * as data (`[{urls, username, credential}]`, from the module's config: the addon knows no server) and trade SDP
 * as strings. ICE candidates that come before the remote description wait in a queue per peer. Events:
 * `iceCandidate` {key, candidate: {candidate, sdpMid, sdpMLineIndex, usernameFragment}}, `track` {key, kind},
 * `connectionState` {key, state}.
 *
 * The **active video source** is the screen while it is shared, else the camera: the preview (`'local'`), new
 * peers, every peer's video sender (replaceTrack) and the video toggle follow it. The camera can be switched to the
 * next video input, keeping the toggle. getDisplayMedia() needs the click's user activation, which a round trip
 * through the App worker may lose (Safari), so the addon listens to the share button's clicks itself
 * (bindScreenShare()). Events: `screenShareStarted` {trackId, failed: peers without a video sender, if any},
 * `screenShareEnded` {trackId, reason: 'stopped' (the button) or 'ended' (the browser's own stop), failed: peers
 * that refuse the camera, if any}, `screenShareFailed` {code}
 * (a cancelled picker is `denied`; `noVideo`: no peer of an audio-only call could see the screen). `trackId` (the
 * screen track's id) names the share: a share that ends before it was announced sends only its `screenShareEnded`,
 * possibly after a newer share's `screenShareStarted`.
 *
 * Loaded per window by GO.WebRtc and GO.component.Video:
 *     await Neo.Main.importAddon({name: 'WS/WebRtc', windowId})
 *
 * @class GO.main.addon.WebRtc
 * @extends Neo.main.addon.Base
 */
class WebRtc extends Base {
    static config = {
        className: 'GO.main.addon.WebRtc',
        // nothing to load
        preloadFilesDelay: false,
        remote: {
            app: [
                'addIceCandidate',
                'attach',
                'bindScreenShare',
                'capture',
                'closePeer',
                'createAnswer',
                'createOffer',
                'createPeer',
                'detach',
                'setRemoteDescription',
                'setTrackEnabled',
                'stopAll',
                'switchCamera',
                'videoInputCount'
            ]
        }
    }

    /**
     * The session's token, null without one
     * @member {Number|null} token=null
     */
    token = null
    /**
     * Element id of the component that gets the events
     * @member {String|null} receiverId=null
     */
    receiverId = null
    /**
     * Counts the capture() calls: a capture overtaken by a newer one of the same session is stopped
     * @member {Number} request=0
     */
    request = 0
    /**
     * peer key → {pc: RTCPeerConnection, queue: RTCIceCandidateInit[], closed: Promise, close: Function};
     * no prototype: a key is caller data
     * @member {Object} peers
     */
    peers = Object.create(null)
    /**
     * key → MediaStream
     * @member {Object} streams={}
     */
    streams = Object.create(null)
    /**
     * video element id → {key, token, pip, drag}
     * @member {Object} videos={}
     */
    videos = {}
    /**
     * The shared screen {stream, track}, null while not sharing
     * @member {Object|null} screen=null
     */
    screen = null
    /**
     * The getDisplayMedia() call waiting for the picker: a newer one or stopAll() drops its result
     * @member {Object|null} screenRequest=null
     */
    screenRequest = null
    /**
     * element id of a screen share button → its session token
     * @member {Object} shareButtons={}
     */
    shareButtons = {}
    /**
     * The video toggle (camera off): kept by a camera switch and given to a shared screen
     * @member {Boolean} videoEnabled=true
     */
    videoEnabled = true
    /**
     * The running camera switch: stopAll() drops it, so the next session can switch at once
     * @member {Object|null} switchRequest=null
     */
    switchRequest = null
    /**
     * The document's click listener of bindScreenShare(), added once
     * @member {Function|null} onShareClick=null
     */
    onShareClick = null

    /**
     * @summary Captures camera and / or microphone as the stream `'local'` and starts the session of the token.
     * @param {Object} data
     * @param {Number} data.token the worker's session
     * @param {String} data.receiverId element id of the component that gets the events
     * @param {Boolean} [data.audio=true]
     * @param {Boolean} [data.video=true]
     * @returns {Promise<Object>} {ok: true, audio, video} with the kinds captured, or {ok: false, code}
     */
    async capture({token, receiverId, audio = true, video = true}) {
        let me = this;

        if (!globalThis.isSecureContext) {
            return {ok: false, code: 'insecure'}
        }

        if (!navigator.mediaDevices?.getUserMedia) {
            return {ok: false, code: 'noMediaDevices'}
        }

        const newSession = me.token !== token;

        // a new session ends the previous one of this window
        newSession && me.stopAll({});
        me.token      = token;
        me.receiverId = receiverId;

        const request = ++me.request;

        let stream;

        try {
            stream = await navigator.mediaDevices.getUserMedia({audio, video})
        } catch (e) {
            return {ok: false, code: me.token === token && me.request === request ? errorCode(e) : 'aborted'}
        }

        // stopped, replaced or overtaken by a newer capture while the permission prompt was open
        if (me.token !== token || me.request !== request) {
            stream.getTracks().forEach(track => track.stop());
            return {ok: false, code: 'aborted'}
        }

        me.streams.local?.getTracks().forEach(track => track.stop());

        stream.getTracks().forEach(track => {
            // device unplugged, permission revoked
            track.addEventListener('ended', () => me.streams.local === stream && stream.getTracks().includes(track) && me.send(token, 'trackEnded', {kind: track.kind}))
        });

        // a new capture of the session keeps camera off; stopAll() turned it on for a new session
        stream.getTracks().forEach(track => track.kind === 'video' && (track.enabled = me.videoEnabled));
        me.setStream('local', stream);

        return {ok: true, audio: stream.getAudioTracks().length > 0, video: stream.getVideoTracks().length > 0}
    }

    /**
     * @summary Turns the tracks of one kind of a stream on or off (mute, camera off); the tracks keep running.
     * @param {Object} data
     * @param {Number} data.token
     * @param {String} data.kind 'audio' or 'video'
     * @param {Boolean} data.enabled
     * @param {String} [data.key='local']
     * @returns {Boolean} false when the session, the stream or a track of the kind is not there
     */
    setTrackEnabled({token, kind, enabled, key = 'local'}) {
        let me     = this,
            tracks = (me.token === token && me.streams[key]?.getTracks().filter(track => track.kind === kind)) || [];

        // the camera toggle also covers the shared screen
        if (me.token === token && key === 'local' && kind === 'video') {
            me.screen && tracks.push(me.screen.track);
            // the camera a running switch took out of the stream: peers may still send it
            me.switchRequest?.old && tracks.push(me.switchRequest.old);
            // a toggle that found no video (audio-only call) must not turn off a later screen share
            tracks.length && (me.videoEnabled = enabled)
        }

        tracks.forEach(track => track.enabled = enabled);

        return tracks.length > 0
    }

    /**
     * @summary Stops every capture and empties the videos. Also while a capture is still waiting for the
     * permission prompt: it is stopped when it resolves.
     * @param {Object} data
     * @param {Number|null} [data.token] only the session of this token; null or left out: any session
     */
    stopAll({token = null}) {
        let me = this;

        if (token !== null && me.token !== token) {
            return
        }

        me.closePeer({token: me.token});

        me.screen?.stream.getTracks().forEach(track => track.stop());
        me.screen        = null;
        me.screenRequest = null;
        me.switchRequest = null;
        me.shareButtons  = {};
        me.onShareClick && document.removeEventListener('click', me.onShareClick, true);
        me.onShareClick  = null;
        // the next session starts with the camera on
        me.videoEnabled  = true;

        Object.keys(me.streams).forEach(key => {
            me.streams[key].getTracks().forEach(track => track.stop());
            me.setStream(key, null)
        });

        me.token      = null;
        me.receiverId = null
    }

    /**
     * @summary Opens a peer connection that sends the local tracks; one of the same key is closed first.
     * @param {Object} data
     * @param {Number} data.token
     * @param {String} data.key the peer, not 'local'
     * @param {Object[]} [data.iceServers=[]] RTCIceServer objects
     * @returns {Boolean} false without the session or its capture, or with a bad key or ICE server list
     */
    createPeer({token, key, iceServers = []}) {
        let me = this,
            pc;

        // the capture may still wait for the permission prompt: a peer without its tracks would send nothing
        if (me.token !== token || !key || key === 'local' || !me.streams.local) {
            return false
        }

        me.closePeer({token, key});

        try {
            pc = new RTCPeerConnection({iceServers})
        } catch (e) {
            // a malformed ICE server
            console.error('WebRtc: createPeer', e);
            return false
        }

        let close;
        // the browser drops an operation still running when the connection closes, without settling it
        const closed = new Promise(resolve => close = resolve),
              peer   = me.peers[key] = {pc, queue: [], closed, close, video: null},
              live   = () => me.peers[key] === peer;

        const local = me.streams.local,
              video = me.activeVideo();

        local.getTracks().forEach(track => track.kind === 'audio' && pc.addTrack(track, local));
        // the sender replaceTrack() switches between camera and screen; an audio-only call has none
        video && (peer.video = pc.addTrack(video, local));

        pc.addEventListener('icecandidate', ({candidate}) => {
            // null: gathering is complete
            candidate && live() && me.send(token, 'iceCandidate', {key, candidate: candidate.toJSON()})
        });

        pc.addEventListener('track', ({track, streams}) => {
            if (!live()) {
                return
            }

            // one stream per peer for the video: audio and video may come in different remote streams
            const stream = me.streams[key] || new MediaStream();

            stream.getTracks().includes(track) || stream.addTrack(track);
            me.setStream(key, stream);
            me.send(token, 'track', {key, kind: track.kind})
        });

        pc.addEventListener('connectionstatechange', () => {
            live() && me.send(token, 'connectionState', {key, state: pc.connectionState})
        });

        return true
    }

    /**
     * @summary The track the peers send as video: the shared screen, else the camera.
     * @returns {MediaStreamTrack|null}
     */
    activeVideo() {
        return this.screen?.track || this.streams.local?.getTracks().find(track => track.kind === 'video') || null
    }

    /**
     * @summary Puts the active video source on every peer's video sender and into the preview. A refusing
     * sender keeps its track. A peer that closes meanwhile counts as done: its replaceTrack() may never settle.
     * @returns {Promise<String[]>} the keys of the open peers whose sender refused the track
     */
    async useVideo() {
        let me    = this,
            track = me.activeVideo();

        Object.entries(me.videos).forEach(([id, video]) => video.key === 'local' && me.show(id));

        const results = await Promise.all(Object.entries(me.peers).map(([key, peer]) => peer.video &&
            Promise.race([peer.video.replaceTrack(track), peer.closed]).then(() => null, e => {
                console.warn('WebRtc: video of ' + key, e);
                return [key, peer]
            })));

        // a peer that closed or was replaced by the end no longer counts
        return results.filter(result => result && me.peers[result[0]] === result[1]).map(([key]) => key)
    }

    /**
     * @summary The number of video inputs (cameras) of the device; before the permission the browser may
     * report fewer.
     * @returns {Promise<Number>}
     */
    async videoInputCount() {
        try {
            return (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'videoinput').length
        } catch (e) {
            return 0
        }
    }

    /**
     * @summary Switches the camera to the next video input. The new track keeps the video toggle and replaces
     * the old one in the local stream and, unless the screen is shared, on every peer. When a peer refuses it,
     * the old camera comes back everywhere; when the old camera was already closed (one camera at a time), the
     * new one stays and the refusing peers are reported.
     * @param {Object} data
     * @param {Number} data.token
     * @returns {Promise<Object>} {ok: true}, {ok: true, failed: [peer keys]} (old camera closed),
     * {ok: false, code: 'failed', failed: [peer keys]} (switched back) or {ok: false, code}; `notFound` with fewer
     * than two cameras
     */
    async switchCamera({token}) {
        let me    = this,
            local = me.streams.local;

        if (me.token !== token || !local || me.switchRequest) {
            return {ok: false, code: 'failed'}
        }

        const request = me.switchRequest = {},
              live    = () => me.switchRequest === request && me.token === token && me.streams.local === local;

        try {
            const old     = local.getTracks().find(track => track.kind === 'video'),
                  devices = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'videoinput');

            // hung up meanwhile: open no camera
            if (!live()) {
                return {ok: false, code: 'aborted'}
            }

            if (devices.length < 2) {
                return {ok: false, code: 'notFound'}
            }

            const current     = old?.getSettings().deviceId,
                  next        = devices[(devices.findIndex(device => device.deviceId === current) + 1) % devices.length],
                  constraints = {video: {deviceId: {exact: next.deviceId}}};

            let stream,
                oldStopped = false;

            try {
                stream = await navigator.mediaDevices.getUserMedia(constraints)
            } catch (e) {
                // phones open one camera at a time
                if (e?.name !== 'NotReadableError' || !old || !live()) {
                    throw e
                }

                // a camera a failed earlier switch closed was already reported
                const wasLive = old.readyState !== 'ended';

                old.stop();
                oldStopped = true;
                stream = await navigator.mediaDevices.getUserMedia(constraints).catch(e => {
                    wasLive && live() && me.send(token, 'trackEnded', {kind: 'video'});
                    throw e
                })
            }

            const track = stream.getVideoTracks()[0];

            // the session ended while the camera opened
            if (!live()) {
                stream.getTracks().forEach(track => track.stop());
                return {ok: false, code: 'aborted'}
            }

            track.enabled = me.videoEnabled;
            track.addEventListener('ended', () => {
                // during the switch the old camera may still come back: the switch reports it
                me.switchRequest !== request && me.streams.local === local && local.getTracks().includes(track) && me.send(token, 'trackEnded', {kind: 'video'})
            });

            old && local.removeTrack(old);
            local.addTrack(track);
            request.old = old;

            // the old camera runs until every peer took the new one; while sharing, the peers send the screen
            const peers  = Object.assign(Object.create(null), me.peers),
                  failed = me.screen ? [] : await me.useVideo();

            if (!live()) {
                track.stop();
                old?.stop();
                return {ok: false, code: 'aborted'}
            }

            // an old camera that ended (a failed earlier switch) is not worth going back to
            // the new camera may also have been unplugged meanwhile
            if ((failed.length || track.readyState === 'ended') && old && !oldStopped && old.readyState !== 'ended') {
                local.removeTrack(track);
                local.addTrack(old);
                old.enabled = me.videoEnabled;
                track.stop();
                // a peer that refuses the old camera again has no picture: report it too
                const lost = await me.useVideo();
                // a peer closed and opened again under its key meanwhile started on the old camera
                return {ok: false, code: 'failed', failed: [...new Set([...failed.filter(key => me.peers[key] === peers[key]), ...lost])]}
            }

            old?.stop();

            // no camera left: the trackEnded the listener held back
            if (track.readyState === 'ended') {
                me.send(token, 'trackEnded', {kind: 'video'});
                return {ok: false, code: 'failed'}
            }

            return failed.length ? {ok: true, failed} : {ok: true}
        } catch (e) {
            return {ok: false, code: me.token === token ? errorCode(e) : 'aborted'}
        } finally {
            // the new camera's ended listener keeps the request: let the old camera go
            request.old = null;
            me.switchRequest === request && (me.switchRequest = null)
        }
    }

    /**
     * @summary Makes a button share the screen on click and stop sharing on the next one. The addon listens to
     * the click itself: getDisplayMedia() runs in its user activation.
     * @param {Object} data
     * @param {Number} data.token
     * @param {String} data.id element id of the button
     * @returns {Boolean} false without the session or getDisplayMedia() (the browser can't share a screen)
     */
    bindScreenShare({token, id}) {
        let me = this;

        if (me.token !== token || !id || !navigator.mediaDevices?.getDisplayMedia) {
            return false
        }

        // one listener on the document: the button's element may be rendered again
        if (!me.onShareClick) {
            me.onShareClick = e => {
                const id = Object.keys(me.shareButtons).find(id => DomAccess.getElement(id)?.contains(e.target));

                id && me.shareButtons[id] === me.token && me.toggleScreenShare(me.token)
            };
            document.addEventListener('click', me.onShareClick, true)
        }

        me.shareButtons[id] = token;

        return true
    }

    /**
     * @summary Shares the screen, or stops sharing. Must be called in a click's user activation.
     * @param {Number} token
     * @returns {Promise<void>}
     */
    async toggleScreenShare(token) {
        let me = this;

        if (me.screen) {
            await me.endScreenShare('stopped');
            return
        }

        // the picker is open
        if (me.screenRequest || !me.streams.local) {
            return
        }

        // an audio-only call: no peer has a video sender to show the screen on
        if (me.noVideoPeer()) {
            me.send(token, 'screenShareFailed', {code: 'noVideo'});
            return
        }

        const request = me.screenRequest = {};

        let stream;

        try {
            stream = await navigator.mediaDevices.getDisplayMedia({video: true, audio: false})
        } catch (e) {
            if (me.screenRequest === request) {
                me.screenRequest = null;
                me.send(token, 'screenShareFailed', {code: errorCode(e)})
            }
            return
        }

        // the session ended while the picker was open
        if (me.screenRequest !== request || me.token !== token) {
            stream.getTracks().forEach(track => track.stop());
            return
        }

        // the first peer of an audio-only call joined while the picker was open
        if (me.noVideoPeer()) {
            me.screenRequest = null;
            stream.getTracks().forEach(track => track.stop());
            me.send(token, 'screenShareFailed', {code: 'noVideo'});
            return
        }

        const track = stream.getVideoTracks()[0];

        me.screenRequest = null;
        me.screen        = {stream, track};
        track.enabled    = me.videoEnabled;
        // the browser's own "Stop sharing"
        track.addEventListener('ended', () => me.screen?.track === track && me.endScreenShare('ended'));

        // a peer that kept the camera while the preview shows the screen would mislead: go back to the camera
        if ((await me.useVideo()).length) {
            if (me.screen?.track === track) {
                me.screen = null;
                stream.getTracks().forEach(track => track.stop());
                // a peer that refuses the camera again has no picture
                const lost = await me.useVideo();
                me.send(token, 'screenShareFailed', lost.length ? {code: 'failed', failed: lost} : {code: 'failed'})
            }
            return
        }

        // peers of an audio-only call that joined before an earlier share have no video sender
        const blind = Object.keys(me.peers).filter(key => !me.peers[key].video);

        me.screen?.track === track && me.send(token, 'screenShareStarted', blind.length ? {trackId: track.id, failed: blind} : {trackId: track.id})
    }

    /**
     * @summary Whether there are peers and none of them has a video sender (an audio-only call).
     * @returns {Boolean}
     */
    noVideoPeer() {
        const peers = Object.values(this.peers);

        return peers.length > 0 && !peers.some(peer => peer.video)
    }

    /**
     * @summary Stops sharing the screen at once; the camera is the video source again. A peer that refuses the
     * camera keeps the stopped screen track (no picture) and is reported in `failed`.
     * @param {String} reason 'stopped' or 'ended'
     * @returns {Promise<void>}
     */
    async endScreenShare(reason) {
        let me     = this,
            screen = me.screen,
            token  = me.token;

        if (screen) {
            me.screen = null;
            screen.stream.getTracks().forEach(track => track.stop());

            const failed  = await me.useVideo(),
                  trackId = screen.track.id;

            me.send(token, 'screenShareEnded', failed.length ? {trackId, reason, failed} : {trackId, reason})
        }
    }

    /**
     * @summary The peer of a key while the token's session runs.
     * @param {Number} token
     * @param {String} key
     * @returns {Object|null} {pc, queue}
     */
    getPeer(token, key) {
        return (this.token === token && this.peers[key]) || null
    }

    /**
     * @summary Creates an offer and sets it as the local description.
     * @param {Object} data
     * @param {Number} data.token
     * @param {String} data.key
     * @returns {Promise<String|null>} the SDP, null without the peer or when it failed
     */
    async createOffer({token, key}) {
        return this.describe(token, key, pc => pc.createOffer())
    }

    /**
     * @summary Creates an answer to the remote offer and sets it as the local description.
     * @param {Object} data
     * @param {Number} data.token
     * @param {String} data.key
     * @returns {Promise<String|null>} the SDP, null without the peer or a remote offer, or when it failed
     */
    async createAnswer({token, key}) {
        return this.describe(token, key, pc => pc.createAnswer())
    }

    /**
     * @summary Creates an offer or an answer and sets it as the local description.
     * @param {Number} token
     * @param {String} key
     * @param {Function} create pc => Promise<RTCSessionDescriptionInit>
     * @returns {Promise<String|null>}
     */
    async describe(token, key, create) {
        const peer = this.getPeer(token, key);

        if (!peer) {
            return null
        }

        try {
            const description = await Promise.race([create(peer.pc), peer.closed]);

            description && await Promise.race([peer.pc.setLocalDescription(description), peer.closed]);
            // closed meanwhile
            return this.peers[key] === peer ? peer.pc.localDescription.sdp : null
        } catch (e) {
            console.error('WebRtc: local description of ' + key, e);
            return null
        }
    }

    /**
     * @summary Sets the remote offer or answer, then adds the ICE candidates that came before it.
     * @param {Object} data
     * @param {Number} data.token
     * @param {String} data.key
     * @param {String} data.type 'offer' or 'answer'
     * @param {String} data.sdp
     * @returns {Promise<Boolean>}
     */
    async setRemoteDescription({token, key, type, sdp}) {
        const peer = this.getPeer(token, key);

        if (!peer || (type !== 'offer' && type !== 'answer') || typeof sdp !== 'string') {
            return false
        }

        try {
            await Promise.race([peer.pc.setRemoteDescription({type, sdp}), peer.closed])
        } catch (e) {
            console.error('WebRtc: remote description of ' + key, e);
            return false
        }

        if (this.peers[key] !== peer) {
            return false
        }

        peer.queue.splice(0).forEach(candidate => this.addCandidate(peer, key, candidate));

        return true
    }

    /**
     * @summary Adds a remote ICE candidate, or keeps it until the remote description is set.
     * @param {Object} data
     * @param {Number} data.token
     * @param {String} data.key
     * @param {Object} data.candidate {candidate, sdpMid, sdpMLineIndex, usernameFragment}
     * @returns {Boolean} false without the peer or a candidate
     */
    addIceCandidate({token, key, candidate}) {
        const peer = this.getPeer(token, key);

        if (!peer || !candidate || typeof candidate !== 'object') {
            return false
        }

        peer.pc.remoteDescription ? this.addCandidate(peer, key, candidate) : peer.queue.push(candidate);

        return true
    }

    /**
     * @summary Adds a candidate; a bad one is logged, the connection goes on with the others.
     * @param {Object} peer
     * @param {String} key
     * @param {Object} candidate
     */
    addCandidate(peer, key, candidate) {
        peer.pc.addIceCandidate(candidate).catch(e => console.warn('WebRtc: ICE candidate of ' + key, e))
    }

    /**
     * @summary Closes a peer connection and drops its stream; its tracks stop.
     * @param {Object} data
     * @param {Number} data.token
     * @param {String|null} [data.key] null or left out: every peer
     */
    closePeer({token, key = null}) {
        let me = this;

        if (me.token !== token) {
            return
        }

        (key === null ? Object.keys(me.peers) : [key]).forEach(key => {
            const peer = me.peers[key];

            if (peer) {
                delete me.peers[key];
                peer.pc.close();
                peer.close();
                me.setStream(key, null)
            }
        })
    }

    /**
     * @summary Keeps a stream by key and shows it in every video of that key.
     * @param {String} key
     * @param {MediaStream|null} stream
     */
    setStream(key, stream) {
        let me = this;

        stream ? (me.streams[key] = stream) : delete me.streams[key];

        Object.entries(me.videos).forEach(([id, video]) => video.key === key && me.show(id))
    }

    /**
     * @summary Puts the stream of a video's key into its element.
     * @param {String} id
     */
    show(id) {
        const video = this.videos[id],
              el    = DomAccess.getElement(id);

        if (!video || !el) {
            return
        }

        // the preview shows the shared screen, not mirrored (Video.scss)
        const screen = video.key === 'local' && this.screen,
              stream = screen ? screen.stream : (this.streams[video.key] || null);

        el.toggleAttribute?.('data-screen', !!screen);

        if (el.srcObject !== stream) {
            el.srcObject = stream;
            // autoplay does not always start a stream set later
            stream && el.play?.().catch(() => {})
        }
    }

    /**
     * @summary Shows a stream in a `<video>`, now or when it comes.
     * @param {Object} data
     * @param {String} data.id element id of the video
     * @param {String} data.key 'local' or a peer key
     * @param {Number|null} [data.token] the video's mount: detach() of an older mount leaves this one
     * @param {Boolean} [data.pip=false] draggable inside its parent with the pointer
     * @returns {Boolean} false when the element is missing
     */
    attach({id, key, token = null, pip = false}) {
        let me = this,
            el = DomAccess.getElement(id);

        if (!el) {
            return false
        }

        me.videos[id] && me.videos[id].token !== token && me.detach({id});

        const video = me.videos[id] ||= {key, token, pip: false, drag: null};

        video.key = key;

        if (pip !== video.pip) {
            video.pip = pip;
            pip ? me.enableDrag(el, video) : me.disableDrag(el, video)
        }

        me.show(id);

        return true
    }

    /**
     * @summary Takes the stream out of a video.
     * @param {Object} data
     * @param {String} data.id
     * @param {Number|null} [data.token] only the video of this mount
     */
    detach({id, token = null}) {
        let me    = this,
            video = me.videos[id],
            el    = DomAccess.getElement(id);

        if (!video || (token !== null && video.token !== token)) {
            return
        }

        delete me.videos[id];

        if (el) {
            me.disableDrag(el, video);
            el.srcObject = null
        }
    }

    /**
     * @summary Lets the pointer move a picture-in-picture video inside its parent.
     * @param {HTMLElement} el
     * @param {Object} video
     */
    enableDrag(el, video) {
        let start = null;

        const onDown = e => {
            if (e.button > 0 || !el.offsetParent) {
                return
            }

            start = {x: e.clientX, y: e.clientY, left: el.offsetLeft, top: el.offsetTop};
            el.setPointerCapture?.(e.pointerId);
            e.preventDefault()
        };

        const onMove = e => {
            const parent = start && el.offsetParent;

            if (!parent) {
                return
            }

            const left = Math.min(Math.max(0, start.left + e.clientX - start.x), parent.clientWidth  - el.offsetWidth),
                  top  = Math.min(Math.max(0, start.top  + e.clientY - start.y), parent.clientHeight - el.offsetHeight);

            Object.assign(el.style, {left: Math.max(0, left) + 'px', top: Math.max(0, top) + 'px', right: 'auto', bottom: 'auto'})
        };

        const onUp = e => {
            start && el.releasePointerCapture?.(e.pointerId);
            start = null
        };

        video.drag = {pointerdown: onDown, pointermove: onMove, pointerup: onUp, pointercancel: onUp};
        Object.entries(video.drag).forEach(([type, fn]) => el.addEventListener(type, fn));
        // a touch moves the video, not the page
        el.style.touchAction = 'none'
    }

    /**
     * @summary Removes the pointer listeners of enableDrag().
     * @param {HTMLElement} el
     * @param {Object} video
     */
    disableDrag(el, video) {
        if (video.drag) {
            Object.entries(video.drag).forEach(([type, fn]) => el.removeEventListener(type, fn));
            video.drag = null;
            el.style.touchAction = ''
        }
    }

    /**
     * @summary Sends an event of the session to the App worker.
     * @param {Number} token
     * @param {String} event
     * @param {Object} [data]
     */
    send(token, event, data = {}) {
        const root = this.token === token && DomAccess.getElement(this.receiverId);

        root && DomEvents.sendMessageToApp({
            ...data,
            id   : this.receiverId,
            path : DomEvents.getPathFromElement(root).map(el => DomEvents.getTargetData(el)),
            type : 'webRtc',
            token,
            event
        })
    }
}

export default Neo.setupClass(WebRtc);
