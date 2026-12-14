import Base  from '../../node_modules/neo.mjs/src/core/Base.mjs';
import {t}   from '../Translate.mjs';

/**
 * @summary Store and selection behaviour shared by GO.grid.GridPanel and the lists (GO.list.TextList,
 * GO.list.CheckList, GO.NavGrid through its list): total count, "Show more...", the next row after a
 * delete, `navigate` on the arrow keys and a select-all API (GO.grid.SelectAllCheckbox).
 *
 * Named after ExtJS go.grid.GridTrait. A neo mixin: `mixins: [GridTrait]` in the host's static config;
 * its methods replace the host's own methods of the same name, so every name here is specific.
 *
 * The host provides `store`, `getSelectedRecords()`, `getTraitSelectionModel()` (fires
 * `selectionChange`), `selectTraitRecords(records, onSelected)` and `updateTraitDisplay()` (shows the total and
 * the Show more state its own way), and calls `initGridTrait()` once constructed and
 * `destroyGridTrait()` on destroy.
 *
 * Host configs read here: `totalDisplay` (show "N items"; rendered by GO.grid.GridPanel only), `showMore` (a "Show more..." control while
 * a scrollLoad JmapStore has more), `navigateOnRowClick` (also `navigate` {record} 300ms after the
 * arrow keys moved a single selection, as ExtJS initNav()).
 * @class GO.grid.GridTrait
 * @extends Neo.core.Base
 */
class GridTrait extends Base {
    static config = {
        /**
         * @member {String} className='GO.grid.GridTrait'
         * @protected
         */
        className: 'GO.grid.GridTrait'
    }

    /**
     * @summary Listens to the store's loads and the arrow keys.
     * @protected
     */
    initGridTrait() {
        const me = this;

        me.bindTraitStore(me.store);
        me.navigateOnRowClick && me.addDomListeners({keydown: me.onTraitNavigateKey, scope: me})
    }

    /**
     * @summary Moves the load listeners to another store (also from the host's afterSetStore()).
     * @param {Neo.data.Store|null} store
     * @protected
     */
    bindTraitStore(store) {
        const me = this;

        if (me.traitStore === store) {
            return
        }

        // a store may outlive its host
        me.traitStore && !me.traitStore.isDestroyed && me.traitStore.un(me.traitListeners);
        me.traitListeners ??= {load: () => me.onTraitStoreLoad(), loadMore: () => me.onTraitStoreLoad(), filter: () => me.onTraitStoreLoad()};
        me.traitStore = store || null;
        store?.on(me.traitListeners);
        store && me.onTraitStoreLoad()
    }

    /**
     * @summary Removes the store listeners and a pending navigate.
     * @protected
     */
    destroyGridTrait() {
        const me = this;

        clearTimeout(me.traitNavigateTimer);
        me.traitStore && !me.traitStore.isDestroyed && me.traitStore.un(me.traitListeners);
        me.traitStore = null
    }

    /**
     * @summary A load: the host shows the total and Show more again.
     * @protected
     */
    onTraitStoreLoad() {
        this.isDestroyed || this.updateTraitDisplay?.()
    }

    /**
     * @summary The records on the server (JmapStore.totalCount), at least the loaded ones: a plain
     * store keeps totalCount 0.
     * @returns {Number}
     */
    getTotalCount() {
        const {store} = this;

        return store ? Math.max(store.totalCount || 0, store.count || 0) : 0
    }

    /**
     * @summary "N items" while totalDisplay is on and the store has loaded records, else '' (classic
     * GridView.setTotalCount() hides the tab at 0).
     * @returns {String}
     */
    getTotalText() {
        const me    = this,
              count = me.totalDisplay && me.store?.isLoaded ? me.getTotalCount() : 0;

        return count ? t('{count} items').replace('{count}', count) : ''
    }

    /**
     * @summary Whether "Show more..." is shown: showMore on and the store has more to load.
     * @returns {Boolean}
     */
    hasMoreRecords() {
        return !!this.showMore && !!this.store?.hasMore?.()
    }

    /**
     * @summary Loads the next page (Show more...).
     * @returns {Promise<void>}
     */
    showMoreRecords() {
        return this.store?.loadMore?.().then(() => {}, () => {}) ?? Promise.resolve()
    }

    /**
     * @summary The record to select once `records` are gone: the first one after the last of them,
     * else the last one before them (ExtJS selectNextAfterDelete()).
     * @param {Object[]} records
     * @param {Object[]} [items] the rows to look in, default the store's
     * @param {Function} [isThere] whether a row may be picked, default every row
     * @returns {Object|null}
     */
    nextRecordAfter(records, items = this.store?.items || [], isThere = () => true) {
        const ids  = new Set((records || []).map(record => String(record?.id))),
              last = items.findLastIndex(record => ids.has(String(record.id))),
              pick = record => !ids.has(String(record.id)) && isThere(record);

        if (last < 0) {
            return null
        }

        return items.slice(last + 1).find(pick) || items.slice(0, last).findLast(pick) || null
    }

    /**
     * @summary After a delete: selects the row that took the place of the deleted ones and fires
     * `navigate` {record, afterDelete: true} with it (navigateOnRowClick).
     * @param {Object|null} next record from nextRecordAfter(), taken before the delete
     * @returns {Promise<Object|null>} the record once selected, null: none (not loaded any more, removed
     *     by a reload, replaced by the user's pick before it got selected or deselected by a selection listener)
     */
    selectNextAfterDelete(next) {
        const me     = this,
              store  = me.store,
              record = next && store?.get(next.id);

        if (!record || me.isDestroyed) {
            return Promise.resolve(null)
        }

        return new Promise(resolve => {
            // once selected: a navigate listener may read the selection
            const done = me.selectTraitRecords([record], () => {
                // a reload meanwhile may have put a new instance of the row in the store, a listener removed
                // it or the grid got another store with a row of that id
                // a selection listener may have cleared or changed the selection
                const current  = me.isDestroyed || me.store !== store ? null : store.get(record.id) || null,
                      selected = current && me.getSelectedRecords().includes(current) ? current : null;

                selected && me.navigateOnRowClick && me.fire('navigate', {record: selected, afterDelete: true});
                resolve(selected)
            });

            // settled without onSelected: the row did not get selected
            Promise.resolve(done).then(() => resolve(null), () => resolve(null))
        })
    }

    /**
     * @summary Arrow keys moved the selection: `navigate` {record} once the keys rest for 300ms and
     * exactly one row is selected; not with ctrl or shift (multi select).
     * @param {Object} data neo keydown event
     * @protected
     */
    onTraitNavigateKey(data) {
        const me = this;

        // keys typed in a field (an editor, a search box in the grid) move no row
        const editable = (data.path || [data.target]).some(node => ['input', 'textarea', 'select'].includes(node?.tagName) || node?.isContentEditable);

        if (editable || !['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(data.key) || data.ctrlKey || data.metaKey || data.shiftKey) {
            return
        }

        clearTimeout(me.traitNavigateTimer);
        me.traitNavigateTimer = setTimeout(() => {
            const records = me.isDestroyed ? [] : me.getSelectedRecords();

            records.length === 1 && me.fire('navigate', {record: records[0]})
        }, 300)
    }

    /**
     * @summary Selects every loaded row.
     */
    selectAllRecords() {
        this.selectTraitRecords(this.store?.items || [])
    }

    /**
     * @summary Selects no row.
     */
    clearSelection() {
        this.selectTraitRecords([])
    }

    /**
     * @summary Whether every loaded row is selected (and there is one).
     * @returns {Boolean}
     */
    allRecordsSelected() {
        const count = this.store?.count || 0;

        return count > 0 && this.getSelectedRecords().length === count
    }
}

export default Neo.setupClass(GridTrait);
