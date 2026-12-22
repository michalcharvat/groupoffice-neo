import Field         from './Field.mjs';
import client        from '../jmap/Client.mjs';
import uploader      from '../jmap/Uploader.mjs';
import {notifyError} from '../Notify.mjs';
import {t}           from '../Translate.mjs';

/**
 * @summary go.form.ImageField: an image as a blob id, e.g. a contact's photoBlobId. Click the
 * picture to upload one (JMAP blob), "delete" removes it. A failed upload makes the field
 * invalid with the error until another upload or delete.
 *
 * A person (placeholderIcon 'person', the default) is a round, cropped photo. With any other icon the
 * field shows the whole picture (a logo, a vessel, a signature) in a rectangle.
 *
 *     {module: ImageField, name: 'photoBlobId', placeholderIcon: 'business'}
 */
class ImageField extends Field {
    /** uploads running (flush() waits for them) */
    uploads = new Set()
    /** message of the last failed upload, null for none */
    uploadError = null
    /** number of the latest upload: an older one that settles later is ignored */
    uploadSeq = 0

    static config = {
        className: 'GO.form.ImageField',
        ntype    : 'go-imagefield',
        baseCls  : ['go-field', 'go-imagefield'],
        /**
         * Material icon without an image; 'person' also makes the field round
         * @member {String} placeholderIcon_='person'
         * @reactive
         */
        placeholderIcon_: 'person'
    }

    construct(config) {
        super.construct(config);

        let me = this;

        me.addDomListeners([
            {change: me.onFileChange,  delegate: '.go-imagefield-input', scope: me},
            {click : me.onClearClick,  delegate: '.go-imagefield-clear', scope: me}
        ])
    }

    /**
     * @summary Round for a person, a rectangle otherwise.
     * @param {String} value
     * @param {String} oldValue
     * @protected
     */
    afterSetPlaceholderIcon(value, oldValue) {
        this.toggleCls('go-round', value === 'person');
        oldValue !== undefined && this.renderControl()
    }

    getSubmitValue() {
        return this.value || null
    }

    /**
     * @summary The thumbnail of a blob: a square crop for a person, otherwise the whole image. lw limits the
     * width of a landscape image, ph the height of any other; w and h together would stretch it.
     * @param {String} blobId
     * @returns {String}
     * @protected
     */
    getThumbUrl(blobId) {
        return client.baseUrl + 'api/thumb.php?blob=' + encodeURIComponent(blobId) +
            (this.placeholderIcon === 'person' ? '&w=240&h=240&zc=1' : '&lw=480&ph=240')
    }

    /**
     * @summary The image (or the placeholder icon) with the hidden file input, and the clear button.
     * @returns {Object[]} vdom
     */
    createControl() {
        let me     = this,
            locked = me.readOnly || me.disabled;

        return [{
            tag  : 'label',
            cls  : ['go-imagefield-image'],
            title: t('Upload'),
            cn   : [
                me.value
                    ? {tag: 'img', alt: '', src: me.getThumbUrl(me.value)}
                    : {tag: 'i', cls: ['go-icon'], text: me.placeholderIcon},
                {tag: 'input', type: 'file', accept: 'image/*', cls: ['go-imagefield-input'], removeDom: locked}
            ]
        }, {
            tag      : 'i',
            cls      : ['go-icon', 'go-imagefield-clear'],
            text     : 'delete',
            title    : t('Delete'),
            // also after a failed first upload: Delete discards it
            removeDom: (!me.value && !me.uploadError) || locked
        }]
    }

    async onFileChange({files}) {
        let me   = this,
            file = files?.[0];

        if (!file) {
            return
        }

        const seq = ++me.uploadSeq;

        // flush() waits for the outcome, so a failure is marked before the form validates
        const upload = uploader.upload(file, {component: me}).then(blob => {
            if (!me.isDestroyed && seq === me.uploadSeq) {
                me.uploadError = null;
                me.userChange(blob.blobId || blob.id)
            }
        }, e => {
            // an upload the user aborted keeps the old file without an error
            if (!me.isDestroyed && seq === me.uploadSeq && !uploader.constructor.isAbort(e)) {
                me.uploadError = e?.message || String(e);
                me.renderControl();
                me.validate(false);
                notifyError(me, e)
            }
        }).finally(() => me.uploads?.delete(upload));

        me.uploads.add(upload);
        await upload
    }

    /**
     * @summary Waits for a running upload (GO.form.Dialog calls it before saving)
     * @returns {Promise<void>}
     */
    async flush() {
        // an upload started while waiting is waited for too
        while (this.uploads?.size) {
            await Promise.allSettled([...this.uploads])
        }
    }

    getError() {
        return this.uploadError || super.getError()
    }

    reset(value = null) {
        this.uploadSeq++;
        this.uploadError = null;
        super.reset(value);
        this.renderControl()
    }

    onClearClick() {
        this.uploadSeq++;
        this.uploadError = null;
        this.userChange(null);
        this.renderControl()
    }
}

export default Neo.setupClass(ImageField);
