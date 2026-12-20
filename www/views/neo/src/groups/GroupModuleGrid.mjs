import Container   from '../../node_modules/neo.mjs/src/container/Base.mjs';
import JmapStore   from '../data/JmapStore.mjs';
import {avatarCell} from '../form/multiselect/Field.mjs';
import GridPanel   from '../grid/GridPanel.mjs';
import ListToolbar from '../grid/ListToolbar.mjs';
import client      from '../jmap/Client.mjs';
import MenuList    from '../menu/List.mjs';
import {escapeHtml} from '../Format.mjs';
import {t}         from '../Translate.mjs';
import {moduleIconUrl} from '../view/AppLauncher.mjs';

/** core groups */
const ADMINS = '1', EVERYONE = '2';

const ROW_MODEL = {
    keyProperty: 'id',
    fields     : [
        {name: 'id'},
        {name: 'name', type: 'String'},
        {name: 'package'},
        {name: 'rights'},
        {name: 'permissions'},
        {name: 'label', type: 'String'},
        {name: 'groupRights'},
        {name: 'selected', type: 'Boolean'}
    ]
};

/**
 * @summary The modules a group may use and the group's extra rights per module, ExtJS go.groups.GroupModuleGrid
 * (admins only): a GO.grid.ListToolbar (tbsearch) over a GO.grid.GridPanel on a Module JmapStore with a check per
 * module and, once the group has the module, its rights (mayManage, …) in a drop-down of checks (ExtJS ModulePermissionCombo). Saved after the group
 * (save(groupId)) as Module.permissions, {groupId: {groupId, rights: {name: true}}}; no form value.
 *
 *     {module: GroupModuleGrid, reference: 'modules', groupId}
 *     modules.load(); … modules.isModified() && await modules.save(groupId)
 * @class GO.groups.GroupModuleGrid
 * @extends Neo.container.Base
 */
class GroupModuleGrid extends Container {
    static config = {
        className: 'GO.groups.GroupModuleGrid',
        baseCls  : ['go-group-module-grid', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * Group id, null for a new group
         * @member {String|null} groupId_=null
         */
        groupId_: null,
        /**
         * @member {Boolean} readOnly_=false
         */
        readOnly_: false
    }

    /** module id → {enabled, rights: {name: true}} of this group, changed ones only */
    changes = {}

    /**
     * @summary Builds the toolbar and the grid.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module   : ListToolbar,
            reference: 'listToolbar',
            gridRef  : 'grid',
            flex     : 'none',
            showMore : false
        }, {
            module         : GridPanel,
            phoneList      : false, // a table on a phone: a matrix of check boxes (module rights per group)
            reference      : 'grid',
            flex           : 1,
            rowLines       : 2, // icon, name + package
            emptyText      : t('No items to display'),
            emptyIcon      : 'description',
            notifyLoadError: true,
            mayEditCell    : record => !me.isLocked(record),
            store          : {
                module    : JmapStore,
                entity    : 'Module',
                model     : ROW_MODEL,
                // all modules: no paging
                pageSize  : 0,
                jmapFilter: {enabled: true},
                jmapSort  : [{property: 'name', isAscending: true}],
                properties: ['id', 'name', 'package', 'rights', 'permissions'],
                toRecords : list => list.map(module => me.toRow(module))
            },
            columns: [{
                dataField: 'label',
                text     : t('Name'),
                flex     : 1,
                hideable : false,
                sortable : false,
                renderer : ({record}) => avatarCell(`<img class="go-group-module-icon" alt="" src="${escapeHtml(moduleIconUrl(record.package, record.name))}">`,
                    record.label, record.package || 'legacy')
            }, {
                dataField: 'groupRights',
                text     : t('Permissions'),
                flex     : 1,
                hideable : false,
                sortable : false,
                renderer : ({record}) => me.rightsCell(record)
            }, {
                type     : 'check',
                dataField: 'selected',
                text     : '',
                width    : 64,
                hideable : false,
                sortable : false
            }]
        }]
    }

    /**
     * @summary Wires the module checks and the right checks.
     */
    onConstructed() {
        super.onConstructed();
        this.grid.on({afterEdit: this.onAfterEdit, cellClick: this.onCellClick, scope: this})
    }

    /**
     * @returns {GO.grid.GridPanel}
     */
    get grid() {
        return this.getReference('grid')
    }

    afterSetReadOnly(value, oldValue) {
        oldValue !== undefined && this.grid?.repaintCells()
    }

    afterSetGroupId(value, oldValue) {
        oldValue !== undefined && this.syncRows()
    }

    /**
     * Loads all enabled modules with their permissions
     * @returns {Promise<void>}
     */
    load() {
        return this.grid.store.load().catch(() => {})
    }

    /**
     * Admins have every module; Everyone always has the core modules (ExtJS isDisabled, beforeEdit)
     * @param {Object} record
     * @returns {Boolean}
     */
    isLocked(record) {
        const groupId = String(this.groupId);

        return this.readOnly || groupId === ADMINS || (groupId === EVERYONE && record.package === 'core')
    }

    /**
     * @param {Object} module
     * @returns {{enabled: Boolean, rights: Object}} the group's state of a module, changes included
     * @protected
     */
    stateOf(module) {
        const change = this.changes[module.id];

        if (change) {
            return change
        }

        const permission = this.groupId ? module.permissions?.[this.groupId] : null;
        return {enabled: !!permission, rights: {...permission?.rights || {}}}
    }

    /**
     * A grid row of a module: its label and the group's state
     * @param {Object} module
     * @returns {Object}
     */
    toRow(module) {
        const pkg   = module.package || 'legacy',
              label = t('name', pkg, module.name),
              state = this.stateOf(module);

        // t() falls back to core's "name"
        return {...module, label: label === t('name') ? module.name : label, selected: state.enabled, groupRights: state.rights}
    }

    /**
     * Checks of the loaded rows from the permissions and the changes
     */
    syncRows() {
        this.grid?.store.items.forEach(record => {
            const state = this.stateOf(record);

            record.set({selected: state.enabled, groupRights: state.rights})
        })
    }

    /**
     * The rights of a module besides mayRead: [name, label]
     * @param {Object} record
     * @returns {String[][]}
     * @protected
     */
    rightsOf(record) {
        const pkg = record.package || 'legacy';

        return (record.rights || []).filter(r => r !== 'mayRead').map(right => [right, t(right, pkg, record.name)])
    }

    /**
     * Rights cell like ExtJS: the group's rights of a checked module ("Use" for none) and a drop-down arrow that
     * opens them as checks (ExtJS ModulePermissionCombo); "-" for a module the group doesn't have
     * @param {Object} record
     * @returns {String} HTML
     * @protected
     */
    rightsCell(record) {
        if (!record.selected) {
            return '-'
        }

        const rights = this.rightsOf(record),
              names  = rights.filter(([right]) => record.groupRights?.[right]).map(([, label]) => label);

        return `<span class="go-group-module-rights">${escapeHtml(names.length ? names.join(', ') : t('Use'))}</span>` +
            (rights.length && !this.isLocked(record) ? '<i class="go-icon go-group-module-trigger">arrow_drop_down</i>' : '')
    }

    /**
     * @returns {Boolean} something was changed
     */
    isModified() {
        return Object.keys(this.changes).length > 0
    }

    /**
     * @summary Puts a change of the module or one of its rights in `changes` and shows it.
     * @param {Object} record
     * @param {Function} fn (next state) => void, changes it
     * @protected
     */
    change(record, fn) {
        const state = this.stateOf(record),
              next  = {enabled: state.enabled, rights: {...state.rights}};

        fn(next);
        next.enabled || (next.rights = {});

        this.changes[record.id] = next;
        record.set({selected: next.enabled, groupRights: next.rights})
    }

    /**
     * @summary The module's check (GO.grid.CheckColumn): enables or disables it for the group
     * @param {Object} data {record, dataField, value}
     */
    onAfterEdit({record, dataField, value}) {
        if (dataField !== 'selected') {
            return
        }

        // a click before the grid turned read-only
        if (this.isLocked(record)) {
            this.syncRows();
            return
        }

        this.change(record, next => {next.enabled = !!value})
    }

    /**
     * @summary A click in the rights cell of a checked module opens its rights as checks; a check toggles that right
     * @param {Object} event {record, dataField, data}
     */
    onCellClick({record, dataField, data}) {
        let me     = this,
            rights = record ? me.rightsOf(record) : [];

        if (!record || dataField !== 'groupRights' || !record.selected || !rights.length || me.isLocked(record)) {
            return
        }

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : data?.path?.find(node => node.id)?.id,
            items   : rights.map(([right, text]) => ({
                text,
                checked: !!record.groupRights?.[right],
                handler: () => record.selected && !me.isLocked(record) && me.change(record, next => {next.rights[right] = !next.rights[right]})
            }))
        })
    }

    /**
     * Saves the changed modules' permissions for the group (after the group itself, a new
     * group only has its id then). Other groups' permissions are taken from a fresh load.
     * @param {String} groupId
     * @returns {Promise<void>}
     */
    async save(groupId) {
        let me      = this,
            changes = {...me.changes},
            ids     = Object.keys(changes);

        if (!ids.length) {
            return
        }

        const modules = await client.get('Module', ids, ['id', 'name', 'package', 'permissions']),
              update  = {};

        modules.forEach(module => {
            const change = changes[module.id];

            update[module.id] = {permissions: {
                ...module.permissions || {},
                // null removes the group
                [groupId]: change.enabled ? {groupId, rights: Object.fromEntries(Object.entries(change.rights).filter(([, on]) => on))} : null
            }};
        });

        const response = await client.call('Module/set', {update});

        if (response.notUpdated && Object.keys(response.notUpdated).length) {
            throw new Error(t('Failed to save') + ': ' + Object.values(response.notUpdated).map(e => e.description || e.type).join(', '))
        }

        // keep what was changed meanwhile
        ids.forEach(id => me.changes[id] === changes[id] && delete me.changes[id])
    }
}

export default Neo.setupClass(GroupModuleGrid);
