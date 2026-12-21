import Container           from '../../node_modules/neo.mjs/src/container/Base.mjs';
import GridPanel           from '../grid/GridPanel.mjs';
import JmapStore           from '../data/JmapStore.mjs';
import {setDataAndFireLoad} from '../data/setData.mjs';
import {t}                 from '../Translate.mjs';

/**
 * Store field of the row key: String(record[keyProperty]), the row's data-record-id
 * @type {String}
 */
const ROW_KEY = 'goRowKey';

/**
 * @summary The GO.grid.GridPanel of an ActionTable: a header sort fires `headerSort` and leaves the rows to
 * the owner (the owner queries them again), instead of sorting the store.
 * @class GO.list.ActionTableGrid
 * @extends GO.grid.GridPanel
 * @private
 */
class ActionTableGrid extends GridPanel {
    static config = {
        className: 'GO.list.ActionTableGrid'
    }

    /**
     * @param {Object} opts {property (dataField), direction: 'ASC'|'DESC'|null}
     * @protected
     */
    onSortColumn(opts) {
        this.removeSortingCss(opts.property);
        this.fire('headerSort', opts)
    }
}

Neo.setupClass(ActionTableGrid);

/**
 * @summary A short list over plain records with check box columns and icon buttons per row (ExtJS
 * EditorGridPanel + RowActions, GOUI Table with a delete column), shown in a GO.grid.GridPanel sized to its
 * rows. For short lists that are edited in place: allowed groups, SMTP accounts, module permissions.
 *
 *     {
 *         module : ActionTable,
 *         columns: [
 *             {text: t('Group'), field: 'name', flex: true},
 *             {text: t('Read'),  field: 'mayRead', type: 'check'},      // fires `check`
 *             {text: '', render: record => '…'},                        // text, never HTML
 *             {text: t('Label'), vdom: record => [{tag: 'span', text: '…'}]} // cell children, or one node
 *         ],
 *         actions: [{action: 'delete', icon: 'delete', tooltip: t('Delete')}],  // fire `action`
 *         records: [{id: 1, name: 'Admins', mayRead: true}]
 *     }
 *
 * The columns map onto grid columns that share the width (forceFit): `flex: true` takes a double share, `width` a
 * share by its size, `align: 'end'` right aligns the cells
 * (numbers), `cls` goes on the cells (cellCls); `hidden: true` hides a column (the
 * header ⋮ offers it, as every column with a header but the first). `render` and `vdom` get the caller's plain record, also `rowCls(record)`
 * (row classes, e.g. group header rows; every row also has `go-actiontable-row`). An action is a
 * GridPanel.actionColumn() with `disabled(record)` and `hidden(record)`.
 *
 * A column with `sortable: true` (sorts by its `field`) or `sortable: 'property'` gets a sortable header: a
 * click sets `sort` ([{property, isAscending}], the same column again reverses it) and fires `sort`. The
 * table does not reorder the rows itself: the owner queries them again (EntityListPanel: JMAP sort).
 *
 * With `deleteKey: true` Delete or ctrl/⌘+Backspace on the selected row fires `deleteKey` (GOUI Table "delete").
 * The rows carry their key as data-record-id, so enableDragDrop() on the table finds them by
 * `.go-actiontable-row` and getRecord(recordId).
 *
 * With `jmapStore` (a GO.data.JmapStore config: entity, properties, jmapFilter, relations …) the grid's store is that
 * JmapStore: the rows come from its queries and follow server pushes; `records` then gives the loaded records. Setting
 * `records` still shows them (an owner with its own query), without push reloads.
 *
 * A phone-wide window shows GO.list.ListTile rows instead (`phoneList: false`, or a check column without `phoneList`,
 * keeps the table) (GO.grid.GridPanel#phoneList, the grid
 * sized to the tiles): `tile` gets the caller's record (without it, or with `phoneList: true`, the title and subtitle
 * are the texts of the first two columns), a tap fires `rowDoubleClick`, the actions named in `actions` (default all)
 * are trailing swipe actions (those named in `leading` on the other side) that fire `action` with the row as
 * `target`. A hidden action shows disabled.
 *
 *     phoneList: {tile: record => ({title: record.name, subtitle: record.type}), actions: ['delete']}
 *
 * Events: action {action, record, target (DOM id of the button, for menus)}, check {record, field, checked},
 * rowDoubleClick {record}, sort {sort}, deleteKey {record}, load {records} and loadError {error} (jmapStore),
 * gridChange {grid} (the grid was created, or a column change replaced it and its store)
 * @class GO.list.ActionTable
 * @extends Neo.container.Base
 */
class ActionTable extends Container {
    static config = {
        className: 'GO.list.ActionTable',
        ntype    : 'go-actiontable',
        baseCls  : ['go-actiontable', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * @member {Object[]} columns_=[]
         */
        columns_: [],
        /**
         * Icon buttons at the end of every row
         * @member {Object[]} actions_=[]
         */
        actions_: [],
        /**
         * @member {Object[]} records_=[]
         */
        records_: [],
        /**
         * @member {String} keyProperty='id'
         */
        keyProperty: 'id',
        /**
         * Shown without records
         * @member {String} emptyText_=t('No items to display')
         */
        emptyText_: t('No items to display'),
        /**
         * Checkboxes can't be changed
         * @member {Boolean} readOnly_=false
         */
        readOnly_: false,
        /**
         * (record) => extra row classes, read when the rows render
         * @member {Function|null} rowCls=null
         */
        rowCls: null,
        /**
         * The current sort, shown on the header of its sortable column: [{property, isAscending}]
         * @member {Object[]} sort_=[]
         */
        sort_: [],
        /**
         * Delete or ctrl/⌘+Backspace on the selected row fires `deleteKey`
         * @member {Boolean} deleteKey=false
         */
        deleteKey: false,
        /**
         * A GO.data.JmapStore config: the grid's store queries the rows (keyProperty and toRecords are set here)
         * @member {Object|null} jmapStore=null
         */
        jmapStore: null,
        /**
         * Tiles on a phone: {tile: record => GO.list.ListTile slots, actions: action names (default all), leading:
         * action names on the leading side, lines}, true or null: tiles of the columns (null: not with a check column,
         * an editor), false: the table
         * @member {Object|Boolean|null} phoneList=null
         */
        phoneList: null
    }

    /**
     * Row key → the caller's record
     * @member {Map<String,Object>} recordMap
     */
    recordMap = new Map()

    /**
     * @summary The grid as the item (added in onConstructed() it would miss its parent inside a parent that
     * still creates its items).
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);
        this.items = [this.gridConfig()]
    }

    /**
     * @summary The rows and the sort arrow of the configs.
     */
    onConstructed() {
        super.onConstructed();
        this.bindStore();
        this.loadRows();
        this.fire('gridChange', {grid: this.grid})
    }

    /**
     * @summary The grid of the rows.
     * @returns {GO.grid.GridPanel|null}
     */
    get grid() {
        return this.getReference?.('grid') || null
    }

    /**
     * @summary A new grid for the columns and actions (a column change replaces the grid: its store fields change).
     * @protected
     */
    createGrid() {
        const me    = this,
              old   = me.jmapStore && me.grid?.store,
              // queried or querying (not records set by hand): the new store runs the same query
              query = old && (old.isLoaded || old.isLoading) ? {jmapFilter: old.jmapFilter, jmapSort: old.jmapSort} : null;

        me.removeAll(true, true);
        me.add(me.gridConfig());
        me.bindStore();
        me.loadRows();

        if (query) {
            Object.assign(me.grid.store, query);
            me.grid.store.load().catch(() => {})
        }

        me.fire('gridChange', {grid: me.grid})
    }

    /**
     * @summary jmapStore: relays the load and load errors of the grid's store and sizes the grid to its rows.
     * @protected
     */
    bindStore() {
        const me = this;

        me.jmapStore && me.grid.store.on({
            load     : me.onStoreLoad,
            loadMore : me.onStoreLoad,
            loadError: ({error}) => me.fire('loadError', {error}),
            scope    : me
        })
    }

    /**
     * @summary jmapStore: `records` are the loaded records, the grid is sized to them and `load` fires.
     * @protected
     */
    onStoreLoad() {
        const me   = this,
              grid = me.grid;

        // only the shown rows: records of rows a reload dropped go
        me.recordMap = new Map(grid.store.items.map(record => [record[ROW_KEY], me.recordMap.get(record[ROW_KEY])]).filter(([, rec]) => rec));

        const records = [...me.recordMap.values()];

        // silent: afterSetRecords() would put them into the store again
        me._records = records;
        // render() and vdom() read the caller's records: equal store rows render them again too
        grid.refreshRows();
        grid.fitToRows(Math.max(records.length, 1));
        // the grid's load resets the headers' sort state: the next header click must start from the shown arrow
        me.showSort();
        // a query's rows, not those loadRows() puts in
        me.settingRows || me.fire('load', {records});
        me.settingRows || me.loadNextPage()
    }

    /**
     * @summary jmapStore: the next page right away while the store has more, as the grid sized to its rows never
     * scrolls to its end (GO 26 ScrollLoader on an autoHeight grid). Once per position of a load: a page that brought
     * nothing (the query and its total disagree) ends the chain.
     * @protected
     */
    loadNextPage() {
        const me    = this,
              store = me.grid.store,
              at    = me.jmapStore && store.hasMore() && !store.isLoading && `${store.loadGeneration}:${store.loadedCount()}`;

        if (at && at !== me.pagedAt) {
            me.pagedAt = at;
            store.loadMore().catch(() => {})
        }
    }

    /**
     * @summary The config of the grid for the columns and actions.
     * @returns {Object}
     * @protected
     */
    gridConfig() {
        const me      = this,
              columns = ActionTable.gridColumns(me.columns, me.actions, {
                  plain : record => me.plainRecord(record),
                  action: (action, record, target) => me.fire('action', {action, record, target})
              });

        return {
            module       : ActionTableGrid,
            reference    : 'grid',
            flex         : 'none',
            emptyText    : me.emptyText,
            emptyIcon    : null,
            emptyRow     : true,
            // the rows carry the row key as data-record-id (drag and drop)
            useInternalId: false,
            // the text columns share the width like the cells of a table
            forceFit     : true,
            mayEditCell  : () => !me.readOnly,
            rowCls       : record => ['go-actiontable-row', ...[me.rowCls?.(me.plainRecord(record)) || []].flat()],
            store        : {
                ...me.jmapStore ? {module: JmapStore, ...me.jmapStore, toRecords: list => me.toRows(list, false)} : {data: []},
                keyProperty: ROW_KEY,
                model      : {keyProperty: ROW_KEY, fields: [{name: ROW_KEY, type: 'String'}, ...ActionTable.fieldNames(me.columns).map(name => ({name}))]}
            },
            columns,
            phoneList    : me.phoneConfig(),
            listeners    : {
                afterEdit     : me.onAfterEdit,
                deleteKey     : me.onDeleteKey,
                headerSort    : me.onHeaderSort,
                rowDoubleClick: me.onRowDoubleClick,
                scope         : me
            }
        }
    }

    /**
     * @summary The grid's phoneList of `phoneList`: tiles of the caller's records, the actions as swipe actions.
     * @returns {Object|Boolean} false without `phoneList`: the table stays
     * @protected
     */
    phoneConfig() {
        const me     = this,
              // default: tiles, unless check boxes make the table an editor
              auto   = me.phoneList == null && !me.columns.some(column => column.type === 'check'),
              config = me.phoneList === true || auto ? {} : me.phoneList;

        if (!config) {
            return false
        }

        const {tile = record => me.columnsTile(record), actions, leading = [], lines} = config,
              swipe = item => ({
                text    : item.tooltip || item.action,
                icon    : item.icon,
                color   : item.action === 'delete' ? 'var(--c-danger)' : 'var(--c-primary)',
                disabled: record => {
                    const rec = me.plainRecord(record);
                    return !rec || !!item.hidden?.(rec) || !!item.disabled?.(rec)
                },
                handler : ({record}) => {
                    const rec = me.plainRecord(record);
                    rec && me.fire('action', {action: item.action, record: rec, target: me.grid?.getPhoneList()?.getTileId(record)})
                }
              }),
              shown = me.actions.filter(item => !actions || actions.includes(item.action) || leading.includes(item.action));

        return {
            lines,
            tile    : record => tile(me.plainRecord(record) || {}),
            // a side holds about four buttons on a 320px phone: `leading` moves some to the other side
            leading : shown.filter(item => leading.includes(item.action)).map(swipe),
            trailing: shown.filter(item => !leading.includes(item.action)).map(swipe)
        }
    }

    /**
     * @summary A tile of the columns: the texts of the first two text columns (not hidden, no check box, no vdom).
     * @param {Object} record the caller's record
     * @returns {Object} GO.list.ListTile slots {title, subtitle}
     * @protected
     */
    columnsTile(record) {
        const [title = '', subtitle = ''] = this.columns
            .filter(column => !column.hidden && column.type !== 'check' && !column.vdom && (column.field || column.render))
            .map(column => String((column.render ? column.render(record) : record[column.field]) ?? ''))
            .filter(Boolean);

        return {title, subtitle}
    }

    /**
     * @summary Grid columns of ActionTable columns and actions.
     * @param {Object[]} columns ActionTable columns
     * @param {Object[]} actions ActionTable actions
     * @param {Object} hooks {plain: gridRecord => caller's record, action: (action, record, target) => void}
     * @returns {Object[]} GO.grid.GridPanel columns
     */
    static gridColumns(columns, actions, {plain, action}) {
        const used   = new Set(),
              first  = columns.find(column => !column.hidden),
              // a check column reads and writes its field: another column on that field gets a name of its own
              checks = new Set(columns.filter(column => column.type === 'check').map(column => column.field));

        return [
            ...columns.map((column, index) => {
                // unique per grid: a column without field, or a second one on a field, gets a name of its own
                const own       = column.type === 'check' || !checks.has(column.field),
                      dataField = column.field && own && !used.has(column.field) ? column.field : `goColumn${index}`,
                      sortProp  = ActionTable.sortProperty(column),
                      config    = {
                          dataField,
                          text     : column.text || '',
                          // the header ⋮ offers the others, `hidden` ones too (GO 26 column chooser)
                          hidden   : !!column.hidden,
                          hideable : column !== first && !!column.text,
                          sortable : !!sortProp,
                          goSortProperty: sortProp,
                          // forceFit: the text columns share the width by these weights, a flex column twice
                          ...column.flex ? {flex: 1, width: column.width || 2 * GridPanel.FLEX_MIN_WIDTH} : null,
                          ...column.width && !column.flex ? {width: column.width} : null,
                          ...column.align === 'end' ? {cellAlign: 'right'} : null,
                          ...column.cls ? {cellCls: column.cls} : null
                      };

                used.add(dataField);

                if (column.type === 'check') {
                    return {...config, type: 'check'}
                }

                return {...config, renderer: ({record}) => ActionTable.cellContent(column, plain(record))}
            }),
            ...actions.map(item => GridPanel.actionColumn({
                icon     : item.icon,
                title    : item.tooltip || item.action,
                dataField: `goAction-${item.action}`,
                hidden   : record => !!item.hidden?.(plain(record)),
                disabled : record => !!item.disabled?.(plain(record)),
                handler  : (record, grid, target) => {
                    const rec = plain(record);
                    rec && action(item.action, rec, target)
                }
            }))
        ]
    }

    /**
     * @summary A cell's content: vdom(record) children (one node or an array), or the text of render(record) or the
     * field (never HTML).
     * @param {Object} column ActionTable column
     * @param {Object|null} record the caller's record
     * @returns {Object|Object[]|String}
     */
    static cellContent(column, record) {
        if (!record) {
            return ''
        }

        if (column.vdom) {
            const vdom = column.vdom(record);

            // neo merges a single node with a text into the cell and drops its tag: an <i> icon would show its name
            return Neo.typeOf(vdom) === 'Object' ? [vdom] : vdom
        }

        const value = column.render ? column.render(record) : record[column.field];

        return value == null || value === '' ? '' : {text: String(value)}
    }

    /**
     * @summary The fields the grid's store holds: the field of every column (check columns toggle them).
     * @param {Object[]} columns
     * @returns {String[]}
     */
    static fieldNames(columns) {
        return [...new Set(columns.map(column => column.field).filter(field => field && field !== ROW_KEY))]
    }

    /**
     * @summary The sort property of a column: its field for `sortable: true`, the given name, null when not sortable.
     * @param {Object} column
     * @returns {String|null}
     */
    static sortProperty(column) {
        return column.sortable === true ? column.field : column.sortable || null
    }

    /**
     * @summary The sort after a click on a column header: ascending, the current column reversed.
     * @param {Object[]} sort current sort
     * @param {String} property
     * @returns {Object[]}
     */
    static nextSort(sort, property) {
        const current = sort?.[0];

        // JMAP: an omitted isAscending is ascending
        return [{property, isAscending: current?.property === property ? current.isAscending === false : true}]
    }

    afterSetColumns(value, oldValue) {
        oldValue !== undefined && this.grid && this.createGrid()
    }

    afterSetActions(value, oldValue) {
        oldValue !== undefined && this.grid && this.createGrid()
    }

    afterSetRecords() {
        this.loadRows()
    }

    afterSetEmptyText(value) {
        this.grid && (this.grid.emptyText = value)
    }

    /**
     * @summary Check boxes and action buttons render again.
     */
    afterSetReadOnly() {
        this.grid?.refreshRows()
    }

    /**
     * @summary Shows the new sort on the headers.
     */
    afterSetSort() {
        this.showSort()
    }

    /**
     * @summary The caller's record of a row key.
     * @param {String|Number} key
     * @returns {Object|null}
     */
    getRecord(key) {
        return key == null ? null : this.recordMap.get(String(key)) || null
    }

    /**
     * @summary The caller's record of a grid record.
     * @param {Object} record grid record
     * @returns {Object|null}
     */
    plainRecord(record) {
        return record ? this.getRecord(record[ROW_KEY]) : null
    }

    /**
     * @summary Puts the records into the grid and sizes it to them (one row for the empty text).
     * @protected
     */
    loadRows() {
        const me   = this,
              grid = me.grid,
              rows = me.toRows(me.records || []);

        if (!grid) {
            return
        }

        // new grid records: rows equal to the last data would keep the old ones, with check boxes toggled since
        // from clear() on: the load events of rows set by hand ask for no page (onStoreLoad())
        me.settingRows = true;

        try {
            grid.store.clear();
            setDataAndFireLoad(grid.store, rows)
        } finally {
            me.settingRows = false
        }

        // set by hand, not queried: a push must not replace them with the store's query (neo's afterSetData() set isLoaded)
        me.jmapStore && (grid.store.isLoaded = false);
        // render() and vdom() read the caller's records: equal store rows render them again too
        grid.refreshRows();
        grid.fitToRows(Math.max(rows.length, 1));
        // the store load resets the headers' sort state: the next header click must start from the shown arrow
        me.showSort()
    }

    /**
     * @summary The grid rows of records: their row key and column fields; getRecord() finds them by the key.
     * @param {Object[]} records the caller's records
     * @param {Boolean} [reset=true] forget the earlier records (false: a queried page, keyed by its id)
     * @returns {Object[]}
     * @protected
     */
    toRows(records, reset=true) {
        const me     = this,
              fields = ActionTable.fieldNames(me.columns);

        reset && (me.recordMap = new Map());

        return records.map((record, index) => {
            let key = String(record[me.keyProperty] ?? `goRow${index}`);

            // every record gets a row: a key taken already (7 and '7', none) gets a unique one, getRecord(key) finds the first
            while (reset && me.recordMap.has(key)) {
                key += `#${index}`
            }

            me.recordMap.set(key, record);
            return {[ROW_KEY]: key, ...Object.fromEntries(fields.map(field => [field, record[field] ?? null]))}
        })
    }

    /**
     * @summary The header arrow of the current sort.
     * @protected
     */
    showSort() {
        const me      = this,
              grid    = me.grid,
              current = me.sort?.[0],
              column  = current && grid?.allColumns.find(c => c.goSortProperty === current.property);

        grid?.syncSortCss(column ? [{property: column.dataField, direction: current.isAscending === false ? 'DESC' : 'ASC'}] : [])
    }

    /**
     * @summary A check box was toggled: the caller's record gets the value, `check` fires.
     * @param {Object} data afterEdit {record, dataField, value}
     * @protected
     */
    onAfterEdit({record, dataField, value}) {
        const rec = this.plainRecord(record);

        if (rec) {
            rec[dataField] = !!value;
            this.fire('check', {record: rec, field: dataField, checked: rec[dataField]})
        }
    }

    /**
     * @summary A sortable header was clicked: the next sort, fired as `sort`.
     * @param {Object} opts {property (dataField), direction ('ASC', 'DESC', or none: toggle)}
     * @protected
     */
    onHeaderSort({property, direction}) {
        const me     = this,
              column = me.grid?.allColumns.find(c => c.dataField === property);

        if (column?.goSortProperty) {
            // the header ⋮ Sort ascending / descending names its direction
            me.sort = direction
                ? [{property: column.goSortProperty, isAscending: direction !== 'DESC'}]
                : ActionTable.nextSort(me.sort, column.goSortProperty);
            me.fire('sort', {sort: me.sort})
        }
    }

    /**
     * @summary Delete / ctrl+Backspace on the selected row fires `deleteKey` (`deleteKey: true`).
     * @param {Object} data {records}
     * @protected
     */
    onDeleteKey({records}) {
        const record = this.deleteKey && this.plainRecord(records?.[0]);

        record && this.fire('deleteKey', {record})
    }

    /**
     * @param {Object} data {record}
     * @protected
     */
    onRowDoubleClick({record}) {
        const rec = this.plainRecord(record);

        rec && this.fire('rowDoubleClick', {record: rec})
    }
}

export default Neo.setupClass(ActionTable);
