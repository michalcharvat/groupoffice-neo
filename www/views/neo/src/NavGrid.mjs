import Container    from '../node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar      from '../node_modules/neo.mjs/src/toolbar/Base.mjs';
import SearchButton from './toolbar/SearchButton.mjs';
import CheckBox     from './component/CheckBox.mjs';
import client       from './jmap/Client.mjs';
import {notifyError} from './Notify.mjs';
import {getState, setState} from './State.mjs';
import {t}          from './Translate.mjs';
import CheckList    from './list/CheckList.mjs';
import ListModel    from './list/ListModel.mjs';

/**
 * @summary West filter list with a check per row (classic go.NavGrid): select all, heading,
 * search, header buttons, a CheckList and "Show more...".
 *
 * Named after ExtJS go.NavGrid; it is a CheckList with a toolbar, not a grid.
 *
 * The checked ids restrict the module's grid; none checked means no restriction. The checked ids
 * outlive searches, paging and reloads: a row checked and then hidden by a search stays checked
 * (and counts). Checked rows that no longer exist (deleted, no longer readable) are dropped after
 * a load and `selectionChange` fires. The select-all box checks every loaded row; unchecking it
 * clears all checks, the hidden ones too; it is half checked while some but not all are checked.
 *
 *     {module: NavGrid, heading: t('Category'), displayField: 'name',
 *      // the model declares id as a String: without one a CheckList gets no item ids
 *      store  : {module: JmapStore, entity: 'AmdLinksCategory', model: CategoryModel, properties: ['id', 'name'], jmapSort: [...]},
 *      buttons: [{module: Button, icon: 'add', cls: ['small'], tooltip: t('Add'), handler}],
 *      rowMenu: record => [{text: t('Edit'), icon: 'edit', handler}],
 *      listeners: {selectionChange: ({ids}) => grid.store.setFilter({categoryId: ids.length ? ids : undefined})}}
 *
 * Search sets the store's JMAP `text` filter; a store with `scrollLoad` gets "Show more...".
 * Saved checks: `saveSelection: true` with a `stateId` (classic go.NavGrid saveSelection) keeps the checked ids
 * in State and restores them on construction with a selectionChange; or the owner calls `setCheckedIds(ids, true)` before the grid's first load.
 * `selectFirst: true` (classic): when nothing is checked after a load, or after "uncheck all", the first row is
 * checked (selectionChange); after the restore of saved checks, also when the saved rows are gone.
 * `selectAllButton: false` (classic): no select-all box.
 * Events: selectionChange {ids} after the user checked or unchecked rows, or checked rows were dropped;
 * itemClick {record} when the user clicks a row (also the selected one: a phone then shows the module's grid),
 * after the selection change of that click; not for a click on the row's check box, which only checks.
 *
 * `singleSelect: true` (classic go.NavGrid singleSelect, e.g. the diary assets): no checks and no
 * select-all box; a click selects the row (highlighted), selectionChange {ids: [id]}. The selected id
 * outlives searches and paging like the checks do; `setCheckedIds([id], true)` restores it.
 * `toggleOnClick: true` with it: a click on the selected row clears the selection (classic simpleSelect).
 * Enter on the focused row clicks it (neo's Navigator), so the keyboard gets itemClick too.
 * `setCheckedIds([])` is the only full reset: `list.selectionModel.deselectAll()` clears only the
 * loaded rows, a selected row a search or paging hides stays selected.
 * @class GO.NavGrid
 * @extends Neo.container.Base
 * @see GO.list.CheckList
 */
class NavGrid extends Container {
    static config = {
        /**
         * @member {String} className='GO.NavGrid'
         * @protected
         */
        className: 'GO.NavGrid',
        cls      : ['go-nav-check-list'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * Loads the store once constructed; false when the owner loads it (e.g. after setting a filter)
         * @member {Boolean} autoLoad=true
         */
        autoLoad: true,
        /**
         * Toolbar items after the search button (e.g. Add)
         * @member {Object[]} buttons=[]
         */
        buttons: [],
        /**
         * Record field shown per row
         * @member {String} displayField='name'
         */
        displayField: 'name',
        /**
         * Shown when the list is empty
         * @member {String} emptyText
         */
        emptyText: t('No items to display'),
        /**
         * Heading of the list, next to the select-all box
         * @member {String} heading=''
         */
        heading: '',
        /**
         * Config of the check list, e.g. {module: MyCheckList} for own row content; with singleSelect its
         * selectionModel (config, class or instance) gets singleSelect forced
         * @member {Object} listConfig={}
         */
        listConfig: {},
        /**
         * Items of a row's menu (GO.list.CheckList rowMenu), null for none
         * @member {Function|null} rowMenu=null
         */
        rowMenu: null,
        /**
         * Saves the checked ids under stateId and restores them on construction (classic go.NavGrid saveSelection)
         * @member {Boolean} saveSelection=false
         */
        saveSelection: false,
        /**
         * Shows the select-all box (not with singleSelect)
         * @member {Boolean} selectAllButton=true
         */
        selectAllButton: true,
        /**
         * Checks the first row when nothing is checked after a load or "uncheck all" (classic go.NavGrid selectFirst)
         * @member {Boolean} selectFirst=false
         */
        selectFirst: false,
        /**
         * One selected row without checks instead of checks (classic go.NavGrid singleSelect)
         * @member {Boolean} singleSelect=false
         */
        singleSelect: false,
        /**
         * State id of the saved checks (saveSelection)
         * @member {String|null} stateId=null
         */
        stateId: null,
        /**
         * With singleSelect: a click on the selected row clears the selection (classic simpleSelect), selectionChange
         * {ids: []} before its itemClick
         * @member {Boolean} toggleOnClick=false
         */
        toggleOnClick: false,
        /**
         * false: a click on a row's check box only checks, no itemClick (classic; a phone can check several before
         * an itemClick shows the center)
         * @member {Boolean} itemClickOnBox=true
         */
        itemClickOnBox: true,
        /**
         * Store config of the list (a GO.data.JmapStore); the NavGrid destroys it
         * @member {Object|null} store=null
         */
        store: null
    }

    /**
     * Ids of the checked rows, also those the list does not show now
     * @member {Set<String>} checkedIds
     */
    checkedIds = new Set()
    /**
     * Last loaded data per id of the checked rows (getCheckedRecords() of hidden ones)
     * @member {Map<String, Object>} seen
     * @protected
     */
    seen = new Map()

    /**
     * @summary Builds the toolbar and the check list, whose "Show more..." item (showMore) loads the next page.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.singleSelect && me.addCls('go-nav-single');

        me.items = [{
            module: Toolbar,
            flex  : 'none',
            items : [...me.singleSelect || !me.selectAllButton ? [] : [{
                module   : CheckBox,
                reference: 'selectAll',
                flex     : 'none',
                listeners: {change: ({checked}) => me.onSelectAll(checked)}
            }], {
                ntype: 'component',
                tag  : 'h4',
                // the look of the FilterPanel's "Filters" below it in the west panel
                cls  : ['go-toolbar-title'],
                text : me.heading
            }, '->', {
                module   : SearchButton,
                cls      : ['small'],
                listeners: {search: ({text}) => me.search(text)}
            }, ...me.buttons]
        }, {
            module      : CheckList,
            reference   : 'list',
            flex        : 'none',
            displayField: me.displayField,
            emptyText   : me.emptyText,
            rowMenu     : me.rowMenu,
            store       : me.store,
            showMore    : true,
            ...me.listConfig,
            ...me.singleSelect ? {selectionModel: me.singleSelectionModel(me.listConfig?.selectionModel)} : {}
        }]
    }

    /**
     * @summary The list's selection model in single select: listConfig's selection model with singleSelect forced
     * (ListModel toggles only without it). An instance stays the same object, a class or config becomes a config.
     * @param {Object|Neo.selection.Model|Function|null} [selectionModel] listConfig.selectionModel
     * @returns {Object|Neo.selection.Model}
     * @protected
     */
    singleSelectionModel(selectionModel) {
        const type = Neo.typeOf(selectionModel);

        if (type === 'NeoInstance') {
            selectionModel.singleSelect = true;
            return selectionModel
        }

        return {module: ListModel, ...type === 'NeoClass' ? {module: selectionModel} : selectionModel, singleSelect: true}
    }

    /**
     * @summary The check list.
     * @returns {GO.list.CheckList}
     */
    get list() {
        return this.getReference('list')
    }

    /**
     * @summary Wires the list and loads it (autoLoad).
     */
    onConstructed() {
        super.onConstructed();

        const me    = this,
              store = me.list.store;

        me.list.selectionModel.on('selectionChange', me.onSelectionChange, me);
        me.list.on('selectOnly', me.onSelectOnly, me);
        // before the selection model (priority 1): the clicked record as it is now, fired after the selection
        me.list.addDomListeners({click: {fn: me.onRowClick, priority: 2, scope: me}});
        store.on({load: me.onStoreLoad, loadMore: me.onStoreLoad, scope: me});
        // a failed loadMore: the page already loaded still gets its first row (selectFirst)
        store.on('loadError', ({error}) => me.isDestroyed || (notifyError(me, error), me.settle()));
        me.saveSelection && me.stateId && me.restoreSelection();
        // a store passed in with its rows already loaded
        store.getCount() && me.onStoreLoad();
        me.autoLoad && store.load().catch(() => {})
    }

    /**
     * @summary saveSelection: checks the saved ids with a selectionChange, unless the owner checked rows meanwhile;
     * then drops the gone ones and checks the first row (selectFirst). Loads may finish before or after it.
     * @returns {Promise<void>}
     * @protected
     */
    async restoreSelection() {
        const me = this;

        me.restorePending = true;
        me.checksTouched  = false;

        let ids = [];

        try {
            ids = (await me.readState())?.ids || []
        } catch (e) {
            // nothing saved
        }

        me.restorePending = false;

        if (me.isDestroyed) {
            return
        }

        // the owner changed the checks meanwhile (also to none): theirs win
        Array.isArray(ids) && ids.length && !me.checksTouched
            && me.applyChecks(new Set(ids.slice(0, me.singleSelect ? 1 : undefined).map(String)), false, false);
        // before the first load an empty store would drop every saved id, and a load's pending timer settles itself
        me.loadGeneration && !me.dropTimer && !me.list.store.isLoading && me.settle()
    }

    /**
     * @summary The saved checks of stateId.
     * @returns {Promise<Object>} {ids}
     * @protected
     */
    readState() {
        return getState(this.stateId, this.windowId)
    }

    /**
     * @summary Saves the checks under stateId.
     * @param {Object} state {ids}
     * @returns {Promise<void>}
     * @protected
     */
    writeState(state) {
        return setState(this.stateId, state, this.windowId)
    }

    /**
     * @summary Fires itemClick {record} for a row the selection takes (none while the list disables selection; not a header,
     * disabled row or row menu icon), captured before and fired after the selection model's handling of the click.
     * @param {Object} data The DOM click event
     */
    onRowClick(data) {
        const me     = this,
              list   = me.list,
              // itemClickOnBox false: a click on a row's check box only checks
              onBox  = !me.itemClickOnBox && data.path.some(node => node.cls?.includes('go-check')),
              index  = list.disableSelection || onBox ? undefined : list.getInteractiveItemIndex(data.path),
              record = index === undefined ? null : list.store.get(list.getItemRecordId(data.path[index].id));

        // checkedIds before this click's selection
        const toggle = record && me.singleSelect && me.toggleOnClick && me.checkedIds.has(String(record.id));

        record && queueMicrotask(() => {
            if (!me.isDestroyed) {
                toggle && me.setCheckedIds([]);
                me.fire('itemClick', {record})
            }
        })
    }

    /**
     * @summary Destroys the store this list created (the list does not).
     * @param {...*} args
     */
    destroy(...args) {
        const store = this.list?.store;

        clearTimeout(this.dropTimer);
        super.destroy(...args);
        store && !store.isDestroyed && store.destroy()
    }

    /**
     * @summary The ids of the checked rows, also of those a search or paging hides.
     * @returns {String[]}
     */
    getCheckedIds() {
        return [...this.checkedIds]
    }

    /**
     * @summary The checked records: loaded ones from the store, hidden ones as last loaded.
     * @returns {Object[]}
     */
    getCheckedRecords() {
        const store = this.list.store;

        return this.getCheckedIds().map(id => store.get(id) || this.seen.get(id)).filter(Boolean)
    }

    /**
     * @summary Replaces the checks, e.g. with saved ones or none after a filter change; `[]` is the only way
     * to also clear the checked rows a search or paging hides.
     * @param {String[]} ids
     * @param {Boolean} [silent=false] no selectionChange
     */
    setCheckedIds(ids, silent = false) {
        this.applyChecks(new Set(ids.slice(0, this.singleSelect ? 1 : undefined).map(String)), silent)
    }

    /**
     * @summary Filters the list by the search text (JMAP `text` filter).
     * @param {String} text
     * @returns {Promise<void>}
     */
    search(text) {
        return this.list.store.setFilter({text: text || undefined}).then(() => {}, () => {})
    }

    /**
     * @summary After a load: checks the loaded rows that were checked, drops checked rows that are gone.
     * @protected
     */
    onStoreLoad() {
        const me    = this,
              store = me.list.store;

        if (me.isDestroyed) {
            return
        }

        store.items.forEach(record => me.checkedIds.has(String(record.id)) && me.seen.set(String(record.id), record));
        // an Entity/get of an older load must not drop rows this one shows
        me.loadGeneration = (me.loadGeneration || 0) + 1;
        me.syncList();
        // neo's store fires load per mutation too (clear, then add): check once it settled
        clearTimeout(me.dropTimer);
        me.dropTimer = setTimeout(() => {
            me.dropTimer = null;
            me.settle()
        }, 50)
    }

    /**
     * @summary After a load or the restore: drops the checked rows that are gone, then checks the first row (selectFirst).
     * @returns {Promise<void>}
     * @protected
     */
    settle() {
        return this.dropMissing().then(() => this.checkFirst())
    }

    /**
     * @summary selectFirst: checks the first loaded row when nothing is checked (not while the saved checks are read).
     * @protected
     */
    checkFirst() {
        const me    = this,
              first = me.firstRow(),
              store = me.list?.store;

        if (me.selectFirst && first && !me.isDestroyed && !me.restorePending && !store.isLoading && !me.checkedIds.size) {
            me.applyChecks(new Set([String(first.id)]))
        }
    }

    /**
     * @summary Unchecks checked rows that no longer exist. Unfiltered and complete (all pages
     * loaded), the store itself tells; otherwise the server is asked for the ids the list doesn't show.
     * @returns {Promise<void>}
     * @protected
     */
    async dropMissing() {
        const me      = this,
              store   = me.list.store,
              missing = me.getCheckedIds().filter(id => !store.get(id));

        if (!missing.length || me.isDestroyed || store.isLoading) {
            return
        }

        let gone       = missing,
            generation = me.loadGeneration;

        // a paged (not scrollLoad) store has no hasMore(): compare with the total
        if (Object.keys(store.jmapFilter || {}).length || store.count < (store.totalCount ?? store.count)) {
            if (!store.entity) {
                return
            }

            try {
                const found = new Set((await client.get(store.entity, missing, ['id'])).map(record => String(record.id)));

                gone = missing.filter(id => !found.has(id) && !store.get(id))
            } catch (e) {
                // can't tell now: keep them checked
                console.warn('NavCheckList: checked ids', e);
                return
            }
        }

        if (!me.isDestroyed && generation === me.loadGeneration && gone.some(id => me.checkedIds.has(id))) {
            me.applyChecks(new Set(me.getCheckedIds().filter(id => !gone.includes(id))))
        }
    }

    /**
     * @summary The user checked or unchecked rows: keeps the hidden checked ones.
     * @protected
     */
    onSelectionChange() {
        const me = this;

        // a click on a name: onSelectOnly() drops the hidden checks too
        if (me.restoring || me.isDestroyed || me.list.selectionModel.selectingOnly) {
            return
        }

        const list   = me.list,
              picked = list.getCheckedIds(),
              // the checked rows the list doesn't show (a search or paging hides them) stay checked
              hidden = () => {
                  const loaded = new Set(list.store.items.map(record => String(record.id)));

                  return me.getCheckedIds().filter(id => !loaded.has(id))
              };

        if (me.singleSelect) {
            if (picked.length) {
                // one id, as setCheckedIds() keeps (a programmatic select() of several rows)
                me.applyChecks(new Set(picked.slice(0, 1)))
            } else {
                // a pick deselects all first (an empty selectionChange): the loaded row is unselected now, so a load
                // does not restore it and a pick in this tick (also of the same row) wins; selectionChange waits
                // for the microtask, compared with the ids before the clear (clearFrom)
                const token = me.clearToken = {};

                me.clearFrom ??= me.checkedIds;
                me.checkedIds = new Set(hidden());
                queueMicrotask(() => me.isDestroyed || me.clearToken !== token || me.applyChecks(me.checkedIds))
            }
            return
        }

        me.applyChecks(new Set([...hidden(), ...picked]))
    }

    /**
     * @summary A click on a row's name: that row alone, the checks a search or paging hides go too (GOUI RowSelect).
     * @protected
     */
    onSelectOnly() {
        this.isDestroyed || this.restoring || this.applyChecks(new Set(this.list.getCheckedIds()))
    }

    /**
     * @summary The first loaded row a user can check: not a header (useHeaders) or a disabled row.
     * @returns {Object|undefined} the record
     * @protected
     */
    firstRow() {
        const list = this.list;

        return list?.store.items.find(record => !(list.useHeaders && record.isHeader) && !record.disabled)
    }

    /**
     * @summary The select-all box: checks every loaded row, or clears all checks (selectFirst: all but the first
     * loaded row); also clears when checking adds nothing (a half checked box over hidden checks only, e.g. a search without hits).
     * @param {Boolean} checked
     * @protected
     */
    onSelectAll(checked) {
        const me  = this,
              ids = new Set([...me.getCheckedIds(), ...me.list.store.items.map(record => String(record.id))]);

        const first = me.selectFirst && me.firstRow();

        me.applyChecks(checked && ids.size > me.checkedIds.size ? ids : new Set(first ? [String(first.id)] : []))
    }

    /**
     * @summary Sets the checked ids, selects them in the list, then fires selectionChange when they changed.
     * @param {Set<String>} ids
     * @param {Boolean} [silent=false]
     * @param {Boolean} [save=true] saveSelection: false for the restored ids
     * @protected
     */
    applyChecks(ids, silent = false, save = true) {
        const me      = this,
              // a pending single-select clear compares with the ids before it
              before  = me.clearFrom || me.checkedIds,
              changed = ids.size !== before.size || [...ids].some(id => !before.has(id));

        me.clearToken    = null;
        me.clearFrom     = null;
        me.checkedIds    = ids;
        me.checksTouched = true;
        [...me.seen.keys()].forEach(id => ids.has(id) || me.seen.delete(id));
        me.list.store.items.forEach(record => ids.has(String(record.id)) && me.seen.set(String(record.id), record));
        me.syncList();

        changed && save && me.saveSelection && me.stateId && me.writeState({ids: me.getCheckedIds()}).catch(() => {});
        changed && !silent && me.fire('selectionChange', {ids: me.getCheckedIds()})
    }

    /**
     * @summary Selects the loaded rows that are checked, without selectionChange of the list.
     * @protected
     */
    syncList() {
        const me    = this,
              list  = me.list,
              model = list.selectionModel;

        me.restoring = true;

        try {
            const records = list.store.items.filter(record => me.checkedIds.has(String(record.id)));

            model.deselectAll?.();
            records.length && model.select(records)
        } finally {
            me.restoring = false
        }

        me.syncSelectAll()
    }

    /**
     * @summary The select-all box: checked when every loaded row is, half checked when some
     * (hidden ones included) are.
     * @protected
     */
    syncSelectAll() {
        const me      = this,
              items   = me.list.store.items,
              all     = items.length > 0 && items.every(record => me.checkedIds.has(String(record.id)));

        me.getReference('selectAll')?.set({checked: all, indeterminate: !all && me.checkedIds.size > 0})
    }
}

export default Neo.setupClass(NavGrid);
