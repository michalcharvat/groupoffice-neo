import Container  from '../../node_modules/neo.mjs/src/container/Base.mjs';
import HtmlEditor from '../form/HtmlEditor.mjs';
import HtmlFieldMentionPlugin from '../form/HtmlEditorMentionPlugin.mjs';
import Chips      from '../form/Chips.mjs';
import client     from '../jmap/Client.mjs';
import {t}        from '../Translate.mjs';

/**
 * @summary The comment editor (community/comments, GOUI CommentEditor, classic ComposerFieldset): the comment text in a
 * GO.form.HtmlEditor where "@name" mentions a user (HtmlEditorMentionPlugin), and the comment's labels (CommentLabel)
 * as coloured chips, shown only when labels exist.
 *
 * Its fields are form fields named `text` and `labels`, so a form over the Comment entity loads and saves them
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
        cls   : ['go-comment-editor'],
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

        me.items = [{
            module     : HtmlEditor,
            reference  : 'text',
            name       : me.fieldNames ? 'text' : null,
            flex       : 1,
            required   : me.required,
            placeholder: me.placeholder,
            toolbar    : ['bold', 'italic', 'underline', '-', 'insertOrderedList', 'insertUnorderedList', '-', 'createLink'],
            plugins    : [{module: HtmlFieldMentionPlugin}]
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
     * @returns {Promise<Object>} {text (trimmed HTML, '' when empty), labels (ids)}
     */
    async getValues() {
        await this.getReference('text').flush();

        return this.isDestroyed ? {text: '', labels: []} : this.currentValues()
    }

    /**
     * @summary The comment as the editor synced it last: right after GO.form.Dialog#submit() flushed its fields
     * (a dialog's `save` listener, before the dialog closes).
     * @returns {Object} {text (trimmed HTML, '' when empty), labels (ids)}
     */
    currentValues() {
        let me = this;

        return {text: (me.getReference('text').value || '').trim(), labels: [...me.getReference('labels').value || []]}
    }

    /**
     * @summary Empties the text and the labels (after the comment was added).
     */
    clear() {
        let me = this;

        me.getReference('text').value   = '';
        me.getReference('labels').value = []
    }
}

export default Neo.setupClass(CommentEditor);
