import Base      from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';
import DomAccess from '../../../node_modules/neo.mjs/src/main/DomAccess.mjs';
import DomEvents from '../../../node_modules/neo.mjs/src/main/DomEvents.mjs';
import {scaleStrokes} from './signatureStrokes.mjs';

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
                'setOptions',
                'setReadOnly',
                'setValue'
            ]
        }
    }

    /**
     * Ink of a pad created without a pen colour
     * @member {String} defaultPenColor='rgb(66, 133, 244)'
     */
    defaultPenColor = 'rgb(66, 133, 244)'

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
     * @param {String|null} [data.penColor] null for the default ink
     * @param {Number|null} [data.imageWidth] with imageHeight: the PNG is exported at exactly this size
     * @param {Number|null} [data.imageHeight]
     * @param {Number|null} [data.token] the field's mount: destroyInstance() of an older mount leaves this one
     * @returns {Promise<Boolean>} false when the field's DOM is missing
     */
    async createInstance({id, libraryUrl, value = null, image = null, readOnly = false, penColor = null, imageWidth = null, imageHeight = null, token = null}) {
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

        const pad  = new Pad(canvas, {backgroundColor: 'rgba(255, 255, 255, 0)', penColor: penColor || me.defaultPenColor}),
              item = me.map[id] = {pad, canvas, width: 0, height: 0, observer: null, image: null, token, readOnly, onDown: null, imageWidth, imageHeight};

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

        const ratio   = Math.max(globalThis.devicePixelRatio || 1, 1),
              sized   = !!item.imageWidth,
              // the PNG changes with the canvas only after a first size (not on load)
              resized = sized && !!item.width,
              // the strokes are in canvas px of the last size; before a first size those setValue() drew, in PNG px
              sx      = sized ? width / (item.width || item.imageWidth) : 1,
              sy      = sized ? height / (item.height || item.imageHeight) : 1;
        let   data    = pad.toData();

        // a fixed size: on a narrower or wider pad (rotated phone, a new padHeight) the strokes follow, with
        // their line widths
        if ((sx !== 1 || sy !== 1) && data.length) {
            data = scaleStrokes(data, sx, sy)
        }

        item.width    = width;
        item.height   = height;
        canvas.width  = width * ratio;
        canvas.height = height * ratio;
        canvas.getContext('2d').scale(ratio, ratio);
        pad.clear();
        data.length ? pad.fromData(data) : this.drawImage(item);
        // the PNG of a sized pad is the canvas fitted into the fixed size: export it again at every size change
        (resized || item.sendOnResize) && data.length && this.sendValue(id);
        item.sendOnResize = false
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
            value: pad.isEmpty() ? null : {image: this.toPng(item), data: this.toStoredStrokes(item)}
        })
    }

    /**
     * @summary The strokes to store: canvas px, or PNG px for a pad with a fixed size (independent of the screen).
     * @param {Object} item
     * @returns {Object[]}
     */
    toStoredStrokes(item) {
        const {imageWidth, imageHeight, width, height, pad} = item;

        return imageWidth && width ? scaleStrokes(pad.toData(), imageWidth / width, imageHeight / height) : pad.toData()
    }

    /**
     * @summary The PNG data URL of the pad: the canvas as it is (CSS size × device pixel ratio), or scaled to
     * exactly imageWidth × imageHeight px, the drawing centred without distortion.
     * @param {Object} item
     * @returns {String}
     */
    toPng(item) {
        const {canvas, imageWidth: width, imageHeight: height} = item;

        if (!(width > 0 && height > 0) || !canvas.width || !canvas.height) {
            return item.pad.toDataURL('image/png')
        }

        const out   = document.createElement('canvas'),
              scale = Math.min(width / canvas.width, height / canvas.height),
              w     = canvas.width  * scale,
              h     = canvas.height * scale,
              ctx   = (out.width = width, out.height = height, out.getContext('2d'));

        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(canvas, (width - w) / 2, (height - h) / 2, w, h);

        return out.toDataURL('image/png')
    }

    /**
     * @summary Changes the ink of new strokes and the size of the PNG.
     * @param {Object} data
     * @param {String} data.id
     * @param {String|null} [data.penColor] null for the default ink
     * @param {Number|null} [data.imageWidth]
     * @param {Number|null} [data.imageHeight]
     */
    setOptions({id, penColor = null, imageWidth = null, imageHeight = null}) {
        const item = this.map[id];

        if (item) {
            const {pad} = item,
                  resized = item.imageWidth !== imageWidth || item.imageHeight !== imageHeight;

            // a pad not measured yet holds its strokes in PNG px (setValue()): they follow the new PNG size
            if (resized && !item.width && item.imageWidth && imageWidth && !pad.isEmpty()) {
                pad.fromData(scaleStrokes(pad.toData(), imageWidth / item.imageWidth, imageHeight / item.imageHeight))
            }

            pad.penColor     = penColor || this.defaultPenColor;
            item.imageWidth  = imageWidth;
            item.imageHeight = imageHeight;
            // the field's PNG is exported again at the new size (an unmeasured pad: at its first resize)
            if (resized && !pad.isEmpty()) {
                item.width ? this.sendValue(id) : item.sendOnResize = true
            }
        }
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
                // stored in PNG px for a fixed size (toStoredStrokes()); before a first size resize() scales them
                item.pad.fromData(item.imageWidth && item.width
                    ? scaleStrokes(strokes, item.width / item.imageWidth, item.height / item.imageHeight) : strokes)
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
