import Field  from '../../node_modules/neo.mjs/src/form/field/Base.mjs';
import {clickedEditor, editorButtons, openBlobWith} from '../blobEditors.mjs';
import client from '../jmap/Client.mjs';
import uploader from '../jmap/Uploader.mjs';
import {notifyError} from '../Notify.mjs';
import {t}    from '../Translate.mjs';

/**
 * One uploaded file as a form field (go.form.FileButtonField): the value is the blob as
 * the API gives it ({id, name, …}, e.g. PdfTemplate `logo`), null for none. Shows the file
 * as a link, a button to upload another and one to remove it. A failed upload makes the
 * field invalid with the error until another upload or remove, so the form does not save
 * the old file as if it were the new one.
 *
 *     {module: BlobField, name: 'logo', labelText: t('Logo'), accept: 'image/*'}
 *
 * Without `labelText` the field has no label element (a file in a row of other fields); `clearable: false`
 * drops the remove button, so a file can only be replaced; `idOnly: true` submits only the blob id (a
 * `blobId` property, ExtJS idOnly).
 *
 * A file that a registered blob editor opens (ModuleRegistry `blobEditors`, src/blobEditors.mjs) gets an
 * "Open with <editor>" button: a save there replaces the field's blob (not while the field is disabled).
 */
class BlobField extends Field {
    /** uploads running (flush() waits for them) */
    uploads = new Set()
    /** message of the last failed upload, null for none */
    uploadError = null
    /** number of the latest upload: an older one that settles later is ignored */
    uploadSeq = 0

    static config = {
        className: 'GO.form.BlobField',
        ntype    : 'go-blobfield',
        baseCls  : ['go-blobfield'],
        /**
         * @member {String|null} labelText=null
         */
        labelText: null,
        /**
         * Show the remove button
         * @member {Boolean} clearable_=true
         * @reactive
         */
        clearable_: true,
        /**
         * File types the chooser offers
         * @member {String|null} accept=null
         */
        accept: null,
        /**
         * Submit only the blob id instead of the blob object
         * @member {Boolean} idOnly=false
         */
        idOnly: false,
        /**
         * @member {Object|null} value=null
         */
        value: null,
        _vdom:
        {cn: [
            {tag: 'span', cls: ['go-blobfield-label']},
            {tag: 'a', cls: ['go-blobfield-link'], target: '_blank', rel: 'noopener'},
            {tag: 'span', cls: ['go-blobfield-empty']},
            {tag: 'label', cls: ['go-blobfield-upload'], cn: [
                {tag: 'input', type: 'file', cls: ['go-blobfield-input'], tabIndex: -1},
                {tag: 'span', cls: ['go-icon'], text: 'upload'}
            ]},
            {tag: 'button', type: 'button', cls: ['go-blobfield-clear'], cn: [
                {tag: 'span', cls: ['go-icon'], text: 'close'}
            ]},
            {cls: ['go-blobfield-error'], removeDom: true},
            // before the error in the row (CSS order)
            {tag: 'span', cls: ['go-blobfield-editors'], cn: []}
        ]}
    }

    construct(config) {
        super.construct(config);

        let me = this,
            cn = me.vdom.cn;

        cn[0].text      = me.labelText || '';
        cn[0].removeDom = !me.labelText;
        cn[2].text  = t('None');
        cn[3].title = t('Upload');
        cn[4].title = t('Remove');
        me.accept && (cn[3].cn[0].accept = me.accept);

        me.addDomListeners([
            {change: me.onInputChange, delegate: '.go-blobfield-input', scope: me},
            {click : me.onClearClick,  delegate: '.go-blobfield-clear', scope: me},
            {click : me.onEditorClick, delegate: '.go-blobeditor-open', scope: me}
        ]);

        me.renderValue()
    }

    afterSetValue(value, oldValue) {
        super.afterSetValue(value, oldValue);
        oldValue !== undefined && this.renderValue()
    }

    /**
     * @summary Shows or hides the remove button.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetClearable(value, oldValue) {
        oldValue !== undefined && this.renderValue()
    }

    /**
     * @param {Object|String|null} value a blob, or a blob id
     * @returns {Object|null}
     */
    beforeSetValue(value) {
        return !value ? null : typeof value === 'object' ? {...value} : {id: String(value)}
    }

    getSubmitValue() {
        const value = this.value?.id ? this.value : null;

        return this.idOnly ? value?.id ?? null : value
    }

    /**
     * A failed upload or `required` without a file; shows the error unless silent (a
     * shown error always follows the current one)
     * @param {Boolean} [silent=true]
     * @returns {Boolean}
     */
    validate(silent = true) {
        let me    = this,
            error = me.uploadError || (me.required && !me.value?.id ? t('Required field') : null),
            node  = me.vdom.cn[5];

        if ((!silent || !error || !node.removeDom) && node.text !== (error || '')) {
            node.text      = error || '';
            node.removeDom = !error;
            me.update()
        }

        return !error
    }

    isValid() {
        return this.validate(true)
    }

    reset(value = null) {
        let me = this;

        me.uploadSeq++;
        me.uploadError = null;
        super.reset(value);
        me.renderValue();
        me.validate(true)
    }

    get isDirty() {
        return (this.value?.id || null) !== (this.beforeSetValue(this.originalConfig.value)?.id || null)
    }

    /**
     * @protected
     */
    renderValue() {
        let me    = this,
            [, link, empty, , clear, , editors] = me.vdom.cn,
            value = me.value?.id;

        link.href       = value ? client.apiUrl + 'download.php?blob=' + encodeURIComponent(value) + '&inline=1' : null;
        link.text       = me.value?.name || t('Download');
        link.removeDom  = !value;
        empty.removeDom = !!value;
        // also after a failed first upload: Remove discards it
        clear.removeDom = !me.clearable || (!value && !me.uploadError);
        editors.cn      = value ? editorButtons(me.value.name, 0) : [];
        me.update()
    }

    /**
     * @summary "Open with <editor>": each save replaces the field's blob (and name: doc is saved as docx)
     * @param {Object} data DOM event data
     * @protected
     */
    onEditorClick(data) {
        let me     = this,
            value  = me.value,
            editor = value?.id && clickedEditor(data, value.name);

        if (!editor) {
            return
        }

        let blobId = value.id,
            seq    = me.uploadSeq;

        openBlobWith(editor, {blobId, name: value.name}, me, {save: saved => {
            const oldValue = me.value;

            // another file was chosen (also one still uploading), removed or reset meanwhile, or the field disabled
            if (oldValue?.id !== blobId || me.uploadSeq !== seq || me.disabled) {
                return
            }

            blobId           = saved.blobId;
            seq              = ++me.uploadSeq;
            me.uploadError   = null;
            me.value         = {...oldValue, id: blobId, name: saved.fileName || oldValue.name};
            me.fireUserChangeEvent(me.value, oldValue);
            me.validate(true)
        }})
    }

    async onInputChange({files}) {
        let me   = this,
            file = files?.[0];

        if (!file || me.disabled) {
            return
        }

        const seq = ++me.uploadSeq;

        // flush() waits for the outcome, so a failure is marked before the form validates
        const upload = uploader.upload(file, {component: me}).then(blob => {
            const oldValue = me.value;

            if (!me.isDestroyed && seq === me.uploadSeq) {
                me.uploadError = null;
                me.value = {id: blob.blobId, name: blob.name};
                me.fireUserChangeEvent(me.value, oldValue);
                me.validate(true)
            }
        }, e => {
            // an upload the user aborted keeps the old file without an error
            if (!me.isDestroyed && seq === me.uploadSeq && !uploader.constructor.isAbort(e)) {
                me.uploadError = e?.message || String(e);
                me.renderValue();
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

    onClearClick() {
        let me       = this,
            oldValue = me.value;

        if (me.disabled) {
            return
        }

        me.uploadSeq++;
        me.uploadError = null;
        me.value = null;
        me.fireUserChangeEvent(null, oldValue);
        me.renderValue();
        me.validate(true)
    }
}

export default Neo.setupClass(BlobField);
