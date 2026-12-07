import Panel from '../detail/Panel.mjs';
import CommentsPanel from '../detail/CommentsPanel.mjs';
import {nameHeaderHtml} from '../detail/cells.mjs';
import {avatarHtml, formatUserDateTime, sanitizeHtml} from '../Format.mjs';
import {blobImages} from '../Markdown.mjs';
import client from '../jmap/Client.mjs';
import {enableImageZoom} from '../view/ImageWindow.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary A comment opened from a link or a search result (community/comments, GOUI CommentDetail, classic
 * CommentLinkDetail): its author and date, labels and text, and its links. The comments module registers it as the
 * Comment `detailViews` entry, so GO.links.LinkDetailWindow shows it (a comment has no module tab to route to).
 *
 * Edit opens GO.comments.CommentDialog itself (the window has no module to hand it to); ⋮ Print and Delete are the
 * GO.detail.Panel ones. The text is HTML from other users and goes through Format.sanitizeHtml(), as in the comments card.
 * @class GO.comments.CommentDetail
 * @extends GO.detail.Panel
 */
class CommentDetail extends Panel {
    static config = {
        /**
         * @member {String} className='GO.comments.CommentDetail'
         * @protected
         */
        className : 'GO.comments.CommentDetail',
        entityName: 'Comment',
        properties: ['id', 'text', 'date', 'createdBy', 'labels', 'permissionLevel'],
        relations : ['creator'],
        watch     : ['Comment'],
        cards     : ['links']
    }

    /**
     * All labels by id, read on the first record
     * @member {Object|null} labels=null
     */
    labels = null

    /**
     * @summary The comment card.
     * @returns {Object[]}
     */
    createBody() {
        return [{ntype: 'component', reference: 'body', html: ''}]
    }

    /**
     * @summary Renders the author, date, labels and text.
     * @param {Object|null} comment
     * @returns {Promise<void>}
     */
    async renderRecord(comment) {
        let me   = this,
            body = me.getReference('body');

        if (!comment) {
            body.html = '';
            return
        }

        if (!me.labels) {
            const list = await client.queryGet('CommentLabel', {properties: ['id', 'name', 'color']}).then(r => r.list).catch(() => []);

            if (me.isDestroyed) {
                return
            }

            me.labels = Object.fromEntries(list.map(l => [String(l.id), l]))
        }

        const name = comment.creator?.name || t('Unknown'),
              tags = (comment.labels || []).map(id => me.labels[String(id)]).filter(Boolean).map(CommentsPanel.labelIconHtml).join('');

        body.html = `
            <div class="go-card go-pad">
                ${nameHeaderHtml({avatar: avatarHtml(name), title: name, subtitle: formatUserDateTime(comment.date), aside: tags})}
                <div class="go-image-zoom">${sanitizeHtml(blobImages(comment.text || ''))}</div>
            </div>`;

        // also after a popout: the addon is loaded per window
        enableImageZoom(body)
    }

    /**
     * @summary Title of a print and the delete question.
     * @returns {String}
     */
    getTitle() {
        return t('Comment')
    }

    /**
     * @summary Opens the comment in GO.comments.CommentDialog; the detail reloads on its save (Comment is watched).
     * @returns {Promise<void>}
     */
    async onEdit() {
        let me = this;

        if (!me.record) {
            return
        }

        const {default: CommentDialog} = await import('./CommentDialog.mjs');

        me.isDestroyed || Neo.create(CommentDialog, {appName: me.appName, windowId: me.windowId, entityId: me.record.id})
    }
}

export default Neo.setupClass(CommentDetail);
