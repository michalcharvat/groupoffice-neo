import JmapStore from '../data/JmapStore.mjs';
import GridPanel from '../grid/GridPanel.mjs';
import {escapeHtml, formatUserDateTime, shortDate, smartDateTime} from '../Format.mjs';
import HistoryDetailDialog from './HistoryDetailDialog.mjs';
import {changesHtml, creatorHtml} from './historyCells.mjs';
import {t} from '../Translate.mjs';

const PROPERTIES = ['id', 'description', 'action', 'createdAt', 'createdBy', 'remoteIp', 'requestId', 'changes'],
      // the entity columns of the history module
      ENTITY_PROPERTIES = ['entityId', 'entity'];

/**
 * @summary History log entries (GOUI LogEntryGrid, ExtJS go.modules.community.history.LogEntryGrid): user,
 * changes, action, date, IP and request id, newest first; more rows load on scroll, a click on the
 * changes icon opens them (GO.detail.HistoryDetailDialog).
 *
 * `forDetail` (GOUI forDetail): the history card of an entity (GO.detail.HistoryPanel), 20 rows per
 * page, no entity columns. Without it: the history module (GO.community.history.view.Main), 40 rows per
 * page, with the entity id, description and type. The host filters the JmapStore and loads it.
 *
 *     {module: LogEntryGrid, reference: 'grid', forDetail: true}
 *
 * @class GO.detail.LogEntryGrid
 * @extends GO.grid.GridPanel
 */
class LogEntryGrid extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.detail.LogEntryGrid'
         * @protected
         */
        className: 'GO.detail.LogEntryGrid',
        /**
         * The history card of an entity: fewer rows per page, no entity columns
         * @member {Boolean} forDetail=false
         */
        forDetail: false
    }

    /**
     * The columns of the grid
     * @param {Boolean} forDetail
     * @returns {Object[]}
     */
    static columns(forDetail) {
        return [...(forDetail ? [] : [{
            dataField: 'entityId',
            text     : t('ID'),
            cellAlign: 'right',
            width    : 80,
            hidden   : true,
            sortable : false
        }, {
            dataField: 'description',
            text     : t('Description'),
            flex     : 1,
            hideable : false,
            sortable : false,
            renderer : ({value}) => escapeHtml(value || '')
        }, {
            dataField: 'entity',
            text     : t('Entity'),
            width    : 120,
            sortable : false,
            renderer : ({value}) => escapeHtml(value ? t(value) : '')
        }]), {
            dataField: 'creator',
            text     : t('User'),
            // GOUI minWidth 60: the fixed columns would squeeze the flex column past its avatar
            ...(forDetail ? {flex: 1, minWidth: 60} : {width: 200}),
            sortable : false,
            renderer : ({record}) => creatorHtml(record)
        }, {
            dataField: 'changes',
            text     : t('Changes'),
            cellAlign: 'center',
            width    : 80,
            sortable : false,
            renderer : ({value}) => changesHtml(value)
        }, {
            dataField: 'action',
            text     : t('Action'),
            width    : 100,
            sortable : false,
            // GOUI: t() of the capitalised action ("update" → t("Update"))
            renderer : ({value}) => escapeHtml(value ? t(value.charAt(0).toUpperCase() + value.slice(1)) : '')
        }, {
            // GOUI datetimecolumn: right aligned, smart date, full date as title
            dataField: 'createdAt',
            text     : t('Date'),
            cellAlign: 'right',
            // GOUI DateTimeColumn default width
            width    : 190,
            renderer : ({value}) => value
                ? `<span title="${escapeHtml(formatUserDateTime(value))}">${escapeHtml(smartDateTime(value))}</span>`
                : ''
        }, {
            dataField: 'remoteIp',
            text     : 'IP',
            width    : 120,
            sortable : false,
            renderer : ({value}) => escapeHtml(value || '')
        }, {
            dataField: 'requestId',
            text     : t('Request ID'),
            width    : 200,
            sortable : false,
            renderer : ({value}) => escapeHtml(value || '')
        }]
    }

    /**
     * @summary An entry as a row of the history module's phone list (`phoneList.tile`): the user's avatar, the
     * description, action · entity · user, the date.
     * @param {Object} record
     * @returns {Object} GO.list.ListTile slots
     */
    static phoneTile(record) {
        const user = record.creator?.name || (record.createdBy ? '' : t('Unknown user'));

        return {
            leading : {name: user || '?', blobId: record.creator?.avatarId},
            title   : record.description || '',
            subtitle: [record.action ? t(record.action.charAt(0).toUpperCase() + record.action.slice(1)) : '',
                record.entity ? t(record.entity) : '', user].filter(Boolean).join(' · '),
            trailing: shortDate(record.createdAt)
        }
    }

    /**
     * The LogEntry store of the grid
     * @param {Boolean} forDetail
     * @returns {Object}
     */
    static storeConfig(forDetail) {
        const properties = forDetail ? PROPERTIES : [...PROPERTIES, ...ENTITY_PROPERTIES];

        return {
            module    : JmapStore,
            entity    : 'LogEntry',
            pageSize  : forDetail ? 20 : 40,
            scrollLoad: true,
            autoLoad  : false,
            sorters   : [{property: forDetail ? 'createdAt' : 'id', direction: 'DESC'}],
            properties,
            relations : ['creator'],
            model     : {
                // creator: Principal {name, avatarId}, GO.Relations
                fields: [...properties.map(name => ({name, type: 'String'})), {name: 'creator'}]
            }
        }
    }

    /**
     * @summary Columns, store and row height: GO.grid.GridPanel reads them from the instance config.
     * @param {Object} config
     */
    construct(config) {
        const forDetail = !!config.forDetail;

        super.construct({
            rowLines: 2, // avatar and name (GOUI LogEntryGrid: dp(46) avatar)
            columns : LogEntryGrid.columns(forDetail),
            store   : LogEntryGrid.storeConfig(forDetail),
            ...config
        })
    }

    onConstructed() {
        const result = super.onConstructed();

        this.on('cellClick', ({dataField, record}) => dataField === 'changes' && record?.changes && this.openChanges(record));
        // a phone list has no changes cell: a tap on the entry opens them
        this.on('phoneTap', ({record}) => record?.changes && this.openChanges(record));
        return result
    }

    /**
     * GOUI HistoryDetailWindow: the changed properties of one entry
     * @param {Object} record
     */
    openChanges(record) {
        let me = this;

        Neo.create(HistoryDetailDialog, {
            appName : me.appName,
            windowId: me.windowId,
            logEntry: {
                action     : record.action,
                changes    : record.changes,
                createdAt  : record.createdAt,
                description: record.description,
                id         : record.id
            }
        })
    }
}

export default Neo.setupClass(LogEntryGrid);
