import Field   from '../../node_modules/neo.mjs/src/form/field/Base.mjs';
import Toolbar from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button  from '../button/Button.mjs';
import client from '../jmap/Client.mjs';
import {escapeHtml} from '../Format.mjs';
import {t}    from '../Translate.mjs';

/** Main thread addon, src/main/addon/SignaturePad.mjs */
const ADDON = 'WS/SignaturePad';

/** The vendored library; the version only busts the browser cache */
const LIBRARY = 'views/neo/lib/signature_pad/signature_pad.min.js?v=5.1.3';

/** The only image a stored signature may carry: it is shown in an <img> */
const SIGNATURE_IMAGE = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * @summary The PNG data URL of a signature value, null when it has none or another kind of URL.
 * @param {*} value {image, data}
 * @returns {String|null}
 */
export function signatureImage(value) {
    const image = value && typeof value === 'object' ? value.image : null;

    return typeof image === 'string' && SIGNATURE_IMAGE.test(image) ? image : null
}

/**
 * @summary Whether a signature value has strokes or an image.
 * @param {*} value {image, data}
 * @returns {Boolean}
 */
export function isSigned(value) {
    return !!value && typeof value === 'object' && ((Array.isArray(value.data) && value.data.length > 0) || !!signatureImage(value))
}

/**
 * @summary A signature value as HTML for a detail: the image at the pad's size at most (`.go-signaturefield-img`),
 * "Signed" for strokes without an image, '' when not signed.
 *
 *     cellsHtml([['s6 pad', t('Signature'), {html: signatureHtml(answer.signature)}]])
 * @param {*} value {image, data}
 * @returns {String}
 */
export function signatureHtml(value) {
    const src = signatureImage(value);

    // the image is a checked PNG data URL: no quotes or markup in it
    return src ? `<img class="go-signaturefield-img" src="${src}" alt="${escapeHtml(t('Signature'))}">` :
        isSigned(value) ? escapeHtml(t('Signed')) : ''
}

/**
 * @summary A signature drawn with the finger or the mouse (amd formbuilder and pms SignatureField.js). The
 * value is the classic pair `{image: 'data:image/png;base64,…', data: [strokes]}`: the PNG and the vector
 * strokes of signature_pad's toData() (formbuilder field/Signature.php isSignatureShape(); pms stores them
 * as `signature` and the JSON of `signatureData`), null without a signature.
 *
 * The pad lives on the main thread (addon/SignaturePad.mjs); it sends the value after every stroke,
 * so the field always holds it. A stored signature without strokes shows its image; drawing on it
 * starts a new signature. As in classic formbuilder, a mask ("Tap to sign") covers the pad until tapped,
 * so scrolling a form on a touch screen does not draw; "Mask" puts it back (`masked: false` starts
 * without it, as pms's signature dialog, GO.form.SignatureDialog). "Clear" removes the
 * signature: a cleared stored signature is saved as null.
 *
 * By default the pad is 350 × 150 CSS px and the PNG is that size × the device pixel ratio. With `padWidth`
 * and `padHeight` the pad keeps their aspect ratio, is at most `padWidth` CSS px wide and the PNG has exactly
 * that pixel size on every screen (a server can cap it). `penColor` and `padBackground` (CSS only, not in the
 * PNG) give an ink look, e.g. dark ink on white paper also in the dark theme.
 *
 *     {module: SignatureField, name: 'formBuilder.formData.sig', labelText: t('Signature'), required: true}
 *     {module: SignatureField, padWidth: 600, padHeight: 200, penColor: '#1a237e', padBackground: '#fff'}
 *
 * @class GO.form.SignatureField
 * @extends Neo.form.field.Base
 */
class SignatureField extends Field {
    static config = {
        className: 'GO.form.SignatureField',
        ntype    : 'go-signaturefield',
        baseCls  : ['go-signaturefield'],
        /**
         * @member {String|null} labelText_=null
         * @reactive
         */
        labelText_: null,
        /**
         * Shows the signature without the buttons and the mask; nothing can be drawn
         * @member {Boolean} readOnly_=false
         * @reactive
         */
        readOnly_: false,
        /**
         * The pad is covered until tapped
         * @member {Boolean} masked_=true
         * @reactive
         */
        masked_: true,
        /**
         * Ink colour of new strokes (a CSS colour), null for the pad's default
         * @member {String|null} penColor_=null
         * @reactive
         */
        penColor_: null,
        /**
         * With padHeight: the largest width of the pad in CSS px and the exact width of the PNG in px
         * @member {Number|null} padWidth_=null
         * @reactive
         */
        padWidth_: null,
        /**
         * With padWidth: the pad's aspect ratio and the exact height of the PNG in px
         * @member {Number|null} padHeight_=null
         * @reactive
         */
        padHeight_: null,
        /**
         * Background of the drawing area (a CSS colour); shown only, the PNG stays transparent
         * @member {String|null} padBackground_=null
         * @reactive
         */
        padBackground_: null,
        /**
         * {image, data} or null
         * @member {Object|null} value=null
         */
        value: null,
        /**
         * @member {Object} _vdom
         */
        _vdom:
        {cn: [
            // a fieldset, so the label sits in a gap of the outline whatever the background (classic x-fieldset)
            {tag: 'fieldset', cls: ['go-signaturefield-pad'], cn: [
                {tag: 'legend', cls: ['go-signaturefield-label'], removeDom: true},
                {cls: ['go-signaturefield-area'], cn: [
                    {tag: 'canvas', cls: ['go-signaturefield-canvas']},
                    {cls: ['go-signaturefield-mask'], cn: [{tag: 'span'}]}
                ]}
            ]},
            // the Mask / Clear toolbar (construct())
            {}
        ]}
    }

    /**
     * Window the pad was created in, null while there is none
     * @member {String|null} #padWindowId=null
     */
    #padWindowId = null
    /**
     * The style.maxWidth updatePadStyle() set from padWidth
     * @member {String|null} #padMaxWidth=null
     */
    #padMaxWidth = null
    /**
     * The caller's style.maxWidth before a size replaced it
     * @member {String|null} #callerMaxWidth=null
     */
    #callerMaxWidth = null
    /**
     * Increased on every mount / unmount: a late createInstance of an old mount is dropped
     * @member {Number} #generation=0
     */
    #generation = 0
    /**
     * The mount (generation) the current pad was created for
     * @member {Number|null} #padToken=null
     */
    #padToken = null
    /**
     * The value just came from the pad: it is not sent back
     * @member {Boolean} #fromPad=false
     */
    #fromPad = false

    /**
     * @summary Proxy of the main thread addon in this worker.
     * @returns {Object}
     */
    get addon() {return Neo.ns('GO.main.addon.SignaturePad')}

    /**
     * @summary The vdom node of the label.
     * @returns {Object}
     */
    get labelNode()   {return this.vdom.cn[0].cn[0]}

    /**
     * @summary The vdom node of the canvas the pad draws on.
     * @returns {Object}
     */
    get canvasNode()  {return this.vdom.cn[0].cn[1].cn[0]}

    /**
     * @summary The vdom node of the "Tap to sign" mask.
     * @returns {Object}
     */
    get maskNode()    {return this.vdom.cn[0].cn[1].cn[1]}

    /**
     * @summary The vdom node of the drawing area (canvas and mask).
     * @returns {Object}
     */
    get areaNode()    {return this.vdom.cn[0].cn[1]}

    /**
     * @summary The exact PNG size {width, height} when padWidth and padHeight are both set, else null.
     * @returns {Object|null}
     */
    get imageSize() {
        const {padWidth: width, padHeight: height} = this;

        return width > 0 && height > 0 ? {width, height} : null
    }

    /**
     * @summary The pad options the addon needs: pen colour and PNG size.
     * @returns {Object}
     */
    get padOptions() {
        const size = this.imageSize;

        return {penColor: this.penColor || null, imageWidth: size?.width || null, imageHeight: size?.height || null}
    }

    /**
     * The Mask / Clear buttons, a child component of this field
     * @member {Neo.toolbar.Base|null} toolbar=null
     */
    toolbar = null

    /**
     * @summary Ids for the addon, texts, the DOM listeners.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.canvasNode.id = me.id + '__canvas';
        me.maskNode.cn[0].text = t('Tap to sign');
        // classic toolbar x-btn: outlined
        me.toolbar = Neo.create(Toolbar, {
            appName : me.appName,
            windowId: me.windowId,
            parentId: me.id,
            cls     : ['go-signaturefield-toolbar'],
            items   : ['->', {
                module : Button,
                ui     : 'secondary',
                text   : t('Mask'),
                handler: () => me.readOnly || me.disabled || (me.masked = true)
            }, {
                module : Button,
                ui     : 'secondary',
                text   : t('Clear'),
                handler: () => me.readOnly || me.disabled || me.clear()
            }]
        });
        me.vdom.cn[1] = me.toolbar.createVdomReference();

        me.addDomListeners({
            click          : me.onClick,
            signatureChange: me.onSignatureChange,
            scope          : me
        });

        me.toggleCls('go-masked', me.masked);
        me.updatePadStyle()
    }

    /**
     * @summary Sizes the pad and paints its background from padWidth, padHeight and padBackground.
     */
    updatePadStyle() {
        let me    = this,
            size  = me.imageSize,
            style = me.style;

        // the CSS default is 350 × 150; a size keeps its aspect ratio on a narrower screen. null removes a style
        // (Neo: a deleted key comes back from wrapperStyle)
        // a caller's own style.maxWidth stays without a size and comes back when the size is removed
        if (size) {
            me.#padMaxWidth || (me.#callerMaxWidth = style.maxWidth ?? null);
            style.maxWidth = size.width + 'px'
        } else if (me.#padMaxWidth && style.maxWidth === me.#padMaxWidth) {
            style.maxWidth = me.#callerMaxWidth
        }
        me.#padMaxWidth = size ? style.maxWidth : null;
        me.areaNode.style = {
            ...(size ? {aspectRatio: size.width + ' / ' + size.height, height: 'auto'} : {}),
            ...(me.padBackground ? {backgroundColor: me.padBackground} : {})
        };
        me.style = style;
        me.update()
    }

    /**
     * @summary Sends the pen colour and the PNG size to a pad that exists.
     */
    updatePadOptions() {
        let me       = this,
            windowId = me.#padWindowId;

        windowId && me.addon.setOptions({id: me.id, ...me.padOptions, windowId}).catch(() => {})
    }

    /**
     * @summary New strokes in this colour.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetPenColor(value, oldValue) {
        oldValue !== undefined && this.updatePadOptions()
    }

    /**
     * @summary Resizes the pad, changes the PNG size.
     * @param {Number|null} value
     * @param {Number|null} oldValue
     */
    afterSetPadWidth(value, oldValue) {
        if (oldValue !== undefined) {
            this.updatePadStyle();
            this.updatePadOptions()
        }
    }

    /**
     * @summary Resizes the pad, changes the PNG size.
     * @param {Number|null} value
     * @param {Number|null} oldValue
     */
    afterSetPadHeight(value, oldValue) {
        this.afterSetPadWidth(value, oldValue)
    }

    /**
     * @summary Paints the drawing area.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetPadBackground(value, oldValue) {
        oldValue !== undefined && this.updatePadStyle()
    }

    /**
     * @summary Shows the label in the pad's outline.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetLabelText(value, oldValue) {
        let node = this.labelNode;

        node.text      = value || '';
        node.removeDom = !value;
        this.update()
    }

    /**
     * @summary Turns drawing off or on, hides the buttons and the mask.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetReadOnly(value, oldValue) {
        let me       = this,
            windowId = me.#padWindowId;

        me.toggleCls('go-readonly', value);
        windowId && me.addon.setReadOnly({id: me.id, readOnly: value, windowId}).catch(() => {})
    }

    /**
     * @summary Covers or uncovers the pad.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetMasked(value, oldValue) {
        oldValue !== undefined && this.toggleCls('go-masked', value)
    }

    /**
     * @summary Draws a value set from code (form load, reset) on the pad.
     * @param {Object|null} value
     * @param {Object|null} oldValue
     */
    afterSetValue(value, oldValue) {
        super.afterSetValue(value, oldValue);

        let me       = this,
            windowId = me.#padWindowId;

        !me.#fromPad && windowId && me.addon.setValue({id: me.id, value: value || null, image: signatureImage(value), windowId}).catch(() => {});
        me.validateCls()
    }

    /**
     * @summary Creates the pad when the field is shown, removes it when not.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        let me = this;

        me.#generation++;

        if (value) {
            me.createPad()
        } else if (oldValue) {
            me.destroyPad()
        }
    }

    /**
     * @summary Moved to another window while mounted (popout): the pad is created there.
     * @param {String} value
     * @param {String} oldValue
     */
    afterSetWindowId(value, oldValue) {
        super.afterSetWindowId(value, oldValue);

        let me = this;

        value && me.toolbar && (me.toolbar.windowId = value);

        // also while the pad is still being created there: that create is dropped (generation)
        if (oldValue && value !== oldValue && (me.#padWindowId === oldValue || me.mounted)) {
            me.#generation++;
            me.destroyPad();
            me.mounted && me.createPad()
        }
    }

    /**
     * @summary Loads the addon in this window and creates the pad with the current value.
     * @returns {Promise<void>}
     */
    async createPad() {
        let me         = this,
            generation = me.#generation,
            {windowId} = me;

        try {
            // importAddon() is idempotent; getAddon() would cache per window id over a tab reload
            await Neo.Main.importAddon({name: ADDON, windowId});

            if (me.isDestroyed || !me.mounted || me.windowId !== windowId || generation !== me.#generation) {
                return
            }

            const sent         = me.value,
                  sentReadOnly = me.readOnly,
                  sentOptions  = JSON.stringify(me.padOptions);

            const created = await me.addon.createInstance({
                id        : me.id,
                libraryUrl: client.baseUrl + LIBRARY,
                readOnly  : sentReadOnly,
                value     : sent || null,
                image     : signatureImage(sent),
                ...me.padOptions,
                token     : generation,
                windowId
            });

            if (created && generation === me.#generation && me.windowId === windowId && !me.isDestroyed) {
                me.#padWindowId = windowId;
                me.#padToken    = generation;
                // set while the pad was being created
                me.value !== sent && me.addon.setValue({id: me.id, value: me.value || null, image: signatureImage(me.value), windowId}).catch(() => {});
                me.readOnly !== sentReadOnly && me.addon.setReadOnly({id: me.id, readOnly: me.readOnly, windowId}).catch(() => {});
                JSON.stringify(me.padOptions) !== sentOptions && me.updatePadOptions()
            } else {
                me.addon.destroyInstance({id: me.id, token: generation, windowId}).catch(() => {})
            }
        } catch (e) {
            e !== Neo.isDestroyed && console.error('SignatureField: pad failed', e)
        }
    }

    /**
     * @summary Removes the pad from its window.
     */
    destroyPad() {
        let me       = this,
            windowId = me.#padWindowId,
            token    = me.#padToken;

        if (windowId) {
            me.#padWindowId = null;
            me.#padToken    = null;
            me.addon.destroyInstance({id: me.id, token, windowId}).catch(() => {})
        }
    }

    /**
     * @summary The mask uncovers the pad (the toolbar's buttons mask it again or clear it).
     * @param {Object} data
     */
    onClick(data) {
        let me  = this,
            cls = data.target?.cls || [];

        if (me.readOnly) {
            return
        }

        if (cls.includes('go-signaturefield-mask') || data.path?.some(node => node.cls?.includes('go-signaturefield-mask'))) {
            me.masked = false
        }
    }

    /**
     * @summary Empties the pad; removing a signature is a change, clearing an empty pad is not.
     */
    clear() {
        let me       = this,
            windowId = me.#padWindowId,
            oldValue = me.value;

        windowId && me.addon.clear({id: me.id, windowId}).catch(() => {});

        if (oldValue) {
            me.isTouched = true;
            me.#fromPad  = true;
            me.value     = null;
            me.#fromPad  = false;
            me.fireUserChangeEvent(null, oldValue)
        }
    }

    /**
     * @summary A stroke on the pad: takes its value. A late event of an older pad (popout) is dropped.
     * @param {Object} data {id, token, value}
     */
    onSignatureChange(data) {
        let me       = this,
            oldValue = me.value;

        if (data.id !== me.id || !me.#padWindowId || data.token !== me.#padToken || me.readOnly) {
            return
        }

        me.isTouched = true;
        me.#fromPad  = true;
        me.value     = data.value || null;
        me.#fromPad  = false;
        me.fireUserChangeEvent(me.value, oldValue)
    }

    /**
     * @summary Whether there is no signature.
     * @returns {Boolean}
     */
    isEmpty() {
        return !isSigned(this.value)
    }

    /**
     * @summary A required field needs a signature.
     * @returns {Boolean}
     */
    isValid() {
        return !(this.required && this.isEmpty())
    }

    /**
     * @summary Checks the field, marks it when asked.
     * @param {Boolean} [silent=true]
     * @returns {Boolean}
     */
    validate(silent = true) {
        let valid = this.isValid();

        silent || this.validateCls(true);

        return valid
    }

    /**
     * @summary Marks an invalid field once touched (or when forced).
     * @param {Boolean} [force=false]
     */
    validateCls(force = false) {
        let me      = this,
            invalid = !me.isValid() && (force || me.isTouched);

        me.cls.includes('go-invalid') !== invalid && me.toggleCls('go-invalid', invalid)
    }

    /**
     * @summary Re-checks the mark when the field was touched.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetIsTouched(value, oldValue) {
        super.afterSetIsTouched(value, oldValue);
        this.validateCls()
    }

    /**
     * @summary Removes the pad, then the field.
     * @param {...*} args
     */
    destroy(...args) {
        this.destroyPad();
        this.toolbar?.destroy();
        super.destroy(...args)
    }
}

export default Neo.setupClass(SignatureField);
