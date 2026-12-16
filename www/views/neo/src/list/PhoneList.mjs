import Buffered        from '../../node_modules/neo.mjs/src/list/Buffered.mjs';
import ClassSystemUtil from '../../node_modules/neo.mjs/src/util/ClassSystem.mjs';
import ListModel       from './ListModel.mjs';
import ListTile        from './ListTile.mjs';
import SwipeActions    from './plugin/SwipeActions.mjs';

/**
 * Row height in dp per `lines` (Material list: two-line dp(56), three-line dp(72))
 * @type {Object}
 */
const LINE_DP = {2: 56, 3: 72};

/**
 * @summary The phone face of a GO.grid.GridPanel: a Neo.list.Buffered of GO.list.ListTile rows over the grid's
 * store, with GO.list.plugin.SwipeActions. Made by the grid from its `phoneList` config and shown instead of the
 * grid's header and rows while the window is as narrow as a phone; see GO.grid.GridPanel#phoneList.
 *
 * A tap selects the record in the grid (selectionChange) and fires the grid's `navigate` when it navigates on a row
 * click; near the end of the loaded rows a scrollLoad store loads more (also for a grid with `showMore`). The grid's
 * empty state shows over it.
 *
 * Escape hatch: `itemConfig: {module: MyTile}` with a GO.list.ListTile (or GO.list.SwipeItem) subclass whose
 * paintFront() paints its own front.
 * @class GO.list.PhoneList
 * @extends Neo.list.Buffered
 * @see GO.list.ListTile
 */
class PhoneList extends Buffered {
    static config = {
        /**
         * @member {String} className='GO.list.PhoneList'
         * @protected
         */
        className: 'GO.list.PhoneList',
        /**
         * @member {String} ntype='go-phone-list'
         * @protected
         */
        ntype: 'go-phone-list',
        /**
         * @member {String[]} baseCls=['go-phone-list', 'neo-list', 'neo-buffered-list']
         * @protected
         */
        baseCls: ['go-phone-list', 'neo-list', 'neo-buffered-list'],
        /**
         * The grid shares its store; the list must not destroy it
         * @member {Boolean} autoDestroyStore=false
         */
        autoDestroyStore: false,
        /**
         * px of dp(1), from the grid (its theme density)
         * @member {Number} dp_=.864
         * @reactive
         */
        dp_: .864,
        /**
         * @member {Object} itemConfig={module: ListTile}
         */
        itemConfig: {module: ListTile},
        /**
         * @member {Number} itemHeight=48
         */
        itemHeight: 48,
        /**
         * Text lines of every row: 2 (title, subtitle) or 3 (with the body); one height for all rows
         * @member {Number} lines_=2
         * @reactive
         */
        lines_: 2,
        /**
         * Swipe actions revealed by a rightward swipe (GO.list.plugin.SwipeActions `leading`)
         * @member {Object[]} leading=[]
         */
        leading: [],
        /**
         * (record, list) => {title, subtitle, subtitleIcon, body, trailing, leading}, see GO.list.ListTile
         * @member {Function|null} tile=null
         */
        tile: null,
        /**
         * Swipe actions revealed by a leftward swipe (GO.list.plugin.SwipeActions `trailing`)
         * @member {Object[]} trailing=[]
         */
        trailing: []
    }

    /**
     * @summary Puts the swipe actions on the plugin and wires taps and scroll loading.
     * @param {Object} config
     */
    construct(config) {
        const {leading = [], trailing = [], lines = 2, dp = .864} = config;

        super.construct({
            ...config,
            itemHeight: this.heightFor(lines, dp),
            plugins   : [...config.plugins || [], {module: SwipeActions, leading, trailing}]
        });

        const me = this;

        me.on('itemClick', me.onTileClick, me);
        me.on('createItems', me.onCreateItems, me)
    }

    /**
     * @summary Row height for a line count at a density.
     * @param {Number} lines
     * @param {Number} dp
     * @returns {Number} row height px
     */
    heightFor(lines, dp) {
        return Math.round((LINE_DP[lines] || LINE_DP[2]) * dp)
    }

    /**
     * @summary GO.list.ListModel by default: neo 14.2 selects by the item selector, so without it a tap on an open
     * swipe row (SwipeActions makes getInteractiveItemIndex() skip it) would select the row.
     * @param {Object|Neo.selection.Model|null} value
     * @param {Neo.selection.Model|null} oldValue
     * @returns {Neo.selection.Model|null}
     * @protected
     */
    beforeSetSelectionModel(value, oldValue) {
        oldValue?.destroy();
        return ClassSystemUtil.beforeSetInstance(value, ListModel)
    }

    /**
     * @summary The rows take the height of the new line count and paint again (the body shows or goes).
     * @param {Number} value
     * @param {Number} oldValue
     * @protected
     */
    afterSetLines(value, oldValue) {
        if (oldValue !== undefined) {
            this.itemHeight = this.heightFor(value, this.dp);
            this.refreshTiles()
        }
    }

    /**
     * @summary The rows take the height of the new density (the grid measured its window).
     * @param {Number} value
     * @param {Number} oldValue
     * @protected
     */
    afterSetDp(value, oldValue) {
        oldValue !== undefined && (this.itemHeight = this.heightFor(this.lines, value))
    }

    /**
     * @summary Lets go of the old store: neo's list/Base binds the new one but never unbinds the old one, which
     * (not destroyed here, autoDestroyStore false) would keep rebuilding the list.
     * @param {Neo.data.Store|null} value
     * @param {Neo.data.Store|null} oldValue
     * @protected
     */
    afterSetStore(value, oldValue) {
        oldValue && !oldValue.isDestroyed && oldValue !== value && oldValue.un({
            filter      : 'onStoreFilter',
            load        : 'onStoreLoad',
            recordChange: 'onStoreRecordChange',
            sort        : 'onStoreSort',
            scope       : this
        });
        super.afterSetStore(value, oldValue)
    }

    /**
     * @summary Paints every row again: call it when what `tile` reads besides the record changed (names loaded …).
     */
    refreshTiles() {
        this.items?.forEach(item => item && !item.isDestroyed && item.repaint?.())
    }

    /**
     * @summary A record changed in place: its row paints again.
     * @param {Object} data
     * @protected
     */
    onStoreRecordChange(data) {
        super.onStoreRecordChange(data);
        this.items?.find(item => item?.record === data.record)?.repaint?.()
    }

    /**
     * @summary Selects the tapped record in the grid and navigates as a grid row click does.
     * @param {Object} data itemClick {record}
     * @protected
     */
    onTileClick({record}) {
        const grid = this.parent;

        if (!record || !grid?.selectTraitRecords || grid.rowDisabled?.(record)) return;

        // navigate once the row is selected (selectRow() is async), as a grid row click does
        grid.selectTraitRecords([record], () => grid.isDestroyed || !grid.navigateOnRowClick || grid.fire('navigate', {record}))
    }

    /**
     * @summary Loads more of a scrollLoad store when the rows near its end are mounted.
     * @protected
     */
    onCreateItems() {
        const me    = this,
              store = me.store;

        // shortcut: 5 rows before the end, as the demo did; a threshold config when a list needs another
        // the list is only hidden by CSS on a wider window: it must not load pages there
        me.parent?.isPhone && store?.scrollLoad && !store.isLoading && me.mountedRange?.[1] >= store.getCount() - 5 && store.loadMore?.().catch(() => {})
    }

    /**
     * @summary Shows the record selected in the grid (a switch from the grid to the list).
     * @param {Object|null} record
     */
    showSelected(record) {
        const index = record ? this.store?.indexOf(record) : -1;

        index >= 0 ? this.selectItem(index) : this.selectionModel?.deselectAll?.()
    }

    /**
     * @summary The DOM id of the row that shows a record, to align a menu to (a swipe action's "More").
     * @param {Object} record
     * @returns {String|null}
     */
    getTileId(record) {
        return this.items?.find(item => item?.record === record)?.id || null
    }
}

export default Neo.setupClass(PhoneList);
