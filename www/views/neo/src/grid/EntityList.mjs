import Container   from '../../node_modules/neo.mjs/src/container/Base.mjs';
import {LEVEL_CREATE} from '../Acl.mjs';
import SplitButton from '../button/SplitButton.mjs';
import JmapStore   from '../data/JmapStore.mjs';
import client      from '../jmap/Client.mjs';
import TableTitle  from '../component/TableTitle.mjs';
import {t}         from '../Translate.mjs';
import GridPanel   from './GridPanel.mjs';
import {searchFilter} from '../filter/filterTypes.mjs';
import ListToolbar, {QUERY_FILTERS} from './ListToolbar.mjs';

/**
 * @summary Start items with `title` as a GO.component.TableTitle after the show sidebar button (go-show-west), unless
 * they carry a title already: a TableTitle, a heading tag (h1-h6) or an item with the class go-toolbar-title or
 * go-toolbar-heading.
 * @param {Object[]} items
 * @param {String|null} title
 * @returns {Object[]}
 */
export function withTitle(items, title) {
    const cls     = item => [].concat(item?.cls || []),
          isTitle = item => item?.module === TableTitle || /^h[1-6]$/.test(item?.tag || '') ||
              cls(item).some(c => c === 'go-toolbar-title' || c === 'go-toolbar-heading');

    if (!title || items.some(isTitle)) {
        return items
    }

    const at = items.findIndex(item => cls(item).includes('go-show-west')) + 1;

    return [...items.slice(0, at), {module: TableTitle, title}, ...items.slice(at)]
}

/**
 * @summary The default entity list a module drops in: GO.grid.ListToolbar (start items, search,
 * Add, end items, ⋮ with export and delete selected, the multi select toolbar with batch edit and
 * delete) over a GO.grid.GridPanel of a GO.data.JmapStore, bound to each other. No ExtJS
 * counterpart: ExtJS modules build this from go.grid.GridPanel and their own tbar.
 *
 * The grid has multiSelect, `navigateOnRowClick` (its `navigate` {record} is fired by the list too),
 * `notifyLoadError` and a scroll loading store (pageSize 50); `entityActions` give edit and delete.
 * The ⋮ exports JSON by default; set `toolbar.exportFormats` (['xlsx', 'csv', 'json'] …) for an entity
 * with those converters; Export and delete selected are off while the store has no scope (JmapStore
 * scopeKeys). Add is hidden until `mayAdd` is true (`addDenied: 'disable'` disables it instead, as
 * classic): set it from the module's rights, or call addFor() with the container(s) a new row goes in
 * (allowed when the user may create in one of them). Add opens entityActions.dialog with `addValues`;
 * override onAdd() for more.
 *
 *     {
 *         module   : EntityList,
 *         reference: 'list',
 *         toolbar  : {searchFilters: FILTERS, exportFormats: ['csv']},
 *         grid     : {
 *             stateId      : 'notes-grid',
 *             entityActions: {dialog: () => import('./NoteDialog.mjs'), displayField: 'name'},
 *             store        : {entity: 'Note', model: NoteModel, properties: ['id', 'name', 'permissionLevel']},
 *             columns      : [...]
 *         }
 *     }
 *     // when the notebook changes:
 *     const id = await list.addFor('NoteBook', noteBookIds);
 *     id && (list.addValues = {noteBookId: id}); // null: no permission (Add hidden) or a later call took over
 *     // no ⋮ while moreItems returns none: toolbar: {showMore: 'auto', moreItems: …}, then after a rights change
 *     list.syncMoreButton();
 *     // a deep link (route) to a row: selected once the scoped rows are in
 *     list.selectWhenLoaded(routeId);
 *
 * Names of related entities: `loadNames` (async (records, {fresh}) => void) runs for the rows a loaded
 * store already holds, after each load (fresh: true, the rows were replaced) and load more (fresh:
 * false), then the rows render again; `onNamesChange` ((fn) => remover) runs it again (fresh: false)
 * when cached names change. The store made from the grid's store config is destroyed with the list.
 *
 * Deleted rows: `deleted` {entity, ids, next} of the grid is fired by the list too. When the grid did
 * not navigate to a row in their place (next null, or navigateOnRowClick: false), the GO.modules.ModulePanel around the list leaves a deleted record its
 * detail shows (leaveDeletedRecords(): detail emptied, hash back to the module root).
 *
 * A search outside the list (a module header search): `externalSearch: true` builds no toolbar (no Add, no ⋮);
 * call search(text), parsed by `toolbar.searchFilters` and set through `toolbar.applySearch` as the toolbar would.
 * Before setting a filter that replaces the search (another channel …) call cancelSearch(), so a running search
 * can't overwrite it:
 *
 *     {module: EntityList, externalSearch: true, toolbar: {applySearch: filter => store.setFilter(filter)}, …}
 *     list.search('report');
 *     list.cancelSearch(); store.setFilter({channelId: 5, text: undefined});
 *
 * References inside: `listToolbar`, `addButton` (not with externalSearch), `grid` (and those of GO.grid.ListToolbar).
 * Events: navigate {record}, deleted {entity, ids, next}.
 * @class GO.grid.EntityList
 * @extends Neo.container.Base
 * @see GO.grid.ListToolbar
 * @see GO.grid.GridPanel#entityActions
 */
class EntityList extends Container {
    static config = {
        /**
         * @member {String} className='GO.grid.EntityList'
         * @protected
         */
        className: 'GO.grid.EntityList',
        /**
         * @member {String} ntype='go-entity-list'
         * @protected
         */
        ntype  : 'go-entity-list',
        baseCls: ['go-entity-list', 'neo-container'],
        layout: {ntype: 'vbox', align: 'stretch'},
        /**
         * GO.grid.GridPanel config; `store` is a GO.data.JmapStore config (entity, model, properties …)
         * or a store instance (not destroyed with the list)
         * @member {Object} grid={}
         */
        grid: {},
        /**
         * More GO.grid.ListToolbar config (searchFilters, exportFormats, moreItems, showMore, multiSelectItems …)
         * @member {Object} toolbar={}
         */
        toolbar: {},
        /**
         * No GO.grid.ListToolbar: the search comes from outside through search(text); `toolbar` gives
         * only its searchFilters and applySearch (called on the list)
         * @member {Boolean} externalSearch=false
         */
        externalSearch: false,
        /**
         * Items left of the search
         * @member {Object[]} tbarStart=[]
         */
        tbarStart: [],
        /**
         * The module's title, shown after the show sidebar button when tbarStart has no title (set by
         * GO.modules.ModulePanel on its center list, see withTitle())
         * @member {String|null} moduleTitle=null
         */
        moduleTitle: null,
        /**
         * Items right of Add, before ⋮
         * @member {Object[]} tbarEnd=[]
         */
        tbarEnd: [],
        /**
         * Shows Add (the user may create a row)
         * @member {Boolean} mayAdd_=false
         */
        mayAdd_: false,
        /**
         * Add while mayAdd is false: 'hide' or 'disable' (classic disables Add without a container)
         * @member {String} addDenied='hide'
         */
        addDenied: 'hide',
        /**
         * Values the Add dialog opens with (the container of the new row …)
         * @member {Object|null} addValues=null
         */
        addValues: null,
        /**
         * async (records, {fresh}) => void: loads the names of related entities of the loaded rows;
         * fresh: a full load replaced the rows (not a load more or a names change)
         * @member {Function|null} loadNames=null
         */
        loadNames: null,
        /**
         * (fn) => remover: calls fn when cached names change
         * @member {Function|null} onNamesChange=null
         */
        onNamesChange: null
    }

    /**
     * @summary totalDisplay toolbar start: the module's heading (go-toolbar-heading / go-toolbar-title)
     * becomes the GO.component.TableTitle with the count under it, so the name is shown once; without
     * a heading or title a TableTitle with the module's title goes after the show sidebar button.
     * @param {Object[]} items tbarStart
     * @returns {Object[]}
     */
    static titleItems(items) {
        const isHeading = item => item?.cls?.includes?.('go-toolbar-heading') || item?.cls?.includes?.('go-toolbar-title'),
              heading   = items.find(isHeading);

        if (heading) {
            return items.map(item => item === heading ? {module: TableTitle, title: heading.text || ''} : item)
        }

        if (items.some(item => item?.module === TableTitle || item?.ntype === 'go-table-title')) {
            return items
        }

        const index = items[0]?.cls?.includes?.('go-show-west') ? 1 : 0;

        return [...items.slice(0, index), {module: TableTitle}, ...items.slice(index)]
    }

    /**
     * @summary Builds the toolbar and the grid.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me   = this,
              grid = me.grid,
                    // a store config (not an instance) gets the list's JmapStore defaults; the grid destroys the store it makes
              own  = Neo.typeOf(grid.store) === 'Object';

        me.items = [...me.externalSearch ? [] : [{
            module       : ListToolbar,
            flex         : 'none',
            // JSON: every entity has its converter; xlsx / csv / html only where the entity has them
            exportFormats: ['json'],
            ...me.toolbar,
            // the list's own wiring, not overridable (Add goes in endItems, more items via tbarEnd)
            reference : 'listToolbar',
            // the module's title when tbarStart has none; totalDisplay: the count goes under that title
            startItems: grid.totalDisplay ? EntityList.titleItems(withTitle(me.tbarStart, me.moduleTitle)) : withTitle(me.tbarStart, me.moduleTitle),
            endItems  : [{
                module   : SplitButton,
                icon     : 'add',
                reference: 'addButton',
                tooltip  : t('Add'),
                hidden   : !me.mayAdd && me.addDenied === 'hide',
                disabled : !me.mayAdd && me.addDenied === 'disable',
                handler  : () => me.onAdd()
            }, ...me.tbarEnd]
        }], {
            module            : GridPanel,
            flex              : 1,
            multiSelect       : true,
            navigateOnRowClick: true,
            notifyLoadError   : true,
            ...grid,
            reference: 'grid',
            store: own ? {module: JmapStore, pageSize: 50, scrollLoad: true, ...grid.store} : grid.store
        }]
    }

    /**
     * @summary Binds the toolbar to the grid, relays `navigate` and `deleted` and loads the names after each load.
     */
    onConstructed() {
        super.onConstructed();

        const me    = this,
              grid  = me.getReference('grid'),
              store = grid.store;

        me.getReference('listToolbar')?.setGrid(grid);
        grid.on('navigate', ({record}) => me.isDestroyed || me.fire('navigate', {record}));
        grid.on('deleted', data => me.isDestroyed || me.onGridDeleted(data));

        me.loadNames && me.bindNames(store, grid)
    }

    /**
     * @summary Fires `deleted`; when the grid did not navigate to a row in place of the deleted ones, the module panel
     * around the list leaves a deleted record it shows.
     * @param {Object} data grid `deleted` {entity, ids, next}
     * @protected
     */
    onGridDeleted(data) {
        const me = this;

        me.fire('deleted', data);
        // navigate {afterDelete} to the next row opens it; otherwise (none, or navigateOnRowClick: false) leave the deleted one
        const navigated = data.next && me.getGrid()?.navigateOnRowClick;

        !navigated && !me.isDestroyed && me.up({isModulePanel: true})?.leaveDeletedRecords(data.entity, data.ids)
    }

    /**
     * @summary Runs loadNames for the rows the store holds, after each full load (fresh) and load
     * more, and when cached names change; then renders the rows again.
     * @param {GO.data.JmapStore} store
     * @param {GO.grid.GridPanel} grid
     * @protected
     */
    bindNames(store, grid) {
        const me    = this,
              names = async (fresh = false) => {
                  try {
                      await me.loadNames(store.items, {fresh})
                  } catch (e) {
                      // the rows show without the names; the listeners don't await this
                      console.error('EntityList: loadNames', e)
                  }
                  // rows already shown are skipped by createViewData(): render them again with the names
                  me.isDestroyed || grid.isDestroyed || grid.refreshRows()
              };

        me.namesStore     = store;
        me.namesListeners = {
            // the add of a loadMore fires load {postChunkLoad} before loadMore: its names come with loadMore.
            // neo's chunked add ends with load {postChunkLoad, total}: the rest of the rows. A local sort keeps the rows.
            load    : ({postChunkLoad, total, isSort} = {}) => isSort || (postChunkLoad ? total !== undefined && names() : names(true)),
            loadMore: () => names()
        };
        store.on(me.namesListeners);
        me.removeNamesListener = me.onNamesChange?.(() => me.isDestroyed || names());
        // rows the store held before the list was built; a load running now brings its own
        store.isLoaded && !store.isLoading && names(true)
    }

    /**
     * @summary Shows or hides Add, or enables or disables it (addDenied).
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMayAdd(value, oldValue) {
        const button = this.getReference?.('addButton');

        button && (button[this.addDenied === 'disable' ? 'disabled' : 'hidden'] = !value)
    }

    /**
     * @summary Shows or hides the toolbar's ⋮ again (`toolbar.showMore: 'auto'`: hidden while `toolbar.moreItems`
     * returns none): call it when what moreItems returns changed (the user's rights were loaded …).
     */
    syncMoreButton() {
        this.getReference('listToolbar')?.syncMoreButton()
    }

    /**
     * @summary The list's grid.
     * @returns {GO.grid.GridPanel}
     */
    getGrid() {
        return this.getReference('grid')
    }

    /**
     * @summary Runs a search as the toolbar's search field does (GO.grid.ListToolbar#search()), e.g. from a header
     * search (externalSearch); only the latest search counts.
     * @param {String} text
     * @returns {Promise<void>}
     */
    async search(text) {
        const me      = this,
              toolbar = me.getReference('listToolbar');

        if (toolbar) {
            return toolbar.search(text || '')
        }

        const store = me.getGrid().store,
              gen   = me.searchGen = (me.searchGen || 0) + 1,
              {searchFilters = QUERY_FILTERS, applySearch} = me.toolbar,
              filter = await searchFilter(text || '', searchFilters, store.entity);

        if (gen !== me.searchGen || me.isDestroyed || me.getGrid().store !== store || store.isDestroyed) {
            return
        }

        try {
            await (applySearch ? applySearch.call(me, filter) : store.setFilter(filter))
        } catch (e) {}
    }

    /**
     * @summary Drops the answer of a running search(): a filter set after this call wins over it.
     */
    cancelSearch() {
        const toolbar = this.getReference('listToolbar');

        toolbar ? toolbar.cancelSearch() : this.searchGen = (this.searchGen || 0) + 1
    }

    /**
     * @summary Sets mayAdd from the user's level on the container(s) a new row goes in (an address
     * book, the parent row …): Add shows when one of them gives create permission. Only the latest
     * call counts; no ids hides Add.
     * @param {String} entity container entity, e.g. 'NoteBook'
     * @param {String|Number|Array|null} ids
     * @returns {Promise<String|null>} id of the first container the user may create in, null: none
     * (or a later call took over)
     */
    async addFor(entity, ids) {
        const me  = this,
              gen = me.addGen = (me.addGen || 0) + 1;

        ids = (Array.isArray(ids) ? ids : [ids]).filter(id => id != null && id !== '').map(String);

        me.mayAdd = false;

        if (!ids.length) {
            return null
        }

        let found = null;

        try {
            const rows = await client.get(entity, ids, ['id', 'permissionLevel']);

            // in the order of ids (classic: the first checked container), not of the answer
            found = ids.find(id => rows.some(row => String(row?.id) === id && (row.permissionLevel || 0) >= LEVEL_CREATE)) ?? null
        } catch (e) {
            console.warn('EntityList: ' + entity + ' permission', e)
        }

        if (gen !== me.addGen || me.isDestroyed) {
            return null
        }

        me.mayAdd = found !== null;
        return found
    }

    /**
     * @summary Selects the row of id (a deep link) once the rows of the store's scoped query are in: now when
     * loaded, else after the next load, load more or failed load that leaves none running (a load
     * without scope is no answer). Through the grid, so selectionChange fires. A row that is not loaded
     * stays unselected; a newer call (also with null) cancels the wait.
     * @param {String|Number|null} id
     * @returns {Promise<Object|null>} the selected record, null: not loaded (or cancelled)
     */
    selectWhenLoaded(id) {
        const me    = this,
              grid  = me.getGrid(),
              store = grid?.store,
              ready = () => store.isLoaded && !store.isLoading && store.hasScope?.() !== false;

        me.stopSelectWhenLoaded?.();

        if (id == null || !store) {
            return Promise.resolve(null)
        }

        const select = () => {
            const record = store.get(id) ?? store.get(String(id)) ?? null;

            record && grid.selectTraitRecords([record]);
            return record
        };

        if (ready()) {
            return Promise.resolve(select())
        }

        return new Promise(resolve => {
            // a failed load fires loadError before it clears isLoading: checked a microtask later
            const listeners = {load: () => check(), loadMore: () => check(), loadError: () => queueMicrotask(check)},
                  // the wait ends: removes the listeners; resolves null unless a record follows
                  stop      = me.stopSelectWhenLoaded = (record = null) => {
                      store.isDestroyed || store.un(listeners);
                      me.stopSelectWhenLoaded = null;
                      resolve(record)
                  },
                  check     = () => me.stopSelectWhenLoaded === stop && ready() && stop(select());

            store.on(listeners)
        })
    }

    /**
     * @summary Add: opens the grid's entityActions.dialog with addValues.
     * @returns {Promise<Neo.component.Base|null>} the dialog
     */
    onAdd() {
        const values = this.addValues;

        return this.getGrid().openDialog(values ? {values: {...values}} : {})
    }

    /**
     * @summary Removes the names listeners (the grid destroys the store it made from its store config).
     * @param {...*} args
     */
    destroy(...args) {
        const me = this;

        me.removeNamesListener?.();
        me.stopSelectWhenLoaded?.();
        me.namesListeners && !me.namesStore.isDestroyed && me.namesStore.un(me.namesListeners);
        super.destroy(...args)
    }
}

export default Neo.setupClass(EntityList);
