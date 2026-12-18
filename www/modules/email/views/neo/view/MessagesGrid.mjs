import {LEVEL_WRITE}  from '../../../../../views/neo/src/Acl.mjs';
import GridPanel     from '../../../../../views/neo/src/grid/GridPanel.mjs';
import client        from '../../../../../views/neo/src/jmap/Client.mjs';
import ModuleRegistry from '../../../../../views/neo/src/ModuleRegistry.mjs';
import {escapeHtml, fileSize, formatUserDateTime, shortDate, smartDateTime} from '../../../../../views/neo/src/Format.mjs';
import {t as coreT}  from '../../../../../views/neo/src/Translate.mjs';
import MessageStore  from '../data/MessageStore.mjs';
import {t}           from '../util.mjs';

const dateRenderer = ({value}) => value ? `<span title="${escapeHtml(formatUserDateTime(value * 1000))}">${escapeHtml(smartDateTime(value * 1000))}</span>` : '';

const unseenCls = ({record}) => record?.seen ? null : 'go-email-unseen';

/**
 * Status icons of a message (ExtJS MessagesGrid.renderIcon())
 */
export function iconRenderer({record}) {
    const icons = [];

    record.seen || icons.push('<span class="go-email-unseen-dot"></span>');
    record.answered && icons.push(['reply', '']);
    record.forwarded && icons.push(['forward', '']);
    record.has_attachments && icons.push(['attachment', '']);
    record.x_priority && record.x_priority < 3 && icons.push(['priority_high', 'go-email-priority']);
    record.x_priority > 3 && icons.push(['low_priority', '']);
    record.flagged && icons.push(['flag', 'go-email-flag']);

    return icons.map(icon => typeof icon === 'string' ? icon : `<i class="go-icon ${icon[1]}">${icon[0]}</i>`).join('')
}

/**
 * Sender over subject (ExtJS MessagesGrid.renderMessage()); a sender address that differs
 * from the shown name is in the title. A spoofed sender (the name is another e-mail address)
 * gets the real address appended; the cell is red through its cellCls.
 */
export function messageRenderer({record}) {
    const title = record.sender ? ` title="${escapeHtml(record.sender)}"` : '',
          from  = record.spoofed ? `${record.from} <${record.sender}>` : record.from;

    return `<div class="go-email-row-from"${title}>${escapeHtml(from)}</div>`
        + `<div class="go-email-row-subject">${escapeHtml(record.subject)}</div>`
}

/** The address book contact of a sender address (lower case): {name, blobId, color}, null when there is none */
const senderContacts = new Map();

/**
 * @summary A message as a row of the phone list: the sender's contact photo (else initials), the sender (a spoofed one
 * with the real address) and the date sent, the subject behind an unread mark, else a flag or a clip
 * (GO.grid.GridPanel `phoneList.tile`). The message store has no body preview, so there is no third line.
 * @param {Object} record
 * @returns {Object} GO.list.ListTile slots
 */
export function messageTile(record, list) {
    const meta    = list?.store?.meta || {},
          // sent items and drafts show the recipient as `from`, `sender` stays the mailbox owner
          contact = meta.sent || meta.drafts ? null : senderContacts.get(String(record.sender || '').toLowerCase());

    return {
        leading     : {name: record.from, blobId: contact?.blobId, color: contact?.color},
        title       : record.spoofed ? `${record.from} <${record.sender}>` : record.from,
        subtitle    : record.subject,
        subtitleIcon: !record.seen ? 'mark_email_unread' : record.flagged ? 'flag' : (record.has_attachments ? 'attachment' : null),
        trailing    : record.udate ? shortDate(record.udate * 1000) : ''
    }
}

function labelsRenderer({record}) {
    return (record.labels || []).map(label =>
        `<span class="go-email-label" title="${escapeHtml(label.name)}">${escapeHtml(label.name)}</span>`).join('')
}

/**
 * @summary The messages of a folder, a search or the unified inbox (ExtJS GO.email.MessagesGrid): status icons,
 * sender over subject, arrival date; labels, subject, folder, date sent and size can be shown from the header menu.
 * Two lines per message like ExtJS; multi select for the MultiSelectToolbar of the host. The host loads the
 * MessageStore (email/message/store params) and reacts to the selection.
 *
 *     {module: MessagesGrid, reference: 'grid', flex: 1}
 *
 * @class GO.legacy.email.view.MessagesGrid
 * @extends GO.grid.GridPanel
 */
class MessagesGrid extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.legacy.email.view.MessagesGrid'
         * @protected
         */
        className: 'GO.legacy.email.view.MessagesGrid',
        stateId  : 'email-messageGrid',
        columns: [{
            dataField: 'icons',
            text     : '',
            width    : 64,
            sortable : false,
            hideable : false,
            renderer : iconRenderer
        }, {
            dataField: 'labels',
            text     : t('Labels'),
            width    : 100,
            sortable : false,
            hidden   : true,
            renderer : labelsRenderer
        }, {
            // ExtJS "message" column: sender (recipients in sent items) over the subject
            dataField: 'from',
            text     : t('Message'),
            flex     : 1,
            hideable : false,
            cellCls  : ({record}) => ['go-email-message-cell', ...(record?.seen ? [] : ['go-email-unseen']), ...(record?.spoofed ? ['go-danger'] : []), ...(record?.deleted ? ['go-email-deleted'] : [])],
            renderer : messageRenderer
        }, {
            dataField: 'subject',
            text     : t('Subject'),
            width    : 200,
            hidden   : true,
            cellCls  : unseenCls,
            renderer : ({record}) => escapeHtml(record.subject)
        }, {
            dataField: 'mailboxname',
            text     : t('Folder'),
            width    : 140,
            sortable : false,
            hidden   : true,
            renderer : ({record}) => escapeHtml(record.mailboxname)
        }, {
            // ExtJS "Date": the arrival time
            dataField: 'internal_udate',
            text     : coreT('Date'),
            width    : 100,
            cellAlign: 'right',
            cellCls  : unseenCls,
            renderer : dateRenderer
        }, {
            dataField: 'udate',
            text     : t('Date sent'),
            width    : 140,
            cellAlign: 'right',
            hidden   : true,
            renderer : dateRenderer
        }, {
            dataField: 'size',
            text     : coreT('Size'),
            width    : 90,
            cellAlign: 'right',
            hidden   : true,
            renderer : ({value}) => escapeHtml(fileSize(value))
        }]
    }

    /**
     * @summary GridPanel reads the store, multi select and row lines only from the instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            cls        : ['go-email-grid'],
            multiSelect: true,
            // two lines per message like ExtJS (rowHeight would be reset to one line once the theme is measured)
            rowLines   : 2,
            // ExtJS MessagesGrid view emptyText: a folder, search or unified view without messages
            emptyText  : coreT('No items to display'),
            emptyIcon  : 'mail',
            store      : {
                module : MessageStore,
                sorters: [{property: 'internal_udate', direction: 'DESC'}]
            },
            ...config
        })
    }

    onConstructed() {
        const result = super.onConstructed();

        this.store.on({load: this.loadSenderContacts, loadMore: this.loadSenderContacts, scope: this});
        return result
    }

    /**
     * @summary The phone tiles' avatars: one Contact/query + get for the senders of the loaded messages not looked up
     * yet, contacts the user may write as the classic message view (MessageController), then the tiles repaint.
     * @protected
     */
    async loadSenderContacts() {
        let me     = this,
            emails = [...new Set(me.store.items.map(r => String(r.sender || '').toLowerCase()))].filter(e => e && !senderContacts.has(e));

        // shortcut: only on a phone (a table shows no avatars); a store loaded on a wide window gets none until it loads again
        if (!me.isPhone || !emails.length || !ModuleRegistry.isAvailable('community', 'addressbook')) {
            return
        }

        // asked once: pending (null) while the request runs
        emails.forEach(e => senderContacts.set(e, null));

        try {
            const {list} = await client.queryGet('Contact', {
                filter    : {permissionLevel: LEVEL_WRITE, email: emails},
                properties: ['id', 'name', 'photoBlobId', 'color', 'emailAddresses']
            });

            // the filter matches with LIKE: take the contact of the exact address, the first with a photo
            list.forEach(c => (c.emailAddresses || []).forEach(({email}) => {
                const key = String(email || '').toLowerCase();
                emails.includes(key) && !senderContacts.get(key)?.blobId && senderContacts.set(key, {blobId: c.photoBlobId, color: c.color})
            }));
        } catch (e) {
            // asked again on the next load
            emails.forEach(e => senderContacts.get(e) === null && senderContacts.delete(e));
            return
        }

        me.isDestroyed || me.phoneListView?.refreshTiles()
    }
}

export default Neo.setupClass(MessagesGrid);
