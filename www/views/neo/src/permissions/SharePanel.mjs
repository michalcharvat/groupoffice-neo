import Container  from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Field      from '../../node_modules/neo.mjs/src/form/field/Base.mjs';
import Button     from '../button/Button.mjs';
import JmapStore  from '../data/JmapStore.mjs';
import LocalCombo from '../form/LocalCombo.mjs';
import GridPanel  from '../grid/GridPanel.mjs';
import ListToolbar from '../grid/ListToolbar.mjs';
import client     from '../jmap/Client.mjs';
import {avatarHtml, escapeHtml} from '../Format.mjs';
import {avatarCell} from '../form/multiselect/Field.mjs';
import {fmt, t}   from '../Translate.mjs';
import GroupMemberDialog from '../groups/GroupMemberWindow.mjs';
import {LEVEL_CREATE, LEVEL_DELETE, LEVEL_MANAGE, LEVEL_READ, LEVEL_WRITE} from '../Acl.mjs';

const PAGE_SIZE = 40;

/** member names shown per group (ExtJS: relation limit 3) */
const MEMBERS = 3;

/** entity name → default ACL, from Module/query (entities[name].defaultAcl) */
const defaultAcls = new Map();

/** principal type buttons: [value, label] (ExtJS buttongroup both / users / groups) */
const TYPES = () => [['both', t('All')], ['users', t('Users')], ['groups', t('Groups')]];

const ROW_MODEL = {
    keyProperty: 'id',
    fields     : [
        {name: 'id', type: 'String'},
        {name: 'name', type: 'String'},
        {name: 'users'},
        {name: 'user'},
        {name: 'isUserGroupFor'},
        {name: '_meta'},
        {name: 'level'},
        {name: 'fixed', type: 'Boolean'},
        {name: 'selected', type: 'Boolean'}
    ]
};

/**
 * @summary The form field behind a SharePanel: GO's acl property, {groupId: level}; removed groups are null.
 * Hidden: the grid shows it. A field of its own so the form collects it and the grid, toolbar and search
 * of the panel stay standard components.
 * @class GO.permissions.ShareValueField
 * @extends Neo.form.field.Base
 */
class ShareValueField extends Field {
    static config = {
        className: 'GO.permissions.ShareValueField',
        hidden   : true,
        value    : null
    }

    /**
     * The panel whose rows show the value
     * @member {GO.permissions.SharePanel|null} owner=null
     */
    owner = null

    /**
     * Copies the object: level changes must not alter the record it came from
     * @param {Object|null} value
     * @returns {Object|null}
     */
    beforeSetValue(value) {
        return value && typeof value === 'object' ? {...value} : null
    }

    /**
     * @summary Resets the value and its dirty baseline; the baseline keeps the fixed groups (isDirty skips them),
     * so a later change of fixedGroups does not make an untouched value dirty.
     * @param {Object|null} [value=null]
     */
    reset(value=null) {
        super.reset(value);
        this.originalConfig.value = this.beforeSetValue(value)
    }

    /**
     * @summary The value without the fixed groups of the panel: their level is the server's, never sent.
     * @returns {Object|null}
     */
    getSubmitValue() {
        return withoutFixed(this.value, this.owner?.fixedGroups)
    }

    /**
     * The rows follow every value, also one set silently (form.setValues(values, true) fires no change)
     * @param {Object|null} value
     * @param {Object|null} oldValue
     */
    afterSetValue(value, oldValue) {
        super.afterSetValue(value, oldValue);
        this.owner?.syncRows()
    }

    /**
     * @summary Levels differ from the loaded ACL (null entries count as absent; fixed groups ignored).
     * @returns {Boolean}
     */
    get isDirty() {
        const fixed = this.owner?.fixedGroups;

        return !Neo.isEqual(normalize(withoutFixed(this.value, fixed)), normalize(withoutFixed(this.originalConfig.value, fixed)))
    }
}

Neo.setupClass(ShareValueField);

/**
 * @summary Permissions of an ACL owning entity: groups with a level, fixed rows locked.
 *
 * Permissions of an ACL owning entity (note book, address book, …), ExtJS go.permissions.SharePanel: a grid
 * of groups and user groups with a check box (and a level column unless there is only one level), the ones in
 * the entity's ACL first (Group filter inAcl). Built from the standard components: a GO.grid.ListToolbar
 * (All / Users / Groups, tbsearch) over a GO.grid.GridPanel on a Group JmapStore.
 *
 * The value lives in a hidden form field named `name` ("acl"), GO's acl property {groupId: level}.
 * Clearing a level sets the group to null, which removes it on Entity/set (AclSetterTrait/Acl::addGroup()),
 * so the value can go to the server as is.
 *
 *     {module: SharePanel, flex: 1}
 *     sharePanel.setEntity('NoteBook', id)   // id null: new entity, default ACL
 *     sharePanel.setAclId(aclId, {2: 50})     // an ACL without a JMAP entity (legacy folders)
 *
 * Fixed rows (`fixedGroups: {groupId: level}`): levels the server keeps whatever is sent, e.g. a project's book
 * managers. They show their level with a lock and `fixedReason` as tooltip, cannot be changed or removed, and
 * are never part of the submitted value.
 * @class GO.permissions.SharePanel
 * @extends Neo.container.Base
 */
class SharePanel extends Container {
    static config = {
        className: 'GO.permissions.SharePanel',
        ntype    : 'go-sharepanel',
        baseCls  : ['go-sharepanel', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * Name of the form field
         * @member {String} name='acl'
         */
        name: 'acl',
        /**
         * Level options [{value, name}]; value '' = no access. One level besides '' hides the level column
         * (ExtJS showLevels: false): the check box alone grants it.
         * @member {Object[]|null} levels=null
         */
        levels: null,
        /**
         * Shown groups: 'both', 'users' or 'groups' (ExtJS starts with groups)
         * @member {String} principalType_='groups'
         */
        principalType_: 'groups',
        /**
         * Levels can't be changed (no manage permission; ExtJS disabled the grid)
         * @member {Boolean} readOnly_=false
         */
        readOnly_: false,
        /**
         * Groups whose level the server fixes: {groupId: level}. Shown locked, never sent
         * @member {Object|null} fixedGroups_=null
         * @reactive
         */
        fixedGroups_: null,
        /**
         * Tooltip of the lock on a fixed row (why the level cannot change)
         * @member {String} fixedReason=''
         */
        fixedReason: ''
    }

    /** Entity whose ACL is shown: {entity, id} */
    entity = null
    /** ACL id shown by setAclId() (instead of an entity) */
    aclId = null
    /** A load was started (setEntity(), setAclId() or mounting) */
    started = false

    /**
     * @summary Builds the toolbar, the grid and the value field.
     */
    construct(config) {
        super.construct(config);

        let me     = this,
            levels = me.getLevels().filter(o => o.value !== ''),
            names  = Object.fromEntries(levels.map(o => [String(o.value), o.name]));

        me.items = [{
            module    : ListToolbar,
            reference : 'listToolbar',
            gridRef   : 'grid',
            flex      : 'none',
            showMore  : false,
            startItems: [{
                ntype : 'container',
                cls   : ['go-segments'],
                flex  : 'none',
                layout: {ntype: 'hbox'},
                items : TYPES().map(([value, text]) => ({
                    module   : Button,
                    reference: 'type-' + value,
                    cls      : ['go-segment'],
                    pressed  : value === me.principalType,
                    text,
                    handler  : () => {me.principalType = value}
                }))
            }]
        }, {
            module     : GridPanel,
            phoneList  : false, // a table on a phone: the permission level of each group is chosen in its row
            reference  : 'grid',
            flex       : 1,
            rowLines   : 2, // avatar, name + members
            cellEditing: levels.length > 1,
            emptyText  : t('No items to display'),
            emptyIcon  : 'description',
            notifyLoadError: true,
            mayEditCell: record => !me.readOnly && !record?.fixed,
            store      : {
                module    : JmapStore,
                entity    : 'Group',
                model     : ROW_MODEL,
                pageSize  : PAGE_SIZE,
                scrollLoad: true,
                jmapFilter: me.typeFilter(),
                sorters   : [{property: 'name', direction: 'ASC'}],
                properties: ['id', 'name', 'users', 'isUserGroupFor'],
                relations : ['user', {name: 'users', limit: MEMBERS}],
                toRecords : list => list.map(group => me.toRow(group))
            },
            columns: [{
                dataField: 'name',
                text     : t('Name'),
                flex     : 1,
                hideable : false,
                sortable : false,
                // without a level column the lock goes with the name
                renderer : ({record}) => groupCell(record) + (levels.length > 1 || !record?.fixed ? '' : me.lockHtml())
            }, ...levels.length > 1 ? [{
                dataField: 'level',
                text     : t('Level'),
                width    : 260,
                hideable : false,
                sortable : false,
                editable : true,
                editor   : {
                    module      : LocalCombo,
                    displayField: 'name',
                    valueField  : 'id',
                    editable    : false,
                    store       : {keyProperty: 'id', data: levels.map(o => ({id: o.value, name: o.name}))}
                },
                renderer : ({value, record}) => value ? escapeHtml(names[String(value)] ?? value) +
                    (record?.fixed ? me.lockHtml() : me.readOnly ? '' : '<i class="go-icon go-sharepanel-trigger">arrow_drop_down</i>') : ''
            }] : [], {
                type     : 'check',
                dataField: 'selected',
                text     : '',
                width    : 64,
                hideable : false,
                sortable : false
            }, {
                dataField: 'members',
                text     : '',
                width    : 64,
                hideable : false,
                sortable : false,
                renderer : ({record}) => `<i class="go-icon go-sharepanel-members" role="button" data-group-id="${escapeHtml(record.id)}" title="${escapeHtml(t('View members'))}"` +
                    ` aria-label="${escapeHtml(fmt('{0}: {1}', [t('View members'), record.name ?? '']))}">people</i>`
            }]
        }, {
            module   : ShareValueField,
            reference: 'valueField',
            name     : me.name
        }]
    }

    /**
     * @summary Wires the paging, the check and level edits and the members button.
     */
    onConstructed() {
        super.onConstructed();

        let me   = this,
            grid = me.grid;

        me.valueField.owner = me;
        grid.body.on('scrollEdge', () => grid.store.loadMore().catch(() => {}));
        grid.on({afterEdit: me.onAfterEdit, cellClick: me.onCellClick, scope: me})
    }

    /**
     * @returns {GO.grid.GridPanel}
     */
    get grid() {
        return this.getReference('grid')
    }

    /**
     * @returns {GO.permissions.ShareValueField}
     */
    get valueField() {
        return this.getReference('valueField')
    }

    /**
     * {groupId: level}; removed groups are null
     * @returns {Object|null}
     */
    get value() {
        return this.valueField?.value ?? null
    }

    set value(value) {
        this.valueField.value = value
    }

    /**
     * Levels differ from the loaded ACL
     * @returns {Boolean}
     */
    get isDirty() {
        return !!this.valueField?.isDirty
    }

    /**
     * @summary The value as the form sends it: without the fixed groups.
     * @returns {Object|null}
     */
    getSubmitValue() {
        return this.valueField ? this.valueField.getSubmitValue() : null
    }

    /**
     * @summary Sets the value and takes it as unmodified.
     * @param {Object|null} [value=null]
     */
    reset(value=null) {
        this.valueField.reset(value)
    }

    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        // without setEntity(): all groups, sorted by name
        value && !this.started && this.load()
    }

    /**
     * @returns {Object[]} [{value, name}]
     */
    getLevels() {
        return this.levels || [
            {value: '',           name: ''},
            {value: LEVEL_READ,   name: t('Read only')},
            {value: LEVEL_CREATE, name: t('Read and Create only')},
            {value: LEVEL_WRITE,  name: t('Write')},
            {value: LEVEL_DELETE, name: t('Write and delete')},
            {value: LEVEL_MANAGE, name: t('Manage')}
        ]
    }

    /**
     * Level a check box grants (ExtJS addLevel): the first level
     * @returns {Number}
     */
    get addLevel() {
        return this.getLevels().find(o => o.value !== '')?.value ?? LEVEL_READ
    }

    /**
     * Sets the entity whose ACL members are listed first and loads the groups.
     * Without id (new entity) the value becomes the entity's default ACL.
     * @param {String} entity e.g. "NoteBook"
     * @param {Number|String|null} [id]
     * @returns {Promise<void>}
     */
    async setEntity(entity, id=null) {
        let me = this;

        me.entity  = {entity, id};
        me.aclId   = null;
        me.started = true;

        if (!id) {
            const acl = await me.getDefaultAcl(entity);

            if (me.isDestroyed || me.entity?.entity !== entity || me.entity.id) {
                return
            }
            // clean: the server copies the default ACL anyway when acl is not sent
            me.reset(acl ? {...acl} : null)
        }

        return me.load()
    }

    /**
     * Shows an ACL by id, for ACLs without a JMAP entity (legacy files folders). The caller
     * loads its value ({groupId: level}) and saves the changes itself.
     * @param {Number|String} aclId
     * @param {Object|null} value {groupId: level}
     * @returns {Promise<void>}
     */
    setAclId(aclId, value) {
        let me = this;

        me.entity  = null;
        me.aclId   = aclId;
        me.started = true;
        me.reset(value ? {...value} : null);
        return me.load()
    }

    /**
     * Forgets the cached default ACLs (after they were changed in System settings)
     */
    static clearDefaultAcls() {
        defaultAcls.clear()
    }

    /**
     * @param {String} entity
     * @returns {Promise<Object|null>}
     */
    async getDefaultAcl(entity) {
        if (!defaultAcls.has(entity)) {
            try {
                // the server needs package and name to compute entities ("Typed property Module::$package")
                const {list} = await client.queryGet('Module', {properties: ['id', 'package', 'name', 'entities']});

                list.forEach(module => Object.entries(module.entities || {}).forEach(([name, info]) => {
                    defaultAcls.set(name, info?.defaultAcl || null)
                }))
            } catch (e) {
                console.warn('SharePanel: no default ACL for', entity, e)
            }
        }

        return defaultAcls.get(entity) || null
    }

    /**
     * Group/query filter of the principal type (ExtJS hideUsers / hideGroups)
     * @returns {Object}
     */
    typeFilter() {
        const type = this.principalType;

        return {hideUsers: type === 'groups', hideGroups: type === 'users'}
    }

    /**
     * Group/query filter inAcl: the ACL members first
     * @returns {Object|Number|undefined}
     */
    inAclFilter() {
        let me = this;

        if (me.aclId) {
            return me.aclId
        }

        return me.entity ? (me.entity.id ? {entity: me.entity.entity, id: me.entity.id} : {entity: me.entity.entity, default: true}) : undefined
    }

    /**
     * Reloads the groups from the first page; the search text stays
     * @returns {Promise<void>}
     */
    load() {
        let me = this;

        me.started = true;

        return me.grid.store.setFilter({...me.typeFilter(), inAcl: me.inAclFilter()}).catch(() => {})
    }

    afterSetPrincipalType(value, oldValue) {
        let me = this;

        if (oldValue !== undefined && me.grid) {
            TYPES().forEach(([type]) => {me.getReference('type-' + type).pressed = type === value});
            me.started && me.load()
        }
    }

    afterSetReadOnly(value, oldValue) {
        oldValue !== undefined && this.grid?.repaintCells()
    }

    /**
     * @summary Shows the new fixed levels in the loaded rows.
     * @param {Object|null} value
     * @param {Object|null} oldValue
     */
    afterSetFixedGroups(value, oldValue) {
        if (oldValue !== undefined && this.grid) {
            this.syncRows();
            this.grid.repaintCells()
        }
    }

    /**
     * @summary The lock of a fixed row, with fixedReason as its tooltip.
     * @returns {String} HTML
     */
    lockHtml() {
        const reason = escapeHtml(this.fixedReason || '');

        return `<i class="go-icon go-sharepanel-fixed" title="${reason}" aria-label="${reason}">lock</i>`
    }

    /**
     * @summary Level of a group as the rows show it: the fixed level, else the value's.
     * @param {String|Number} id group id
     * @param {Object} [value=this.value]
     * @returns {Number|null}
     */
    levelOf(id, value = this.value) {
        return this.fixedGroups?.[id] || value?.[id] || null
    }

    /**
     * @summary A grid row of a group: its level in the value, or its fixed level.
     * @param {Object} group
     * @returns {Object}
     */
    toRow(group) {
        const level = this.levelOf(group.id);

        return {...group, level, fixed: !!this.fixedGroups?.[group.id], selected: !!level}
    }

    /**
     * @summary Level, lock and check box of the loaded rows from the value.
     */
    syncRows() {
        const value = this.value || {};

        this.grid?.store.items.forEach(record => {
            const level = this.levelOf(record.id, value),
                  fixed = !!this.fixedGroups?.[record.id];

            (record.level !== level || record.selected !== !!level || record.fixed !== fixed) && record.set({level, fixed, selected: !!level})
        })
    }

    /**
     * @summary A check box or level edit: puts the group's level in the value
     * @param {Object} data {record, dataField, value}
     */
    onAfterEdit({record, dataField, value}) {
        let me    = this,
            field = me.valueField,
            level = dataField === 'selected' ? (value ? me.addLevel : null) : parseInt(value, 10) || null,
            old   = field.value;

        if (dataField !== 'selected' && dataField !== 'level') {
            return
        }

        // an editor opened before the panel turned read-only, or a fixed row
        if (me.readOnly || record.fixed) {
            me.syncRows();
            return
        }

        record.set({level, selected: !!level});
        field.value = {...(old || {}), [record.id]: level};
        field.fireUserChangeEvent(field.value, old)
    }

    /**
     * @summary The people icon opens the members; a level cell edits on one click (ExtJS clicksToEdit: 1)
     * @param {Object} data {record, dataField}
     */
    onCellClick({record, dataField}) {
        let me = this;

        if (!record) {
            return
        }

        if (dataField === 'members') {
            GroupMemberDialog.show({
                appName  : me.appName,
                windowId : me.windowId,
                groupId  : record.id,
                groupName: String(record.name ?? '')
            })
        } else if (dataField === 'level' && !me.readOnly) {
            me.grid.getPlugin('grid-cell-editing')?.startEdit(record, 'level')
        }
    }
}

/**
 * Name cell: avatar (the user's for a personal group, a group icon otherwise), name and the first members
 * @param {Object} record
 * @param {Number} [limit=MEMBERS] members the record's users relation holds
 * @returns {String} HTML
 */
export function groupCell(record, limit = MEMBERS) {
    const {name, description, avatarId, icon} = groupRowData(record, limit);

    return avatarCell(avatarHtml(name, ['go-avatar-small'], icon ? {icon, color: '9e9e9e'} : {blobId: avatarId}), name, description)
}

/**
 * @summary A group row's name, its first members (and how many more) and the personal group's avatar or the group icon.
 * @param {Object} record a Group with `users` and `user`
 * @param {Number} [limit=MEMBERS] members loaded
 * @returns {Object} {name, description, avatarId, icon}
 */
export function groupRowData(record, limit = MEMBERS) {
    const users = record.users || [],
          more  = (record._meta?.users?.total ?? users.length) - limit;

    let members = users.map(user => user?.name).filter(Boolean).join(', ');

    more > 0 && (members += fmt(t(' and {count} more'), {count: more}));

    return {name: String(record.name ?? ''), description: members, avatarId: record.user?.avatarId, icon: record.user ? null : 'group'}
}

/**
 * @param {Object|null} acl
 * @param {Object|null} fixed {groupId: level}
 * @returns {Object|null} acl without the fixed groups
 */
function withoutFixed(acl, fixed) {
    if (!acl || !fixed) {
        return acl
    }

    return Object.fromEntries(Object.entries(acl).filter(([id]) => !fixed[id]))
}

/**
 * @param {Object|null} acl
 * @returns {Object} entries with a level, ids as strings
 */
function normalize(acl) {
    const out = {};

    Object.entries(acl || {}).forEach(([id, level]) => {
        level && (out[String(id)] = Number(level))
    });

    return out
}

export default Neo.setupClass(SharePanel);
