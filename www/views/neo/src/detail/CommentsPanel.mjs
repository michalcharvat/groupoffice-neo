import Button     from '../button/Button.mjs';
import CommentEditor from '../comments/CommentEditor.mjs';
import UploadButton from '../component/UploadButton.mjs';
import MenuList   from '../menu/List.mjs';
import {destroyEntities} from '../data/destroyEntities.mjs';
import {LEVEL_DELETE} from '../Acl.mjs';
import relations  from '../Relations.mjs';
import client     from '../jmap/Client.mjs';
import {lookupPrincipal} from '../links/links.mjs';
import {avatarHtml, escapeHtml, formatUserDateTime, sanitizeHtml, smartDateTime} from '../Format.mjs';
import Card       from './Card.mjs';
import {enableImageZoom} from '../view/ImageWindow.mjs';
import {blobImages} from '../Markdown.mjs';
import {fmt, t} from '../Translate.mjs';
import {isMedia, viewFile} from '../util.mjs';

/** CommentLabel colour: hex without "#" (GOUI colorfield) */
const HEX = /^[0-9a-f]{3}([0-9a-f]{3})?$/i;

/** Comment.mailStatus → icon and tone class (GOUI comments style.scss comment-mail-status) */
const MAIL_STATUS = {
    received : {icon: 'email',         cls: 'go-info'},
    pending  : {icon: 'hourglass',     cls: 'go-warning'},
    sent     : {icon: 'outgoing_mail', cls: 'go-success'},
    senderror: {icon: 'error',         cls: 'go-danger'}
};

/** Strings of the comments module */
const tc = text => t(text, 'community', 'comments');

/**
 * @summary "Comments" of an entity (community/comments, GO.comments.CommentsPanel): the comments
 * oldest first, each with the author's avatar, name, date and attached files, and a field to add one
 * ("Attach file" bottom left, "Add comment" bottom right, as GOUI CommentsPanel).
 *
 * Comment text is HTML from other users: the server's XSS check (Comment::$validateXSS,
 * a heuristic that can be switched off) is not trusted, the text goes through
 * Format.sanitizeHtml(). New comments are typed in a GO.comments.CommentEditor; "@name"
 * mentions a user (HtmlEditorMentionPlugin), who gets an alert from the server.
 *
 * Labels (CommentLabel, GOUI CommentEditor / CommentList): a new comment gets the labels
 * picked in the editor, comments show theirs as coloured icons. Administrators
 * manage the labels in System settings (the comments module's card, settings button).
 *
 * A comment the user may change (their own, or any for administrators: the server's permissionLevel) has a ⋮ with
 * Edit (GO.comments.CommentDialog) and Delete (GOUI CommentList menu).
 *
 * As GOUI CommentList: a date header per day, the author's photo (a click opens their contact, lookupPrincipal()),
 * the user's own comments on the right in the main colour, a tooltip with author, editor and changed date
 * (commentTitle()) and the e-mail status icon of a comment sent or received by mail (support tickets).
 */
class CommentsPanel extends Card {
    static config = {
        className: 'GO.detail.CommentsPanel',
        cls      : ['go-comments-panel'],
        title    : t('Comments'),
        stateId  : 'comments-detail',
        watch    : ['Comment'],
        capability: 'go:community:comments'
    }

    /**
     * The shown comments by id, from the last load
     * @member {Object} comments={}
     */
    comments = {}

    /**
     * All labels by id, from the last load
     * @member {Object} labels={}
     */
    labels = {}

    /**
     * Icon of a label in its colour (vdom)
     * @param {Object} label {name, color}
     * @returns {Object}
     */
    static labelIconVdom(label) {
        const color = HEX.test(label?.color || '') ? '#' + label.color : null;

        return {tag: 'span', cls: ['go-icon', 'go-comment-label'], style: color ? {color} : null, title: label?.name || '', text: 'label'}
    }

    createTools() {
        // GOUI CommentsPanel: the settings button opens the labels (LabelDialog), administrators only
        return client.isAdmin && client.hasCapability('go:community:comments') ? [{
            module : Button,
            icon   : 'settings',
            tooltip: t('Labels'),
            handler: () => Neo.Main.setRoute({value: 'systemsettings/community-comments', windowId: this.windowId})
        }] : []
    }

    /**
     * @summary The right click on a comment shows its menu, not the browser's: per mount, so also in a popped out window.
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);
        value && Neo.main.DomEvents.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-comment'], windowId: this.windowId})
    }

    /**
     * @summary The comments list of the card and the editor of a new comment.
     */
    createBody() {
        return [{
            ntype    : 'component',
            reference: 'list',
            cls      : ['go-comments', 'go-image-zoom'],
            html     : '',
            domListeners: [{click: data => this.onListClick(data), delegate: '.go-comment-more'},
                // GOUI CommentList: a right click on a comment opens the same menu
                {contextmenu: data => this.onListClick(data), delegate: '.go-comment'},
                {keydown: data => ['Enter', ' '].includes(data.key) && this.onListClick(data), delegate: '.go-comment-more'},
                {click: data => this.onAvatarClick(data), delegate: '.go-comment-avatar'},
                {keydown: data => ['Enter', ' '].includes(data.key) && this.onAvatarClick(data), delegate: '.go-comment-avatar'},
                {click: data => this.onMediaClick(data), delegate: '.go-comment-media'},
                {keydown: data => ['Enter', ' '].includes(data.key) && this.onMediaClick(data), delegate: '.go-comment-media'}]
        }, {
            module     : CommentEditor,
            reference  : 'input',
            fieldNames : false,
            // controls are left out of print (src/print.mjs)
            cls        : ['go-print-hide'],
            placeholder: t('Add a comment...')
        }, {
            ntype : 'container',
            cls   : ['go-detail-card-buttons', 'go-print-hide'],
            layout: {ntype: 'hbox', align: 'center'},
            items : [{
                // GOUI CommentsPanel "Attach file": uploaded into the editor's attachments
                module    : UploadButton,
                reference : 'attachButton',
                // flat, as classic
                ui        : 'ghost',
                icon      : 'attach_file',
                buttonText: t('Attach file'),
                listeners : {files: ({files}) => this.getReference('input').addFiles(files)}
            }, {
                ntype    : 'component',
                reference: 'error',
                cls      : ['go-form-error'],
                flex     : 1
            }, {
                module   : Button,
                ui       : 'primary',
                icon     : 'send',
                text     : t('Add comment'),
                reference: 'addButton',
                handler  : () => this.onAdd()
            }]
        }]
    }

    /**
     * @summary Shows the comments of another item; its draft and error are emptied.
     * @param {String} entity
     * @param {String} entityId
     * @param {Object} [record]
     */
    setEntity(entity, entityId, record) {
        // a draft belongs to the item it was typed for (File 5 and Folder 5 differ)
        if (this.current?.entity !== entity || this.current?.entityId !== entityId) {
            this.getReference('input').clear();
            this.getReference('error').text = ''
        }

        super.setEntity(entity, entityId, record)
    }

    /**
     * @summary The comments of an entity with their creators (GO.Relations), and the labels.
     * @param {String} entity
     * @param {String} entityId
     * @returns {Promise<Object>} {list, labels}
     */
    async loadData(entity, entityId) {
        const {list} = await client.queryGet('Comment', {
            filter    : {entity, entityId},
            sort      : [{property: 'date', isAscending: true}],
            properties: ['id', 'text', 'date', 'createdAt', 'createdBy', 'modifiedAt', 'modifiedBy', 'labels', 'permissionLevel', 'mailStatus', 'attachments']
        });

        const [, labels] = await Promise.all([
            relations.get('Comment', list, ['creator', 'modifier']),
            client.queryGet('CommentLabel', {sort: [{property: 'name', isAscending: true}], properties: ['id', 'name', 'color']})
                .then(r => r.list)
                .catch(() => [])
        ]);

        return {list, labels}
    }

    /**
     * @summary Renders the comments, each with a ⋮ when the user may change it.
     * @param {Object} data {list, labels} of loadData()
     */
    showData({list, labels}) {
        let me = this;

        me.labels    = Object.fromEntries(labels.map(l => [String(l.id), l]));
        me.getReference('input').setLabelsShown(labels.length > 0);
        me.comments  = Object.fromEntries(list.map(c => [String(c.id), c]));

        let lastDay = null;

        me.getReference('list').html = list.map(c => {
            const name   = c.creator?.name || t('Unknown'),
                  own    = !!c.createdBy && String(c.createdBy) === String(client.user?.id),
                  day    = formatUserDateTime(c.date, null, 'date'),
                  status = MAIL_STATUS[c.mailStatus],
                  tags   = (c.labels || []).map(id => me.labels[String(id)]).filter(Boolean).map(CommentsPanel.labelIconHtml).join(''),
                  // GOUI CommentList: a header when the day changes
                  header = day !== lastDay ? `<h5 class="go-comment-day">${escapeHtml(day)}</h5>` : '';

            lastDay = day;

            return `${header}<div class="go-comment${own ? ' go-comment-own' : ''}" id="${me.id}__comment-${escapeHtml(String(c.id))}" data-comment-id="${escapeHtml(String(c.id))}">
                ${c.createdBy ? `<span class="go-comment-avatar" role="button" tabindex="0" data-principal-id="${escapeHtml(String(c.createdBy))}">${avatarHtml(name, [], {blobId: c.creator?.avatarId})}</span>` : avatarHtml(name)}
                <div class="go-comment-body" title="${escapeHtml(CommentsPanel.commentTitle(c))}">
                    <div class="go-comment-meta"><b>${escapeHtml(name)}</b> <span>${escapeHtml(smartDateTime(c.date))}</span>${tags}${CommentsPanel.mayChange(c)
                        ? `<span class="go-icon go-comment-more go-print-hide" id="${me.id}__more-${escapeHtml(String(c.id))}" data-comment-id="${escapeHtml(String(c.id))}" role="button" tabindex="0" title="${escapeHtml(t('More options'))}">more_vert</span>` : ''}${status
                        ? `<span class="go-icon go-comment-mail-status ${status.cls}" title="${escapeHtml(c.mailStatus)}">${status.icon}</span>` : ''}</div>
                    <div class="go-comment-text">${sanitizeHtml(blobImages(c.text))}</div>${CommentsPanel.attachmentsHtml(c.attachments)}
                </div>
            </div>`
        }).join('');

        // also after a popout: the addon is loaded per window
        enableImageZoom(me.getReference('list'))
    }

    /**
     * @summary The tooltip of a comment (GOUI CommentList): who wrote it when, who edited it when, and the changed date.
     * @param {Object} comment with its creator and modifier (GO.Relations)
     * @returns {String}
     */
    static commentTitle(comment) {
        const unknown = tc('Unknown user');
        let title = fmt(tc('{author} wrote at {date}'), {author: comment.creator?.name || unknown, date: formatUserDateTime(comment.createdAt)});

        if (comment.createdAt !== comment.modifiedAt && comment.modifier) {
            title += '\n' + fmt(tc('Edited by {author} at {date}'), {author: comment.modifier.name || unknown, date: formatUserDateTime(comment.modifiedAt)})
        }

        if (comment.createdAt !== comment.date) {
            title += '\n' + fmt(tc('The date was changed to {date}'), {date: formatUserDateTime(comment.date)})
        }

        return title
    }

    /**
     * @summary A click on an author's photo opens their contact (GOUI CommentList, addressbook lookUpUserContact()).
     * @param {Object} data neo DOM event
     * @protected
     */
    onAvatarClick(data) {
        const id = data.path?.find(node => node.data?.principalId !== undefined)?.data.principalId;

        id && lookupPrincipal(this, id).catch(e => console.error('lookupPrincipal', e))
    }

    /**
     * @param {Object} label {name, color}
     * @returns {String} HTML of labelIconVdom()
     */
    static labelIconHtml(label) {
        const color = HEX.test(label?.color || '') ? ` style="color: #${label.color}"` : '';

        return `<span class="go-icon go-comment-label"${color} title="${escapeHtml(label?.name || '')}">label</span>`
    }

    /**
     * @summary The files of a comment (GOUI CommentList): the name opens the file, the icon after it downloads it.
     * @param {Object[]} [attachments] {blobId, name}
     * @returns {String} HTML, '' without files
     */
    static attachmentsHtml(attachments) {
        return attachments?.length ? `<div class="go-comment-attachments">${attachments.map(a => {
            const url  = client.apiUrl + 'download.php?blob=' + encodeURIComponent(a.blobId),
                  name = escapeHtml(a.name || a.blobId);

            // audio and video play in a window of this page (onMediaClick(), GOUI viewFile()), not a tab of their own
            const open = isMedia(a.name)
                ? `<a class="go-comment-media" role="button" tabindex="0" data-blob-id="${escapeHtml(String(a.blobId))}" data-name="${name}">${name}</a>`
                : `<a href="${escapeHtml(url)}&amp;inline=1" target="_blank" rel="noopener">${name}</a>`;

            return `<div class="go-comment-attachment"><span class="go-icon">description</span>${open}`
                + `<a class="go-icon go-print-hide" href="${escapeHtml(url)}" download="${name}" title="${escapeHtml(t('Download'))}">download</a></div>`
        }).join('')}</div>` : ''
    }

    /**
     * @summary Whether the user may edit and delete a comment.
     * @param {Object} comment with its permissionLevel
     * @returns {Boolean} the user may edit and delete it (their own, or an administrator: the server's permissionLevel)
     */
    static mayChange(comment) {
        return comment.permissionLevel >= LEVEL_DELETE
    }

    /**
     * @summary A click on an audio or video attachment: plays it in a window (viewFile()).
     * @param {Object} data neo DOM event
     * @protected
     */
    onMediaClick(data) {
        const {blobId, name} = data.path?.find(node => node.data?.blobId !== undefined)?.data || {};

        blobId && viewFile(this, client.apiUrl + 'download.php?blob=' + encodeURIComponent(blobId) + '&inline=1', name)
    }

    /**
     * @summary A click on a comment's ⋮ or a right click on the comment: Edit and Delete (GOUI CommentList menu),
     * disabled when the user may not change the comment (only the right click reaches such a comment).
     * @param {Object} data neo click event
     * @protected
     */
    onListClick(data) {
        let me      = this,
            el      = data.path?.find(node => node.data?.commentId !== undefined),
            comment = el && me.comments?.[el.data.commentId];

        if (!comment) {
            return
        }

        const disabled = !CommentsPanel.mayChange(comment);

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : el.id,
            align   : {edgeAlign: 't100-b100'},
            items   : [
                {text: t('Edit'), icon: 'edit', disabled, handler: () => disabled || me.editComment(comment)},
                {text: t('Delete'), icon: 'delete', disabled, handler: () => disabled || me.deleteComment(comment)}
            ]
        })
    }

    /**
     * @summary Opens a comment in GO.comments.CommentDialog; the card reloads on its save.
     * @param {Object} comment
     * @returns {Promise<void>}
     */
    async editComment(comment) {
        let me = this;
        const {default: CommentDialog} = await import('../comments/CommentDialog.mjs');

        // also without a push (SSE down) the list shows the edited text
        me.isDestroyed || Neo.create(CommentDialog, {appName: me.appName, windowId: me.windowId, entityId: comment.id,
            listeners: {save: () => me.isDestroyed || me.reload()}})
    }

    /**
     * @summary Asks and deletes a comment (core destroyEntities()), then reloads the card.
     * @param {Object} comment
     * @returns {Promise<void>}
     */
    async deleteComment(comment) {
        let me = this;

        // no name: "Are you sure you want to delete the selected item?" (GOUI confirmDestroy())
        await destroyEntities(me, 'Comment', [{id: comment.id}]) && !me.isDestroyed && me.reload()
    }

    /**
     * @summary Empties the list, the editor and the error.
     */
    clearData() {
        let me = this;

        me.getReference('list').html = '';
        me.getReference('input').clear();
        me.getReference('error').text = ''
    }

    /**
     * @summary Shows why adding the comment failed.
     * @param {Error|String} e
     */
    showError(e) {
        this.isDestroyed || (this.getReference('error').text = e.message || String(e))
    }

    /**
     * @summary Adds the typed comment with its labels to the shown item, then reloads.
     * @returns {Promise<void>}
     */
    async onAdd() {
        let me      = this,
            input   = me.getReference('input'),
            button  = me.getReference('addButton'),
            current = me.current;

        if (!current || button.disabled) {
            return
        }

        button.disabled = true;
        me.getReference('error').text = '';

        try {
            const {text, attachments, labels} = await input.getValues();

            if (!text || me.current !== current) {
                return
            }

            await client.set('Comment', {create: {new: {
                entity  : current.entity,
                entityId: current.entityId,
                attachments,
                labels,
                text
            }}});

            // the user may have moved on to another note meanwhile
            if (me.current === current) {
                input.clearSent(attachments);
                me.reload()
            }
        } catch (e) {
            me.showError(e)
        } finally {
            me.isDestroyed || (button.disabled = false)
        }
    }
}

export default Neo.setupClass(CommentsPanel);
