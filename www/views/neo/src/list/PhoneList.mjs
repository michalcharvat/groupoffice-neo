import Buffered        from '../../node_modules/neo.mjs/src/list/Buffered.mjs';
import ClassSystemUtil from '../../node_modules/neo.mjs/src/util/ClassSystem.mjs';
import ListModel       from './ListModel.mjs';
import ListTile        from './ListTile.mjs';
import PullToRefresh   from '../../node_modules/neo.mjs/src/list/plugin/PullToRefresh.mjs';
import SwipeActions    from './plugin/SwipeActions.mjs';
import client          from '../jmap/Client.mjs';

/**
 * Row height in dp per `lines` (Material list: two-line dp(56), three-line dp(72))
 * @type {Object}
 */
const LINE_DP = {2: 56, 3: 72};

/**
 * Gap in dp above every row card (PhoneList.scss draws it as the row's top border)
 * @type {Number}
 */
const GAP_DP = 8;

/**
 * Extra height in dp of every row card: 8 above and below its lines (the front centres them), so a two-line card is
 * dp(72), as a contact card of a phone app
 * @type {Number}
 */
const CARD_PAD_DP = 16;

/**
 * @summary The phone face of a GO.grid.GridPanel: a Neo.list.Buffered of GO.list.ListTile rows over the grid's
 * store, with GO.list.plugin.SwipeActions and neo's Neo.list.plugin.PullToRefresh. Made by the grid from its `phoneList` config and shown instead of the
 * grid's header and rows while the window is as narrow as a phone; see GO.grid.GridPanel#phoneList.
 *
 * A tap selects the record in the grid (selectionChange), then fires the grid's `phoneTap` {record} and, when it
 * navigates on a row click, `navigate`; near the end of the loaded rows a scrollLoad store loads more (also for a grid with `showMore`). The grid's
 * empty state shows over it.
 *
 * A pull down at the top asks the server whether the store's entity types changed (client.checkState()); a change
 * reloads the store as a push does, a store that never loaded or failed loads again. The grid's `go-phone-pull`
 * ring (pullIndicator) follows the finger and spins until that is done.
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
     * The grid's ring that shows the pull (set by GO.grid.GridPanel)
     * @member {Neo.component.Base|null} pullIndicator=null
     */
    pullIndicator = null
    /**
     * {component, listeners} of the swipe's pan listeners on the parent
     * @member {Object|null} #parentSwipe
     */
    #parentSwipe = null

    /**
     * @summary Puts the swipe actions on the plugin and wires taps and scroll loading.
     * @param {Object} config
     */
    construct(config) {
        const {leading = [], trailing = [], lines = 2, dp = .864} = config;

        super.construct({
            ...config,
            itemHeight: this.heightFor(lines, dp),
            // neo 14.2 gives a node the pan policy of its first pan:start listener: PullToRefresh's (pans only at
            // the scroll start) must come first; a scrolled list leaves the swipe to its parent (onConstructed())
            plugins   : [...config.plugins || [], {module: PullToRefresh}, {module: SwipeActions, leading, trailing}]
        });

        const me = this;

        me.on('itemClick', me.onTileClick, me);
        me.on('createItems', me.onCreateItems, me);
        me.on('refresh', me.onRefresh, me)
    }

    /**
     * @summary The pull indicator follows the plugin's distance and refreshing.
     */
    onConstructed() {
        super.onConstructed();

        const me     = this,
              plugin = me.getPlugin('plugin-list-pull-to-refresh');

        me.observeConfig(plugin, 'distance', () => me.syncPull());
        me.observeConfig(plugin, 'refreshing', () => me.syncPull());
        me.observeConfig(me, 'mounted', mounted => mounted && me.addParentSwipe())
    }

    /**
     * @summary Gives the swipe's pan listeners to the parent too: the list's own pans (PullToRefresh's policy) start
     * only at the top, so on a scrolled list the parent takes the pan, and the events go to the same plugin.
     * @protected
     */
    addParentSwipe() {
        const me     = this,
              parent = me.parent,
              swipe  = me.getPlugin('plugin-go-list-swipe-actions');

        if (!parent || !swipe || me.#parentSwipe) return;

        const listeners = [{
            'pan:start' : {fn: swipe.onPanStart, scope: swipe},
            'pan:move'  : {fn: swipe.onPanMove, scope: swipe},
            'pan:end'   : {fn: swipe.onPanEnd, scope: swipe},
            'pan:cancel': {fn: swipe.onPanCancel, scope: swipe}
        }];

        parent.addDomListeners(listeners);
        me.#parentSwipe = {component: parent, listeners}
    }

    /**
     * @summary Takes the swipe's pan listeners off a parent that stays.
     * @param {...*} args
     */
    destroy(...args) {
        const {component, listeners} = this.#parentSwipe || {};

        component && !component.isDestroying && !component.isDestroyed && component.removeDomListeners(listeners);
        this.#parentSwipe = null;
        super.destroy(...args)
    }

    /**
     * @summary Holds the pull indicator until the store is up to date (PullToRefresh `refresh`).
     * @param {Object} data
     * @param {Function} data.waitUntil
     * @protected
     */
    onRefresh({waitUntil}) {
        const store = this.store;

        store?.watchedTypes && waitUntil(this.refreshStore(store))
    }

    /**
     * @summary Loads a store that never loaded or failed; else reloads it when the server's state of its types
     * moved past the one it knows (a push the phone missed).
     * @param {GO.data.JmapStore} store
     * @returns {Promise}
     * @protected
     */
    async refreshStore(store) {
        if (!store.isLoaded) {
            return store.load()
        }

        // loaded before: a reload that keeps unsaved edits (it waits for their save)
        if (store.loadFailed) {
            return store.pushReload()
        }

        await client.checkState(store.watchedTypes);

        // the push reload the check (or a push just before) started, until no newer one replaced it;
        // none when nothing changed or it waits for a save
        let load;

        while (load !== store.pushLoad) {
            load = store.pushLoad;
            await load
        }
    }

    /**
     * @summary Moves and turns the pull indicator with the finger; it spins while refreshing.
     * @protected
     */
    syncPull() {
        const indicator = this.pullIndicator;

        if (!indicator || indicator.isDestroyed) return;

        const {distance, refreshing, threshold} = this.getPlugin('plugin-list-pull-to-refresh');

        indicator.set({
            hidden: distance === 0 && !refreshing,
            style : {'--go-pull': distance + 'px', '--go-pull-turn': Math.round(distance / threshold * 270) + 'deg'}
        });
        indicator.toggleCls('go-phone-pull-refreshing', refreshing)
    }

    /**
     * @summary Row height for a line count at a density: the card with its padding and the gap above it.
     * @param {Number} lines
     * @param {Number} dp
     * @returns {Number} row height px
     */
    heightFor(lines, dp) {
        return Math.round(((LINE_DP[lines] || LINE_DP[2]) + CARD_PAD_DP + GAP_DP) * dp)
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
     * @summary Selects the tapped record in the grid, fires its `phoneTap` {record} and navigates as a grid row click does.
     * @param {Object} data itemClick {record}
     * @protected
     */
    onTileClick({record}) {
        const grid = this.parent;

        if (!record || !grid?.selectTraitRecords || this.isRecordDisabled(record)) return;

        // once the row is selected (selectRow() is async): `phoneTap` for the module (a tap on the selected row shows
        // its detail again), `navigate` as a row click does. Not `rowClick`: the grid's selection model toggles on it
        grid.selectTraitRecords([record], () => {
            if (!grid.isDestroyed) {
                grid.fire('phoneTap', {record});
                grid.navigateOnRowClick && grid.fire('navigate', {record})
            }
        })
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
     * @summary Shows the records selected in the grid (a switch from the grid to the list, a selection from code):
     * all of them are marked (a desktop multi selection stays for the bulk actions), the first is scrolled to.
     * @param {Object[]} records
     */
    showSelected(records) {
        const me     = this,
              store  = me.store,
              shown  = records.filter(record => store?.indexOf(record) >= 0);

        if (!shown.length) {
            me.selectionModel?.deselectAll?.();
            return
        }

        if (!me.disableSelection && me.scrollToIndex(store.indexOf(shown[0]))) {
            // a multi select model would add to the old marks
            me.selectionModel?.deselectAll?.(true);
            me.selectionModel?.select(shown.map(record => me.getItemId(me.getRecordId(record))))
        }
    }

    /**
     * @summary Whether the grid's rowDisabled() disables the record: no selection, tap or swipe.
     * @param {Object|null} record
     * @returns {Boolean}
     */
    isRecordDisabled(record) {
        return !!(record && this.parent?.rowDisabled?.(record))
    }

    /**
     * @summary Skips a disabled row, so a tap on it selects nothing (GO.list.ListModel).
     * @param {Object[]} path
     * @returns {Number|undefined}
     * @protected
     */
    getInteractiveItemIndex(path) {
        const index = super.getInteractiveItemIndex(path),
              node  = index === undefined ? null : path[index];

        return node && this.isRecordDisabled(this.store?.get(node.data?.recordId ?? this.getItemRecordId(node.id))) ? undefined : index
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
