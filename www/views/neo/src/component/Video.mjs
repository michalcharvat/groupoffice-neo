import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';

/** Main thread addon, src/main/addon/WebRtc.mjs */
const ADDON = 'WS/WebRtc';

/**
 * @summary A `<video autoplay playsinline>` showing a stream of GO.main.addon.WebRtc by its key: `'local'` for
 * the capture of GO.WebRtc, a peer key for a remote stream. It attaches when mounted (the stream shows as soon
 * as it exists in this browser window) and detaches when unmounted or destroyed. A stream lives only in the
 * window that captured it: the video shows nothing in another window.
 *
 *     {module: Video, stream: 'local', muted: true, mirror: true, pip: true}
 *
 * `pip` makes the video a picture-in-picture overlay the pointer drags inside its parent (positioned, see
 * Video.scss); the position is not kept.
 *
 * @class GO.component.Video
 * @extends Neo.component.Base
 */
class Video extends Component {
    static config = {
        className: 'GO.component.Video',
        ntype    : 'go-video',
        baseCls  : ['go-video'],
        /**
         * 'local' or a peer key, null for none
         * @member {String|null} stream_=null
         * @reactive
         */
        stream_: null,
        /**
         * The local preview must be muted (echo)
         * @member {Boolean} muted_=false
         * @reactive
         */
        muted_: false,
        /**
         * Shows the picture mirrored, as a camera preview
         * @member {Boolean} mirror_=false
         * @reactive
         */
        mirror_: false,
        /**
         * A draggable overlay inside the parent
         * @member {Boolean} pip_=false
         * @reactive
         */
        pip_: false,
        /**
         * @member {Object} _vdom
         */
        _vdom: {tag: 'video', autoplay: true, playsinline: true}
    }

    /**
     * Window the stream is attached in, null while it is not
     * @member {String|null} #attachedWindowId=null
     */
    #attachedWindowId = null
    /**
     * Increased on every mount / unmount: a late attach of an old mount is dropped
     * @member {Number} #generation=0
     */
    #generation = 0

    /**
     * @summary Proxy of the main thread addon in this worker.
     * @returns {Object}
     */
    get addon() {return Neo.ns('GO.main.addon.WebRtc')}

    /**
     * @summary Shows another stream.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetStream(value, oldValue) {
        oldValue !== undefined && this.reattach()
    }

    /**
     * @summary Mutes the element (neo sets the live property, not only the attribute).
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetMuted(value, oldValue) {
        this.vdom.muted = value;
        this.update()
    }

    /**
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetMirror(value, oldValue) {
        this.toggleCls('go-video-mirror', value)
    }

    /**
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetPip(value, oldValue) {
        this.toggleCls('go-video-pip', value);
        oldValue !== undefined && this.reattach()
    }

    /**
     * @summary Attaches when shown, detaches when not.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        this.#generation++;
        value ? this.attachStream() : oldValue && this.detachStream()
    }

    /**
     * @summary Moved to another window while mounted (popout): attached there.
     * @param {String} value
     * @param {String} oldValue
     */
    afterSetWindowId(value, oldValue) {
        super.afterSetWindowId(value, oldValue);

        if (oldValue && value !== oldValue && (this.#attachedWindowId === oldValue || this.mounted)) {
            this.#generation++;
            this.detachStream();
            this.mounted && this.attachStream()
        }
    }

    /**
     * @summary Sends the current configs to the addon while mounted.
     */
    reattach() {
        this.mounted && this.attachStream()
    }

    /**
     * @summary Loads the addon in this window and attaches the stream.
     * @returns {Promise<void>}
     */
    async attachStream() {
        let me         = this,
            generation = me.#generation,
            {windowId} = me;

        if (!me.stream) {
            // an attach still on its way is dropped
            me.#generation++;
            me.detachStream();
            return
        }

        try {
            await Neo.Main.importAddon({name: ADDON, windowId});
            // afterSetMounted(true) runs before the element is in the DOM
            await me.promiseUpdate();

            if (me.isDestroyed || !me.mounted || me.windowId !== windowId || generation !== me.#generation) {
                return
            }

            const attached = await me.addon.attach({id: me.id, key: me.stream, pip: me.pip, token: generation, windowId});

            if (attached && generation === me.#generation && me.windowId === windowId && !me.isDestroyed) {
                me.#attachedWindowId = windowId
            } else {
                me.addon.detach({id: me.id, token: generation, windowId}).catch(() => {})
            }
        } catch (e) {
            e !== Neo.isDestroyed && console.error('Video: attach failed', e)
        }
    }

    /**
     * @summary Takes the stream out of the element.
     */
    detachStream() {
        let me       = this,
            windowId = me.#attachedWindowId;

        if (windowId) {
            me.#attachedWindowId = null;
            me.addon.detach({id: me.id, windowId}).catch(() => {})
        }
    }

    destroy(...args) {
        this.detachStream();
        super.destroy(...args)
    }
}

export default Neo.setupClass(Video);
