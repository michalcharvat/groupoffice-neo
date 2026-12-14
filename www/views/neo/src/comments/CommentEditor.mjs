import Container  from '../../node_modules/neo.mjs/src/container/Base.mjs';
import HtmlEditor from '../form/HtmlEditor.mjs';
import HtmlFieldMentionPlugin from '../form/HtmlEditorMentionPlugin.mjs';
import Chips      from '../form/Chips.mjs';
import AttachmentsField from '../form/AttachmentsField.mjs';
import client     from '../jmap/Client.mjs';
import {t}        from '../Translate.mjs';

/**
 * @summary The comment editor (community/comments, GOUI CommentEditor, classic ComposerFieldset): the comment text in a
 * GO.form.HtmlEditor with the GOUI toolbar where "@name" mentions a user (HtmlEditorMentionPlugin), its file attachments
 * (core AttachmentsField, the toolbar's attach button opens its chooser) and the comment's labels (CommentLabel)
 * as coloured chips, shown only when labels exist.
 *
 * Its fields are form fields named `text`, `attachments` and `labels`, so a form over the Comment entity loads and saves them
 * (GO.comments.CommentDialog). A form over another entity sets `fieldNames: false` and reads the comment with
 * its values (the comment field of a new task, tasks TaskDialog: currentValues() in its `save`); so does the comments card
 * (GO.detail.CommentsPanel: getValues()).
 *
 *     {module: CommentEditor}                                     // CommentDialog
 *     {module: CommentEditor, fieldNames: false, height: 160}     // TaskDialog: currentValues() once the task is saved
 * @class GO.comments.CommentEditor
 * @extends Neo.container.Base
 */
class CommentEditor extends Container {
    static config = {
        /**
         * @member {String} className='GO.comments.CommentEditor'
         * @protected
         */
        className: 'GO.comments.CommentEditor',
        /**
         * @member {String} ntype='go-comment-editor'
         * @protected
         */
        ntype : 'go-comment-editor',
        layout: {ntype: 'vbox', align: 'stretch'},
        /**
         * The fields are named `text` and `labels` (a form over Comment); false leaves them unnamed, so a form over
         * another entity does not submit them
         * @member {Boolean} fieldNames=true
         */
        fieldNames: true,
        /**
         * Placeholder of the text
         * @member {String|null} placeholder=null
         */
        placeholder: null,
        /**
         * An empty text is invalid
         * @member {Boolean} required=false
         */
        required: false
    }

    /**
     * @summary Builds the text and the labels.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        // also when a user's cls replaces the default (the comments card: go-print-hide)
        me.addCls('go-comment-editor');

        // its file input is opened by the toolbar's attach button (AttachmentsField#getInputId())
        const attachmentsId = me.id + '__attachments';

        me.items = [{
            module     : HtmlEditor,
            reference  : 'text',
            name       : me.fieldNames ? 'text' : null,
            flex       : 1,
            required   : me.required,
            placeholder: me.placeholder,
            // GOUI CommentEditor: attach, the GOUI HtmlField toolbar, mention after bold
            toolbar    : ['attach', '-', 'style', '-', 'bold', 'italic', 'underline', 'strikeThrough', 'code', '-',
                'foreColor', 'backColor', 'removeFormat', '-', 'justifyLeft', 'justifyCenter', 'justifyRight', '-',
                'insertOrderedList', 'insertUnorderedList', '-', 'indent', 'outdent', '-', 'createLink'],
            attachInputId: attachmentsId + '__input',
            plugins    : [{module: HtmlFieldMentionPlugin, btnIndex: 5}]
        }, {
            module        : AttachmentsField,
            id            : attachmentsId,
            reference     : 'attachments',
            name          : me.fieldNames ? 'attachments' : null,
            flex          : 'none',
            // CommentAttachment: {blobId, name}
            hasDisposition: false
        }, {
            module       : Chips,
            reference    : 'labels',
            name         : me.fieldNames ? 'labels' : null,
            flex         : 'none',
            entity       : 'CommentLabel',
            colorField   : 'color',
            jmapSort     : [{property: 'name', isAscending: true}],
            labelText    : t('Labels'),
            labelPosition: 'inline',
            // shown once labels exist (administrators manage them in System settings)
            hidden       : true
        }];

        me.showLabels()
    }

    /**
     * @summary Shows the labels field when there is a CommentLabel to pick.
     * @returns {Promise<void>}
     * @protected
     */
    async showLabels() {
        let me = this,
            response;

        try {
            response = await client.call('CommentLabel/query', {limit: 1})
        } catch (e) {
            return
        }

        !me.isDestroyed && me.setLabelsShown(!!response?.ids?.length)
    }

    /**
     * @summary Shows or hides the labels field, e.g. when a reload of the comments card found labels added or all deleted.
     * @param {Boolean} shown
     */
    setLabelsShown(shown) {
        this.getReference('labels').hidden = !shown
    }

    /**
     * @summary The comment as typed, also typing the editor's debounced sync has not sent yet.
     * @returns {Promise<Object>} {text (trimmed HTML, '' when empty), attachments ({blobId, name}), labels (ids)}
     */
    async getValues() {
        await Promise.all([this.getReference('text').flush(), this.getReference('attachments').flush()]);

        return this.isDestroyed ? {text: '', attachments: [], labels: []} : this.currentValues()
    }

    /**
     * @summary The comment as the editor synced it last: right after GO.form.Dialog#submit() flushed its fields
     * (a dialog's `save` listener, before the dialog closes).
     * @returns {Object} {text (trimmed HTML, '' when empty), attachments ({blobId, name}), labels (ids)}
     */
    currentValues() {
        let me = this;

        return {
            text       : (me.getReference('text').value || '').trim(),
            attachments: [...me.getReference('attachments').getSubmitValue()],
            labels     : [...me.getReference('labels').value || []]
        }
    }

    /**
     * @summary Uploads files chosen outside the editor (GO.detail.CommentsPanel's "Attach file") as attachments.
     * @param {File[]} files
     * @returns {Promise<void>}
     */
    addFiles(files) {
        return this.getReference('attachments').addFiles(files)
    }

    /**
     * @summary Empties the text, the attachments and the labels; uploads still running are dropped (another entity).
     */
    clear() {
        let me = this;

        me.getReference('attachments').discardUploads();
        me.getReference('text').value        = '';
        me.getReference('attachments').value = [];
        me.getReference('labels').value      = []
    }

    /**
     * @summary Empties the editor after its comment was added: files attached meanwhile stay, as do running uploads.
     * @param {Object[]} sent the attachments of the added comment
     */
    clearSent(sent) {
        let me          = this,
            attachments = me.getReference('attachments'),
            blobIds     = new Set(sent.map(a => a.blobId));

        me.getReference('text').value   = '';
        me.getReference('labels').value = [];
        attachments.value = (attachments.value || []).filter(a => !blobIds.has(a.blobId))
    }
}

export default Neo.setupClass(CommentEditor);
