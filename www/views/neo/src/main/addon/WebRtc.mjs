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
 * Streams are kept by key: `'local'` for the capture; peers come with the peer connections. A video shows the
 * stream of its key as soon as it exists.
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
                'attach',
                'capture',
                'detach',
                'setTrackEnabled',
                'stopAll'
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
     * key → MediaStream
     * @member {Object} streams={}
     */
    streams = {}
    /**
     * video element id → {key, token, pip, drag}
     * @member {Object} videos={}
     */
    videos = {}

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

        // a new session ends the previous one of this window
        me.token !== token && me.stopAll({});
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
            track.addEventListener('ended', () => me.streams.local === stream && me.send(token, 'trackEnded', {kind: track.kind}))
        });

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
        const tracks = (this.token === token && this.streams[key]?.getTracks().filter(track => track.kind === kind)) || [];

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

        Object.keys(me.streams).forEach(key => {
            me.streams[key].getTracks().forEach(track => track.stop());
            me.setStream(key, null)
        });

        me.token      = null;
        me.receiverId = null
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

        const stream = this.streams[video.key] || null;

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
