import Dialog        from '../form/Dialog.mjs';
import DateTimeField from '../form/DateTimeField.mjs';
import CommentEditor from './CommentEditor.mjs';
import {t}           from '../Translate.mjs';

/**
 * @summary Edits a comment (community/comments, GOUI CommentDialog, classic CommentForm): its date, text and labels
 * in a GO.comments.CommentEditor. The comments card (GO.detail.CommentsPanel) and the Comment link detail
 * (GO.comments.CommentDetail) open it for a comment the user may change.
 *
 *     Neo.create(CommentDialog, {appName, windowId, entityId: comment.id})
 * @class GO.comments.CommentDialog
 * @extends GO.form.Dialog
 */
class CommentDialog extends Dialog {
    static config = {
        /**
         * @member {String} className='GO.comments.CommentDialog'
         * @protected
         */
        className : 'GO.comments.CommentDialog',
        entityName: 'Comment',
        properties: ['id', 'date', 'text', 'attachments', 'labels'],
        title     : t('Comment'),
        wrapperStyle: {
            height: '400px',
            width : '600px'
        }
    }

    /**
     * @summary The date and the comment editor.
     * @returns {Object[]}
     */
    createFormItems() {
        return [{
            module   : DateTimeField,
            name     : 'date',
            labelText: t('Date'),
            required : true,
            flex     : 'none'
        }, {
            module  : CommentEditor,
            required: true,
            flex    : 1
        }]
    }
}

export default Neo.setupClass(CommentDialog);
