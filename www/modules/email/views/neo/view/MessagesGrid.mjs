import GridPanel     from '../../../../../views/neo/src/grid/GridPanel.mjs';
import {escapeHtml, fileSize, formatUserDateTime, smartDateTime} from '../../../../../views/neo/src/Format.mjs';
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
 * @class GO.email.view.MessagesGrid
 * @extends GO.grid.GridPanel
 */
class MessagesGrid extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.email.view.MessagesGrid'
         * @protected
         */
        className: 'GO.email.view.MessagesGrid',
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
}

export default Neo.setupClass(MessagesGrid);
