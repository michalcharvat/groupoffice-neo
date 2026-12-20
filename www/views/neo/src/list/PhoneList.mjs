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
 * Height in dp of a section header above the first row of a section (Material list subheader)
 * @type {Number}
 */
const SECTION_DP = 32;

/**
 * @summary The section headers of a list: a header (the section string) above every record whose section differs
 * from the previous record's; a record without a section (null, '') gets none.
 * @param {Object[]} records in store order
 * @param {Function} section (record) => String|null
 * @returns {Map<Number, String>} store index → header text
 */
export function sectionHeaders(records, section) {
    const headers = new Map();
    let previous  = '';

    records.forEach((record, index) => {
        const value = section(record) || '';

        value && value !== previous && headers.set(index, value);
        previous = value
    });

    return headers
}

/**
 * @summary The px offset of a row in a list whose section-start rows are taller by a header.
 * @param {Number} index store index (the record count gives the total height)
 * @param {Number[]} starts sorted store indexes that have a header
 * @param {Number} itemHeight
 * @param {Number} headerHeight
 * @returns {Number}
 */
export function rowOffset(index, starts, itemHeight, headerHeight) {
    let low = 0, high = starts.length;

    // the number of headers above the row
    while (low < high) {
        const mid = (low + high) >> 1;
        starts[mid] < index ? low = mid + 1 : high = mid
    }

    return index * itemHeight + low * headerHeight
}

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
 * Sections: `section: (record, list) => String|null` puts a header (the string) above every row whose section differs
 * from the previous record's (sectionHeaders()), e.g. the letters of an address book; null or '' (a list not sorted by
 * the key) shows none. The buffer needs one height per row, so the first row of a section is a taller row: its `li`
 * gets the header band as padding and paints the text from `data-section` (PhoneList.scss), the tile below it keeps
 * the card height and its swipe. The buffer's px ↔ index math (index × itemHeight in Neo.list.Buffered) is replaced by
 * rowOffset() over the header rows. The headers follow a load, a sort, a filter, a record change and refreshTiles().
 * No sticky header of the current section.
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
         * (record, list) => String|null: a header above every row whose section differs from the previous record's;
         * null or '' shows none (e.g. the list is not sorted by the key)
         * @member {Function|null} section=null
         */
        section: null,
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
     * Section headers: store index → text (sectionHeaders())
     * @member {Map<Number, String>} #headers
     */
    #headers = new Map()
    /**
     * Sorted store indexes of #headers
     * @member {Number[]} #starts
     */
    #starts = []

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
        me.observeConfig(me, 'mounted', mounted => mounted && me.addParentSwipe());
        // a store loaded before the list was made brings no load
        me.updateSections() && me.createItems()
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
        this.updateSections();
        super.afterSetStore(value, oldValue)
    }

    /**
     * @summary Paints every row again: call it when what `tile` reads besides the record changed (names loaded …).
     */
    refreshTiles() {
        const me = this;

        me.items?.forEach(item => item && !item.isDestroyed && item.repaint?.());

        // headers above the view moved the rows: keep the first visible record in place
        if (me.updateSections() && me.isConstructed) {
            const restored = me.restoreScrollAnchor();
            me.createItems().then(() => restored && me.syncDomScrollTop())
        }
    }

    /**
     * @summary A record changed in place: its row paints again.
     * @param {Object} data
     * @protected
     */
    onStoreRecordChange(data) {
        const me = this;

        // a renamed record can move a header (its own or the next row's): rows and offsets again
        if (me.updateSections()) {
            me.restoreScrollAnchor();
            me.createItems().then(() => me.syncDomScrollTop())
        } else {
            super.onStoreRecordChange(data)
        }

        me.items?.find(item => item?.record === data.record)?.repaint?.()
    }

    /**
     * @summary The headers of the new records before the buffer restores its scroll anchor.
     * @returns {Promise}
     * @protected
     */
    onStoreLoad() {
        this.updateSections();
        return super.onStoreLoad()
    }

    /**
     * @summary The headers of the filtered records before the buffer restores its scroll anchor.
     * @returns {Promise}
     * @protected
     */
    onStoreFilter() {
        this.updateSections();
        return super.onStoreFilter()
    }

    /**
     * @summary Reads the section of every record again.
     * @returns {Boolean} whether the headers changed
     * @protected
     */
    updateSections() {
        const me      = this,
              store   = me.section ? me.store : null,
              // getAt(): records with the model's defaults also in a store with lazy records
              records = Array.from({length: store?.getCount() || 0}, (_, index) => store.getAt(index)),
              headers = sectionHeaders(records, record => me.section(record, me)),
              old     = me.#headers;

        if (headers.size === old.size && [...headers].every(([index, text]) => old.get(index) === text)) {
            return false
        }

        me.#headers = headers;
        me.#starts  = [...headers.keys()];
        return true
    }

    /**
     * @summary The header text above a row, null without one.
     * @param {Number} index store index
     * @returns {String|null}
     */
    getSectionHeader(index) {
        return this.#headers.get(index) ?? null
    }

    /**
     * @summary px of the section header band at the list's density.
     * @returns {Number}
     */
    get headerHeight() {
        return Math.round(SECTION_DP * this.dp)
    }

    /**
     * @summary The px offset of a row (the record count: the height of all rows).
     * @param {Number} index store index
     * @returns {Number}
     * @protected
     */
    rowTop(index) {
        return rowOffset(index, this.#starts, this.itemHeight, this.headerHeight)
    }

    /**
     * @summary The store index of the row at a px offset.
     * @param {Number} top px
     * @returns {Number}
     * @protected
     */
    rowAt(top) {
        const me    = this,
              count = me.store?.getCount() || 0;
        let low = 0, high = Math.max(0, count - 1);

        while (low < high) {
            const mid = (low + high + 1) >> 1;
            me.rowTop(mid) <= top ? low = mid : high = mid - 1
        }

        return low
    }

    /**
     * @summary A section-start row is taller by the header band, which shows its `data-section`.
     * @param {Object} item {record, logicalIndex, poolIndex}
     * @returns {Object}
     * @protected
     */
    createPooledItem(item) {
        const me     = this,
              vdom   = super.createPooledItem(item),
              header = me.getSectionHeader(item.logicalIndex);

        if (header) {
            const height = me.headerHeight;

            vdom.cls   = [...vdom.cls || [], 'go-phone-list-section-start'];
            vdom.data  = {...vdom.data, section: header};
            vdom.style = {...vdom.style, height: (me.itemHeight + height) + 'px', paddingTop: height + 'px', '--go-section-height': height + 'px'}
        }

        return vdom
    }

    /**
     * @summary Spacers as tall as the unmounted rows with their headers.
     * @param {String} edge
     * @param {Number} height
     * @returns {Object}
     * @protected
     */
    createSpacer(edge, height) {
        const me      = this,
              [start, end] = me.mountedRange;

        return super.createSpacer(edge, edge === 'top' ? me.rowTop(start) : me.rowTop(me.store?.getCount() || 0) - me.rowTop(end))
    }

    /**
     * @summary The first visible record and the px into it, with the header rows.
     * @protected
     */
    captureScrollAnchor() {
        const me = this;

        if (!me.store?.getCount()) {
            return super.captureScrollAnchor()
        }

        const index = me.rowAt(me.scrollTop);

        me.anchorRecordId = me.getRecordId(me.store.getAt(index));
        me.anchorOffset   = me.scrollTop - me.rowTop(index)
    }

    /**
     * @summary Neo.list.Buffered's range from the first visible row, found with the header rows.
     * @param {Number} count
     * @param {Number} poolSize
     * @returns {Number[]} [start, endExclusive]
     * @protected
     */
    calculateMountedRange(count, poolSize) {
        const me = this,
              scrollTop = me.scrollTop;

        // the parent reads floor(scrollTop / itemHeight): hand it the scrollTop of the same row without headers
        me.scrollTop = count ? me.rowAt(scrollTop) * me.itemHeight : scrollTop;

        try {
            return super.calculateMountedRange(count, poolSize)
        } finally {
            me.scrollTop = scrollTop
        }
    }

    /**
     * @summary The scroll height of the rows with their headers.
     * @param {Number} [count]
     * @returns {Number}
     * @protected
     */
    getMaxScrollTop(count = this.store?.getCount() || 0) {
        return Math.max(0, this.rowTop(count) - this.viewportHeight)
    }

    /**
     * @summary Neo.list.Buffered#scrollToIndex() with the header rows: a row above the view goes to the top, one
     * below to the bottom.
     * @param {Number} index
     * @returns {Boolean}
     */
    scrollToIndex(index) {
        const me    = this,
              count = me.store?.getCount() || 0;

        if (!Number.isInteger(index) || index < 0 || index >= count) {
            return false
        }

        const top    = me.rowTop(index),
              bottom = me.rowTop(index + 1);
        let nextTop  = me.scrollTop;

        if (top < me.scrollTop) {
            nextTop = top
        } else if (bottom > me.scrollTop + me.viewportHeight) {
            nextTop = bottom - me.viewportHeight
        }

        if (nextTop !== me.scrollTop || index < me.mountedRange[0] || index >= me.mountedRange[1]) {
            me.scrollTop      = Math.min(Math.max(0, nextTop), me.getMaxScrollTop(count));
            me.vdom.scrollTop = me.scrollTop;
            me.createItems();
            me.syncDomScrollTop()
        }

        return true
    }

    /**
     * @summary Neo.list.Buffered#restoreScrollAnchor() with the header rows.
     * @returns {Boolean} whether the DOM scroll must follow
     * @protected
     */
    restoreScrollAnchor() {
        const me     = this,
              oldTop = me.scrollTop;

        if (me.scrollTop <= 0) {
            me.scrollTop = 0;
            return oldTop !== 0
        }

        const record = me.anchorRecordId === null ? null : me.store?.get(me.anchorRecordId),
              index  = record ? me.store.indexOf(record) : -1;

        // a row that lost its header is shorter: the offset stays inside it
        me.scrollTop = index > -1
            ? Math.min(me.rowTop(index) + Math.min(me.anchorOffset, me.rowTop(index + 1) - me.rowTop(index) - 1), me.getMaxScrollTop())
            : Math.min(me.scrollTop, me.getMaxScrollTop());
        me.vdom.scrollTop = me.scrollTop;

        return oldTop !== me.scrollTop
    }

    /**
     * @summary Selects the tapped record in the grid, fires its `phoneTap` {record} and navigates as a grid row click does;
     * a grid that does not navigate and whose module has no `phoneTap` gets a desktop double click (tapAsDoubleClick()).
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
                // asked before the event: a `once` listener is gone after it
                const own = grid.navigateOnRowClick || grid.hasListener?.('phoneTap');

                grid.fire('phoneTap', {record});

                if (!grid.isDestroyed) {
                    grid.navigateOnRowClick ? grid.fire('navigate', {record}) : own || grid.tapAsDoubleClick?.(record, this.getTileId(record))
                }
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
        // an autoHeight grid with "Show more..." mounts every row: the button loads the next page (as on a desktop)
        me.parent?.isPhone && !(me.parent.autoHeight && me.parent.showMore) && store?.scrollLoad && !store.isLoading && me.mountedRange?.[1] >= store.getCount() - 5 && store.loadMore?.().catch(() => {})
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
     * @summary Height in px of `count` rows without section headers, with the gap below the last card: a list sized
     * to it does not scroll (an autoHeight or fitted grid).
     * @param {Number} count
     * @returns {Number}
     */
    heightForCount(count) {
        // rowTop() counts the section headers above the rows
        return (this.store ? this.rowTop(count) : count * this.itemHeight) + Math.round(GAP_DP * this.dp)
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
