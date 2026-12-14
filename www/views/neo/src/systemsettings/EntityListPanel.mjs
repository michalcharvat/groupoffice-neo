import Container     from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar       from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button        from '../button/Button.mjs';
import client        from '../jmap/Client.mjs';
import {destroyEntities} from '../data/destroyEntities.mjs';
import {parseQuery}  from '../filter/filterTypes.mjs';
import {QUERY_FILTERS} from '../grid/ListToolbar.mjs';
import ActionTable   from '../list/ActionTable.mjs';
import MenuList      from '../menu/List.mjs';
import SearchButton  from '../toolbar/SearchButton.mjs';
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
 * @summary A System settings card that lists one JMAP entity in a GO.list.ActionTable (a GO.grid.GridPanel)
 * with add / edit / delete, like the go.grid.GridPanel cards modules put in System settings (API keys,
 * OAuth2 clients, WOPI services, IMAP servers): toolbar with search and Add, a ⋮ per row with Edit and
 * Delete, double click edits. Changes are saved right away, not with the dialog's Save.
 *
 *     class KeysPanel extends EntityListPanel {
 *         static config = {
 *             className : 'GO.apikeys.view.KeysPanel',
 *             entity    : 'Key',
 *             properties: ['id', 'name', 'userId'],
 *             columns   : [{text: t('Name'), field: 'name', flex: true}],
 *             dialog    : () => import('./KeyDialog.mjs'),   // a Dialog, opened with entityId
 *             intro     : t('API keys can be used ...')
 *         }
 *     }
 *
 * `searchable: true` adds the toolbar search button (tbsearch, GO.toolbar.SearchButton, reference `search`:
 * its `value` is the searched text) with the filters `searchFilters`, AND-combined with `jmapFilter`;
 * columns with `sortable` sort on the server (their header sets `jmapSort` and reloads);
 * `deleteKey: true` deletes the focused row on Delete (GOUI table "delete" listener).
 *
 * Subclasses may override prepareRecords(list) (e.g. names of ids), onAction(action, record)
 * for extra `actions`, and mayEdit(record) / mayDelete(record) to hide a row's buttons,
 * createHeaderItems() / createToolbarItems() (left in the toolbar) / createExtraItems() for more items.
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
         * The search button left of the add button (createSearchItems())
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
         * The entities give the session's authentication domains (IMAP, LDAP servers): read them
         * again after each load, save and delete (client.reloadAuthDomains())
         * @member {Boolean} authDomains=false
         */
        authDomains: false
    }

    /**
     * Counts loads: only the answer of the latest one is shown
     * @member {Number} loadCounter=0
     */
    loadCounter = 0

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
                text     : me.addText || undefined,
                tooltip  : me.addText ? undefined : t('Add'),
                handler  : () => me.edit(null)
            };

        me.items = [...me.intro ? [{
            ntype: 'component',
            tag  : 'p',
            cls  : ['go-systemsettings-text'],
            flex : 'none',
            text : me.intro
        }] : [], ...me.createHeaderItems(), {
            module: Toolbar,
            cls   : ['go-systemsettings-grid-tbar'],
            flex  : 'none',
            items : [
                ...me.toolbarTitle ? [{ntype: 'component', tag: 'h4', cls: ['go-toolbar-title'], flex: 'none', text: me.toolbarTitle}] : [],
                ...me.addText ? [addButton] : [],
                ...me.createToolbarItems(), '->', ...me.createSearchItems(),
                ...me.addText ? [] : [addButton]
            ]
        }, {
            module   : ActionTable,
            reference: 'table',
            flex     : '1 0 auto', // fills the card (System settings rule), never shrinks: a long list grows and the card scrolls
            columns  : me.columns,
            sort     : me.jmapSort,
            deleteKey: me.deleteKey,
            actions  : [
                ...me.actions,
                // GO 26 RowActions ⋮: Edit and Delete
                {action: 'menu', icon: 'more_vert', tooltip: t('More options'), hidden: record => !me.mayEditRow(record) && !me.mayDelete(record)}
            ],
            listeners: {
                action        : ({action, record, target}) => action === 'menu' ? me.showRowMenu(record, target) : me.onAction(action, record),
                rowDoubleClick: ({record}) => me.mayEditRow(record) && me.edit(record.id),
                sort          : ({sort}) => me.onSort(sort),
                deleteKey     : ({record}) => me.mayDelete(record) && me.remove(record)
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
     * @summary The search button left of the add button when `searchable` (tbsearch: searches from 3 characters,
     * on Enter and when emptied).
     * @returns {Object[]}
     */
    createSearchItems() {
        return this.searchable ? [{
            module   : SearchButton,
            reference: 'search',
            listeners: {search: () => this.load()}
        }] : []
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
     * @summary Reads the rows matching jmapFilter and the search; the System settings dialog calls it when
     * it opens, the panel after each change. An older answer arriving late is dropped.
     */
    async load() {
        const me      = this,
              counter = ++me.loadCounter,
              // a subclass's own field named 'search' stays its own without searchable
              filter  = listFilter(me.jmapFilter, me.searchable ? lookupFilter(me.getReference('search')?.value, me.searchFilters) : null);

        try {
            const {list} = await client.queryGet(me.entity, {filter, sort: me.jmapSort, properties: me.properties}),
                  records = await me.prepareRecords(list);

            !me.isDestroyed && counter === me.loadCounter && (me.getReference('table').records = records)
        } catch (e) {
            !me.isDestroyed && counter === me.loadCounter && notifyError(me, e)
        }

        // the list is shown already: a failed refresh only leaves the old domains
        me.authDomains && client.reloadAuthDomains().catch(e => console.error('auth domains', e))
    }

    /**
     * Rows as the table shows them (e.g. names looked up)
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

        dialog.on('save', () => me.load());

        return dialog
    }

    /**
     * @summary Deletes the row after a confirmation and reloads.
     * @param {Object} record
     */
    async remove(record) {
        await destroyEntities(this, this.entity, [record], {displayField: this.displayField}) && this.load()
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
