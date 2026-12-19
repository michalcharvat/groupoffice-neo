import Store       from '../../../../../../../views/neo/node_modules/neo.mjs/src/data/Store.mjs';
import PhoneList   from '../../../../../../../views/neo/src/list/PhoneList.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import {format}    from '../util/date.mjs';
import {timeLabel} from '../util/schedule.mjs';
import CalendarView from './CalendarView.mjs';
import ScheduleTile from './ScheduleTile.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Calendar items grouped by day as a phone list (GO.list.PhoneList of GO.community.calendar.ScheduleTile rows):
 * the rows of util/schedule.mjs scheduleRows() (month headers, a row per item of a day, today's empty row). Used by
 * the schedule view (GO.community.calendar.ListView) and the month agenda.
 *
 * A tap on an item fires `selectItem` {item}; a rightward swipe edits it, a leftward one deletes it (as the item's
 * context menu); a pull at the top calls reload(). Headers and the empty row take no tap or swipe. With a mouse and
 * keyboard as in the other views: the right button opens the item's menu, a double click opens it, Delete deletes
 * the selected one.
 *
 *     list.setRows(scheduleRows(groupByDay(items, start, end), {start, end, today: userNow()}))
 * @class GO.community.calendar.DayList
 * @extends GO.list.PhoneList
 */
class DayList extends PhoneList {
    static config = {
        /**
         * @member {String} className='GO.community.calendar.DayList'
         * @protected
         */
        className: 'GO.community.calendar.DayList',
        /**
         * @member {String[]} baseCls
         * @protected
         */
        baseCls: ['go-phone-list', 'neo-list', 'neo-buffered-list', 'go-cal-day-list'],
        /**
         * Its own store: destroyed with the list
         * @member {Boolean} autoDestroyStore=true
         */
        autoDestroyStore: true,
        /**
         * @member {Object} itemConfig={module: ScheduleTile}
         */
        itemConfig: {module: ScheduleTile}
    }

    /**
     * The shown rows by id
     * @member {Map<String, Object>} rows
     */
    rows = new Map()
    /**
     * The item tapped last (Delete)
     * @member {CalendarItem|null} selectedItem
     */
    selectedItem = null

    /**
     * @param {Object} config
     */
    construct(config) {
        const me   = this,
              item = record => me.rowOf(record)?.item;

        super.construct({
            store   : {module: Store, keyProperty: 'id', model: {fields: [{name: 'id', type: 'String'}]}, data: []},
            tile    : record => me.tileOf(record),
            leading : [{
                text    : t('Edit'),
                icon    : 'edit',
                color   : 'var(--c-primary)',
                disabled: record => !item(record)?.key || item(record).readOnly || !item(record).mayChange,
                handler : ({record}) => item(record)?.open()
            }],
            trailing: [{
                text    : t('Delete'),
                icon    : 'delete',
                color   : 'var(--c-danger)',
                disabled: record => !item(record)?.key || item(record).readOnly || item(record).isBusyOnly || !item(record).mayMove,
                // asks as the context menu does (recurring: this or all)
                handler : ({record}) => {item(record)?.remove()}
            }],
            ...config
        });

        me.addDomListeners([
            {contextmenu: me.onRowContextMenu, scope: me},
            {dblclick   : me.onRowDblClick,    scope: me},
            {keydown    : me.onRowKeyDown,     scope: me}
        ])
    }

    /**
     * @summary The browser's menu would cover the item's.
     */
    onConstructed() {
        super.onConstructed();
        Neo.main.DomEvents.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-cal-day-list'], windowId: this.windowId})
    }

    /**
     * @summary The item of the row a DOM event happened in.
     * @param {Object} data DOM event
     * @returns {CalendarItem|null}
     */
    itemFromEvent(data) {
        const path  = data.path || [],
              index = this.getInteractiveItemIndex(path),
              node  = index === undefined ? null : path[index];

        return node ? this.rowOf(this.store.get(node.data?.recordId ?? this.getItemRecordId(node.id)))?.item || null : null
    }

    /**
     * @summary The item's menu, as in the other views (CalendarView.showItemMenu()).
     * @param {Object} data
     * @protected
     */
    onRowContextMenu(data) {
        const item = this.itemFromEvent(data);

        if (!item || !item.key || item.readOnly || item.isBusyOnly || item.isNew()) {
            return
        }

        this.selectedItem = item;
        CalendarView.prototype.showItemMenu.call(this, item, {x: data.clientX, y: data.clientY, width: 1, height: 1})
    }

    /**
     * @summary For CalendarView.showItemMenu().
     * @param {Object[]} items
     * @param {Object} target
     * @protected
     */
    showMenu(items, target) {
        CalendarView.prototype.showMenu.call(this, items, target)
    }

    /**
     * @summary A double click opens the item (the editor, or the detail without write access).
     * @param {Object} data
     * @protected
     */
    onRowDblClick(data) {
        const item = this.itemFromEvent(data);

        item?.key && !item.isNew() && !item.isBusyOnly && item.open()
    }

    /**
     * @summary Delete deletes the selected item, as in the other views.
     * @param {Object} data
     * @protected
     */
    onRowKeyDown(data) {
        const item = this.selectedItem;

        data.key === 'Delete' && item?.key && !item.readOnly && !item.isBusyOnly && item.remove()
    }

    /**
     * @summary The row of a record.
     * @param {Object} record
     * @returns {Object|undefined} {id, kind, day, item, first}
     */
    rowOf(record) {
        return this.rows.get(record?.id)
    }

    /**
     * @summary Shows rows (scheduleRows()); the ones that stay keep their place.
     * @param {Object[]} rows
     */
    setRows(rows) {
        const me = this;

        // a reload makes new items: the selected one is its new item with the same key (on the same day for an item
        // over several days), else no longer shown
        const key      = me.selectedItem?.key,
              // the marked row: the rows of an item over several days share it
              marked   = me.selectionModel?.items?.[0],
              row      = marked == null ? null : me.rows.get(me.getItemRecordId(marked)),
              day      = key && (row?.item === me.selectedItem ? row : [...me.rows.values()].find(r => r.item === me.selectedItem))?.day,
              same     = key ? rows.filter(row => row.item?.key === key) : [],
              selected = same.find(row => +row.day === +day) || same[0];

        me.rows = new Map(rows.map(row => [row.id, row]));

        me.selectedItem = selected?.item || null;
        me.store.data = rows.map(row => ({id: row.id}));
        // a row id is day and position: the highlight follows the item, another one may have taken its row (Delete)
        me.selectionModel?.deselectAll?.(true);
        selected && me.selectionModel?.select(me.getItemId(selected.id));
        // a row id that stays may show another item now
        me.refreshTiles()
    }

    /**
     * @summary The ListTile slots of a row: an item's title, time and location; a month's name; "No events".
     * @param {Object} record
     * @returns {Object}
     */
    tileOf(record) {
        const row = this.rowOf(record);

        if (!row) {
            return {}
        }

        if (row.kind === 'month') {
            return {title: format(row.day, 'F') + ' ' + row.day.getFullYear()}
        }

        if (row.kind === 'empty') {
            return {title: t('No events')}
        }

        const item     = row.item,
              e        = item.data || {},
              location = item.patched?.location || '';

        return {
            title       : item.title || `(${t(item.isBusyOnly ? 'Busy' : e.privacy && e.privacy !== 'public' ? 'Private' : 'Nameless')})`,
            trailing    : timeLabel(item, row.day),
            subtitle    : /^https?:\/\//.test(location) ? 'Web' : location,
            subtitleIcon: location ? 'location_on' : null
        }
    }

    /**
     * @summary Headers and the empty row take no tap or swipe.
     * @param {Object|null} record
     * @returns {Boolean}
     */
    isRecordDisabled(record) {
        return !!record && this.rowOf(record)?.kind !== 'event'
    }

    /**
     * @summary A tapped item: `selectItem` {item}.
     * @param {Object} data itemClick {record}
     * @protected
     */
    onTileClick({record}) {
        const item = this.rowOf(record)?.item;

        if (item && !this.isRecordDisabled(record)) {
            this.selectedItem = item;
            this.fire('selectItem', {item})
        }
    }

    /**
     * @summary The pull holds until reload() settles.
     * @param {Object} data
     * @param {Function} data.waitUntil
     * @protected
     */
    onRefresh({waitUntil}) {
        waitUntil(this.reload())
    }

    /**
     * @summary Loads the rows again (pull to refresh); a subclass with a source overrides it.
     * @returns {Promise}
     */
    reload() {
        return Promise.resolve()
    }
}

export default Neo.setupClass(DayList);
