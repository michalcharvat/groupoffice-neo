import Container       from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar         from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button          from '../button/Button.mjs';
import SearchButton    from '../toolbar/SearchButton.mjs';
import {exportMenuItem} from '../export/exportEntities.mjs';
import MenuList        from '../menu/List.mjs';
import {t}             from '../Translate.mjs';
import {searchFilter, suggestedFilters} from '../filter/filterTypes.mjs';
import BatchEditButton from './BatchEditButton.mjs';
import MultiSelectToolbar, {bindGridRef} from './MultiSelectToolbar.mjs';

/**
 * tbsearch filters of a plain list: the query (GO.grid.ListToolbar searchFilters)
 * @type {Object[]}
 */
export const QUERY_FILTERS = [{name: 'text', type: 'string', multiple: false, title: t('Query')}];

/**
 * @summary The toolbar of an entity list: start items, search, end items, ⋮ (export, delete
 * selected, the host's items), and the multi select toolbar (batch edit, delete) over it.
 *
 * The list toolbar works on a GO.grid.GridPanel over a GO.data.JmapStore: name it in `gridRef` (a
 * reference looked up from the parents, the component, or a resolver), or bind it with setGrid() once
 * both exist. Search runs the text through the tbsearch filters (`searchFilters`, GO's
 * "name: value" syntax, custom fields of the entity too) and sets the store filter; only the
 * latest search counts. Delete goes through the grid's entity actions (deleteRecords(): the
 * confirmation, permissionLevel and entityActions.mayDelete()), so a list whose delete does more
 * (clears its detail panel …) keeps its own toolbar.
 *
 *     items: [{
 *         module       : ListToolbar,
 *         reference    : 'listToolbar',
 *         gridRef      : 'grid',
 *         flex         : 'none',
 *         exportFormats: ['xlsx', 'csv', 'json'],
 *         startItems   : [{module: Button, text: t('Show disabled'), …}],
 *         endItems     : [{module: SplitButton, icon: 'add', text: t('Add'), handler: …}], // GO.button.SplitButton: the main button
 *         moreItems    : ({export: exp, delete: del}) => [importItem, exp, {separator: true}, del],
 *         showMore     : true // false: no ⋮; 'auto': no ⋮ while moreItems returns none (syncMoreButton())
 *     }, {module: Grid, reference: 'grid', multiSelect: true, entityActions: {…}, …}]
 *
 * References inside: `moreButton`, `multiSelectToolbar`, `deleteSelectedButton`.
 * @class GO.grid.ListToolbar
 * @extends Neo.container.Base
 * @see GO.grid.GridPanel#entityActions
 * @see GO.grid.MultiSelectToolbar
 */
class ListToolbar extends Container {
    static config = {
        /**
         * @member {String} className='GO.grid.ListToolbar'
         * @protected
         */
        className: 'GO.grid.ListToolbar',
        /**
         * @member {String} ntype='go-list-toolbar'
         * @protected
         */
        ntype    : 'go-list-toolbar',
        // the multi select toolbar lies over the toolbar (MultiSelectToolbar.scss)
        baseCls  : ['go-mstb-host', 'neo-container'],
        /**
         * Items left of the search
         * @member {Object[]} startItems=[]
         */
        startItems: [],
        /**
         * The grid: the component, its reference (looked up from the parents) or a resolver
         * (toolbar) => grid; bound with setGrid() once it exists. null: call setGrid() yourself
         * @member {GO.grid.GridPanel|String|Function|null} gridRef=null
         */
        gridRef: null,
        /**
         * Items right of the search, before ⋮ (Add)
         * @member {Object[]} endItems=[]
         */
        endItems: [],
        /**
         * tbsearch filters of the search, null: no search
         * @member {Object[]|null} searchFilters=QUERY_FILTERS
         */
        searchFilters: QUERY_FILTERS,
        /**
         * More config of the search button, e.g. {reference: 'search'} for a host that reads its `value`
         * @member {Object|null} searchConfig=null
         */
        searchConfig: null,
        /**
         * Applies the search filter instead of store.setFilter(): filter => Promise (a list with its
         * own filter rules, e.g. no query without a folder), null: store.setFilter(). Only the latest
         * search calls it; the ordering of its own async work is up to it
         * @member {Function|null} applySearch=null
         */
        applySearch: null,
        /**
         * Export formats of the ⋮ "Export" (what the grid shows), null: no export
         * @member {String[]|null} exportFormats=null
         */
        exportFormats: null,
        /**
         * The ⋮ menu: ({export, delete}) => Object[] (export is null without exportFormats).
         * Default: export, separator, delete selected.
         * @member {Function|null} moreItems=null
         */
        moreItems: null,
        /**
         * The ⋮ button: true shown, false hidden, 'auto' shown only while its menu has items (moreItems
         * may return none, e.g. without delete rights): checked when the grid is bound, when this is set
         * and on syncMoreButton()
         * @member {Boolean|String} showMore_=true
         */
        showMore_: true,
        /**
         * Batch edit in the multi select toolbar: true for the custom fields, or a
         * GO.form.BatchEditDialog subclass with module fields
         * @member {Boolean|Function} batchEdit=true
         */
        batchEdit: true,
        /**
         * More items of the multi select toolbar, before batch edit and delete
         * @member {Object[]} multiSelectItems=[]
         */
        multiSelectItems: [],
        /**
         * Delete selected in the multi select toolbar and the ⋮ menu; false for a list whose rows cannot be deleted
         * (the server refuses it, e.g. a mail queue)
         * @member {Boolean} deleteSelected=true
         */
        deleteSelected: true,
        /**
         * Classes of the toolbar itself
         * @member {String[]} toolbarCls=['go-bg-mid','go-border-bottom']
         */
        toolbarCls: ['go-bg-mid', 'go-border-bottom']
    }

    /**
     * The list's grid (setGrid())
     * @member {GO.grid.GridPanel|null} grid=null
     */
    grid = null

    /**
     * @summary Builds the toolbar and the multi select toolbar from the configs.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.items = [{
            module: Toolbar,
            cls   : me.toolbarCls,
            items : [...me.startItems, '->', ...me.searchFilters ? [{
                module   : SearchButton,
                filters  : () => suggestedFilters(me.searchFilters, me.grid?.store?.entity),
                ...me.searchConfig,
                listeners: {search: ({text}) => me.search(text)}
            }] : [], ...me.endItems, {
                module   : Button,
                icon     : 'more_vert',
                reference: 'moreButton',
                // buttons that don't fit go to this menu (src/toolbar/overflow.mjs)
                isOverflowMenu: true,
                hidden   : me.showMore !== true,
                tooltip  : t('More options'),
                handler  : () => me.showMoreMenu()
            }]
        }, {
            module   : MultiSelectToolbar,
            reference: 'multiSelectToolbar',
            items    : [...me.multiSelectItems, ...me.batchEdit ? [{
                module   : BatchEditButton,
                reference: 'batchEditButton',
                dialog   : me.batchEdit === true ? null : me.batchEdit,
                listeners: {save: () => me.grid?.reloadEntities()}
            }] : [], ...me.deleteSelected ? [{
                module   : Button,
                icon     : 'delete',
                reference: 'deleteSelectedButton',
                tooltip  : t('Delete'),
                handler  : () => me.grid?.deleteRecords(me.grid.getSelectedRecords())
            }] : []]
        }]
    }

    /**
     * @summary Binds the grid of `gridRef` once the components created with this one exist.
     */
    onConstructed() {
        super.onConstructed();
        this.gridRef && Promise.resolve().then(() => bindGridRef(this))
    }

    /**
     * @summary Binds the grid of `gridRef` once added to another container, if not bound yet (a hidden
     * toolbar is not mounted).
     * @param {String} value
     * @param {String} oldValue
     */
    afterSetParentId(value, oldValue) {
        super.afterSetParentId(value, oldValue);
        this.gridRef && oldValue !== undefined && Promise.resolve().then(() => bindGridRef(this))
    }

    /**
     * @summary Binds the list's grid: the multi select toolbar, batch edit of its entity and the
     * delete button follow its selection.
     * @param {GO.grid.GridPanel} grid GO.grid.GridPanel with multiSelect and a JmapStore
     */
    setGrid(grid) {
        const me         = this,
              batchEdit  = me.getReference('batchEditButton'),
              sm         = grid.view.selectionModel;

        me.grid && !me.grid.isDestroyed && me.grid.view.selectionModel.un('selectionChange', me.onSelectionChange, me);
        me.grid = grid;

        batchEdit && (batchEdit.entity = grid.store.entity);
        me.getReference('multiSelectToolbar').setGrid(grid);
        sm.on('selectionChange', me.onSelectionChange, me);
        me.onSelectionChange();
        // only 'auto' depends on the grid: a host that hides ⋮ itself keeps it hidden
        me.showMore === 'auto' && me.syncMoreButton()
    }

    /**
     * @summary Shows or hides ⋮ (showMore).
     * @param {Boolean|String} value
     * @param {Boolean|String} oldValue
     * @protected
     */
    afterSetShowMore(value, oldValue) {
        this.syncMoreButton()
    }

    /**
     * @summary Shows ⋮ per `showMore`; with 'auto' only while moreMenuItems() has an item other than a
     * separator (hidden while no grid is bound). Call it when what moreItems returns changed.
     */
    syncMoreButton() {
        const me     = this,
              button = me.getReference?.('moreButton'),
              show   = me.showMore;

        button && (button.hidden = show === 'auto' ? !me.grid || !me.moreMenuItems().some(item => !item.separator) : !show)
    }

    /**
     * @summary Disables the bulk delete while no selected row may be deleted.
     * @protected
     */
    onSelectionChange() {
        const grid   = this.grid,
              button = this.getReference('deleteSelectedButton');

        button && (button.disabled = !grid.getSelectedRecords().some(record => grid.canDelete(record)))
    }

    /**
     * @summary Sets the store filter of the search text (searchFilters), through applySearch when
     * set; only the latest search counts.
     * @param {String} text
     * @returns {Promise<void>}
     */
    async search(text) {
        const me    = this,
              store = me.grid?.store,
              gen   = me.searchGen = (me.searchGen || 0) + 1;

        if (!store) {
            return
        }

        const filter = await searchFilter(text, me.searchFilters, store.entity);

        if (gen !== me.searchGen || me.isDestroyed || me.grid?.store !== store || store.isDestroyed) {
            return
        }

        try {
            await (me.applySearch ? me.applySearch(filter) : store.setFilter(filter))
        } catch (e) {}
    }

    /**
     * @summary Drops the answer of a running search: a filter set after this call wins over it.
     */
    cancelSearch() {
        this.searchGen = (this.searchGen || 0) + 1
    }

    /**
     * @summary The ⋮ items: moreItems() of the export and delete selected items, or both. Both are
     * disabled while the store has no scope (JmapStore scopeKeys): the export would send the filter without it.
     * @returns {Object[]} menu items
     */
    moreMenuItems() {
        const me      = this,
              grid    = me.grid,
              noScope = grid.store.hasScope?.() === false,
              del     = me.deleteSelected === false ? null : grid.deleteSelectedMenuItem(),
              items   = {
                  export: me.exportFormats ? exportMenuItem(me, {entity: grid.store.entity, store: grid.store, formats: me.exportFormats, disabled: noScope}) : null,
                  delete: del && noScope ? {...del, disabled: true} : del
              };

        return (me.moreItems?.(items) || (items.export && items.delete ? [items.export, {separator: true}, items.delete] : [items.export, items.delete])).filter(Boolean)
    }

    /**
     * @summary Shows the ⋮ menu below its button: the toolbar buttons that don't fit first (src/toolbar/overflow.mjs).
     */
    showMoreMenu() {
        const me       = this,
              overflow = me.items[0].overflowMenuItems?.() || [];

        me.grid && MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : me.getReference('moreButton').id,
            items   : [...overflow, ...overflow.length ? [{separator: true}] : [], ...me.moreMenuItems()]
        })
    }

    /**
     * @summary Unbinds the grid's selection.
     * @param {...*} args
     */
    destroy(...args) {
        const grid = this.grid;

        grid && !grid.isDestroyed && grid.view?.selectionModel?.un('selectionChange', this.onSelectionChange, this);
        super.destroy(...args)
    }
}

export default Neo.setupClass(ListToolbar);
