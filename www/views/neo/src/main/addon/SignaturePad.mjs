import Base      from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';
import DomAccess from '../../../node_modules/neo.mjs/src/main/DomAccess.mjs';
import DomEvents from '../../../node_modules/neo.mjs/src/main/DomEvents.mjs';

/**
 * @summary Main thread side of GO.form.SignatureField: the signature_pad library (vendored in
 * views/neo/lib/signature_pad/) draws on the real canvas. The library is loaded once per browser window.
 *
 * After every stroke the pad sends the custom DOM event "signatureChange" {value: {image, data}} to the
 * App worker; the worker keeps the value, so a form reads it without asking this addon.
 *
 * Loaded per window by the field:
 *     await Neo.Main.importAddon({name: 'WS/SignaturePad', windowId})
 *
 * @class GO.main.addon.SignaturePad
 * @extends Neo.main.addon.Base
 */
class SignaturePad extends Base {
    static config = {
        className: 'GO.main.addon.SignaturePad',
        // the library is loaded on the first createInstance()
        preloadFilesDelay: false,
        remote: {
            app: [
                'clear',
                'createInstance',
                'destroyInstance',
                'setReadOnly',
                'setValue'
            ]
        }
    }

    /**
     * field id → {pad, canvas, observer, width}
     * @member {Object} map={}
     */
    map = {}

    /**
     * Loading of the library, by URL; a failed load is removed so the next call tries again
     * @member {Object} loading={}
     */
    loading = {}

    /**
     * @summary Loads the signature_pad script into this page once.
     * @param {String} url
     * @returns {Promise<Function>} the SignaturePad class
     */
    loadLibrary(url) {
        let me = this;

        if (globalThis.SignaturePad) {
            return Promise.resolve(globalThis.SignaturePad)
        }

        if (!me.loading[url]) {
            me.loading[url] = new Promise((resolve, reject) => {
                const script = document.createElement('script');

                script.src     = url;
                script.onload  = () => resolve(globalThis.SignaturePad);
                script.onerror = () => {
                    delete me.loading[url];
                    script.remove();
                    reject(new Error('Failed to load ' + url))
                };
                document.head.appendChild(script)
            })
        }

        return me.loading[url]
    }

    /**
     * @summary Creates the pad on the field's canvas (`<id>__canvas`) and draws the value.
     * @param {Object} data
     * @param {String} data.id field id
     * @param {String} data.libraryUrl URL of signature_pad.min.js
     * @param {Object|null} [data.value] {image, data}
     * @param {String|null} [data.image] the PNG data URL of a signature without strokes
     * @param {Boolean} [data.readOnly]
     * @param {String} [data.penColor]
     * @param {Number|null} [data.token] the field's mount: destroyInstance() of an older mount leaves this one
     * @returns {Promise<Boolean>} false when the field's DOM is missing
     */
    async createInstance({id, libraryUrl, value = null, image = null, readOnly = false, penColor = 'rgb(66, 133, 244)', token = null}) {
        let me = this;

        const Pad = await me.loadLibrary(libraryUrl);

        let canvas = DomAccess.getElement(id + '__canvas');

        // the field can be mounted a frame before its DOM is in place (a page shown on load)
        if (!canvas) {
            await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 20)));
            canvas = DomAccess.getElement(id + '__canvas')
        }

        me.map[id] && me.destroyInstance({id});

        if (!canvas || !Pad) {
            return false
        }

        const pad  = new Pad(canvas, {backgroundColor: 'rgba(255, 255, 255, 0)', penColor}),
              item = me.map[id] = {pad, canvas, width: 0, height: 0, observer: null, image: null, token, readOnly, onDown: null};

        // a stored signature without strokes is only a picture: drawing starts a new signature. Cleared
        // before the pad sees the press (capture): pad.clear() inside beginStroke resets the pointer the
        // pad follows, and the stroke would stop after its first dot
        item.onDown = e => {
            // only a press the pad takes as a stroke (main button / touch / pen)
            if (item.image && !item.readOnly && !(e.button > 0)) {
                item.image = null;
                pad.clear()
            }
        };
        ['pointerdown', 'mousedown', 'touchstart'].forEach(type => canvas.addEventListener(type, item.onDown, {capture: true}));
        pad.addEventListener('endStroke', () => me.sendValue(id));

        // the canvas has no size while its tab is hidden: draw once it gets one
        item.observer = new ResizeObserver(() => me.resize(id));
        item.observer.observe(canvas);

        me.resize(id);
        me.setValue({id, value, image});
        readOnly && pad.off();

        return true
    }

    /**
     * @summary Fits the canvas to its CSS size and the device pixel ratio, keeping the strokes.
     * @param {String} id
     */
    resize(id) {
        const item = this.map[id];

        if (!item) {
            return
        }

        const {canvas, pad} = item,
              width  = canvas.offsetWidth,
              height = canvas.offsetHeight;

        if (!width || !height || (width === item.width && height === item.height)) {
            return
        }

        const ratio = Math.max(globalThis.devicePixelRatio || 1, 1),
              data  = pad.toData();

        item.width    = width;
        item.height   = height;
        canvas.width  = width * ratio;
        canvas.height = height * ratio;
        canvas.getContext('2d').scale(ratio, ratio);
        pad.clear();
        data.length ? pad.fromData(data) : this.drawImage(item)
    }

    /**
     * @summary Draws the stored image of a signature that has no strokes.
     *
     * Not with pad.fromDataURL(): it draws when the image has loaded, also over a pad cleared or
     * drawn on meanwhile. The image is drawn only while it is still the one to show.
     * @param {Object} item
     */
    drawImage(item) {
        const {canvas, image} = item;

        if (!image || !canvas.offsetWidth) {
            return
        }

        const img = new Image();

        img.onload  = () => {
            item.image === image && canvas.isConnected && canvas.getContext('2d').drawImage(img, 0, 0, canvas.offsetWidth, canvas.offsetHeight)
        };
        img.onerror = e => console.error('SignaturePad: stored image not drawn', e);
        img.src     = image
    }

    /**
     * @summary Sends the drawn signature to the worker as "signatureChange".
     * @param {String} id
     */
    sendValue(id) {
        const item = this.map[id];

        if (!item) {
            return
        }

        const {canvas, pad} = item,
              root          = DomAccess.getElement(id) || canvas;

        DomEvents.sendMessageToApp({
            id,
            path : DomEvents.getPathFromElement(root).map(el => DomEvents.getTargetData(el)),
            type : 'signatureChange',
            token: item.token,
            value: pad.isEmpty() ? null : {image: pad.toDataURL('image/png'), data: pad.toData()}
        })
    }

    /**
     * @summary Draws a stored signature (its strokes, else its image), an empty pad for none.
     * @param {Object} data
     * @param {String} data.id
     * @param {Object|null} data.value {image, data}, or the stroke list alone
     * @param {String|null} [data.image] the PNG data URL of a signature without strokes
     */
    setValue({id, value, image = null}) {
        const item = this.map[id];

        if (!item) {
            return
        }

        const strokes = Array.isArray(value) ? value : value?.data;

        item.pad.clear();
        item.image = null;

        try {
            if (Array.isArray(strokes) && strokes.length) {
                item.pad.fromData(strokes)
            } else if (image) {
                item.image = image;
                this.drawImage(item)
            }
        } catch (e) {
            console.error('SignaturePad: stored signature not drawn', e)
        }
    }

    /**
     * @summary Empties the pad.
     * @param {Object} data
     * @param {String} data.id
     */
    clear({id}) {
        const item = this.map[id];

        if (item) {
            item.image = null;
            item.pad.clear()
        }
    }

    /**
     * @summary Turns drawing off or on.
     * @param {Object} data
     * @param {String} data.id
     * @param {Boolean} data.readOnly
     */
    setReadOnly({id, readOnly}) {
        const item = this.map[id];

        if (item) {
            item.readOnly = readOnly;
            readOnly ? item.pad.off() : item.pad.on()
        }
    }

    /**
     * @summary Removes the pad of a field.
     * @param {Object} data
     * @param {String} data.id
     * @param {Number|null} [data.token] only the pad of this mount
     */
    destroyInstance({id, token = null}) {
        let me   = this,
            item = me.map[id];

        if (!item || (token !== null && item.token !== token)) {
            return
        }

        item.observer?.disconnect();
        ['pointerdown', 'mousedown', 'touchstart'].forEach(type => item.canvas.removeEventListener(type, item.onDown, {capture: true}));
        item.pad.off();
        delete me.map[id]
    }
}

export default Neo.setupClass(SignaturePad);
