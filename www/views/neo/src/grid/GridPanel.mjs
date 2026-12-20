import GridContainer from '../../node_modules/neo.mjs/src/grid/Container.mjs';
import Button        from '../button/Button.mjs';
import View          from './View.mjs';
import GridTrait     from './GridTrait.mjs';
import HeaderButton  from './HeaderButton.mjs';
import MenuList      from '../menu/List.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import RowSelectionModel from './RowSelectionModel.mjs';
import TableTitle    from '../component/TableTitle.mjs';
import {dpSize, getState, setState} from '../State.mjs';
import {dpPixels, onThemeChange} from '../Preferences.mjs';
import client        from '../jmap/Client.mjs';
import {t}           from '../Translate.mjs';
import {escapeHtml, formatNumber, hexColor} from '../Format.mjs';
import {notify, notifyError} from '../Notify.mjs';
import {LEVEL_DELETE, LEVEL_WRITE} from '../Acl.mjs';
import {destroyEntities} from '../data/destroyEntities.mjs';
import {selectRow}   from './selectRow.mjs';
import CheckColumn   from './CheckColumn.mjs';
import PhoneList     from '../list/PhoneList.mjs';
import {columnTile}  from '../list/columnTile.mjs';
import {watchPhone}  from '../util/device.mjs';
import Column        from './Column.mjs';
import TreeColumn    from './TreeColumn.mjs';
import DateColumn, {NumberColumn, ValutaColumn} from './DateColumn.mjs';
import {createColumns as createCustomFieldColumns, loadNames as loadCustomFieldNames} from '../customfields/gridColumns.mjs';
import {rowStyle as customFieldRowStyle} from '../customfields/types.mjs';
import {copyOnClick} from '../clipboard.mjs';

/**
 * @summary neo's grid with the GOUI table look, column chooser and state, custom field columns,
 * group headers, empty state and opt-in entity actions (edit / delete / row menu).
 *
 * Named after ExtJS go.grid.GridPanel; it is neo's buffered grid container, so columns, store and selection follow neo, not Ext.grid.
 *
 * GO grid: neo's grid with the GOUI table metrics (goui/style/_table.scss) —
 * td padding dp(8) around a dp(24) line = dp(40) rows, no vertical cell lines, dp(16) padding
 * at the outer columns.
 *
 * Row height: neo's buffered grid needs it in px, so it follows the density of the theme
 * (html font-size = dp(10)): one-line rows dp(40) = 35px Paper / 29px Compact, two-line rows
 * (`rowLines: 2`: avatar, name + second line) dp(56) = 48px / 40px. A grid starts with the
 * density of client.user.theme, then measures its window (the mobile density) and measures again
 * after Preferences.applyTheme() (Look & feel, live preview).
 *
 * Column chooser (GO 6.8 header menu "Columns", GOUI Table.getVisibleColumnMenu()):
 *
 *     columns: [
 *         {dataField: 'name', text: t('Name'), hideable: false},
 *         {dataField: 'createdAt', text: t('Created at'), hidden: true},     // offered in the menu
 *         {dataField: 'createdBy', stateKey: 'creator/name', hidden: true}, // state key = GOUI column id
 *         {dataField: 'photoBlobId', text: '', menuText: t('Icon')}         // no header text: the menu's (ExtJS orgHeader)
 *     ]
 *
 * The ⋮ in the last column header (GO.grid.HeaderButton) lists the hideable columns; a right
 * click on any header adds sorting (GO 6.8 header menu). showColumnMenu(targetId) from a button. neo's grid cannot hide a column, so the grid keeps the full list and
 * renders the visible ones. With a `stateId`, hidden columns and widths are stored like
 * GOUI's Table state: "state-<stateId>" → {columns: {<stateKey>: {hidden, width (dp)}}}.
 * The header menu also freezes the columns up to one (GOUI Table freezeColumns): they stick at the start
 * (neo `locked: 'start'`) while the rows scroll sideways; `frozenColumn` sets it from code and is kept in the state.
 *
 * Custom fields (ExtJS GridTrait.initCustomFields(), GOUI CustomFields.getTableColumns()):
 * `customFieldsEntity: 'Contact'` adds a column per custom field of the entity after the
 * configured ones, hidden when the field is "Hidden in grid", sortable on the server. The store
 * needs the `customFields` property (added to `properties` when they are listed) and a model
 * field `customFields`.
 *
 * Keyboard (ExtJS GridTrait, GOUI Table "delete"): with selected rows, Delete or ctrl/⌘+Backspace
 * fires `deleteKey` and Enter fires `enterKey`, both {records}; the module decides what they do.
 *
 * Group headers (GOUI Table groupBy / groupByRenderer, ExtJS GroupingView):
 *
 *     groupBy      : 'tasklistId',
 *     groupRenderer: ({value, record, records}) => escapeHtml(listName(value)),   // HTML
 *     store        : {sorters: [{property: 'tasklistId', direction: 'ASC'}, …]}
 *
 * A header shows above the first row of each run of the same value, while the store's first
 * sorter is the groupBy field. Sorting by a column keeps that sorter first and changes the
 * second one (GOUI Table.sort edits the last sorter). neo's grid has no group rows: the first
 * row of a group is one header taller (content-sized rows) and carries the header band.
 * `records` are the loaded records of the group (a header that sums up a call's steps, sf/asterisk);
 * with a groupRenderer the headers render again after every load and record change.
 *
 * Collapsing (ExtJS GroupingView): `collapsibleGroups: true` lets a click on a header, or Enter /
 * Space on it, toggle the group; `startCollapsed: true` shows a group collapsed when it first
 * loads, `expandGroup(value)` / `toggleGroup(value, collapse)` open or close one from code (e.g.
 * the newest group after a load). A collapsed group keeps its header and subtotal; groups keep
 * their state over a reload, a new group field, state or store starts over. The rows of a collapsed
 * group stay in the store at 0px and take no row of neo's render pool (placeRows()); shortcut:
 * wrapText measuring can give one a height again, a local store filter would avoid it.
 *
 * `autoHeight: true` sizes a grid, grouped or not, to what it shows (headers, open rows, summary lines,
 * rows neo measured for a `wrapText` column) after every load and toggle, up to `maxAutoHeight` px (or a
 * CSS max-height), then it scrolls (a grid in a detail card, a start page portlet); with `emptyRow` an
 * empty grid keeps one row for its emptyText:
 *
 *     {module: GridPanel, groupBy: 'year', collapsibleGroups: true, autoHeight: true, maxAutoHeight: 600}
 *     {module: GridPanel, autoHeight: true, emptyRow: true, columns: [{dataField: 'text', wrapText: true}]}
 *
 * Summary lines (ExtJS GroupSummary / GridSummary): `groupSummary: true` adds a subtotal line below
 * the last row of each group (while grouped), `gridSummary: true` a total line below the last row.
 * A column takes part with `summaryType` ('sum', 'count', 'min', 'max', 'average' of
 * GridPanel.summaryTypes, or a function (value, record, dataField, data) => value that folds the
 * records in turn) and/or `summaryRenderer` ({value, data, records, type: 'group'|'grid', column}) => HTML:
 *
 *     gridSummary: true,
 *     columns: [
 *         {dataField: 'name', summaryRenderer: () => escapeHtml(t('Total'))},
 *         {dataField: 'amount', cellAlign: 'right', summaryType: 'sum', summaryRenderer: ({value}) => formatNumber(value)}
 *     ]
 *
 * The values cover the loaded records (a scrollLoad store: the pages loaded so far) and follow
 * loads and record changes. Like the group header, a line is a band of the row it follows, so the
 * total scrolls with the rows (shortcut: not pinned below the rows like ExtJS GridSummary; pin it
 * in a footer when a long grid needs the total in view).
 *
 * Empty state (GOUI List/Table emptyStateHtml, ExtJS GridPanel emptyText): once the store has
 * loaded and holds no records, the grid shows `emptyIcon` and `emptyText` below its header
 * (default: "article", "No items found" like GOUI). Not before the first load, not while a load
 * runs (from the store's `beforeLoad` event to its `load` or `loadError`), not after a failed
 * one (until the next load); adding a record hides it again. `emptyText: null` turns it off. A
 * grid sized by fitToRows() (a detail card) has no room for it: its owner shows its own text.
 * A plain Store whose `data` is replaced by [] fires no load: fire it (see JmapStore.load()).
 *
 *     {module: GridPanel, emptyText: t('No items to display'), emptyIcon: 'description'}
 *
 * Store ownership: a store the grid makes from a `store` config
 * (object or class) is the grid's own, destroyed when the grid gets another store or is destroyed,
 * so a JmapStore stops following pushes. A store instance passed in is the caller's and stays.
 *
 * Entity actions (ExtJS go.grid.GridPanel edit/delete, GOUI Table row menu), opt-in with
 * `entityActions` on a grid over a JmapStore: a double click or Enter opens the dialog, Delete
 * deletes the selected rows after a confirmation, a right click or the ⋮ of
 * Grid.rowMenuColumn() shows Edit / Delete. Edit needs `permissionLevel` ≥ write and delete ≥
 * delete when the rows carry it (add 'permissionLevel' to the store properties); the hooks add
 * the module's own rules. Saving or deleting reloads the store.
 *
 *     entityActions: {
 *         dialog      : () => import('./GroupDialog.mjs'),       // or the class; opened with entityId
 *         displayField: 'name',                                   // name in the delete question
 *         mayEdit     : record => true,
 *         mayDelete   : record => Number(record.id) > 3,
 *         rowMenuItems: (record, {edit, delete: del}) => [edit, {separator: true}, del]
 *     },
 *     columns: [..., Grid.rowMenuColumn()]
 *
 * From code: openDialog({entityId} | {values}), deleteRecords(records) (fires `deleted` {entity, ids, next}), and
 * deleteSelectedMenuItem() for the ⋮ menu of the owner's toolbar. In the phone list a tap opens the dialog as a
 * double click does (not on a grid with `navigateOnRowClick`, whose tap navigates); the row menu is a swipe action
 * that calls showRowMenu(record, getPhoneList().getTileId(record)).
 *
 * Phone list: every grid (unless `phoneList: false`: inline editing, check box editors, matrices) shows a GO.list.PhoneList
 * of GO.list.ListTile rows instead of its header and
 * rows while its window is at most PHONE_WIDTH (576px, util/device.mjs) wide: the same store, the selection (a tap
 * selects the row and fires `navigate` as a row click does), scroll loading (also for `showMore`) and the empty
 * state. `tile` maps a record to its row, `leading` / `trailing` are GO.list.plugin.SwipeActions, `lines` (2 or 3,
 * one height for all rows) can change later through getPhoneList():
 *
 *     phoneList: {
 *         lines   : 2,
 *         section : (record, list) => record.name?.[0] || null,
 *         tile    : (record, list) => ({title: record.name, subtitle: record.email, trailing: shortDate(record.modifiedAt),
 *                                       leading: {name: record.name, blobId: record.photoBlobId}}),
 *         trailing: [{text: t('Delete'), icon: 'delete', color: 'var(--c-danger)', confirmText: t('Delete?'),
 *                     handler: ({record}) => grid.deleteRecords([record])}]
 *     }
 *     grid.getPhoneList()?.set({lines: 3});
 *
 * `section` (optional) puts a header above every row whose section differs from the previous record's, null for
 * none (e.g. not sorted by the key); see GO.list.PhoneList.
 *
 * The list is made at once for a grid with `phoneList` or `navigateOnRowClick` (modules call getPhoneList() early), for the
 * others on the first phone-wide report. An `autoHeight` or fitToRows() grid sizes to its tiles (no inner scroll) and keeps
 * its "Show more..." footer below them.
 *
 * Without `tile` the row comes from the columns (columnTile(): title and subtitle the first two text columns, trailing a
 * date column, leading an avatar column); `phoneList: false` keeps the table.
 *
 * A module that paints its own rows passes `itemConfig: {module: MyTile}` (a ListTile subclass overriding paintFront()).
 *
 * Row classes (ExtJS viewConfig.getRowClass): `rowCls: (record, rowIndex) => String|String[]` adds
 * classes to the record's row in every body, the locked ones and the row ⋮ one included, and is
 * read again when the record changes. Don't wrap `getRowClass` of `view.bodies` in a module.
 *
 *     rowCls: record => record.hasConflict ? 'go-row-conflict' : null
 *
 * Row tints (classic row colours, invoices pay states): `rowCls` returning `go-row-success`,
 * `go-row-warning`, `go-row-danger` or `go-row-info` tints the row's cells (a selected row keeps the
 * selection colour); `go-row-accent` (primary) or `go-row-accent-success` / `-warning` / `-danger` draws a stripe
 * on the row's left edge, beside a tint (classic invoices AI rows). `go-row-neutral` tints grey, `go-row-muted` and
 * `go-row-text-danger` / `-warning` / `-info` colour the row's text, `go-row-bold` bolds it.
 * A colour of the data (payment states from the settings): `rowColor: record => hex|null` tints the row with a low
 * share of that colour, light and dark (hex only, as hexColor(); a selected row keeps the selection colour). `rowDisabled: record => Boolean` greys a row out and ignores clicks on it
 * (`go-row-disabled`). `cls: ['go-grid-no-lines']` drops the row dividers (address book cards);
 * an index letter above each group of rows is `groupBy` with a `groupRenderer` of the first letter.
 *
 * Action column (ExtJS actioncolumn / RowActions): a focusable icon button per row; a click runs its
 * handler and neither navigates nor opens the row menu.
 *
 *     columns: [..., GridPanel.actionColumn({icon: 'link', title: t('Pair'), handler: (record, grid) => pair(record),
 *         hidden: record => record.paired})]
 *
 * List wiring: `navigateOnRowClick` fires `navigate` {record} on a plain row click (not on the row
 * ⋮), `notifyLoadError` notifies a failed store load, and a store with `scrollLoad` loads more when
 * the body scrolls to its end.
 *
 * Column sizing: a configured `width` / `minWidth` is in dp as in GOUI (width / 10 rem): 190 is 164px in Paper,
 * 135px in Compact, 190px on a phone; a width the user dragged (state) is px. The rows always fill the grid's width (the cells carry the background). Without a
 * flex column the last visible column with a header text gets `flex: 1` and its width as minWidth;
 * `autoExpandColumn: 'name'` (ExtJS) picks that column instead, `forceFit: true` (ExtJS
 * viewConfig.forceFit) lets every text column flex by its width. Icon columns (no text) keep theirs.
 *
 * Cell editing (ExtJS EditorGridPanel): `cellEditing: true`, columns with `editable: true` and an `editor` field
 * config, `mayEditCell(record, dataField)` and the `afterEdit` event (GO.grid.CellEditing); `type: 'check'` columns
 * toggle on a click (GO.grid.CheckColumn). With cellEditing Enter edits the cell (no `enterKey`).
 *
 * Overflow tooltips (GOUI Table overflowTooltip): a cell or header whose text is cut off shows the
 * full text as its title on hover (main thread addon WS/OverflowTooltip); a renderer's title wins.
 * @class GO.grid.GridPanel
 * @extends Neo.grid.Container
 */
class GridPanel extends GridContainer {
    /**
     * ExtJS GridSummary.Calculations: a column's `summaryType` by name, (value, record, dataField, data) => value.
     * Empty values ('' / null) are left out of sum, min, max and average.
     * @member {Object} summaryTypes
     * @static
     */
    static summaryTypes = {
        sum    : (v, record, field) => (v || 0) + GridPanel.summaryNumber(record, field, 0),
        count  : v => (v || 0) + 1,
        min    : (v, record, field) => {
            const x = GridPanel.summaryNumber(record, field);
            return x === null || (v !== undefined && v <= x) ? v : x
        },
        max    : (v, record, field) => {
            const x = GridPanel.summaryNumber(record, field);
            return x === null || (v !== undefined && v >= x) ? v : x
        },
        average: (v, record, field, data) => {
            const x = GridPanel.summaryNumber(record, field);

            if (x !== null) {
                data['_' + field + 'Count'] = (data['_' + field + 'Count'] || 0) + 1;
                data['_' + field + 'Total'] = (data['_' + field + 'Total'] || 0) + x
            }

            return data['_' + field + 'Count'] ? data['_' + field + 'Total'] / data['_' + field + 'Count'] : v
        }
    }

    /**
     * @summary Key of a group value in knownGroups / collapsedGroups: JMAP ids come as number or
     * string, so as a string; null (no value) stays apart from the text 'null'.
     * @param {*} value
     * @returns {String|null}
     */
    static groupKey(value) {
        return value === null || value === undefined ? null : String(value)
    }

    /**
     * @summary A record's field as a number for the summaryTypes, `empty` for '' / null / not a number.
     * @param {Object} record
     * @param {String} field dataField, also a dotted one
     * @param {*} [empty=null]
     * @returns {Number|*}
     */
    static summaryNumber(record, field, empty = null) {
        const value = GridPanel.fieldValue(record, field);
        return value === null || value === undefined || value === '' || isNaN(value) ? empty : Number(value)
    }

    /**
     * neo's column types; the plain `column` and `tree` escape the value (GO.grid.Column, GO.grid.TreeColumn),
     * `check` is a check box a click toggles (GO.grid.CheckColumn).
     * `datecolumn`, `numbercolumn`, `valutacolumn`: the ExtJS xtypes, in the user's formats (GO.grid.DateColumn)
     * @member {Object} columnTypes
     * @static
     */
    static columnTypes = {...GridContainer.columnTypes, check: CheckColumn, column: Column, tree: TreeColumn,
        datecolumn: DateColumn, numbercolumn: NumberColumn, valutacolumn: ValutaColumn}

    static config = {
        className: 'GO.grid.GridPanel',
        baseCls  : ['go-grid', 'neo-grid-container'],
        /**
         * Store, selection and keyboard behaviour shared with the lists
         * @member {Neo.core.Base[]} mixins=[GridTrait]
         */
        mixins   : [GridTrait],
        rowHeight: 35,
        /**
         * 1: one text line; 2: two lines or an avatar (GOUI avatar rows). Sets the rowHeight.
         * @member {Number} rowLines_=1
         */
        rowLines_: 1,
        /**
         * No header row (classic GridPanel hideHeaders): the header keeps its place in the layout at 0 height, so the
         * column widths (flex, autoExpandColumn) are still measured from it; no sorting or column menu by header
         * @member {Boolean} hideHeaders_=false
         */
        hideHeaders_: false,
        /**
         * GOUI multiSelect: ctrl/shift + click select more rows (GO.grid.RowSelectionModel),
         * GO.grid.MultiSelectToolbar shows actions for them
         * @member {Boolean} multiSelect=false
         */
        multiSelect: false,
        /**
         * ExtJS loadMask: masks the rows "Loading..." while the store loads, from LOAD_MASK_DELAY ms on
         * (a fast reload, e.g. after a push, does not flash it). Multi-select grids also take Ctrl/Cmd+A:
         * all loaded rows instead of the page text (ExtJS GridTrait keys).
         * @member {Boolean} loadMask=true
         */
        loadMask: true,
        /**
         * GOUI compatible state key ("state-<stateId>"): hidden columns, widths, column order,
         * sort, the frozen column and (enableGrouping) the group field
         * @member {String|null} stateId=null
         */
        stateId: null,
        /**
         * JMAP entity whose custom fields get columns, e.g. 'Note'
         * @member {String|null} customFieldsEntity=null
         */
        customFieldsEntity: null,
        /**
         * dataField whose value starts a new group (header above its first row)
         * @member {String|null} groupBy=null
         */
        groupBy: null,
        /**
         * HTML of a group header: ({value, record, records}) => String, `record` the group's first,
         * `records` all its loaded ones. Default: the escaped value.
         * @member {Function|null} groupRenderer=null
         */
        groupRenderer: null,
        /**
         * ExtJS GroupingStore: the header menu groups by a column ("Group by this field", "Don't
         * group"); a column with `groupable: false` is left out
         * @member {Boolean} enableGrouping=false
         */
        enableGrouping: false,
        /**
         * ExtJS GroupSummary: a subtotal line below the last row of each group (while grouped), from
         * the columns' `summaryType` and `summaryRenderer`
         * @member {Boolean} groupSummary=false
         */
        groupSummary: false,
        /**
         * ExtJS GridSummary: a total line below the last row, from the columns' `summaryType` and `summaryRenderer`
         * @member {Boolean} gridSummary=false
         */
        gridSummary: false,
        /**
         * ExtJS GroupingView: a click on a group header (or Enter / Space on it) collapses or expands
         * the group; a collapsed group keeps its header and subtotal
         * @member {Boolean} collapsibleGroups=false
         */
        collapsibleGroups: false,
        /**
         * ExtJS GroupingView startCollapsed: with collapsibleGroups, a group shows up collapsed the
         * first time it is loaded (expandGroup() opens one)
         * @member {Boolean} startCollapsed=false
         */
        startCollapsed: false,
        /**
         * The grid takes the height of what it shows: group headers, the rows of open groups, summary
         * lines, measured (wrapText) rows; again after a load or a group toggle (a grid in a detail card,
         * a start page portlet). Grouped or not; with emptyRow an empty grid keeps one row for its emptyText
         * @member {Boolean} autoHeight=false
         */
        autoHeight: false,
        /**
         * With autoHeight: the most px the grid grows to, then its rows scroll; null for no limit
         * @member {Number|null} maxAutoHeight=null
         */
        maxAutoHeight: null,
        /**
         * ExtJS GridView totalDisplay: "N items" (the store's totalCount) as the subtitle of the toolbar
         * title (GOUI TableTitle): the nearest GO.component.TableTitle without a store around the grid
         * gets its store at the first load (GO.grid.EntityList adds one with the module title)
         * @member {Boolean} totalDisplay=false
         */
        totalDisplay: false,
        /**
         * ExtJS showMoreLoader: a "Show more..." button below the rows while a scrollLoad store has more
         * @member {Boolean} showMore=false
         */
        showMore: false,
        /**
         * Text shown when the loaded store has no records, null for none
         * @member {String|null} emptyText_=t('No items found')
         */
        emptyText_: t('No items found'),
        /**
         * Material symbol above the emptyText, null for none
         * @member {String|null} emptyIcon_='article'
         */
        emptyIcon_: 'article',
        /**
         * A grid sized by fitToRows() or autoHeight shows its emptyText (no icon) in its one empty row (GridField showEmptyText)
         * @member {Boolean} emptyRow=false
         */
        emptyRow: false,
        /**
         * Edit / delete of the rows' JMAP entity (see the class comment), null: none
         * @member {Object|null} entityActions=null
         */
        entityActions: null,
        /**
         * ExtJS autoExpandColumn: dataField of the column that fills the rest of the row
         * @member {String|null} autoExpandColumn=null
         */
        autoExpandColumn: null,
        /**
         * ExtJS viewConfig.forceFit: the columns share the grid's width by their widths
         * @member {Boolean} forceFit=false
         */
        forceFit: false,
        /**
         * GOUI Table freezeColumns: the header menu of a column offers "Freeze up to here" and "Unfreeze
         * columns" (not with forceFit, not on a column locked by its config)
         * @member {Boolean} freezeColumns=true
         */
        freezeColumns: true,
        /**
         * GOUI Table frozenColumn: key (stateKey or dataField) of the last column that sticks at the start
         * when the rows scroll sideways; the columns before it stick too (neo `locked: 'start'`). Kept in the state.
         * @member {String|null} frozenColumn=null
         */
        frozenColumn: null,
        /**
         * Fire `navigate` {record} on a plain row click (no ctrl / ⌘ / shift, not on the row ⋮),
         * when the arrow keys rest on one row (300ms) and on the row selected after a delete
         * @member {Boolean} navigateOnRowClick=false
         */
        navigateOnRowClick: false,
        /**
         * Show a failed load of the store (its `loadError`) as an error notification
         * @member {Boolean} notifyLoadError=false
         */
        notifyLoadError: false,
        /**
         * Cell editing (GO.grid.CellEditing): (record, dataField) => false refuses that cell (ExtJS beforeedit)
         * @member {Function|null} mayEditCell=null
         */
        mayEditCell: null,
        /**
         * ExtJS viewConfig.getRowClass: (record, rowIndex) => String|String[] of extra classes of
         * the record's row in every body (locked start and end, the row ⋮ one included), null: none.
         * Read on every row render, so a record change re-evaluates it
         * @member {Function|null} rowCls=null
         */
        rowCls: null,
        /**
         * (record) => a hex colour of the data (with or without '#') that tints the record's row, null: none
         * @member {Function|null} rowColor=null
         */
        rowColor: null,
        /**
         * (record) => Boolean: a disabled row, greyed out, clicks on it ignored
         * @member {Function|null} rowDisabled=null
         */
        rowDisabled: null,
        /**
         * GO.list.PhoneList config {tile, section, lines, leading, trailing}: shown instead of the rows in a phone-wide window.
         * null: on (tile from the columns) for every grid; false: off (inline editing, check box editors, matrices)
         * @member {Object|Boolean|null} phoneList=null
         */
        phoneList: null
    }

    /**
     * Ids (String) of the records that start a group
     * @member {Set<String>} groupStarts
     */
    groupStarts = new Set()

    /**
     * Record ids of the rows that got an extra height (group starts, summary rows, also former ones):
     * String(id) → id
     * @member {Map} sizedRows
     */
    sizedRows = new Map()

    /**
     * Extra height (px) of the rows that carry a band (group header, summary lines): String(id) → px
     * @member {Map<String,Number>} rowExtras
     */
    rowExtras = new Map()

    /**
     * Summary lines of the rows that end a group or the grid: String(id) → [{type: 'group'|'grid', data, records}]
     * @member {Map<String,Object[]>} summaryRows
     */
    summaryRows = new Map()

    /**
     * Group values (String) the grid has shown: startCollapsed collapses a value the first time only,
     * so the groups keep their state over a reload
     * @member {Set<String|null>} knownGroups
     */
    knownGroups = new Set()

    /**
     * Group values (String) of the collapsed groups
     * @member {Set<String|null>} collapsedGroups
     */
    collapsedGroups = new Set()

    /**
     * Record ids (String) of the first rows of collapsed groups: header (and subtotal) without cells
     * @member {Set<String>} collapsedStarts
     */
    collapsedStarts = new Set()

    /**
     * Record ids (String) of the other rows of collapsed groups, rendered 0px high
     * @member {Set<String>} hiddenRows
     */
    hiddenRows = new Set()

    /**
     * All columns, visible or not: {…column config, hidden, hideable}
     * @member {Object[]} allColumns=[]
     */
    allColumns = []

    /**
     * Columns the user changed (hide/show, resize): a pending state restore keeps them
     * @member {Set<String>} touchedColumns
     */
    touchedColumns = new Set()

    /**
     * Row height in dp per rowLines
     * @member {Object} ROW_DP
     */
    static ROW_DP = {1: 40, 2: 56}

    /**
     * px of dp(1) per theme on a desktop (--density / 10, Global.scss)
     * @member {Object} THEME_DP
     */
    static THEME_DP = {Paper: .864, Compact: .7125}

    /**
     * px of dp(1) of the last measurement, the start value of new grids
     * @member {Number|null} measuredDp
     */
    static measuredDp = null

    /**
     * dp a flex column keeps when custom field columns are added (a minWidth, scaled by visibleColumns())
     * @member {Number} FLEX_MIN_WIDTH
     */
    static FLEX_MIN_WIDTH = 200

    /**
     * px of dp(1) the rowHeight is based on
     * @member {Number} dp
     */
    dp = 0

    /**
     * px around the rows of a grid: the 30px header, the 17px neo reserves for the horizontal
     * scrollbar and the 1px border above and below (neo-grid-container)
     * @member {Number} CHROME_HEIGHT
     */
    static CHROME_HEIGHT = 30 + 17 + 2

    /**
     * The 30px header of CHROME_HEIGHT
     * @member {Number} HEADER_HEIGHT
     */
    static HEADER_HEIGHT = 30

    /**
     * @summary CHROME_HEIGHT, without the header when hideHeaders
     * @param {Boolean} [hideHeaders]
     * @returns {Number} px
     */
    static chromeHeight(hideHeaders) {
        return GridPanel.CHROME_HEIGHT - (hideHeaders ? GridPanel.HEADER_HEIGHT : 0)
    }

    /**
     * Rows the grid is sized to by fitToRows(), null when it isn't
     * @member {Number|null} fittedRows=null
     */
    fittedRows = null

    /**
     * The last load of the store failed: no empty state until the next load
     * @member {Boolean} emptyLoadFailed=false
     */
    emptyLoadFailed = false

    /**
     * The store fired beforeLoad and no load or loadError yet: no empty state meanwhile. Not
     * store.isLoading: neo's beforeSetData() sets it and an equal empty array never clears it.
     * @member {Boolean} emptyLoading=false
     */
    emptyLoading = false

    /**
     * ms a load runs before loadMask shows
     * @member {Number} LOAD_MASK_DELAY=300
     */
    static LOAD_MASK_DELAY = 300

    /**
     * The grid shows its load mask (it may also show the "Deleting..." one of destroyEntities())
     * @member {Boolean} loadMasked=false
     */
    loadMasked = false

    /**
     * @summary Height of a grid that shows `count` rows without scrolling. neo's body shows
     * ceil(bodyHeight / rowHeight) - 1 rows and nothing below one row, so the body gets 1px
     * more than the rows. 0 rows: just the header. A phone list shows `count` tiles instead (no header).
     * @param {Number} count rows
     * @returns {Number} px
     */
    heightForRows(count) {
        if (this.isPhone && this.phoneListView) {
            return this.phoneListView.heightForCount(count) + (this.footerToolbar && !this.footerToolbar.hidden ? this.footerHeight : 0) + 1
        }

        return GridPanel.chromeHeight(this.hideHeaders) + (this.footerToolbar && !this.footerToolbar.hidden ? this.footerHeight : 0) + count * this.rowHeight + 1
    }

    /**
     * @summary Sizes the grid to `count` rows (a grid in a detail card; CSS max-height may cap it, then
     * it scrolls). The height follows a later change of the row height (theme, density).
     * @param {Number} count rows
     */
    fitToRows(count) {
        this.fittedRows = count;
        // a first fit after the load: the showMore footer follows hasMoreRecords() before the height counts it
        this.updateTraitDisplay?.();
        this.height     = this.heightForRows(count);
        this.updateEmptyState()
    }

    /**
     * @summary autoHeight: sizes the grid to its rows as the view's RowGeometry holds them (bands,
     * 0px rows of collapsed groups, measured wrapText rows), up to maxAutoHeight; an empty loaded
     * store with emptyRow keeps one row for the emptyText.
     * @protected
     */
    fitHeight() {
        const me = this;

        // a phone list grows with its tiles (one for the empty text), no inner scroll
        if (me.isPhone && me.phoneListView) {
            const count = me.store?.count || (me.emptyRow && me.store?.isLoaded ? 1 : 0),
                  tiles = me.phoneListView.heightForCount(count) + (me.footerToolbar && !me.footerToolbar.hidden ? me.footerHeight : 0) + 1;

            me.height = me.maxAutoHeight ? Math.min(tiles, me.maxAutoHeight) : tiles;
            return
        }

        const empty  = me.emptyRow && !!me.store?.isLoaded && !me.store.count ? me.rowHeight : 0,
              // whole px: neo writes a fractional number without a unit, which the browser ignores (measured rows are fractional)
              height = Math.ceil(GridPanel.chromeHeight(me.hideHeaders) + (me.footerToolbar && !me.footerToolbar.hidden ? me.footerHeight : 0) + (me.view?.rowGeometry?.totalHeight || 0) + empty + 1);

        me.height = me.maxAutoHeight ? Math.min(height, me.maxAutoHeight) : height
    }

    /**
     * Triggered after the hideHeaders config got changed
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetHideHeaders(value, oldValue) {
        const me = this;

        me.syncHideHeaders();

        // a later switch: the fitted heights change by the header
        if (oldValue !== undefined && me.isConstructed) {
            me.fittedRows !== null ? me.fitToRows(me.fittedRows) : me.autoHeight && me.view?.rowGeometry && me.fitHeight()
        }
    }

    /**
     * @summary hideHeaders on the grid's own header wrapper (not a nested grid's): collapsed by CSS and inert (no
     * keyboard focus on its invisible buttons). The wrapper is created after the configs, so onConstructed() calls it too.
     * @protected
     */
    syncHideHeaders() {
        const wrapper = this.headerWrapper,
              hide    = !!this.hideHeaders;

        if (!wrapper || wrapper.cls.includes('go-grid-headers-hidden') === hide) {
            return
        }

        if (hide) {
            wrapper.vdom.inert = true
        } else {
            delete wrapper.vdom.inert
        }
        wrapper.toggleCls('go-grid-headers-hidden', hide)
    }

    /**
     * Triggered after the emptyText config got changed
     * @param {String|null} value
     * @param {String|null} oldValue
     * @protected
     */
    afterSetEmptyText(value, oldValue) {
        oldValue !== undefined && this.updateEmptyState()
    }

    /**
     * Triggered after the emptyIcon config got changed
     * @param {String|null} value
     * @param {String|null} oldValue
     * @protected
     */
    afterSetEmptyIcon(value, oldValue) {
        oldValue !== undefined && this.updateEmptyState()
    }

    /**
     * @summary Shows or hides the empty state (not in a fitted or autoHeight grid): CSS pseudo
     * elements of the root (go-grid-empty) render the data-empty-icon and data-empty-text
     * attributes, so the text is never HTML and neo's container keeps its own children
     * @protected
     */
    updateEmptyState() {
        let me      = this,
            {store} = me,
            vdom    = me.vdom,
            // a fitted or autoHeight grid (detail card) is too low for it, its owner shows its own text, unless emptyRow
            fitted  = me.fittedRows !== null || !!me.autoHeight,
            show    = !!me.emptyText && !!store?.isLoaded && store.count === 0 && (!fitted || me.emptyRow) && !me.emptyLoadFailed && !me.emptyLoading;

        if (!vdom || me.isDestroyed) {
            return
        }

        const text = show ? String(me.emptyText) : null,
              icon = show && me.emptyIcon && !fitted ? String(me.emptyIcon) : null,
              row  = show && fitted;

        if ((vdom['data-empty-text'] ?? null) === text && (vdom['data-empty-icon'] ?? null) === icon && me.cls.includes('go-grid-empty-row') === row) {
            return
        }

        vdom['data-empty-text'] = text;
        vdom['data-empty-icon'] = icon;
        // the text in the one empty row of a fitted grid
        me.cls.includes('go-grid-empty-row') !== row && me.toggleCls('go-grid-empty-row', row);

        // a class change updates the vdom with the attributes
        me.cls.includes('go-grid-empty') !== show ? me.toggleCls('go-grid-empty', show) : me.update()
    }

    /**
     * @summary Notes a store made here from a config or class: the grid destroys it (afterSetStore()).
     * @param {Object|Neo.data.Store|null} value
     * @param {Neo.data.Store|null} oldValue
     * @returns {Neo.data.Store|null}
     * @protected
     */
    beforeSetStore(value, oldValue) {
        const store = super.beforeSetStore(value, oldValue);

        store && store !== value && (this.ownStores ??= new Set()).add(store);
        return store
    }

    /**
     * @summary Follows the store's loads for the empty state and GO.grid.GridTrait.
     * @param {Neo.data.Store|null} value
     * @param {Neo.data.Store|null} oldValue
     * @protected
     */
    afterSetStore(value, oldValue) {
        let me = this;

        super.afterSetStore(value, oldValue);

        // a store set later; the first one is bound in onConstructed()
        me.traitListeners && me.bindTraitStore(value);
        if (me.phoneListView) {
            me.phoneListView.store = value || null;
            // an empty store brings no load: the rows of the old one go now
            me.phoneListView.createItems()
        }
        // the toolbar title counts the new store
        me.tableTitle && !me.tableTitle.isDestroyed && (me.tableTitle.store = value || null);

        if (me.groupListeners && me.groupStore !== value) {
            me.groupStore && !me.groupStore.isDestroyed && me.groupStore.un(me.groupListeners);
            me.groupStore = value || null;
            value?.on(me.groupListeners);
            // the bands of a new store start over
            me.groupStarts = new Set();
            me.rowExtras   = new Map();
            me.sizedRows   = new Map();
            me.summaryRows = new Map();
            me.resetGroupState();
            // autoHeight: an empty store shrinks the grid too
            (value?.count || me.autoHeight) && me.updateGroups()
        }

        // a failed load leaves the records of the previous one: their empty state is no answer
        oldValue?.un({beforeLoad: me.onEmptyBeforeLoad, loadError: me.onEmptyLoadError, loadEnd: me.onStoreLoadEnd, unsupportedSort: me.onUnsupportedSort, scope: me});
        value?.on({beforeLoad: me.onEmptyBeforeLoad, loadError: me.onEmptyLoadError, loadEnd: me.onStoreLoadEnd, unsupportedSort: me.onUnsupportedSort, scope: me});

        me.emptyLoadFailed = false;
        me.emptyLoading    = false;
        me.hideLoadMask();
        me.updateEmptyState();

        // replaced or let go in destroy(): a store made here goes with it, a caller's instance stays
        me.ownStores?.delete(oldValue) && !oldValue.isDestroyed && oldValue.destroy()
    }

    /**
     * @protected
     */
    onEmptyBeforeLoad() {
        const me = this;

        me.emptyLoading = true;
        me.updateEmptyState();

        clearTimeout(me.loadMaskTimer);
        me.loadMask && (me.loadMaskTimer = setTimeout(() => {
            me.loadMaskTimer = null;

            // not over another mask ("Deleting...")
            if (!me.isDestroyed && me.emptyLoading && !me.isLoading) {
                me.loadMasked = true;
                me.isLoading  = t('Loading...')
            }
        }, GridPanel.LOAD_MASK_DELAY))
    }

    /**
     * @summary GO.data.JmapStore `loadEnd`: no load runs any more, also when the last one fired neither load nor
     * loadError (a push reload dropped for an edit made meanwhile).
     * @protected
     */
    onStoreLoadEnd() {
        const me = this;

        if (!me.isDestroyed && me.emptyLoading && !me.store?.isLoading) {
            me.emptyLoading = false;
            me.hideLoadMask();
            me.updateEmptyState()
        }
    }

    /**
     * @summary The store dropped a sort the server refused (GO.data.JmapStore): the header shows no sort
     * and the state forgets it, else the next visit would restore it again.
     * @protected
     */
    onUnsupportedSort() {
        const me = this;

        if (!me.isDestroyed) {
            me.syncSortCss();
            me.stateId && me.saveColumnStateSoon()
        }
    }

    /**
     * @summary Ends loadMask (only its own mask, not another one such as "Deleting...").
     * @protected
     */
    hideLoadMask() {
        const me = this;

        clearTimeout(me.loadMaskTimer);
        me.loadMaskTimer = null;

        // still its own: another operation may have masked meanwhile ("Deleting...")
        if (me.loadMasked) {
            me.loadMasked = false;
            me.isDestroyed || me.isLoading !== t('Loading...') || (me.isLoading = false)
        }
    }

    /**
     * @summary A failed load: no empty state, and the error notified with notifyLoadError.
     * @param {Object} [data] loadError {error}
     * @protected
     */
    onEmptyLoadError({error} = {}) {
        // the store can outlive the grid
        this.notifyLoadError && !this.isDestroyed && notifyError(this, error);
        this.emptyLoadFailed = true;
        this.emptyLoading    = false;
        this.hideLoadMask();
        this.updateEmptyState()
    }

    /**
     * @protected
     */
    onStoreFilter() {
        super.onStoreFilter();
        this.updateEmptyState()
    }

    /**
     * @param {Object} data
     * @protected
     */
    onStoreLoad(data) {
        super.onStoreLoad(data);
        this.emptyLoadFailed = false;
        this.emptyLoading    = false;
        this.hideLoadMask();
        this.updateEmptyState()
    }

    /**
     * @summary Row height in px for a number of text lines.
     * @param {Number} rowLines
     * @param {Number} dp px of dp(1)
     * @returns {Number} px
     */
    static rowHeightFor(rowLines, dp) {
        return Math.round((GridPanel.ROW_DP[rowLines] || GridPanel.ROW_DP[1]) * dp)
    }

    /**
     * @summary Bar below the rows for showMore: "Show more..." (ExtJS showMoreLoader).
     * @param {Number} dp px of dp(1)
     * @returns {Object} neo grid footerToolbar config
     */
    static footerConfig(dp) {
        return {
            cls  : ['go-grid-footer'],
            // a fixed height: fitToRows() counts it
            style: {height: GridPanel.rowHeightFor(1, dp) + 'px'},
            items: [{
                module : Button,
                cls    : ['go-grid-more'],
                flex   : 'none',
                hidden : true,
                text   : t('Show more...'),
                handler: 'up.showMoreRecords'
            }]
        }
    }

    /**
     * @summary The GO.component.TableTitle without a store in the nearest toolbar next to the grid (or in
     * a container next to it), up to the module view or a window. A toolbar without a title gets one after
     * the show west button. A toolbar whose title counts another
     * grid gives none. A title without text gets the module's title.
     * @returns {GO.component.TableTitle|null}
     */
    findTableTitle() {
        const isToolbar = item => !!Neo.toolbar?.Base && item instanceof Neo.toolbar.Base;
        let child = this,
            moduleName, title;

        for (let parent = this.parent; parent; child = parent, parent = parent.parent) {
            // only the toolbar next to the grid (or in a container next to it): a sibling grid's title is not ours
            const toolbar = (parent.items || []).filter(item => item !== child).flatMap(item => [item, ...item.items || []]).find(isToolbar);

            if (toolbar) {
                const titles = toolbar.items.filter(item => item.ntype === 'go-table-title');

                title = titles.find(item => !item.store);

                if (!titles.length) {
                    title = toolbar.insert(toolbar.items[0]?.cls?.includes('go-show-west') ? 1 : 0, {module: TableTitle})
                }

                break
            }

            if (parent.moduleName || (Neo.dialog?.Base && parent instanceof Neo.dialog.Base)) {
                break
            }
        }

        if (title && !title.title) {
            for (let parent = this.parent; parent && !moduleName; parent = parent.parent) {
                moduleName = parent.moduleName
            }

            moduleName && (title.title = ModuleRegistry.get(moduleName)?.title || '')
        }

        return title || null
    }

    /**
     * @summary Shows the Show more button in the footer; at the first load with totalDisplay, binds the
     * store to the toolbar title (GO.grid.GridTrait).
     * @protected
     */
    updateTraitDisplay() {
        const me   = this,
              more = me.footerToolbar?.items?.find(item => item.cls?.includes('go-grid-more'));

        more && (more.hidden = !me.hasMoreRecords());

        // a grid sized to its rows drops the empty footer (ExtJS showMoreLoader: no bar without more)
        if (more && (me.autoHeight || me.fittedRows !== null) && me.footerToolbar.hidden !== more.hidden) {
            me.footerToolbar.hidden = more.hidden;
            me.fittedRows !== null ? me.fitToRows(me.fittedRows) : me.view?.rowGeometry && me.fitHeight()
        }

        if (me.totalDisplay && !me.tableTitle && me.store?.isLoaded) {
            me.tableTitle = me.findTableTitle();
            me.tableTitle && (me.tableTitle.store = me.store)
        }
    }

    /**
     * @summary The selection model, which fires `selectionChange` (GO.grid.GridTrait).
     * @returns {Neo.selection.Model|null}
     */
    getTraitSelectionModel() {
        return this.view?.selectionModel || null
    }

    /**
     * @summary Selects exactly these rows (GO.grid.GridTrait) and fires `selectionChange`: one row
     * through selectRow(), more in a multiSelect grid through GO.grid.RowSelectionModel.
     * @param {Object[]} records
     * @param {Function} [onSelected] called once the rows are selected
     * @returns {Promise<void>|undefined} one row: settles once selectRow() is done (onSelected called or not)
     */
    selectTraitRecords(records, onSelected) {
        const me = this,
              sm = me.getTraitSelectionModel();

        if (!sm) {
            return
        }

        if (records.length === 1) {
            return selectRow(me, me.store.getKey(records[0]), () => {
                sm.fireRowSelectionChange?.();
                onSelected?.()
            })
        }

        if (sm.setSelection) {
            sm.setSelection(records.map(record => me.view.getRecordId(record)));
            sm.anchorId = sm.cursorId = null
        } else if (!records.length && sm.selectedRows?.length) {
            sm.deselectAllRows?.()
        }

        me.syncPhoneSelection();
        onSelected?.()
    }

    /**
     * @summary Keeps every column (allColumns) and hands neo the visible ones, sized (visibleColumns()).
     * @param {Object} config
     */
    construct(config) {
        // a subclass's static columns, when the instance config has none
        const all = GridPanel.flattenGroups(config.columns || this.constructor.config.columns || []).map(column => ({hideable: true, hidden: false, ...(column.selection ? CheckColumn.selectionDefaults : null), ...column})),
              dp  = GridPanel.measuredDp || GridPanel.THEME_DP[client.user?.theme] || GridPanel.THEME_DP.Paper,
              // a subclass's static showMore, when the instance config has none
              {showMore} = {...this.constructor.config, ...config};

        // custom field values come with the entity's `customFields` property
        const properties = config.store?.properties;

        if ((config.customFieldsEntity || this.constructor.config.customFieldsEntity) && Neo.typeOf(config.store) === 'Object' && Array.isArray(properties) && !properties.includes('customFields')) {
            config = {...config, store: {...config.store, properties: [...properties, 'customFields']}}
        }

        // neo 14.1 renamed grid viewConfig to view and throws on viewConfig (also null); module grids still pass it
        if ('viewConfig' in config) {
            const {viewConfig, ...rest} = config;

            config = {...rest, view: {...viewConfig, ...GridPanel.toViewConfig(rest.view)}}
        }

        super.construct({
            rowHeight: GridPanel.rowHeightFor(config.rowLines || 1, dp),
            // group headers make the first row of a group taller; autoHeight sums the row geometry
            ...(config.groupBy || config.autoHeight ? {contentSizedRows: true} : {}),
            ...config,
            // GO.grid.View keeps scroll position and selection over a refresh load, unless the grid (or its class) names a view
            view         : {...(GridPanel.toViewConfig(config.view)?.module || GridPanel.toViewConfig(this.constructor.config.view)?.module ? {} : {module: View}),
                ...GridPanel.toViewConfig(config.view), ...(config.multiSelect ? {selectionModel: {module: RowSelectionModel}} : {})},
            // group headers and summary lines make their rows taller
            ...(config.enableGrouping || config.groupSummary || config.gridSummary ? {contentSizedRows: true} : {}),
            ...(showMore ? {footerToolbar: GridPanel.footerConfig(dp)} : {}),
            // a subclass's static autoExpandColumn / forceFit, when the instance config has none
            columns      : GridPanel.visibleColumns(all, {
                autoExpandColumn: 'autoExpandColumn' in config ? config.autoExpandColumn : this.constructor.config.autoExpandColumn,
                forceFit        : 'forceFit' in config ? config.forceFit : this.constructor.config.forceFit,
                frozenColumn    : 'frozenColumn' in config ? config.frozenColumn : this.constructor.config.frozenColumn,
                dp
            }),
            headerToolbar: {...config.headerToolbar, itemDefaults: {module: HeaderButton, ntype: 'go-grid-header-button'}}
        });

        this.footerHeight = showMore ? GridPanel.rowHeightFor(1, dp) : 0;

        this.allColumns     = all;
        // the configured columns, for switchState()
        this.defaultColumns = all.map(column => ({...column}));
        this.dp             = dp;
        this.removeThemeListener = onThemeChange(windowIds => windowIds.includes(this.windowId) && this.measureRowHeight())
    }

    /**
     * @summary Closes an open header menu and removes the theme, group and name listeners.
     * @param {...*} args
     */
    destroy(...args) {
        const menu = this.openHeaderMenu;

        menu && !menu.isDestroyed && (menu.hidden = true);
        this.removeThemeListener?.();
        this.stopWatchPhone?.();
        clearTimeout(this.columnOrderTimer);
        clearTimeout(this.loadMaskTimer);
        this.selectAllKeys && Promise.resolve(Neo.ns('GO.main.addon.HotKeys')?.unregister?.({id: this.id, windowId: this.windowId})).catch(() => {});
        this.destroyGridTrait();
        this.tableTitle && !this.tableTitle.isDestroyed && (this.tableTitle.store = null);
        this.groupListeners && this.groupStore?.un(this.groupListeners);
        // the store they were added to, also when the grid got another one since
        this.customFieldNameListeners && this.customFieldNameStore?.un?.(this.customFieldNameListeners);
        this.removeDeleteListeners();
        super.destroy(...args)
    }

    /**
     * @summary Removes the store listeners of deletes still running: a surviving store must not keep the grid.
     */
    removeDeleteListeners() {
        this.deleteListenerRemovers?.forEach(remove => remove())
    }

    /**
     * @summary Loads the overflow tooltips (main thread addon WS/OverflowTooltip) in the grid's window.
     * @param {Number|null} value
     * @param {Number|null} oldValue
     */
    afterSetWindowId(value, oldValue) {
        super.afterSetWindowId(value, oldValue);

        value && Neo.Main.importAddon({name: 'WS/OverflowTooltip', windowId: value}).catch(e => console.error('Overflow tooltips', e))
    }

    /**
     * @summary `cellEditing: true` creates GO.grid.CellEditing instead of neo's plugin; after that it
     * enables or disables the plugin, like neo's grid.Container.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetCellEditing(value, oldValue) {
        let me     = this,
            plugin = me.getPlugin('grid-cell-editing');

        if (plugin) {
            oldValue !== undefined && (plugin.disabled = !value)
        } else if (value && !me.cellEditingReady) {
            me.cellEditingReady = import('./CellEditing.mjs').then(module => {
                if (me.isDestroyed) {
                    return null
                }

                me.plugins = [...(me.plugins || []), {module: module.default, appName: me.appName, disabled: !me.cellEditing}];
                // rows may have rendered without the plugin
                me.repaintCells();

                return me.getPlugin('grid-cell-editing')
            })
        }
    }

    /**
     * @summary Triggered after the rowLines config got changed
     * @param {Number} value
     * @param {Number} oldValue
     * @protected
     */
    afterSetRowLines(value, oldValue) {
        oldValue !== undefined && this.dp && this.setRowHeight(GridPanel.rowHeightFor(value, this.dp))
    }

    /**
     * @summary Measures the density of the window and fits the row height and the column widths to it
     * @returns {Promise<void>}
     */
    async measureRowHeight() {
        let me = this;

        if (!me.windowId) {
            return
        }

        const dp = await dpPixels(me.windowId);

        if (dp > 0 && !me.isDestroyed) {
            // 8.64 / 10 is not .864 (THEME_DP)
            const changed = Math.abs(dp - me.dp) > .001;

            GridPanel.measuredDp = dp;
            me.dp           = dp;
            me.phoneListView && (me.phoneListView.dp = dp);
            me.setRowHeight(GridPanel.rowHeightFor(me.rowLines, dp));
            // configured column widths are dp as well
            changed && me.allColumns && await me.applyColumns()
        }
    }

    /**
     * @summary Changes the row height (and the footer's) of a rendered grid: neo's bodies keep
     * their row count and rows otherwise
     * @param {Number} height px
     * @protected
     */
    setRowHeight(height) {
        let me = this;

        if (!(height > 0) || height === me.rowHeight) {
            return
        }

        me.rowHeight = height;

        if (me.footerToolbar && me.showMore) {
            me.footerHeight        = GridPanel.rowHeightFor(1, me.dp || GridPanel.THEME_DP.Paper);
            me.footerToolbar.style = {...me.footerToolbar.style, height: me.footerHeight + 'px'}
        }

        typeof me.fittedRows === 'number' && (me.height = me.heightForRows(me.fittedRows));

        // content-sized rows: neo's afterSetRowHeight() moved the estimate, the group rows follow
        if (me.view?.rowGeometry) {
            me.updateGroups(true);
            return
        }

        // neo's afterSetRowHeight() refreshes the view (rows, pool, scroll height) but leaves the scrollbar out:
        // its range would stay at the old height
        me.verticalScrollbar && (me.verticalScrollbar.rowHeight = height)
    }

    /**
     * @summary Lays out the groups once neo attached the row geometry (content-sized rows), also those a state or a
     * header menu set before it came
     * @param {Object} data
     * @param {Neo.grid.RowGeometry|null} data.rowGeometry
     * @protected
     */
    onRowGeometryChange({rowGeometry}) {
        let me = this;

        // neo fires this while it attaches the plugin, which drops a height call made now: wait until it is ready
        rowGeometry && Promise.resolve(me.view?.contentSizedRowsReady).then(() => {
            if (!me.isDestroyed && me.view?.rowGeometry === rowGeometry) {
                // a new geometry knows none of the band heights: set them all
                me.groupListeners ? me.updateGroups(true) : (me.groupBy || me.enableGrouping || me.hasSummaries() || me.autoHeight) && me.initGroups()
            }
        })
    }

    /**
     * @summary Group headers: listens to the store's loads and changes of the group field.
     * @protected
     */
    initGroups() {
        let me      = this,
            {store} = me,
            update  = () => me.updateGroups();

        // removed in destroy(): a store may outlive the grid
        me.groupListeners = {
            load        : update,
            loadMore    : update,
            filter      : update,
            // a batch (store.updateRows()) ends in one rowsChange
            recordChange: ({fields, isBatch}) => !isBatch && (me.hasSummaries() || me.groupRenderer || fields?.some(field => field.name === me.groupBy?.split('.')[0])) && update(),
            rowsChange  : update
        };

        me.groupStore = store || null;
        // no store yet (an autoHeight grid given one later): afterSetStore() binds the listeners
        store?.on(me.groupListeners);

        (store?.count || me.autoHeight) && update()
    }

    /**
     * @summary Wraps the View's updateAvailableRows(): a pool for collapsed groups, and at least one row.
     * @protected
     */
    hookAvailableRows() {
        const me                  = this,
              {view}              = me,
              updateAvailableRows = view.updateAvailableRows;

        // 0px rows of collapsed groups: neo sizes the pool by the smallest row height (1px floor), so a
        // collapsed group with more rows than the view has pixels would share pool slots with its header
        view.updateAvailableRows = function(silent = false) {
            // also after the last expand: neo's RowGeometry keeps a 0px minimum, and neo's own count
            // (a row per px) would build that pool before a correction. The rows of collapsed groups
            // take no slot (placeRows()), so the pool goes by the shortest row that has a height
            if (me.hookRows && me.collapsibleGroups && this.availableHeight > 0) {
                const band = GridPanel.rowHeightFor(1, me.dp || GridPanel.THEME_DP.Paper),
                      rows = Math.ceil(this.availableHeight / me.minShownRowHeight(this.rowGeometry, Math.min(band, me.rowHeight || band))) + 1;

                silent ? (this._availableRows = rows) : (this.availableRows = rows)
            } else {
                updateAvailableRows.call(this, silent);
                // neo counts ceil(height / rowHeight) - 1: 0 in a body exactly one row high, and at 0
                // createViewData() does nothing, so an empty load would leave the old row shown
                this.availableHeight > 0 && this._availableRows < 1 && (silent ? (this._availableRows = 1) : (this.availableRows = 1))
            }
        };
    }

    /**
     * @summary Hooks the rows of every body, also of a body that locking a column adds later
     * (neo creates the locked bodies in View.updateBodies())
     * @protected
     */
    hookBodies() {
        let me     = this,
            {view} = me,
            update = view.updateBodies;

        view.updateBodies = function(...args) {
            const result = update.apply(this, args);
            this.bodies.forEach(body => me.groupBody(body));
            return result
        };

        view.bodies.forEach(body => me.groupBody(body));

        // the lead region's row owns the rows the locked regions show for its record, in any slot
        const getAriaRowOwns = view.getAriaRowOwns;

        view.getAriaRowOwns = function(body, rowIndex) {
            if (!me.collapsibleGroups || !body?.isAriaLeadRegion) {
                return getAriaRowOwns.call(this, body, rowIndex)
            }

            const record = this.store?.getAt(rowIndex);

            // a stale lead row past the end of a shrunk store owns nothing (neo's modulo would name a slot)
            if (!record) {
                return null
            }

            const ids = [this.body, this.bodyEnd]
                .filter(other => other && other !== body)
                .map(other => other.getRow(record)?.id)
                .filter(Boolean);

            return ids.length ? ids.join(' ') : null
        };

        // autoHeight: a measured (wrapText) row height changes the fit too
        const refreshRowGeometry = view.refreshRowGeometry;

        view.refreshRowGeometry = function(...args) {
            me.shownRowMinFresh = false; // heights changed: the bodies' updateAvailableRows() scan again, once
            refreshRowGeometry.apply(this, args);
            me.autoHeight && me.groupListeners && me.fitHeight()
        }
    }

    /**
     * @summary The height of the shortest row with a height (the 0px rows of collapsed groups left out)
     * this grid has shown, for sizing a body's row pool. It only goes down: a filter that takes the short
     * rows away and brings them back reruns no pool sizing. Scanned once per row geometry refresh, not per body.
     * shortcut: a density change to taller rows keeps the larger pool, recreate the grid if that ever matters
     * @param {Neo.grid.RowGeometry} [geometry]
     * @param {Number} fallback the height without a known row
     * @returns {Number}
     * @protected
     */
    minShownRowHeight(geometry, fallback) {
        let me = this;

        if (geometry && !me.shownRowMinFresh) {
            // neo's own minimum, unless a 0px row hides the others
            let min = geometry.minHeight > 0 ? geometry.minHeight : Infinity;

            for (let i = 0, count = min === Infinity ? geometry.store?.items?.length || 0 : 0; i < count; i++) {
                const height = geometry.heightAt(i);
                height > 0 && height < min && (min = height)
            }

            me.shownRowMin      = Math.min(me.shownRowMin ?? Infinity, min);
            me.shownRowMinFresh = true
        }

        return me.shownRowMin < Infinity ? me.shownRowMin : fallback
    }

    /**
     * @summary Lets a body's rows render their bands (group header, summary lines) and {@link #rowCls}
     * and ignore clicks on the bands
     * @param {Neo.grid.Body} body
     * @protected
     */
    groupBody(body) {
        let me = this;

        if (body.goGrouped) {
            return
        }

        body.goGrouped     = true;
        body.goRowByRecord = new Map(); // record -> the row showing it (groupRow()), for getRow()

        // a click on a header is not a click on its row. Body binds its click listeners at
        // construction; isEditorEvent() is looked up per event
        const isEditorEvent = body.isEditorEvent;

        body.isEditorEvent = function(data) {
            return isEditorEvent.call(this, data) || data.path.some(node => node.cls?.includes('go-grid-group-header') || node.cls?.includes('go-grid-summary'))
        };

        // neo renders store row i in pool slot i % pool size, which needs a slot per 0px row of a
        // collapsed group: while there are any, a pass collects the rows' updates and placeRows()
        // gives the shown rows the slots (neo 14.2: View.renderBodies() runs renderWindow() per body)
        const renderWindow = body.renderWindow,
              getRow       = body.getRow;

        body.renderWindow = function(options) {
            const outer = this.goRowPass,
                  view  = this.view;

            this.goRowPass = me.hiddenRows?.size ? [] : null;

            // neo 14.2 sizes the pool by the mounted range, which counts the 0px rows: the shown rows need the viewport's
            if (this.goRowPass && view?.availableRows > 0) {
                const max = view.availableRows + 2 * view.bufferRowRange;

                if (options.poolSize > max) {
                    options          = {...options, poolSize: max};
                    view.rowPoolSize = max // getRowId() names the slots by it
                }
            }

            try {
                const dirty  = renderWindow.call(this, options),
                      placed = !!this.goRowPass && me.placeRows(this);

                // neo refreshes the native drag records inside renderWindow(), before placeRows() bound the rows
                placed && this.nativeDragZone && this.refreshNativeDragZoneRecords();
                return placed || dirty
            } finally {
                this.goRowPass = outer
            }
        };

        // the slot of a row is no longer its index modulo the pool size; a record that left the store
        // (or a cleared store, which neo does not render again) has no row, like in neo's getRow()
        body.getRow = function(record) {
            if (!me.collapsibleGroups) {
                return getRow.call(this, record)
            }

            // key lookups, not neo's indexOf() scan or a pool scan: also run per row by getAriaRowOwns().
            // The store's map holds the rows of its active projection (store.getRow() also filtered-out ones)
            const {store} = this,
                  key     = record && store?.getKey(record),
                  row     = key !== undefined && this.goRowByRecord.get(record);

            return row && !row.isDestroyed && row.record === record && store.map.get(key) === record ? row : null
        };

        // neo names a cell by the modulo slot of its row index and the cell binding of pool row 0: name the
        // cell the row placeRows() gave the record binds to the field
        const getCellId = body.getCellId;

        body.getCellId = function(rowIndex, dataField) {
            const record = me.collapsibleGroups && me.hiddenRows.size && this.store?.getAt(rowIndex);

            // a hidden row of a collapsed group has no row, its modulo slot shows another record
            if (record && me.hiddenRows.has(String(this.getRecordId(record)))) {
                return null
            }

            const id     = getCellId.call(this, rowIndex, dataField),
                  slotId = this.getRowId(rowIndex),
                  row    = me.collapsibleGroups && typeof id === 'string' && id.startsWith(slotId + '__') && this.getRow(this.store?.getAt(rowIndex));

            return row ? row.vdom?.cn?.find(node => node.data?.field === dataField && node.id?.includes('__cell-'))?.id ?? row.id + id.slice(slotId.length) : id
        };

        // neo rebuilds a row's cls from getRowClass() on every render, the row height measure too
        const getRowClass = body.getRowClass;

        body.getRowClass = function(record, rowIndex) {
            const cls   = getRowClass.call(this, record, rowIndex),
                  extra = [].concat(record && me.rowCls?.(record, rowIndex) || [], record && me.rowDisabled?.(record) ? 'go-row-disabled' : []).filter(Boolean);

            return extra.length ? [...cls, ...extra] : cls
        };

        // rows are created when the pool grows (a taller grid)
        const createRowPool = body.createRowPool;

        body.createRowPool = function(...args) {
            const result = createRowPool.apply(this, args);
            this.items.forEach(row => me.groupRow(row));
            // a shrinking pool destroys rows without updateContent()
            this.goRowByRecord.forEach((row, record, map) => row.isDestroyed && map.delete(record));
            return result
        };

        body.items.forEach(row => me.groupRow(row));

        // rows rendered before the hook render again with it
        body.items.some(row => row.record) && body.view?.createViewData(false, true)
    }

    /**
     * @summary Lets a row render its group band and custom field row color on every render.
     * @param {Neo.grid.Row} row
     * @protected
     */
    groupRow(row) {
        let me = this;

        if (row.goGrouped) {
            return
        }

        row.goGrouped = true;
        row.parent?.goRowByRecord && me.trackRow(row.parent, row, null);

        const createVdom    = row.createVdom,
              updateContent = row.updateContent;

        // collected during a pass of placeRows(); a pass over a large collapsed group keeps no
        // options of its hidden rows
        row.updateContent = function(options) {
            const body = this.parent,
                  pass = body?.goRowPass;

            if (!pass) {
                const previous = this.record,
                      changed  = updateContent.call(this, options);

                body && me.trackRow(body, this, previous);
                return changed
            }

            options.record && !me.hiddenRows.has(String(body.getRecordId(options.record))) && pass.push(options);
            // the pass renders in placeRows(), which reports its own changes
            return false
        };

        row.createVdom = function(silent = false, recycle = true) {
            // silent: the band goes in before the update
            createVdom.call(this, true, recycle);
            (me.groupBy || me.enableGrouping) && me.decorateGroupRow(this);
            me.hasSummaries() && me.decorateSummaryRow(this);
            me.decorateRowStyle(this);

            !silent && this.update()
        }
    }

    /**
     * @summary Keeps a body's record -> row map (getRow()) after a row changed its record.
     * @param {Neo.grid.Body} body
     * @param {Neo.grid.Row} row
     * @param {Object|null} previous the record the row showed before
     * @protected
     */
    trackRow(body, row, previous) {
        const map = body.goRowByRecord;

        previous !== row.record && map.get(previous) === row && map.delete(previous);
        row.record && map.set(row.record, row)
    }

    /**
     * @summary Gives the rows a body pass wants shown its pool slots, skipping the 0px rows of
     * collapsed groups: a row keeps the record it shows (no render while scrolling), the other
     * records take the free rows, rows left over render empty.
     * @param {Neo.grid.Body} body during renderWindow() with its collected row updates (goRowPass)
     * @returns {Boolean} true when a row changed
     * @protected
     */
    placeRows(body) {
        const me     = this,
              wanted = new Map(),
              free   = [];

        body.goRowPass.forEach(options => wanted.set(options.record, options)); // only shown rows (groupRow())
        body.goRowPass = null;

        let dirty = false;

        body.items.forEach(row => {
            const options = row.record && wanted.get(row.record);

            if (options) {
                wanted.delete(row.record);
                row.updateContent(options) && (dirty = true)
            } else {
                free.push(row)
            }
        });

        // the pool counts the rows a viewport can show, so wanted fits; a row without a slot is left out
        let next = 0;
        wanted.forEach(options => next < free.length && free[next++].updateContent(options) && (dirty = true));
        free.slice(next).forEach(row => row.record && row.updateContent({record: null, rowIndex: -1, silent: true}) && (dirty = true));

        return dirty
    }

    /**
     * @summary Adds the header band to the vdom of a row that starts a group (a toggle button with
     * collapsibleGroups) and marks the rows of collapsed groups. The band is always the last child
     * (removeDom when not needed): neo keeps the DOM order of a row's cells stable.
     * @param {Neo.grid.Row} row
     * @protected
     */
    decorateGroupRow(row) {
        let me       = this,
            {record} = row,
            vdom     = row.vdom;

        if (!record || !Array.isArray(vdom.cn)) {
            return
        }

        const body        = row.parent,
              key         = String(body.getRecordId(record)),
              isStart     = me.groupStarts.has(key),
              isCollapsed = me.collapsedStarts.has(key),
              toggle      = isStart && me.collapsibleGroups,
              // the text once, in the first region (locked start columns or the center)
              isLead      = body === (me.bodyStart || me.body);

        vdom.cls = (vdom.cls || []).filter(cls => !['go-grid-group-start', 'go-grid-group-collapsed', 'go-grid-group-hidden'].includes(cls));
        isStart && vdom.cls.push('go-grid-group-start');
        isCollapsed && vdom.cls.push('go-grid-group-collapsed');
        me.hiddenRows.has(key) && vdom.cls.push('go-grid-group-hidden');

        let html = isStart && isLead ? me.renderGroup(record) : '';

        // ExtJS GroupingView: the same arrows as the classic theme
        toggle && isLead && (html = `<i class="go-icon go-grid-group-toggle" aria-hidden="true">${isCollapsed ? 'keyboard_arrow_right' : 'keyboard_arrow_down'}</i>` + html);

        vdom.cn.push({
            id       : row.id + '__group',
            cls      : ['go-grid-group-header', ...(toggle ? ['go-grid-group-collapsible'] : [])],
            removeDom: !isStart,
            html,
            // boolean-ish attributes stay out when not needed
            ...(toggle && isLead ? {role: 'button', tabIndex: 0, 'aria-expanded': String(!isCollapsed)} : {})
        })
    }

    /**
     * @summary Colors a row like the first custom field select option with render mode "row" among
     * its values (ExtJS GridView.getRowCFStyle()); hidden columns count too. Else {@link #rowColor} tints it.
     * @param {Neo.grid.Row} row
     * @protected
     */
    decorateRowStyle(row) {
        const {record, vdom} = row;

        if (!record || !vdom) {
            return
        }

        let style = null;

        for (const column of this.allColumns) {
            const field = column.goCustomField;

            if (field && (style = customFieldRowStyle(field, record.customFields?.[field.databaseName]))) {
                break
            }
        }

        const hex = !style && this.rowColor ? hexColor(this.rowColor(record)) : null;

        vdom.cls = (vdom.cls || []).filter(cls => cls !== 'go-cf-row' && cls !== 'go-row-color');

        if (style) {
            vdom.cls.push('go-cf-row');
            vdom.style = {...vdom.style, ...style}
        } else if (hex) {
            vdom.cls.push('go-row-color');
            vdom.style = {...vdom.style, '--go-row-color': '#' + hex}
        }
    }

    /**
     * @summary HTML of a group header: groupRenderer, else the renderer of the groupBy column (a group
     * picked in the header menu), else the escaped value.
     * @param {Object} record
     * @returns {String} HTML
     * @protected
     */
    renderGroup(record) {
        const me     = this,
              value  = GridPanel.fieldValue(record, me.groupBy),
              column = !me.groupRenderer && me.allColumns.find(c => c.dataField === me.groupBy);

        try {
            if (column?.renderer) {
                const html = column.renderer({value, record, column, dataField: me.groupBy, gridContainer: me});

                if (typeof html === 'string') {
                    return html
                }
            }

            const records = me.groupMembers?.get(String(me.body?.getRecordId(record))) || [record];

            return me.groupRenderer ? (me.groupRenderer({value, record, records}) ?? '') : escapeHtml(value ?? '')
        } catch (e) {
            console.error('Group renderer', e);
            return ''
        }
    }

    /**
     * @summary Finds the first and last record of each group, computes the summary lines and gives
     * the rows with a band (group header, subtotal, total) their height. A collapsed group
     * (collapsibleGroups) shows its first row as header and subtotal only, its other rows get 0px.
     * @param {Boolean} [all=false] set the height of every banded row again (row height changed)
     */
    updateGroups(all = false) {
        let me            = this,
            {store, view} = me,
            rowGeometry   = view?.rowGeometry,
            starts        = new Map(), // String(id) → record id as the rows key it
            members       = new Map(), // String(id) of a group's first row → the group's records
            ids           = new Map(), // String(id) → record id, of every banded row
            summaries     = new Map(),
            extras        = new Map(), // String(id) → height beyond the row height (negative: no cells)
            heights       = new Map(),
            collapsed     = new Set(),
            hidden        = new Set(),
            field         = me.groupBy,
            body          = me.body,
            records       = (store?.items || []).filter(Boolean); // no store: no rows

        if (!rowGeometry || !body || me.isDestroyed) {
            return
        }

        const band    = GridPanel.rowHeightFor(1, me.dp || GridPanel.THEME_DP.Paper),
              keyOf   = record => {
                  const id = body.getRecordId(record), key = String(id);
                  ids.set(key, id);
                  return key
              },
              addLine = (record, type, group) => {
                  const key = keyOf(record);
                  summaries.set(key, [...(summaries.get(key) || []), {type, records: group, data: me.summaryData(group)}])
              },
              // a collapsed group's lines go on its first row, the only one with a height
              lastShown = group => collapsed.has(keyOf(group[0])) ? group[0] : group.at(-1);

        let lastVisible = records.at(-1);

        // groups only make sense while the rows are sorted by the field; no field: the former
        // group rows get the row height again
        if (field && store?.sorters?.[0]?.property === field) {
            let previous, group = [], isCollapsed = false;

            records.forEach((record, index) => {
                const value = GridPanel.fieldValue(record, field) ?? null;

                if (index === 0 || GridPanel.groupKey(value) !== GridPanel.groupKey(previous)) {
                    me.groupSummary && group.length && addLine(lastShown(group), 'group', group);
                    group = [];
                    starts.set(keyOf(record), body.getRecordId(record));
                    members.set(keyOf(record), group);

                    const groupKey = GridPanel.groupKey(value);

                    if (me.collapsibleGroups && !me.knownGroups.has(groupKey)) {
                        me.knownGroups.add(groupKey);
                        me.startCollapsed && me.collapsedGroups.add(groupKey)
                    }

                    isCollapsed = !!me.collapsibleGroups && me.collapsedGroups.has(groupKey);
                    isCollapsed && collapsed.add(keyOf(record))
                } else if (isCollapsed) {
                    hidden.add(keyOf(record))
                }

                group.push(record);
                previous = value
            });

            if (group.length) {
                me.groupSummary && addLine(lastShown(group), 'group', group);
                lastVisible = lastShown(group)
            }
        }

        me.gridSummary && records.length && addLine(lastVisible, 'grid', records);

        starts.forEach((id, key) => extras.set(key, collapsed.has(key) ? band - me.rowHeight : band));
        hidden.forEach(key => extras.set(key, -me.rowHeight));
        summaries.forEach((lines, key) => extras.set(key, (extras.get(key) || 0) + lines.length * band));

        const sameSet = (a, b) => a.size === b.size && [...a].every(key => b.has(key)),
              changed = !sameSet(new Set(starts.keys()), me.groupStarts) || !sameSet(collapsed, me.collapsedStarts) || !sameSet(hidden, me.hiddenRows);

        // the bands are inside the row (above and below its cells), so the row itself grows; neo's
        // setRowExtraHeights() would add room below the row instead
        extras.forEach((extra, key) => (all || me.rowExtras.get(key) !== extra) && heights.set(ids.get(key), me.rowHeight + extra));

        // RowGeometry can't forget a height: a former banded row gets the row height (again after a
        // density change)
        me.sizedRows.forEach((id, key) => !extras.has(key) && (all || me.rowExtras.has(key)) && heights.set(id, me.rowHeight));
        extras.forEach((extra, key) => me.sizedRows.set(key, ids.get(key)));

        // forget rows that left the store once they got the row height back
        const present = new Set(records.map(record => String(body.getRecordId(record))));
        me.sizedRows.forEach((id, key) => !extras.has(key) && !present.has(key) && me.sizedRows.delete(key));

        me.groupStarts     = new Set(starts.keys());
        me.groupMembers    = members;
        me.collapsedStarts = collapsed;
        me.hiddenRows      = hidden;
        me.rowExtras       = extras;

        const hadSummaries = me.summaryRows.size > 0;
        me.summaryRows = summaries;

        heights.size && view.setRowHeights(heights);
        me.autoHeight && me.fitHeight();

        // the rows that gained or lost a band render again; summary values may have changed
        // a groupRenderer may read every record of its group (records)
        (changed || all || hadSummaries || summaries.size || me.groupRenderer && starts.size) && view.createViewData(false, true)
    }

    /**
     * @summary Collapses or expands a group (collapsibleGroups).
     * @param {*} value the group field's value
     * @param {Boolean} [collapse] true collapses, false expands, left out toggles
     */
    toggleGroup(value, collapse) {
        const me  = this,
              key = GridPanel.groupKey(value);

        collapse = collapse ?? !me.collapsedGroups.has(key);
        // known: a group expanded before its first load is not collapsed by startCollapsed then
        me.knownGroups.add(key);
        collapse ? me.collapsedGroups.add(key) : me.collapsedGroups.delete(key);
        me.updateGroups()
    }

    /**
     * @summary Expands a group, also one that is not loaded yet (ExtJS GroupingView.toggleGroup(id, true)).
     * @param {*} value the group field's value
     */
    expandGroup(value) {
        this.toggleGroup(value, false)
    }

    /**
     * @summary Forgets which groups were collapsed: another group field or store.
     * @protected
     */
    resetGroupState() {
        this.knownGroups     = new Set();
        this.collapsedGroups = new Set()
    }

    /**
     * @summary A click on a collapsible group header, or Enter / Space on it, toggles its group.
     * @param {Object} data neo DOM event
     * @protected
     */
    onGroupHeaderEvent(data) {
        const me     = this,
              header = data.path?.find(node => node.cls?.includes('go-grid-group-header')),
              row    = header && Neo.getComponent(header.id.replace(/__group$/, ''));

        if (!me.collapsibleGroups || !row?.record || (data.type === 'keydown' && data.key !== 'Enter' && data.key !== ' ')) {
            return
        }

        me.toggleGroup(GridPanel.fieldValue(row.record, me.groupBy))
    }

    /**
     * @summary Whether a column has a summary (summaryType or summaryRenderer) and the grid shows one.
     * @returns {Boolean}
     */
    hasSummaries() {
        return !!(this.groupSummary || this.gridSummary)
    }

    /**
     * @summary Summary values of some records by column dataField (ExtJS GridSummary.calculate()):
     * each column's `summaryType` (a name of GridPanel.summaryTypes or a function
     * (value, record, dataField, data) => value) folds the records in turn.
     * @param {Object[]} records
     * @returns {Object} dataField → value; summaryType functions may keep their own keys in it
     */
    summaryData(records) {
        const data    = {},
              columns = this.allColumns.filter(column => column.summaryType && column.dataField);

        records.forEach(record => columns.forEach(({dataField, summaryType}) => {
            const fn = typeof summaryType === 'function' ? summaryType : GridPanel.summaryTypes[summaryType];
            fn && (data[dataField] = fn(data[dataField], record, dataField, data))
        }));

        return data
    }

    /**
     * @summary Adds the summary lines (subtotal of a group, total of the grid) below the cells of the row that
     * ends them, one cell per rendered column at the column's place. The band is always the last child
     * (removeDom when not needed): neo keeps the DOM order of a row's cells stable.
     * @param {Neo.grid.Row} row
     * @protected
     */
    decorateSummaryRow(row) {
        let me       = this,
            {record} = row,
            vdom     = row.vdom;

        if (!record || !Array.isArray(vdom.cn)) {
            return
        }

        const lines = me.summaryRows.get(String(row.parent.getRecordId(record))) || [],
              // neo places a cell by insetInlineStart (RTL)
              cells = vdom.cn.filter(cell => cell.data?.field && cell.style?.insetInlineStart && cell.style.display !== 'none');

        vdom.cls = (vdom.cls || []).filter(cls => !cls.startsWith('go-grid-summary-'));
        lines.length && vdom.cls.push('go-grid-summary-' + lines.length);

        vdom.cn.push({
            id       : row.id + '__summary',
            cls      : ['go-grid-summary'],
            removeDom: !lines.length,
            cn       : lines.map((line, i) => ({
                id : `${row.id}__summary-${i}`,
                cls: ['go-grid-summary-line', 'go-grid-summary-line-' + line.type],
                cn : cells.map((cell, j) => ({
                    id   : `${row.id}__summary-${i}-${j}`,
                    cls  : ['go-grid-summary-cell', ...(cell.cls || []).filter(cls => ['neo-right', 'neo-center', 'neo-last-column', 'neo-locked-start', 'neo-locked-end', 'neo-locked-start-last-column'].includes(cls))],
                    // the column's inset (GridPanel.scss)
                    'aria-colindex': cell['aria-colindex'],
                    style: {insetInlineStart: cell.style.insetInlineStart, width: cell.style.width, ...(cell.style.visibility ? {visibility: cell.style.visibility} : {})},
                    html : me.renderSummary(me.allColumns.find(column => column.dataField === cell.data.field), line)
                }))
            }))
        })
    }

    /**
     * @summary HTML of a column's summary cell: its summaryRenderer({value, data, records, type, column}),
     * else the value (numbers in the user's format), empty for a column without a summary.
     * @param {Object} column
     * @param {Object} line {type: 'group'|'grid', data, records}
     * @returns {String} HTML
     * @protected
     */
    renderSummary(column, {type, data, records}) {
        if (!column || !(column.summaryType || column.summaryRenderer)) {
            return ''
        }

        const value = data[column.dataField];

        try {
            if (column.summaryRenderer) {
                return column.summaryRenderer({value, data, records, type, column}) ?? ''
            }

            if (typeof value === 'number') {
                return Number.isInteger(value) ? String(value) : formatNumber(value)
            }

            return escapeHtml(value ?? '')
        } catch (e) {
            console.error('Summary renderer', e);
            return ''
        }
    }

    /**
     * @summary A header sort goes into the state; grouped, the group field stays the first sorter
     * (GOUI Table.sort)
     * @param {Object} opts
     * @protected
     */
    onSortColumn(opts) {
        let me      = this,
            field   = me.groupBy,
            {store} = me;

        // a header click; restoreColumnState() and setGroupBy() set the sorters themselves
        me.sortTouched = true;
        me.stateId && me.saveColumnStateSoon();

        if (!field || store.sorters?.[0]?.property !== field) {
            return super.onSortColumn(opts)
        }

        const group = store.sorters[0];

        // tri-state sorting cleared a column: the groups stay
        if (!opts.direction) {
            store.sorters = [group];
            me.removeSortingCss(opts.property);
            return
        }

        store.sorters = opts.property === field
            ? [{property: field, direction: opts.direction}, ...store.sorters.slice(1)]
            : [group, {property: opts.property, direction: opts.direction}];

        me.removeSortingCss(opts.property)
    }

    /**
     * @summary Groups the rows by a field (its sorter goes first, ascending), or no longer with null;
     * saved in the state. Needs enableGrouping (or a configured groupBy) for the group headers.
     * @param {String|null} field dataField
     */
    setGroupBy(field) {
        let me      = this,
            {store} = me;

        field = field || null;

        // content-sized rows: the row geometry may still be loading, onRowGeometryChange() lays the groups out then
        if (field === me.groupBy || !(me.view?.contentSizedRows || me.view?.rowGeometry)) {
            return
        }

        const old  = me.groupBy,
              rest = (store.sorters || []).filter(s => s.property !== field && s.property !== old)
                  .map(({property, direction}) => ({property, direction}));

        me.groupBy     = field;
        me.sortTouched = true;
        me.resetGroupState();
        me.groupListeners || me.initGroups();

        // a JmapStore sorts on the server: the sorters change reloads it, the load updates the groups
        store.sorters = field ? [{property: field, direction: 'ASC'}, ...rest] : rest;
        me.syncSortCss();
        me.updateGroups();
        me.saveColumnState()
    }

    /**
     * @summary Header sort arrows as the store's sorters (a sort set from code or the state), or as `sorters`
     * (a grid sorted elsewhere, GO.list.ActionTable).
     * @param {Object[]} [sorters] [{property (dataField), direction}]
     * @protected
     */
    syncSortCss(sorters = this.store?.sorters || []) {

        (this.headerWrapper?.getToolbars() || []).flatMap(toolbar => toolbar.items || []).forEach(button => {
            const sorter = sorters.find(s => s.property === button.dataField),
                  value  = sorter ? (sorter.direction === 'DESC' ? 'DESC' : 'ASC') : null;

            if (button.isSorted === value || !button.removeSortingCss) {
                return
            }

            // not through isSorted: its afterSet fires `sort`, which would sort the store again
            if (value) {
                button._isSorted = value;
                button.removeAddCls(['neo-sort-hidden', value === 'ASC' ? 'neo-sort-desc' : 'neo-sort-asc'], value === 'ASC' ? 'neo-sort-asc' : 'neo-sort-desc')
            } else {
                button.removeSortingCss()
            }
        })
    }

    /**
     * @summary Renders every row again, e.g. after names in renderers were loaded
     */
    refreshRows() {
        this.view?.createViewData(false, true);
        // a tile made from the columns reads the same names
        this.phoneListView?.refreshTiles()
    }

    /**
     * @returns {Object[]} selected records
     */
    getSelectedRecords() {
        const sm = this.view?.selectionModel;
        const {body, hiddenRows} = this;

        // rows of a collapsed group are not on screen: arrow keys can still select one
        return (sm?.selectedRows || []).map(id => this.store.get(id))
            .filter(record => record && !(hiddenRows.size && body && hiddenRows.has(String(body.getRecordId(record)))))
    }

    /**
     * @summary px of dp(1) for the widths in the state: the root font as for the config widths (GOUI: rem, also the
     * mobile density on a phone), the desktop density when the window can't be measured
     * @param {String} windowId
     * @returns {Promise<Number>}
     */
    static async stateDp(windowId) {
        return await dpPixels(windowId) || dpSize(windowId)
    }

    /**
     * @summary Column configs for neo: copies (neo's createColumns() changes them) without our keys,
     * sized so the rows fill the grid's width (see the class comment, "Column sizing"). A column class's static
     * columnDefaults(config) (GO.grid.DateColumn) goes under the config: the header button reads it too.
     * @param {Object[]} columns
     * @param {Object} [options]
     * @param {String|Boolean|null} [options.autoExpandColumn] dataField of the column that fills the
     * rest; false: no column fills (a grid created hidden, where a flex column gets no width)
     * @param {Boolean} [options.forceFit] the columns share the width by their widths
     * @param {Number} [options.dp=1] px of dp(1): configured widths are dp, a resized width is px
     * @param {String|null} [options.frozenColumn] key of the last frozen column: it and the columns before it
     * are locked at the start with a fixed width; a center column always stays (forceFit: none)
     * @returns {Object[]}
     */
    static visibleColumns(columns, {autoExpandColumn = null, forceFit = false, dp = 1, frozenColumn = null} = {}) {
        const px      = value => value > 0 ? Math.round(value * dp) : value,
              shown   = columns.filter(column => !column.hidden),
              last    = frozenColumn && !forceFit ? GridPanel.frozenEnd(columns, columns.findIndex(column => GridPanel.columnKey(column) === frozenColumn)) : -1,
              frozen  = shown.filter(column => !column.locked && columns.indexOf(column) <= last);

        // neo keeps a stale center header without a center column (setColumnHidden())
        frozen.length && frozen.length === shown.filter(column => !column.locked).length && frozen.pop();

        const visible = shown.map(({hidden, hideable, resized, stateKey, goCustomField, menuText, ...column}, i) => {
                  const sized = {...(column.module || GridPanel.columnTypes[column.type])?.columnDefaults?.(column), ...column},
                        // a check column holds a 20px box (CheckColumn.scss): its width stays px, or a narrow last one
                        // puts the ⋮ over its header box
                        fixed = GridPanel.isCheckColumn(column);
                  'width' in sized && !resized && !fixed && (sized.width = px(sized.width));
                  'minWidth' in sized && !fixed && (sized.minWidth = px(sized.minWidth));

                  // as GOUI freezeUpTo(): a frozen column gets a fixed width
                  if (frozen.includes(shown[i])) {
                      sized.locked = 'start';
                      (sized.flex || !(sized.width > 0)) && (sized.width = sized.minWidth || sized.width || px(GridPanel.FLEX_MIN_WIDTH));
                      delete sized.flex
                  }

                  return sized
              }),
              flexing = column => column.flex && column.flex !== 'none',
              // a column of icons (row ⋮, check box, GO.grid.CheckColumn) keeps its width, a
              // column the user resized keeps the width the user gave it
              center  = visible.filter((column, i) => !column.locked && column.text && !shown[i].resized && !GridPanel.isCheckColumn(column));

        if (forceFit) {
            // weights by width, also for a configured flex column (flex 1 next to width 100 would be 1:100)
            center.forEach(column => column.flex = column.width > 0 ? column.width : px(GridPanel.FLEX_MIN_WIDTH))
        } else if (autoExpandColumn !== false) {
            const fill = center.find(column => column.dataField === autoExpandColumn) ||
                (visible.some(column => !column.locked && flexing(column)) ? null : center.at(-1));

            fill && Object.assign(fill, {flex: 1, minWidth: fill.minWidth || fill.width})
        }

        return visible
    }

    /**
     * @summary A GO.grid.CheckColumn: its width stays px (a 20px box), not dp.
     * @param {Object} column column config
     * @returns {Boolean}
     */
    static isCheckColumn(column) {
        return column.type === 'check' || column.module === CheckColumn
    }

    /**
     * @summary The last frozen column when freezing up to `index`: a header group stays in one region (neo would draw
     * its cell in both).
     * @param {Object[]} columns allColumns
     * @param {Number} index
     * @returns {Number} -1: none
     */
    static frozenEnd(columns, index) {
        while (index > -1 && columns[index].headerGroup && columns[index + 1]?.headerGroup?.id === columns[index].headerGroup.id) {
            index++
        }

        return index
    }

    /**
     * @summary A record's value of a field, also a dotted one ('customFields.status').
     * @param {Object} record
     * @param {String} field
     * @returns {*}
     */
    static fieldValue(record, field) {
        return field.split('.').reduce((value, key) => value?.[key], record)
    }

    /**
     * @summary Resolves header groups `{text, columns: [...]}` (ExtJS grouped headers) into their columns, each carrying
     * the group as `headerGroup`: neo draws the group row above them, while hiding, widths, the state and the column
     * menu work per column. An entry without `columns` passes through.
     *
     *     columns: [{dataField: 'date', text: t('Date')}, {text: t('Fuel'), columns: [{dataField: 'fuelRob', text: t('ROB')}, ...]}]
     * @param {Object[]} columns
     * @returns {Object[]}
     */
    static flattenGroups(columns) {
        return columns.flatMap(entry => {
            if (!Array.isArray(entry?.columns)) {
                return [entry]
            }

            const {columns: children, id, locked, text} = entry,
                  // unique per grid: neo's group cell takes its DOM id from it, also with an id of the config
                  headerGroup = {id: Neo.getId(id || 'go-header-group'), text: text ?? ''};

            // as neo: nested groups take the outer one; the group's `locked` replaces its columns' own, so the group
            // stays in one region
            return GridPanel.flattenGroups(children).map(child => {
                const column = {...child, headerGroup};

                locked ? column.locked = locked : delete column.locked;
                return column
            })
        })
    }

    /**
     * @param {Object} column
     * @returns {String}
     */
    static columnKey(column) {
        return column.stateKey || column.dataField
    }

    /**
     * @summary Header menu, keys, groups, entity actions, custom field columns and the column state.
     */
    async onConstructed() {
        super.onConstructed();

        let me = this;

        // no browser menu on the header: the column menu replaces it
        Neo.main.DomEvents.registerPreventDefaultTargets({
            name    : 'contextmenu',
            cls     : ['go-grid-header'],
            windowId: me.windowId
        });

        // the wrapper holds the header of every region (locked start, center, locked end)
        me.headerWrapper?.addCls('go-grid-header');
        me.syncHideHeaders();
        me.headerWrapper?.addDomListeners({contextmenu: me.onHeaderContextMenu, scope: me});
        me.addDomListeners({keydown: me.onGridKeyDown, scope: me});
        me.multiSelect && me.initSelectAllKeys();
        me.collapsibleGroups && me.addDomListeners([
            {click  : me.onGroupHeaderEvent, delegate: '.go-grid-group-collapsible', scope: me},
            {keydown: me.onGroupHeaderEvent, delegate: '.go-grid-group-collapsible', scope: me}
        ]);

        // every grid: a list of tiles on a phone; made at once when asked for (modules call getPhoneList() early), else on
        // the first phone-wide report, so a desktop grid adds no list
        me.phoneList !== false && me.initPhoneList(me.phoneList == null && !me.navigateOnRowClick);

        me.navigateOnRowClick && me.on('rowClick', me.onNavigateRowClick, me);
        me.navigateOnRowClick && me.addCls('go-grid-navigate');
        me.addDomListeners({click: me.onRowActionEvent, delegate: '.go-row-action', scope: me});
        // a store without scrollLoad has no more to load (JmapStore.hasMore()); an autoHeight grid with showMore
        // shows its end at once (a link card): it loads more on "Show more..." only, as ExtJS showMoreLoader
        me.body?.on('scrollEdge', () => !(me.autoHeight && me.showMore) && me.store?.scrollLoad && me.store.loadMore?.().catch(() => {}));

        me.decorateHeader();

        me.initGridTrait();

        // what switchState() returns to when a state has no sort or grouping of its own
        me.defaultSort    = (me.store?.sorters || []).map(({property, direction}) => ({property, direction}));
        me.defaultGroupBy = me.groupBy;
        me.defaultFrozenColumn = me.frozenColumn;

        // rows that render a group band, a custom field row color or a rowCls
        // (autoHeight: the hook refits after neo measured a wrapText row)
        me.hookRows = !!(me.groupBy || me.enableGrouping || me.customFieldsEntity || me.rowCls || me.rowColor || me.rowDisabled || me.hasSummaries() || me.autoHeight);
        me.hookRows && me.hookBodies();
        me.hookAvailableRows();

        // autoHeight follows the store through the group listeners, grouped or not
        (me.groupBy || me.enableGrouping || me.hasSummaries() || me.autoHeight) && me.initGroups();

        // content-sized rows: neo attaches the row geometry after a lazy import, the groups wait for it
        me.view?.on('rowGeometryChange', me.onRowGeometryChange, me);

        // a header drag commits through the columns collection (kept when the columns are set again). Not enumerable:
        // the collection is serialized (Neural Link), a function in its own properties can't be cloned
        const columns = me.columns,
              move    = columns?.moveHeaders;

        move && Object.defineProperty(columns, 'moveHeaders', {configurable: true, writable: true, value(...args) {
            const result = move.apply(this, args);
            me.onColumnsMoved();
            return result
        }});

        me.entityActions && me.initEntityActions();

        me.measureRowHeight();

        // the store's first load waits for the saved sort (JmapStore.loadHold): one query with it, as GO 26.
        // Set before the first await of onConstructed, released in any case (a local: destroy() clears members)
        let release;
        me.stateId && me.store && (me.store.loadHold = new Promise(resolve => release = me.releaseLoads = resolve));

        try {
            // before the state: it may show or resize them
            me.customColumnsLoaded = me.customFieldsEntity ? me.addCustomFieldColumns() : null;
            await me.customColumnsLoaded;

            // saveColumnState() waits for it: a sort clicked meanwhile must not save the defaults over the state
            me.stateRestoring = !me.isDestroyed && me.stateId ? me.restoreColumnState() : null;
            await me.stateRestoring
        } finally {
            release?.()
        }
    }

    /**
     * @summary Appends the custom field columns of customFieldsEntity
     * @protected
     */
    async addCustomFieldColumns() {
        let me = this,
            columns;

        try {
            columns = await createCustomFieldColumns(me.customFieldsEntity)
        } catch (e) {
            console.error('Custom field columns', e);
            return
        }

        if (me.isDestroyed) {
            return
        }

        // names of user, group and contact fields
        const loadNames = () => me.loadCustomFieldNames();

        // the store can outlive the grid (a module view closed with its panel): removed in destroy()
        me.customFieldNameListeners = {load: loadNames, loadMore: loadNames};
        me.customFieldNameStore     = me.store;
        me.store.on(me.customFieldNameListeners);

        if (!columns.length) {
            return
        }

        // shown fields would squeeze a flex column (the name) to nothing: scroll instead
        [me.allColumns, me.defaultColumns].forEach(list => list.forEach(column => {
            column.flex && !column.minWidth && (column.minWidth = GridPanel.FLEX_MIN_WIDTH)
        }));

        me.allColumns.push(...columns.map(column => ({hideable: true, ...column})));
        me.defaultColumns.push(...columns.map(column => ({hideable: true, ...column})));

        await me.applyColumns();
        me.loadCustomFieldNames()
    }

    /**
     * @summary Loads the names that the visible user, group and contact columns show, then renders
     * the rows again
     * @protected
     */
    async loadCustomFieldNames() {
        if (this.isDestroyed) {
            return
        }

        let me     = this,
            fields = me.allColumns.filter(c => c.goCustomField && !c.hidden).map(c => c.goCustomField);

        if (!fields.length || !me.store?.items?.length) {
            return
        }

        (await loadCustomFieldNames(fields, me.store.items)) && !me.isDestroyed && me.view?.createViewData(false, true)
    }

    /**
     * @summary Delete / ctrl+Backspace → `deleteKey`, Enter → `enterKey` (not while typing in a field, Enter
     * not with cellEditing: it edits the selected cell).
     * `deleteKey` also gets `ctrlKey`: ctrl (or cmd) + Delete, e.g. delete instead of trash
     * @param {Object} data neo DOM event
     * @protected
     */
    onGridKeyDown(data) {
        // DomEvents serialises tag names in lower case; any editable node on the path counts
        const editable = (data.path || [data.target]).some(node =>
            ['input', 'textarea', 'select'].includes(node?.tagName) || node?.isContentEditable ||
            node?.cls?.includes('go-grid-group-collapsible') ||   // the key toggles the group (onGroupHeaderEvent())
            node?.cls?.includes('go-row-action') ||                // the key clicks the action button of its own row
            node?.cls?.includes('go-check-column'));               // the key clicks (toggles) the check box (GO.grid.CheckColumn)

        // Enter edits the selected cell (GO.grid.CellEditing)
        if (editable || (data.key === 'Enter' && this.cellEditing)) {
            return
        }

        const isDelete = data.key === 'Delete' || (data.key === 'Backspace' && (data.ctrlKey || data.metaKey)),
              name     = isDelete ? 'deleteKey' : (data.key === 'Enter' ? 'enterKey' : null),
              records  = name ? this.getSelectedRecords() : [];

        records.length && this.fire(name, isDelete
            ? {records, ctrlKey: data.key === 'Delete' && !!(data.ctrlKey || data.metaKey)}
            : {records})
    }

    /**
     * @summary Ctrl/Cmd+A selects every loaded row while the focus is in the grid (not in a field): the
     * main-thread addon WS/HotKeys prevents the browser's select-all of the page text, which the App
     * worker cannot do after the fact.
     * @protected
     */
    async initSelectAllKeys() {
        const me = this;

        me.selectAllKeys = true;
        // its own combination only: a grid's goHotKey bubbles through the grids and views around it
        me.addDomListeners({goHotKey: data => data.id === me.id && me.selectAllRecords(), scope: me});

        try {
            await Neo.Main.importAddon({name: 'WS/HotKeys', windowId: me.windowId});
            me.isDestroyed || await Neo.ns('GO.main.addon.HotKeys').register({id: me.id, combos: ['Ctrl+KeyA', 'Meta+KeyA'], within: true, windowId: me.windowId})
        } catch (e) {
            console.warn('GO.grid.GridPanel: no Ctrl+A', e)
        }
    }

    /**
     * @summary Aligns the header buttons of every region and hooks their width (state). Header
     * buttons are created again whenever the columns change.
     * @protected
     */
    decorateHeader() {
        let me = this;

        (me.headerWrapper?.getToolbars() || []).flatMap(toolbar => toolbar.items || []).forEach(button => {
            // GOUI aligns a column's header like its cells; neo's header buttons get no class for it
            button.cellAlign && button.cellAlign !== 'left' && button.addCls('go-align-' + button.cellAlign);

            // a drag on the header's resize handle ends in button.width = …
            if (!button.goWidthHooked) {
                const afterSetWidth = button.afterSetWidth;

                button.goWidthHooked = true;
                button.afterSetWidth = function(value, oldValue) {
                    afterSetWidth.call(this, value, oldValue);
                    me.onColumnResize(this, value)
                }
            }
        })
    }

    /**
     * @summary Replaces the configured columns after construction, e.g. columns that come from loaded records (a
     * column per active content). Custom field columns stay at the end; a column with the key (`stateKey` or
     * `dataField`) of a shown one keeps its hidden flag and width; the stored state (`stateId`) applies to the new
     * ones as on construction.
     *
     *     await grid.setColumns([...fixedColumns, ...contents.map(c => ({dataField: 'qty_' + c.id, text: c.name}))])
     * @param {Object[]} columns column configs, as the `columns` config
     * @returns {Promise<void>}
     */
    async setColumns(columns) {
        let me = this;

        // custom field columns are appended once they loaded
        await me.customColumnsLoaded;

        if (me.isDestroyed) {
            return
        }

        // saveColumnState() waits for it: a save due meanwhile must not store the new columns' defaults over the state
        me.stateRestoring = me.replaceColumns(columns);
        await me.stateRestoring
    }

    /**
     * @summary setColumns() once the custom field columns are there: the new columns, then the stored state.
     * @param {Object[]} columns
     * @returns {Promise<void>}
     * @protected
     */
    async replaceColumns(columns) {
        let me = this;

        // a drag that ended just now: take its order before the headers are rebuilt from allColumns
        if (me.columnOrderTimer) {
            clearTimeout(me.columnOrderTimer);
            me.columnOrderTimer = null;
            me.syncColumnOrder()
        }

        const custom  = me.defaultColumns.filter(column => column.goCustomField),
              current = new Map(me.allColumns.map(column => [GridPanel.columnKey(column), column])),
              all     = GridPanel.flattenGroups(columns).map(column => ({hideable: true, hidden: false, ...(column.selection ? CheckColumn.selectionDefaults : null), ...column}));

        // as addCustomFieldColumns(): shown fields would squeeze a flex column to nothing
        custom.length && all.forEach(column => column.flex && !column.minWidth && (column.minWidth = GridPanel.FLEX_MIN_WIDTH));

        me.defaultColumns = [...all, ...custom].map(column => ({...column}));
        me.allColumns     = [...all, ...custom].map(column => {
            const shown = current.get(GridPanel.columnKey(column)),
                  copy  = {...column};

            if (shown) {
                copy.hidden = shown.hidden;

                // a width the user dragged (as restoreColumnState())
                if (shown.resized) {
                    copy.width   = shown.width;
                    copy.resized = true;
                    delete copy.flex
                }
            }

            return copy
        });

        // an order the user dragged: the kept columns keep it, new ones take their configured place
        me.touchedColumns?.has('#order') && (me.allColumns = GridPanel.orderColumns(me.allColumns, [...current.keys()], GridPanel.columnKey));

        // the kept hidden flags may hide every new center column
        GridPanel.keepCenterColumn(me.allColumns);

        await me.applyColumns();

        // the summary lines of the new columns' summaryType
        !me.isDestroyed && me.hasSummaries() && me.groupListeners && me.updateGroups();

        if (!me.isDestroyed && me.stateId) {
            await me.restoreColumnState()
        }
    }

    /**
     * @summary A center column stays visible (see setColumnHidden()): shows the first one when all are hidden.
     * @param {Object[]} columns allColumns, changed in place
     * @returns {Boolean} whether it showed one
     * @protected
     */
    static keepCenterColumn(columns) {
        const center = columns.filter(c => !c.locked),
              pool   = center.length ? center : columns;

        if (pool.length && !pool.some(c => !c.hidden)) {
            pool[0].hidden = false;
            return true
        }

        return false
    }

    /**
     * @summary Shows the visible columns of allColumns, sized (visibleColumns()).
     * @protected
     */
    async applyColumns() {
        let me = this;

        me.columns = GridPanel.visibleColumns(me.allColumns, me);

        // header.Toolbar#createItems() runs in afterSetColumns()
        await me.timeout(60);

        !me.isDestroyed && me.decorateHeader();
        // encrypted custom field values copy on click (customfields/types.mjs), also in a body a freeze added
        !me.isDestroyed && me.allColumns.some(column => column.goCustomField?.type === 'EncryptedText') &&
            [me.body, me.bodyStart, me.bodyEnd].filter(body => body && !body.goCopyOnClick).forEach(body => {
                body.goCopyOnClick = true;
                copyOnClick(body)
            });
        // a tile made from the columns follows hidden and moved columns
        !me.isDestroyed && me.phoneListView?.refreshTiles()
    }

    /**
     * @summary Hides or shows a hideable column and saves the state; the last visible center
     * column stays.
     * @param {String} key column key (stateKey or dataField)
     * @param {Boolean} hidden
     */
    async setColumnHidden(key, hidden) {
        let me     = this,
            column = me.allColumns.find(c => GridPanel.columnKey(c) === key);

        if (!column || !column.hideable || column.hidden === hidden) {
            return
        }

        // never hide the last visible center column: neo keeps the stale center header without one
        if (hidden && (me.allColumns.filter(c => !c.hidden).length < 2 ||
            (!column.locked && me.allColumns.filter(c => !c.hidden && !c.locked).length < 2))) {
            return
        }

        column.hidden = hidden;
        me.touchedColumns.add(key);

        await me.applyColumns();
        me.saveColumnState();

        // a shown user / group / contact column
        !hidden && column.goCustomField && me.loadCustomFieldNames()
    }

    /**
     * @param {Object} data contextmenu dom event
     * @protected
     */
    onHeaderContextMenu(data) {
        const node   = data.path?.find(node => node.cls?.includes('neo-grid-header-button')),
              button = node && Neo.getComponent(node.id);

        button ? this.showHeaderMenu(button) : this.showColumnMenu(this.headerToolbar.id)
    }

    /**
     * @summary GO 6.8 column header menu: sort ascending / descending, group (enableGrouping), then the columns
     * @param {Neo.grid.header.Button} button
     */
    showHeaderMenu(button) {
        let me     = this,
            items  = me.columnMenuItems(),
            column = me.allColumns.find(c => c.dataField === button.dataField);

        // GOUI Table freezeColumns; a center column stays (visibleColumns())
        if (me.freezeColumns && !me.forceFit && column?.text && !column.locked) {
            const index = GridPanel.frozenEnd(me.allColumns, me.allColumns.indexOf(column));

            items.unshift({
                text    : t('Freeze up to here'),
                icon    : 'keep',
                disabled: !me.allColumns.some((c, i) => i > index && !c.hidden && !c.locked),
                handler : () => me.freezeUpTo(GridPanel.columnKey(column))
            }, {
                text    : t('Unfreeze columns'),
                icon    : 'keep_off',
                disabled: !me.frozenColumn,
                handler : () => me.freezeUpTo(null)
            }, {separator: true})
        }

        if (me.enableGrouping) {
            const group = [];

            // not an icon column (row ⋮) or one the store can't sort by: grouping sorts by it
            column && column.groupable !== false && column.sortable !== false && column.text && column.dataField !== me.groupBy && group.push({
                text   : t('Group by this field'),
                icon   : 'format_list_bulleted',
                handler: () => me.setGroupBy(column.dataField)
            });

            me.groupBy && group.push({
                text   : t("Don't group"),
                icon   : 'format_list_bulleted',
                handler: () => me.setGroupBy(null)
            });

            group.length && items.unshift(...group, {separator: true})
        }

        if (button.sortable) {
            items.unshift({
                text   : t('Sort ascending'),
                icon   : 'arrow_upward',
                handler: () => {button.isSorted = 'ASC'}
            }, {
                text   : t('Sort descending'),
                icon   : 'arrow_downward',
                handler: () => {button.isSorted = 'DESC'}
            }, {separator: true})
        }

        me.showHeaderMenuList(button.id, items)
    }

    /**
     * @summary GOUI Table.freezeUpTo(): the columns up to and including this one stick at the start when the rows
     * scroll sideways; saved in the state. Refused with a notice when they would take over 75% of the grid.
     * @param {String|null} key column key (stateKey or dataField), null: unfreeze
     * @returns {Promise<void>}
     */
    async freezeUpTo(key) {
        let me      = this,
            stateId = me.stateId,
            columns = me.allColumns;

        const keyOf  = GridPanel.columnKey,
              end    = key ? GridPanel.frozenEnd(columns, columns.findIndex(column => keyOf(column) === key)) : -1,
              prev   = me.frozenColumn ? GridPanel.frozenEnd(columns, columns.findIndex(column => keyOf(column) === me.frozenColumn)) : -1,
              // a column without a configured width (flex, auto): GOUI autoWidth
              auto   = column => {
                  const config = me.defaultColumns.find(c => keyOf(c) === keyOf(column));
                  return !!config && (!!config.flex || !(config.width > 0))
              },
              frozen = columns.filter((column, i) => !column.hidden && !column.locked && i <= end);
        let widths = new Map();

        if (frozen.length) {
            // the columns that stay in view: frozen, locked by their config (start and end)
            const fields  = columns.filter(column => !column.hidden && (column.locked || frozen.includes(column))).map(column => column.dataField),
                  buttons = (me.headerWrapper?.getToolbars() || []).flatMap(toolbar => toolbar.items || []).filter(button => fields.includes(button.dataField)),
                  [grid, ...rects] = await me.getDomRect([me.id, ...buttons.map(button => button.id)]).catch(() => []);

            // destroyed, or switchState() took over meanwhile
            if (me.isDestroyed || stateId !== me.stateId) {
                return
            }

            widths = new Map(buttons.map((button, i) => [button.dataField, rects[i]?.width || 0]));

            // as GOUI: leave room to scroll the other columns
            if (grid?.width && [...widths.values()].reduce((sum, width) => sum + width, 0) > grid.width * .75) {
                notify(me, t('The frozen columns are too wide for the available space'));
                return
            }
        }

        columns.forEach((column, i) => {
            if (column.hidden || column.locked || !auto(column)) {
                return
            }

            if (i <= end && !column.resized && widths.get(column.dataField)) {
                // as GOUI: a frozen column keeps the width it had (neo needs a fixed one in a locked region)
                column.width   = Math.round(widths.get(column.dataField));
                column.resized = true;
                delete column.flex;
                delete column.autoWidth;
                me.touchedColumns.add(keyOf(column))
            } else if (i > end && i <= prev && column.resized) {
                // no longer frozen: it sizes as configured again, and saves so (autoWidth)
                const {width, flex} = me.defaultColumns.find(c => keyOf(c) === keyOf(column));

                width === undefined ? delete column.width : (column.width = width);
                flex  === undefined ? delete column.flex  : (column.flex  = flex);
                delete column.resized;
                column.autoWidth = true;
                me.touchedColumns.add(keyOf(column))
            }
        });

        me.frozenColumn = key || null;
        me.touchedColumns.add('#frozen');

        await me.applyColumns();
        !me.isDestroyed && me.saveColumnState()
    }

    /**
     * @summary Checkable list of the hideable columns (GO 6.8 "Columns", GOUI column menu)
     * @param {String} target DOM id to align the menu to
     */
    showColumnMenu(target) {
        this.showHeaderMenuList(target, this.columnMenuItems())
    }

    /**
     * @summary The ⋮ of the last header (GO.grid.HeaderButton): opens the column menu, or closes it
     * when it is open, also when the press on the ⋮ already closed it (focus left the menu).
     * @param {String} target DOM id of the header button
     */
    toggleColumnMenu(target) {
        const me = this;

        if (me.headerMenuTarget === target && Date.now() - (me.headerMenuClosedAt || 0) < 500) {
            me.headerMenuClosedAt = 0;
            return
        }

        me.showHeaderMenuList(target, me.columnMenuItems(), true)
    }

    /**
     * @summary Shows a header menu; one is open at a time, and the same target again closes it (the ⋮
     * clicked twice). Escape and a click outside close it (MenuList).
     * @param {String} target DOM id to align the menu to
     * @param {Object[]} items
     * @param {Boolean} [toggle=false] an open menu of the same target closes instead (toggleColumnMenu())
     * @protected
     */
    showHeaderMenuList(target, items, toggle = false) {
        let me      = this,
            open    = me.openHeaderMenu,
            wasOpen = !!open && !open.isDestroyed;

        me.openHeaderMenu = null;
        // hidden, not destroyed: a floating menu leaves its DOM behind on destroy(); showAt() menus
        // destroy themselves once unmounted
        wasOpen && (open.hidden = true);

        if (toggle && wasOpen && me.headerMenuTarget === target) {
            return
        }

        const menu = MenuList.showAt({appName: me.appName, target, windowId: me.windowId, items});

        // a replaced menu closing late must not count as a close of this one
        menu.onClose = () => {
            if (me.openHeaderMenu === menu) {
                me.openHeaderMenu     = null;
                me.headerMenuClosedAt = Date.now()
            }
        };

        me.headerMenuTarget = target;
        me.openHeaderMenu   = menu
    }

    /**
     * @summary Menu items to show or hide the columns.
     * @returns {Object[]} a checkable item per hideable column
     * @protected
     */
    columnMenuItems() {
        let me = this;

        return me.allColumns.filter(column => column.hideable && (column.menuText || column.text)).map(column => ({
            // "Fuel ROB": a grouped column's own text repeats in other groups
            text   : [column.headerGroup?.text, column.menuText || column.text].filter(Boolean).join(' '),
            icon   : column.hidden ? 'check_box_outline_blank' : 'check_box',
            handler: () => me.setColumnHidden(GridPanel.columnKey(column), !column.hidden)
        }))
    }

    /**
     * @summary Keeps a dragged width (state) and drops a minWidth that would hold the header wider.
     * @param {Neo.grid.header.Button} button
     * @param {Number|String|null} width px
     * @protected
     */
    onColumnResize(button, width) {
        let me     = this,
            column = me.allColumns.find(c => c.dataField === button.dataField);

        width = parseInt(width, 10);

        // a configured width is dp, except a check column's, the button's px (visibleColumns())
        if (!column || !width || (column.resized || GridPanel.isCheckColumn(column) ? column.width : Math.round(column.width * (me.dp || 1))) === width) {
            return
        }

        // a filling column's minWidth (visibleColumns()) would keep the header wider than its cells
        parseInt(button.minWidth, 10) > width && (button.minWidth = null);

        // a resized flex column keeps its new width
        me.touchedColumns.add(GridPanel.columnKey(column));
        column.width   = width;
        column.resized = true;
        delete column.flex;

        me.saveColumnStateSoon()
    }

    /**
     * @summary Saves the state in 500ms, once for a run of changes (a drag, sort clicks).
     * @protected
     */
    saveColumnStateSoon() {
        const me = this;

        clearTimeout(me.saveStateTimer);
        me.saveStateTimer = setTimeout(() => {
            me.saveStateTimer = null;
            me.isDestroyed || me.saveColumnState()
        }, 500)
    }

    /**
     * @summary A header drag moved columns (neo 14.2: `columns.moveHeaders()`, hooked in onConstructed()): allColumns
     * follows the new order and the state keeps it.
     * @protected
     */
    onColumnsMoved() {
        const me = this;

        if (me.allColumns?.length) {
            clearTimeout(me.columnOrderTimer);
            me.columnOrderTimer = setTimeout(() => (me.columnOrderTimer = null, me.syncColumnOrder()), 100)
        }
    }

    /**
     * @summary Takes the order of neo's columns into allColumns; saves the state when it changed.
     * @protected
     */
    syncColumnOrder() {
        const me     = this,
              fields = (me.columns?.items || []).map(column => column.dataField);

        if (me.isDestroyed || !fields.length) {
            return
        }

        const ordered = GridPanel.orderColumns(me.allColumns, fields, column => column.dataField);

        if (ordered.some((column, i) => column !== me.allColumns[i])) {
            me.allColumns = ordered;

            // a column dragged across the frozen boundary: the last column neo shows frozen stays the boundary
            if (me.frozenColumn) {
                const shown = (me.columns.items || []).filter(column => column.locked === 'start').map(column => column.dataField),
                      last  = ordered.findLast(column => !column.locked && shown.includes(column.dataField));

                me.frozenColumn = last ? GridPanel.columnKey(last) : null;
                me.touchedColumns.add('#frozen')
            }

            // a state still loading keeps this order
            me.touchedColumns.add('#order');
            me.stateId && me.saveColumnStateSoon()
        }
    }

    /**
     * @summary Puts the columns named in `keys` in that order, in the places they had; the others
     * stay where they are (hidden columns, columns the state doesn't know).
     * @param {Object[]} columns
     * @param {String[]} keys
     * @param {Function} keyOf column => key
     * @returns {Object[]} a new array
     */
    static orderColumns(columns, keys, keyOf) {
        const index  = new Map(keys.map((key, i) => [key, i])),
              known  = columns.filter(column => index.has(keyOf(column))).sort((a, b) => index.get(keyOf(a)) - index.get(keyOf(b))),
              result = [...columns];
        let next = 0;

        columns.forEach((column, i) => index.has(keyOf(column)) && (result[i] = known[next++]));

        return result
    }

    /**
     * @summary The store's sorters as GOUI keeps them in the state: JMAP {property, isAscending}.
     * @returns {Object[]}
     * @protected
     */
    stateSort() {
        const {store} = this,
              sorters = (store?.sorters || []).filter(s => typeof s.property === 'string'),
              map     = store?.serverSortProperties || {};

        // the first server property of each sorter: not JmapStore's sortTieBreaker nor a mapping's tie-breakers
        return sorters.map(s => ({property: [].concat(map[s.property] || s.property)[0], isAscending: s.direction !== 'DESC'}))
    }

    /**
     * @summary Sorters of a GOUI state sort: server properties mapped back through serverSortProperties.
     * @param {Object[]} sort [{property, isAscending}]
     * @returns {Object[]} [{property, direction}]
     * @protected
     */
    sortersOfState(sort) {
        const map     = this.store?.serverSortProperties || {},
              reverse = new Map(Object.entries(map).map(([field, server]) => [[].concat(server)[0], field]));

        return (Array.isArray(sort) ? sort : []).filter(s => typeof s?.property === 'string').map(s => ({
            property : reverse.get(s.property) || s.property,
            direction: s.isAscending === false ? 'DESC' : 'ASC'
        }))
    }

    /**
     * @summary Applies the stored hidden columns and widths (stateId); a center column stays visible.
     * @protected
     */
    async restoreColumnState() {
        let me      = this,
            stateId = me.stateId;

        // a switchState() while they load: their state counts too
        await me.customColumnsLoaded;

        const state = await getState(stateId, me.windowId);

        // switchState() took over meanwhile: its own restore applies its state
        if (me.isDestroyed || stateId !== me.stateId) {
            return
        }

        let {columns} = state,
            changed   = false;

        !me.isDestroyed && me.restoreSortState(state);
        me.releaseLoads?.();

        if (me.isDestroyed) {
            return
        }

        // GOUI frozenColumn: null in the state unfreezes a configured one
        if ('frozenColumn' in state && !me.touchedColumns.has('#frozen') && (state.frozenColumn || null) !== (me.frozenColumn || null)) {
            me.frozenColumn = state.frozenColumn || null;
            changed         = true
        }

        if (!columns) {
            changed && await me.applyColumns();
            return
        }

        const dp = await GridPanel.stateDp(me.windowId);

        if (me.isDestroyed) {
            return
        }

        me.allColumns.forEach(column => {
            const saved = columns[GridPanel.columnKey(column)];

            // a change made while the state was loading wins
            if (!saved || me.touchedColumns.has(GridPanel.columnKey(column))) {
                return
            }

            if (typeof saved.hidden === 'boolean' && column.hideable && saved.hidden !== column.hidden) {
                column.hidden = saved.hidden;
                changed       = true
            }

            // GOUI keeps auto widths in its state too: only a width the user set counts
            if (saved.width && !saved.autoWidth && !saved.initialAutoWidth) {
                column.width   = Math.round(saved.width * dp);
                column.resized = true;
                delete column.flex;
                changed = true
            }
        });

        // GOUI columnSort: the order of the column keys
        if (Array.isArray(state.columnSort) && !me.touchedColumns.has('#order')) {
            const ordered = GridPanel.orderColumns(me.allColumns, state.columnSort, GridPanel.columnKey);

            if (ordered.some((column, i) => column !== me.allColumns[i])) {
                me.allColumns = ordered;
                changed       = true
            }
        }

        GridPanel.keepCenterColumn(me.allColumns);

        changed && !me.isDestroyed && await me.applyColumns();

        changed && !me.isDestroyed && me.loadCustomFieldNames()
    }

    /**
     * @summary The stored sort and group field (enableGrouping), unless the user sorted meanwhile.
     * @param {Object} state
     * @protected
     */
    restoreSortState(state) {
        const me      = this,
              {store} = me;

        if (!store || me.sortTouched) {
            return
        }

        const groupBy = me.enableGrouping && 'groupBy' in state ? (state.groupBy || null) : me.groupBy;
        // after switchState() a state without a sort gets the configured one, not the previous state's
        const base    = me.resetSort ? me.defaultSort || [] : store.sorters || [];
        let   sorters = state.sort ? me.sortersOfState(state.sort) : base.map(({property, direction}) => ({property, direction}));

        me.resetSort = false;

        if (groupBy && sorters[0]?.property !== groupBy) {
            sorters = [{property: groupBy, direction: 'ASC'}, ...sorters.filter(s => s.property !== groupBy)]
        }

        if (groupBy !== me.groupBy) {
            me.groupBy = groupBy;
            me.resetGroupState();
            groupBy && !me.groupListeners && me.view?.rowGeometry && me.initGroups()
        }

        const current = (store.sorters || []).map(s => s.property + ' ' + (s.direction || 'ASC')).join(),
              wanted  = sorters.map(s => s.property + ' ' + s.direction).join();

        wanted !== current && (store.sorters = sorters);
        me.syncSortCss();
        me.updateGroups()
    }

    /**
     * @summary Another state for the same grid (ExtJS ContactGrid: "company-grid" for organizations,
     * "contact-grid" for contacts): the configured columns, then that state's changes
     * @param {String} stateId
     * @returns {Promise<void>}
     */
    async switchState(stateId) {
        let me = this;

        // compare with the last requested state: a switch may still be saving
        if (stateId === (me.requestedStateId ?? me.stateId)) {
            return
        }

        me.requestedStateId = stateId;

        // a pending change still goes to the old state
        if (me.saveStateTimer) {
            clearTimeout(me.saveStateTimer);
            me.saveStateTimer = null;
            await me.saveColumnState()
        }

        // a later switch took over while saving
        if (me.isDestroyed || me.requestedStateId !== stateId) {
            return
        }

        me.stateId     = stateId;
        me.sortTouched = false;
        me.touchedColumns.clear();
        me.allColumns = me.defaultColumns.map(column => ({...column}));

        // the configured sort and grouping, unless the new state has its own
        me.groupBy   = me.defaultGroupBy;
        me.frozenColumn = me.defaultFrozenColumn;
        me.resetGroupState();
        me.resetSort = true;

        await me.applyColumns();

        if (!me.isDestroyed && me.requestedStateId === stateId) {
            me.stateRestoring = me.restoreColumnState();
            await me.stateRestoring
        }
    }

    /**
     * @summary Stores hidden columns, dragged widths, the column order (columnSort), frozenColumn, the sort and
     * (enableGrouping) groupBy under stateId, merged into the stored state like GOUI's Table.
     * @protected
     */
    async saveColumnState() {
        let me = this;

        // the stored state first: a change made while it loads is merged into it, not saved over it
        await me.stateRestoring;

        if (!me.stateId) {
            return
        }

        const state   = await getState(me.stateId, me.windowId),
              dp      = await GridPanel.stateDp(me.windowId),
              columns = {...state.columns};

        if (me.isDestroyed) {
            return
        }

        me.allColumns.forEach(column => {
            // only widths the user dragged: configured widths may change with the code
            const key   = GridPanel.columnKey(column),
                  fixed = column.resized && column.width;

            columns[key] = {
                ...columns[key],
                hidden: column.hidden,
                ...(fixed ? {width: Math.round(column.width / dp), autoWidth: false, initialAutoWidth: false} : column.autoWidth ? {autoWidth: true} : {})
            }
        });

        // null, as GOUI: an unfrozen state overrides a configured frozenColumn
        const next = {...state, columns, columnSort: me.allColumns.map(column => GridPanel.columnKey(column)), frozenColumn: me.frozenColumn || null},
              sort = me.stateSort();

        // a sort cleared by the tri-state header is no sort in the state either
        sort.length ? (next.sort = sort) : delete next.sort;
        me.enableGrouping && (next.groupBy = me.groupBy || null);

        await setState(me.stateId, next, me.windowId)
    }

    /**
     * @summary The ⋮ column that opens a row's entity menu (entityActions).
     * @returns {Object} column config
     */
    static rowMenuColumn() {
        return {
            // pinned to the row's end: in a row wider than the grid it stays in view
            dataField: 'rowMenu', text: '', width: 48, sortable: false, hideable: false, cellAlign: 'center', locked: 'end',
            // no id: a hidden pooled row can still hold the same record's markup, and onRowMenuEvent() anchors to the cell's unique id
            renderer : () => `<i class="go-icon go-row-menu" title="${escapeHtml(t('More options'))}">more_vert</i>`
        }
    }

    /**
     * @summary An action column (ExtJS actioncolumn): a focusable icon button in each row whose click
     * runs `handler(record, grid, buttonId)` (buttonId: the DOM id of the button, to align a menu to); it
     * neither navigates nor opens the row menu.
     * @param {Object} config {icon, title, handler, hidden: record => Boolean, disabled: record => Boolean,
     * dataField = 'action', locked}; `buttonText` instead of `icon`: a text button that always shows (GOUI "Subscribe")
     * @returns {Object} column config
     */
    static actionColumn({icon, buttonText = null, title = '', handler, hidden = null, disabled = null, dataField = 'action', ...config}) {
        const label = buttonText ? escapeHtml(buttonText) : `<i class="go-icon" aria-hidden="true">${escapeHtml(icon)}</i>`;

        return {
            dataField, text: '', width: buttonText ? 120 : 48, sortable: false, hideable: false, cellAlign: 'center', goActionHandler: handler,
            // the phone list's swipe action of the column (defaultSwipeActions())
            goAction : {icon, title: title || buttonText || '', hidden, disabled},
            renderer : ({record, gridContainer}) => hidden?.(record) || gridContainer?.rowDisabled?.(record) ? '' :
                `<button type="button" class="go-row-action${buttonText ? ' go-row-action-text' : ''}"${gridContainer?.store ? ` id="${gridContainer.id}__${escapeHtml(dataField)}__${escapeHtml(gridContainer.store.getKey(record))}"` : ''} data-action="${escapeHtml(dataField)}"${disabled?.(record) ? ' disabled' : ''} title="${escapeHtml(title)}" aria-label="${escapeHtml(title || buttonText || '')}">${label}</button>`,
            ...config
        }
    }

    /**
     * @summary Runs the handler of an actionColumn() button for its row.
     * @param {Object} data neo DOM event
     * @protected
     */
    onRowActionEvent(data) {
        const me     = this,
              button = data.path?.find(node => node.cls?.includes('go-row-action')),
              row    = data.path?.find(node => node.cls?.includes('neo-grid-row') && node.data?.recordId),
              record = row && me.store.get(row.data.recordId),
              column = button && me.allColumns.find(c => c.dataField === button.data?.action);

        record && !me.rowDisabled?.(record) && column?.goActionHandler?.(record, me, button.id)
    }

    /**
     * @summary Adds the GO.list.PhoneList of `phoneList` and switches to it in a phone-wide window.
     * @protected
     */
    initPhoneList(lazy = false) {
        const me = this;

        lazy || me.createPhoneList();
        me.stopWatchPhone = watchPhone(me, phone => {
            phone && !me.phoneListView && me.createPhoneList();
            me.setPhone(phone)
        })
    }

    /**
     * @summary Whether the grid has a listener of an event (GO.list.PhoneList leaves a tap to a `phoneTap` of the module).
     * @param {String} name
     * @returns {Boolean}
     */
    hasListener(name) {
        // shortcut: neo has no public hasListener and keeps its registry under a private Symbol('eventMap'); the
        // test fails when a neo upgrade moves it (tests/actionTablePhoneList.test.mjs)
        const key = Object.getOwnPropertySymbols(this).find(symbol => symbol.description === 'eventMap');

        return !!(key && this[key][name]?.length)
    }

    /**
     * @summary A phone tap on a grid that neither navigates nor has a `phoneTap` of its module: a desktop double click,
     * so every grid keeps its row action (open, edit, pick) on a phone. `rowClick` then `rowDoubleClick` {record, data},
     * the selection model left out (the tile selected the row; it would toggle it off again).
     * @param {Object} record
     * @param {String} [tileId] the tile, `data.currentTarget` (a menu target)
     */
    tapAsDoubleClick(record, tileId) {
        const me   = this,
              sm   = me.view?.selectionModel,
              data = {path: [], currentTarget: tileId};

        sm && me.un('rowClick', sm.onRowClick, sm);

        try {
            me.fire('rowClick', {data, record})
        } finally {
            sm && !me.isDestroyed && me.on({rowClick: sm.onRowClick, scope: sm, order: 'before'})
        }

        me.isDestroyed || me.fire('rowDoubleClick', {data, record})
    }

    /**
     * @summary The swipe actions of a phone list without its own: trailing one per action column (GridPanel.actionColumn(),
     * its handler gets the tile as the button) and "More" for the row ⋮ (showRowMenu() with entityActions, else the
     * grid's `cellClick` of the `rowMenu` column, as a click on the ⋮ fires it); leading one per column with
     * `goSwipe: {text, icon}`, a cell clicked on a desktop (its `cellClick` {dataField, record}, such as a task's check).
     * @returns {Object} {leading, trailing}
     * @protected
     */
    defaultSwipeActions() {
        const me     = this,
              tileId = record => me.phoneListView?.getTileId(record),
              off    = (action, record) => !!me.rowDisabled?.(record) || !!action.hidden?.(record) || !!action.disabled?.(record);

        const shown = me.allColumns.filter(column => !column.hidden),
              cell  = (dataField, record) => me.fire('cellClick', {dataField, record, data: {currentTarget: tileId(record), path: []}});

        return {leading: shown.filter(column => column.goSwipe).map(({dataField, goSwipe}) => ({
            color: 'var(--c-primary)', ...goSwipe, handler: ({record}) => cell(dataField, record)
        })), trailing: [
            ...me.allColumns.filter(column => column.goActionHandler && column.goAction && !column.hidden).map(({goAction, goActionHandler}) => ({
                text    : goAction.title || goAction.icon,
                icon    : goAction.icon || 'touch_app',
                color   : 'var(--c-primary)',
                disabled: record => off(goAction, record),
                handler : ({record}) => goActionHandler(record, me, tileId(record))
            })),
            ...me.allColumns.some(column => column.dataField === 'rowMenu' && !column.hidden) ? [{
                text   : t('More'),
                icon   : 'more_horiz',
                color  : 'var(--c-primary)',
                handler: ({record}) => me.entityActions
                    ? me.showRowMenu(record, tileId(record))
                    : cell('rowMenu', record)
            }] : []
        ]}
    }

    /**
     * @summary Adds the GO.list.PhoneList of `phoneList` (and its pull indicator) to the grid.
     * @protected
     */
    createPhoneList() {
        const me = this;

        const config = me.phoneList === true || me.phoneList == null ? {} : me.phoneList;

        const list   = {module: PhoneList, tile: record => columnTile(me.allColumns, record, {gridContainer: me, store: me.store}),
                  // without swipe actions of its own: those of the row's columns (defaultSwipeActions())
                  ...config.leading || config.trailing ? null : me.defaultSwipeActions(),
                  ...config, dp: me.dp, store: me.store},
              // above the "Show more..." footer of an autoHeight grid
              footer = me.footerToolbar ? me.items.indexOf(me.footerToolbar) : -1;

        me.phoneListView = footer >= 0 ? me.insert(footer, list) : me.add(list);
        // outside the list: its rows replace the list's own nodes
        me.phoneListView.pullIndicator = me.add({ntype: 'component', cls: ['go-phone-pull'], hidden: true})
    }

    /**
     * @summary The GO.list.PhoneList of `phoneList`, null without one.
     * @returns {GO.list.PhoneList|null}
     */
    getPhoneList() {
        return this.phoneListView || null
    }

    /**
     * @summary Shows the phone list instead of the header and rows (CSS go-grid-phone), with the grid's selection.
     * @param {Boolean} phone
     */
    setPhone(phone) {
        const me = this;

        me.isPhone = phone;
        me.toggleCls('go-grid-phone', phone);
        // a grid sized to its rows: tiles are taller than rows
        me.fittedRows !== null ? me.fitToRows(me.fittedRows) : me.autoHeight && me.view?.rowGeometry && me.fitHeight();
        me.syncPhoneSelection()
    }

    /**
     * @summary The phone list marks the grid's selection (all selected rows); called by setPhone() and selectRow().
     */
    syncPhoneSelection() {
        this.isPhone && this.phoneListView?.showSelected(this.getSelectedRecords())
    }

    /**
     * @summary navigateOnRowClick: `navigate` {record} on a plain click. The selection model handles
     * the click first, so the row is the selected one.
     * @param {Object} event rowClick {data, record}
     * @protected
     */
    onNavigateRowClick({data, record}) {
        // the ⋮ icon opens the row menu, an action button or a link does its own thing; the rest of a cell is a row click
        // the check of a check column (a task's "complete") toggles, it doesn't open the row either
        const onMenu = data?.path?.some(node => node.cls?.includes('go-row-menu') || node.cls?.includes('go-row-action') || node.cls?.includes('go-check') || node.tagName === 'a');

        record && !onMenu && !this.rowDisabled?.(record) && !data?.ctrlKey && !data?.metaKey && !data?.shiftKey && this.fire('navigate', {record})
    }

    /**
     * @summary Wires double click / Enter (edit), Delete, the right click and the ⋮ (row menu).
     * @protected
     */
    initEntityActions() {
        const me = this;

        // a double click on an editable cell edits the cell
        me.on('rowDoubleClick', ({data, record}) => record && me.canEdit(record) && !me.isEditableCellEvent(data) &&
            me.openDialog({entityId: record.id}));
        me.on('enterKey', ({records}) => records.length === 1 && me.canEdit(records[0]) && me.openDialog({entityId: records[0].id}));
        me.on('deleteKey', ({records}) => me.deleteRecords(records));

        me.addCls('go-entity-grid');
        Neo.main.DomEvents.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-entity-grid'], windowId: me.windowId});
        me.addDomListeners([
            {contextmenu: me.onRowMenuEvent, scope: me},
            {click: me.onRowMenuEvent, delegate: '.go-row-menu', scope: me}
        ])
    }

    /**
     * @summary Whether a DOM event happened on a cell that cell editing would edit.
     * @param {Object} data neo DOM event
     * @returns {Boolean}
     * @protected
     */
    isEditableCellEvent(data) {
        if (!this.cellEditing) {
            return false
        }

        const field = data?.path?.find(node => node.data?.field)?.data.field;

        return !!(field && this.columns?.get?.(field)?.editable)
    }

    /**
     * @summary Shows the row menu of the row a right click or ⋮ click was on.
     * @param {Object} data DOM event
     * @protected
     */
    onRowMenuEvent(data) {
        const row    = data.path?.find(node => node.cls?.includes('neo-grid-row') && node.data?.recordId),
              // the selection check box has its own menu (GO.grid.CheckColumn.onSelectionMenu())
              onBox  = data.type === 'contextmenu' && data.path.some(node => node.cls?.includes('go-check-selection-cell')),
              record = row && !onBox && this.store.get(row.data.recordId);

        // a right click on the header has its own menu
        // align to the nearest node with an id: renderer markup (<b>, an icon) has none and would park the menu off-screen
        record && this.showRowMenu(record, data.path.find(node => node.id)?.id)
    }

    /**
     * @summary Whether the user may edit a row: permissionLevel (when the row has it) and mayEdit().
     * @param {Object} record
     * @returns {Boolean}
     */
    canEdit(record) {
        const {dialog, mayEdit} = this.entityActions || {};

        return !!dialog && (record.permissionLevel == null || record.permissionLevel >= LEVEL_WRITE) && (!mayEdit || !!mayEdit(record))
    }

    /**
     * @summary Whether the user may delete a row: permissionLevel (when the row has it) and mayDelete().
     * @param {Object} record
     * @returns {Boolean}
     */
    canDelete(record) {
        const {mayDelete} = this.entityActions || {};

        return (record.permissionLevel == null || record.permissionLevel >= LEVEL_DELETE) && (!mayDelete || !!mayDelete(record))
    }

    /**
     * @summary Opens the entityActions dialog; its save reloads the store.
     * @param {Object} [config] entityId (edit) or values (new)
     * @returns {Promise<GO.form.Dialog|null>}
     */
    async openDialog(config = {}) {
        const me     = this;
        let   dialog = me.entityActions?.dialog;

        if (!dialog) {
            return null
        }

        // a class, or () => import() of its module
        if (!dialog.isClass) {
            try {
                dialog = (await dialog()).default
            } catch (e) {
                // Add, double click and Enter don't await this
                me.isDestroyed || notifyError(me, e);
                return null
            }
        }

        if (me.isDestroyed) {
            return null
        }

        const win = Neo.create(dialog, {appName: me.appName, windowId: me.windowId, ...config});

        win.on('save', () => me.reloadEntities());
        return win
    }

    /**
     * @summary Shows Edit / Delete (and entityActions.rowMenuItems()) for a row and selects it.
     * @param {Object} record
     * @param {String} target DOM id the menu aligns to
     */
    showRowMenu(record, target) {
        const me    = this,
              items = {
                  edit: {
                      text    : t('Edit'),
                      icon    : 'edit',
                      disabled: !me.canEdit(record),
                      handler : () => me.openDialog({entityId: record.id})
                  },
                  delete: {
                      text    : t('Delete'),
                      icon    : 'delete',
                      disabled: !me.canDelete(record),
                      handler : () => me.deleteRecords(me.recordsWith(record))
                  }
              };

        me.getSelectedRecords().includes(record) || selectRow(me, me.store.getKey(record));

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target,
            items   : me.entityActions?.rowMenuItems?.(record, items) || [items.edit, {separator: true}, items.delete]
        })
    }

    /**
     * @summary The selected rows when the record is one of them, else the record alone.
     * @param {Object} record
     * @returns {Object[]}
     */
    recordsWith(record) {
        const selected = this.getSelectedRecords();
        return selected.includes(record) ? selected : [record]
    }

    /**
     * @summary A "Delete" menu item for the selected rows (the ⋮ of the owner's toolbar).
     * @returns {Object} menu item
     */
    deleteSelectedMenuItem() {
        const me = this;

        return {
            text    : t('Delete'),
            icon    : 'delete',
            disabled: !me.getSelectedRecords().some(record => me.canDelete(record)),
            handler : () => me.deleteRecords(me.getSelectedRecords())
        }
    }

    /**
     * @summary Deletes rows after a confirmation; rows the user may not delete are left out.
     * After a delete, also a partial one (destroyEntities() lists the refused rows), the grid reloads and drops
     * the deleted rows from the selection (a row the user picked or added while the request ran stays selected).
     * Then fires `deleted` {entity, ids, next}: ids of the rows the server destroyed, next the row
     * selected in place of a deleted selected one, once selected (null: none, the host leaves a shown deleted record).
     * @param {Object[]} records
     * @returns {Promise<Boolean>} true when rows were deleted
     */
    async deleteRecords(records) {
        const me       = this,
              // the store may switch while the delete runs: the event names the entity that was deleted
              store    = me.store,
              entity   = store.entity,
              allowed  = (records || []).filter(record => record && me.canDelete(record)),
              // selection ids are the view's row ids (neo-record-N with useInternalId) and a load gives each row a
              // new one: compare entity ids, row ids of rows a load replaced through the map taken before it
              rowIds   = new Map(),
              remember = () => (store.items || []).forEach(record => rowIds.set(String(me.view.getRecordId(record)), String(record.id))),
              entityId = id => {
                  const record = store.get(id);
                  return record ? String(record.id) : rowIds.get(String(id)) ?? null
              },
              // a push refresh during the request or the reload replaces the rows the user may have clicked:
              // remember each set of row ids before a load replaces it
              listener = {beforeLoad: remember, scope: me};

        // the selection before the request: a row added to it meanwhile is the user's new pick
        const removers = me.deleteListenerRemovers ||= new Set(),
              remove   = () => {store.un?.(listener); removers.delete(remove)};

        remember();
        store.on?.(listener);
        // closing the grid while the request runs removes it too (destroy())
        removers.add(remove);

        // also a rejected confirmation or a throwing handler must not leave the store holding the grid
        try {
            return await me.deleteAndReselect(store, entity, allowed, entityId, remember, listener)
        } finally {
            remove()
        }
    }

    /**
     * @summary deleteRecords() once subscribed to the store's loads: deletes, reloads and moves the selection.
     * @param {Object} store the store at the start of the delete
     * @param {String} entity
     * @param {Object[]} allowed rows the user may delete
     * @param {Function} entityId entity id of a row id, also of a row a load replaced
     * @param {Function} remember notes the row ids of the rows the store holds now
     * @param {Object} listener the store's beforeLoad listener, removed before `deleted` fires
     * @returns {Promise<Boolean>} true when rows were deleted
     */
    async deleteAndReselect(store, entity, allowed, entityId, remember, listener) {
        const me      = this,
              before  = (me.view?.selectionModel?.selectedRows || []).map(entityId),
              // the row order while the rows are there: a push refresh during the request may remove them
              order   = [...(store.items || [])],
              result  = await destroyEntities(me, entity, allowed, {displayField: me.entityActions?.displayField}),
              deleted = !!result;

        // another store meanwhile: its selection and rows are not the ones deleted
        if (deleted && !me.isDestroyed && me.store !== store) {
            store.un?.(listener);
            me.fire('deleted', {entity, ids: [...result.destroyed], next: null})
        } else if (deleted && !me.isDestroyed) {
            remember();

            // the selection now: a row the user picked while the request ran stays selected
            const sm       = me.view.selectionModel,
                  gone     = allowed.filter(record => result.destroyed.includes(String(record.id))),
                  goneIds  = new Set(gone.map(record => String(record.id))),
                  // ids, also of a row in a collapsed group (getSelectedRecords() leaves those out)
                  selected = (sm.selectedRows || []).map(entityId),
                  hit      = selected.some(id => goneIds.has(id));

            // a row Ctrl-clicked while the request ran stays (and selects no next below), the rest leaves
            // shortcut: a row selected before and toggled off and on meanwhile leaves too; watch selectionChange if users hit it
            const keep = hit ? (sm.selectedRows || []).filter((id, i) => selected[i] != null && !before.includes(selected[i]) && !goneIds.has(selected[i])) : [];

            // GO's multi-select model has setSelection() and clear(), neo's single-row model deselectAllRows()
            if (hit && keep.length && sm.setSelection) {
                sm.setSelection(keep)
            } else if (hit) {
                sm.clear ? sm.clear() : sm.deselectAllRows?.()
            }
            await me.reloadEntities();

            // shortcut: a push load that superseded the reload (load() resolves without its rows) is not waited for, it may
            // never end (store destroyed, push deferred until a save): the successor comes from the rows the store has now.
            // A row that push then removes leaves the selection; wait with a bounded store event if users hit it

            // closed during the reload: its view and selection model are torn down
            if (me.isDestroyed) {
                return deleted
            }

            // the reload replaced the rows: what stays selected (a kept pick, a row clicked during the reload) moves to
            // its new row id; a deleted row the user clicked again leaves. The view may have replaced its selection
            // model during the reload: clicks went to the new one
            const now     = me.view.selectionModel,
                  current = now.selectedRows || [],
                  // read before the selection changes below: clear() also resets the anchor
                  ends    = {anchorId: now.anchorId, cursorId: now.cursorId},
                  rows    = me.store !== store ? null : [...new Set(current.map(entityId))]
                      .filter(id => id != null && !goneIds.has(id)).map(id => store.get(id)).filter(Boolean)
                      .map(record => me.view.getRecordId(record));

            if (rows && (rows.length !== current.length || rows.some((id, i) => String(id) !== String(current[i])))) {
                if (!rows.length) {
                    now.clear ? now.clear() : now.deselectAllRows?.()
                } else if (now.setSelection) {
                    now.setSelection(rows)
                } else {
                    // one selectionChange with the moved row (deselectAllRows() would report an empty selection)
                    [...current].forEach(id => now.deselectRow(id, true));
                    now.selectRow(rows[0]);
                    now.fireRowSelectionChange?.()
                }
            }

            // arrow keys move from the anchor (shift + arrow from the cursor): to its row's new id, not from a row that is gone
            rows && Object.entries(ends).forEach(([key, end]) => {
                if (end != null) {
                    const id     = entityId(end),
                          record = id != null && !goneIds.has(id) ? store.get(id) : null;

                    now[key] = record ? me.view.getRecordId(record) : null
                }
            })

            // another store meanwhile: its row with the same id is not the next one; a row the user
            // picked during the reload stays selected (a deleted row picked again does not count);
            // once the user changed the selection during the request, their later deselect stands too
            const picked       = keep.length > 0 || rows?.length > 0,
                  // ExtJS selectNextAfterDelete(): the row that takes the place of a deleted selected one, from the
                  // order before the request (push refreshes may have removed the deleted rows and their neighbours)
                  next         = hit && me.store === store && !picked ? me.nextRecordAfter(gone, order, record => !!store.get(record.id)) : null,
                  selectedNext = await me.selectNextAfterDelete(next);

            // before the event: a load a listener starts is not one of this delete's
            store.un?.(listener);
            me.isDestroyed || me.fire('deleted', {entity, ids: [...result.destroyed], next: selectedNext})
        }

        return deleted
    }

    /**
     * @summary Reloads the store as far as it was loaded.
     * @returns {Promise<void>}
     */
    reloadEntities() {
        return this.isDestroyed ? Promise.resolve() : this.store.load({keepCount: true}).then(() => {}, () => {})
    }
}

export default Neo.setupClass(GridPanel);
