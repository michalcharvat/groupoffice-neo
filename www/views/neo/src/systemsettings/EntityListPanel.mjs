import Container     from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Button        from '../button/Button.mjs';
import client        from '../jmap/Client.mjs';
import {destroyEntities} from '../data/destroyEntities.mjs';
import JmapStore     from '../data/JmapStore.mjs';
import {parseQuery}  from '../filter/filterTypes.mjs';
import ListToolbar, {QUERY_FILTERS} from '../grid/ListToolbar.mjs';
import {bindGridRef} from '../grid/MultiSelectToolbar.mjs';
import ActionTable   from '../list/ActionTable.mjs';
import MenuList      from '../menu/List.mjs';
import {notifyError} from '../Notify.mjs';
import {t}           from '../Translate.mjs';

/**
 * @summary The JMAP filter of a search text through the tbsearch filters (GO's "name: value"
 * syntax, parseQuery() as in GO.grid.ListToolbar): `{text}` for a plain search, null when empty.
 * @param {String|null|undefined} query
 * @param {Object[]} [filters=QUERY_FILTERS] filter definitions (see filter/filterTypes.mjs)
 * @returns {Object|null}
 */
export function lookupFilter(query, filters=QUERY_FILTERS) {
    return parseQuery(query, filters) || null
}

/**
 * @summary The query filter of a list: its fixed filter AND the search (AND keeps both: a compound
 * fixed filter or its own text would swallow a merged key).
 * @param {Object|null} jmapFilter
 * @param {Object|null} search
 * @returns {Object|undefined}
 */
export function listFilter(jmapFilter, search) {
    return jmapFilter && search ? {operator: 'AND', conditions: [jmapFilter, search]} : jmapFilter || search || undefined
}

/**
 * @summary The JmapStore filter of a list: its fixed filter with the search of GO.grid.ListToolbar ({text, search}
 * of searchFilter()) as an AND group, so neither replaces a key of the other (JmapStore#getJmapFilter() ANDs
 * the groups and merges the texts). A fixed filter that is an operator group itself becomes a group too.
 * @param {Object|null} jmapFilter
 * @param {Object|null} [search] {text, search}
 * @returns {Object}
 */
export function storeFilter(jmapFilter, search) {
    const conditions = [...search?.text ? [{text: search.text}] : [], ...search?.search ? [search.search] : []];

    return {
        ...jmapFilter?.operator ? {goFilter: jmapFilter} : jmapFilter,
        ...conditions.length ? {goSearch: {operator: 'AND', conditions}} : null
    }
}

/**
 * @summary The JmapStore of an EntityListPanel: `prepare(list)` (the panel's prepareRecords()) may change the
 * queried entities asynchronously before they become rows, after `relations`.
 * @class GO.systemsettings.EntityListStore
 * @extends GO.data.JmapStore
 * @private
 */
class EntityListStore extends JmapStore {
    static config = {
        className: 'GO.systemsettings.EntityListStore',
        /**
         * async (list) => rows, null: the entities as they come
         * @member {Function|null} prepare=null
         */
        prepare: null
    }

    /**
     * @summary Relations, then prepare() in place of the list (load() and loadMore() make the rows of the list).
     * @param {Object[]} list
     * @returns {Promise<Map<String, Object>>}
     * @protected
     */
    async resolveRelations(list) {
        const data = await super.resolveRelations(list),
              rows = this.prepare ? await this.prepare(list) : list;

        rows !== list && list.splice(0, list.length, ...rows);
        return data
    }
}

export {EntityListStore};
Neo.setupClass(EntityListStore);

/**
 * @summary A System settings card that lists one JMAP entity in a GO.list.ActionTable (a GO.grid.GridPanel) on a
 * GO.data.JmapStore, with add / edit / delete, like the go.grid.GridPanel cards modules put in System settings (API keys,
 * OAuth2 clients, WOPI services, IMAP servers): a GO.grid.ListToolbar with search and Add, a ⋮ per row with Edit and
 * Delete, double click edits. Changes are saved right away, not with the dialog's Save. The store follows server
 * pushes, so another admin's change shows too.
 *
 *     class KeysPanel extends EntityListPanel {
 *         static config = {
 *             className : 'GO.community.apikeys.view.KeysPanel',
 *             entity    : 'Key',
 *             properties: ['id', 'name', 'userId'],
 *             columns   : [{text: t('Name'), field: 'name', flex: true}],
 *             dialog    : () => import('./KeyDialog.mjs'),   // a Dialog, opened with entityId
 *             intro     : t('API keys can be used ...')
 *         }
 *     }
 *
 * `searchable: true` adds the toolbar search button (tbsearch, GO.toolbar.SearchButton, reference `search`:
 * its `value` is the searched text) with the filters `searchFilters` (custom fields of the entity too),
 * AND-combined with `jmapFilter`; columns with `sortable` sort on the server (their header sets `jmapSort`
 * and reloads); `deleteKey: true` deletes the focused row on Delete (GOUI table "delete" listener).
 * Names of related entities come with `relations` (GO.Relations, e.g. `user` registered for the entity).
 *
 * Subclasses may override prepareRecords(list) (async changes of the queried entities; prefer `relations`),
 * onAction(action, record) for extra `actions`, and mayEdit(record) / mayDelete(record) to hide a row's buttons,
 * createHeaderItems() / createToolbarItems() (left in the toolbar) / createExtraItems() for more items.
 * A subclass with a query of its own overrides load() and sets the table's `records` (no push reloads then).
 *
 * On a phone the rows are tiles (ActionTable `phoneList`, default `true`: the first two columns): a tap edits, a swipe
 * shows the row's actions (⋮: Edit, Delete). A subclass sets `phoneList: {tile: record => ({title, subtitle})}` for
 * better tiles, `false` for the table.
 */
class EntityListPanel extends Container {
    static config = {
        className: 'GO.systemsettings.EntityListPanel',
        baseCls  : ['go-systemsettings-panel', 'go-entity-list-panel', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * JMAP entity
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * Entity/get properties
         * @member {String[]|null} properties=null
         */
        properties: null,
        /**
         * Entity/query sort
         * @member {Object[]} jmapSort=[]
         */
        jmapSort: [],
        /**
         * Entity/query filter
         * @member {Object|null} jmapFilter=null
         */
        jmapFilter: null,
        /**
         * Related entities put on the records (JmapStore relations, GO.Relations)
         * @member {Array<String|Object>|null} relations=null
         */
        relations: null,
        /**
         * The search button of the ListToolbar (left of an icon only add button)
         * @member {Boolean} searchable=false
         */
        searchable: false,
        /**
         * The tbsearch filters of the search box ("name: value"), e.g. adding {name: 'name', type: 'string', title}
         * @member {Object[]} searchFilters=QUERY_FILTERS
         */
        searchFilters: QUERY_FILTERS,
        /**
         * ActionTable columns
         * @member {Object[]} columns=[]
         */
        columns: [],
        /**
         * Row actions besides edit and delete (handled in onAction())
         * @member {Object[]} actions=[]
         */
        actions: [],
        /**
         * Rows can be edited (dialog)
         * @member {Boolean} editable=true
         */
        editable: true,
        /**
         * () => import() of the Dialog that creates and edits an entity
         * @member {Function|null} dialog=null
         */
        dialog: null,
        /**
         * Text above the table
         * @member {String|null} intro=null
         */
        intro: null,
        /**
         * Text of the add button, null for an icon only. With a text the button is flat and leads the toolbar
         * (classic tbar "Add"), the icon only one stays at the right
         * @member {String|null} addText=null
         */
        addText: null,
        /**
         * Title at the left of the toolbar (classic tbtitle)
         * @member {String|null} toolbarTitle=null
         */
        toolbarTitle: null,
        /**
         * Name of a record in the delete question
         * @member {String} displayField='name'
         */
        displayField: 'name',
        /**
         * Delete on a focused row deletes it (ActionTable deleteKey)
         * @member {Boolean} deleteKey=false
         */
        deleteKey: false,
        /**
         * Tiles on a phone (ActionTable phoneList): true for the first two columns, {tile}, or false for the table
         * @member {Object|Boolean} phoneList=true
         */
        phoneList: true,
        /**
         * The entities give the session's authentication domains (IMAP, LDAP servers): read them
         * again after each load, save and delete (client.reloadAuthDomains())
         * @member {Boolean} authDomains=false
         */
        authDomains: false
    }

    /**
     * Counts loads of subclasses with their own load(): only the answer of the latest one is shown
     * @member {Number} loadCounter=0
     */
    loadCounter = 0

    /**
     * The search of the toolbar: {text, search} of searchFilter(), null before the first
     * @member {Object|null} searchFilter=null
     */
    searchFilter = null

    /**
     * load() was asked for before the table had its grid (the System settings dialog loads a card it just made)
     * @member {Boolean} loadPending=false
     */
    loadPending = false

    /**
     * @summary Builds intro, header items, toolbar, table and extra items.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me        = this,
            addButton = {
                module   : Button,
                reference: 'addButton',
                icon     : 'add',
                // no text key at all for the icon only one: an explicit text undefined skips neo's afterSetText, the button
                // misses no-text and gets the padding of a text button
                ...me.addText ? {text: me.addText} : {tooltip: t('Add')},
                handler  : () => me.edit(null)
            };

        me.items = [...me.intro ? [{
            ntype: 'component',
            tag  : 'p',
            cls  : ['go-systemsettings-text'],
            flex : 'none',
            text : me.intro
        }] : [], ...me.createHeaderItems(), {
            module        : ListToolbar,
            reference     : 'listToolbar',
            cls           : ['go-systemsettings-grid-tbar'],
            flex          : 'none',
            toolbarCls    : [],
            gridRef       : () => me.getReference('table')?.grid,
            searchFilters : me.searchable ? me.searchFilters : null,
            searchConfig  : {reference: 'search'},
            applySearch   : filter => me.applySearch(filter),
            showMore      : false,
            batchEdit     : false,
            deleteSelected: false,
            startItems    : [
                ...me.toolbarTitle ? [{ntype: 'component', tag: 'h4', cls: ['go-toolbar-title'], flex: 'none', text: me.toolbarTitle}] : [],
                ...me.addText ? [addButton] : [],
                ...me.createToolbarItems()
            ],
            endItems      : me.addText ? [] : [addButton]
        }, {
            module   : ActionTable,
            reference: 'table',
            flex     : '1 0 auto', // fills the card (System settings rule), never shrinks: a long list grows and the card scrolls
            columns  : me.columns,
            sort     : me.jmapSort,
            deleteKey: me.deleteKey,
            phoneList: me.phoneList,
            // no entity: a subclass's own records
            jmapStore: me.entity ? {
                module    : EntityListStore,
                entity    : me.entity,
                properties: me.properties,
                relations : me.relations,
                jmapFilter: storeFilter(me.jmapFilter),
                jmapSort  : me.jmapSort,
                // GO 26 go.panels.ScrollLoader: pages of 40, the table loads the next one after each (ActionTable)
                scrollLoad: true,
                pageSize  : 40,
                prepare   : list => me.prepareRecords(list)
            } : null,
            actions  : [
                ...me.actions,
                // GO 26 RowActions ⋮: Edit and Delete
                {action: 'menu', icon: 'more_vert', tooltip: t('More options'), hidden: record => !me.mayEditRow(record) && !me.mayDelete(record)}
            ],
            listeners: {
                action        : ({action, record, target}) => action === 'menu' ? me.showRowMenu(record, target) : me.onAction(action, record),
                rowDoubleClick: ({record}) => me.mayEditRow(record) && me.edit(record.id),
                sort          : ({sort}) => me.onSort(sort),
                deleteKey     : ({record}) => me.mayDelete(record) && me.remove(record),
                load          : () => me.onRowsLoaded(),
                loadError     : ({error}) => me.isDestroyed || notifyError(me, error),
                // the grid exists, or a column change replaced it: the toolbar searches its store
                gridChange    : () => me.onGridChange()
            }
        }, ...me.createExtraItems()]
    }

    /**
     * Items between the intro and the toolbar
     * @returns {Object[]}
     */
    createHeaderItems() {
        return []
    }

    /**
     * @summary Toolbar items at the left.
     * @returns {Object[]}
     */
    createToolbarItems() {
        return []
    }

    /**
     * @summary The toolbar search (tbsearch: from 3 characters, on Enter and when emptied) was made: query again.
     * @param {Object} filter {text, search} of searchFilter()
     * @returns {Promise<void>}
     */
    applySearch(filter) {
        this.searchFilter = filter;
        return this.load()
    }

    /**
     * @summary Reloads a moment after the last key stroke (a subclass's own search field).
     */
    onSearchChange() {
        const me = this;

        clearTimeout(me.searchTimer);
        me.searchTimer = setTimeout(() => me.isDestroyed || me.load(), 300)
    }

    /**
     * @summary A sortable column header was clicked: query again in that order.
     * @param {Object[]} sort
     */
    onSort(sort) {
        this.jmapSort = sort;
        this.load()
    }

    /**
     * Items below the table
     * @returns {Object[]}
     */
    createExtraItems() {
        return []
    }

    /**
     * @summary The JmapStore of the rows, null without `entity`.
     * @returns {GO.data.JmapStore|null}
     */
    get listStore() {
        return this.entity && this.getReference('table')?.grid?.store || null
    }

    /**
     * @summary Queries the rows matching jmapFilter and the search in jmapSort; the System settings dialog calls it
     * when it opens, the panel after each change. Server pushes reload them too; an older answer arriving late is
     * dropped (JmapStore), an error is shown (loadError). Pages of 40 follow each other (ActionTable).
     * @param {Object} [opts] store.load() options: {keepCount: true} reloads as many rows as are loaded (after a change)
     * @returns {Promise<void>}
     */
    async load(opts) {
        const me    = this,
              store = me.listStore;

        // the table creates its grid after this panel: a load asked for before runs then (onGridChange())
        if (!store) {
            me.loadPending = !!me.entity;
            return
        }

        me.loadPending = false;

        // read here: a subclass may change them before it calls load() (davclient: the owner)
        store.jmapFilter = storeFilter(me.jmapFilter, me.searchable ? me.searchFilter : null);
        store.jmapSort   = me.jmapSort;

        await store.load(opts).catch(() => {})
    }

    /**
     * @summary The table created or replaced its grid: the toolbar binds it, a load asked for before it runs now.
     */
    onGridChange() {
        const toolbar = this.getReference('listToolbar');

        toolbar && bindGridRef(toolbar);
        this.loadPending && this.load()
    }

    /**
     * @summary The rows were loaded (also a push reload): authentication domains are read again (`authDomains`).
     */
    onRowsLoaded() {
        const me    = this,
              store = me.listStore,
              done  = store && `${store.loadGeneration}:${store.count}`;

        // once a load has all its pages (its last page fires the store's load and loadMore); rows of a subclass's own query: each time
        if (!me.authDomains || store && (store.hasMore() || done === me.domainsAt)) {
            return
        }

        me.domainsAt = done;
        // the list is shown already: a failed refresh only leaves the old domains
        client.reloadAuthDomains().catch(e => console.error('auth domains', e))
    }

    /**
     * Rows as the table shows them (e.g. names looked up): the queried entities after `relations`, before they
     * become rows (prefer `relations`, which also follow the pushes of the related entities)
     * @param {Object[]} list
     * @returns {Promise<Object[]>}
     */
    async prepareRecords(list) {
        return list
    }

    /**
     * Whether a row may be edited (row menu Edit, double click)
     * @param {Object} record
     * @returns {Boolean}
     */
    mayEdit(record) {
        return true
    }

    /**
     * @summary Whether a row opens its dialog: `editable` and mayEdit().
     * @param {Object} record
     * @returns {Boolean}
     */
    mayEditRow(record) {
        return !!this.editable && !!this.mayEdit(record)
    }

    /**
     * @summary The ⋮ of a row: Edit and Delete (disabled when the row may not), through onAction().
     * @param {Object} record
     * @param {String} target DOM id the menu aligns to
     */
    showRowMenu(record, target) {
        const me = this;

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target,
            items   : [
                ...me.editable ? [{text: t('Edit'), icon: 'edit', disabled: !me.mayEdit(record), handler: () => me.onAction('edit', record)}, {separator: true}] : [],
                {text: t('Delete'), icon: 'delete', disabled: !me.mayDelete(record), handler: () => me.onAction('delete', record)}
            ]
        })
    }

    /**
     * Whether a row may be deleted (row menu Delete, deleteKey)
     * @param {Object} record
     * @returns {Boolean}
     */
    mayDelete(record) {
        return true
    }

    /**
     * @param {String} action
     * @param {Object} record
     */
    onAction(action, record) {
        if (action === 'edit') {
            this.edit(record.id)
        } else if (action === 'delete') {
            this.remove(record)
        }
    }

    /**
     * @summary Opens the dialog of an entity, a new one without id.
     * @param {String|null} id null: new
     * @param {Object} [values] initial values of a new entity
     * @returns {Promise<GO.form.Dialog|undefined>} the dialog
     */
    async edit(id, values) {
        let me = this;

        if (!me.dialog) {
            return
        }

        const {default: Dialog} = await me.dialog(),
              dialog            = Neo.create(Dialog, {appName: me.appName, windowId: me.windowId, entityId: id, ...values ? {values} : {}});

        dialog.on('save', () => me.load({keepCount: true}));

        return dialog
    }

    /**
     * @summary Deletes the row after a confirmation and reloads.
     * @param {Object} record
     */
    async remove(record) {
        await destroyEntities(this, this.entity, [record], {displayField: this.displayField}) && this.load({keepCount: true})
    }

    /**
     * @summary Stops a pending search reload.
     */
    destroy(...args) {
        clearTimeout(this.searchTimer);
        super.destroy(...args)
    }

    /**
     * Principal names of ids, for "user" columns
     * @param {Array} ids
     * @returns {Promise<Object>} id → name
     */
    static async principalNames(ids) {
        ids = [...new Set(ids.filter(Boolean).map(String))];

        if (!ids.length) {
            return {}
        }

        const list = await client.get('Principal', ids, ['id', 'name']);
        return Object.fromEntries(list.map(p => [String(p.id), p.name]))
    }
}

export default Neo.setupClass(EntityListPanel);
