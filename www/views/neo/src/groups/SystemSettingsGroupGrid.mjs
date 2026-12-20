import Container     from '../../node_modules/neo.mjs/src/container/Base.mjs';
import {LEVEL_WRITE} from '../Acl.mjs';
import Button        from '../button/Button.mjs';
import JmapStore     from '../data/JmapStore.mjs';
import GroupModel     from '../model/Group.mjs';
import GridPanel          from '../grid/GridPanel.mjs';
import ListToolbar   from '../grid/ListToolbar.mjs';
import client        from '../jmap/Client.mjs';
import {notifyError} from '../Notify.mjs';
import {escapeHtml}  from '../Format.mjs';
import {fmt, t}      from '../Translate.mjs';

const PAGE_SIZE = 50;

/** member names shown per group (ExtJS: relation limit 5) */
const MEMBERS = 5;

/** Admins, Everyone and Internal: hard coded in the Group model, never deleted */
const SYSTEM_GROUPS = 3;

/**
 * @summary System settings card "Groups" (go.groups.SystemSettingsGroupGrid), for users with the
 * core right mayChangeGroups: the groups they may write, with their first members. A row
 * opens the group dialog (name, members, permissions, modules); admins add groups and
 * set the default permissions of new groups. Changes are saved right away.
 */
class SystemSettingsGroupGrid extends Container {
    static config = {
        className: 'GO.groups.SystemSettingsGroupGrid',
        baseCls  : ['go-systemsettings-group-grid', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'}
    }

    /** principal id → name */
    names = new Map()

    /**
     * @summary Builds the toolbar and the groups grid.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module    : ListToolbar,
            reference : 'listToolbar',
            gridRef   : 'grid',
            flex      : 'none',
            toolbarCls: ['go-groups-tbar'],
            endItems  : [{
                module  : Button,
                icon    : 'add',
                tooltip : t('Add'), // classic: an icon button
                disabled: !client.isAdmin,
                handler : () => me.grid.openDialog({entityId: null})
            }, {
                module  : Button,
                icon    : 'settings',
                tooltip : t('Group defaults'),
                disabled: !client.isAdmin,
                handler : () => me.openDefaults()
            }]
        }, {
            module   : GridPanel,
            reference: 'grid',
            cls      : ['go-groups-grid'],
            multiSelect: true,
            rowLines : 2, // name + members
            flex     : 1,
            stateId  : 'groups-grid',
            // a phone: name over the first members; a tap opens the group, a swipe deletes it (the row menu's Delete)
            phoneList: {
                tile    : group => ({leading: 'group', title: group.name, subtitle: me.membersText(group)}),
                trailing: [{
                    text    : t('Delete'),
                    icon    : 'delete',
                    color   : 'var(--c-danger)',
                    disabled: group => !me.grid.canDelete(group),
                    handler : ({record}) => me.grid.deleteRecords([record])
                }]
            },
            entityActions: {
                dialog   : () => import('./GroupDialog.mjs'),
                // the system groups can't be deleted
                mayDelete: group => Number(group.id) > SYSTEM_GROUPS
            },
            store    : {
                module    : JmapStore,
                entity    : 'Group',
                model     : GroupModel,
                pageSize  : PAGE_SIZE,
                scrollLoad: true,
                jmapFilter: {hideUsers: true, permissionLevel: LEVEL_WRITE},
                sorters   : [{property: 'name', direction: 'ASC'}],
                properties: ['id', 'name', 'users', 'isUserGroupFor', 'permissionLevel']
            },
            columns: [
                {dataField: 'id', text: 'ID', width: 80, hidden: true, renderer: ({value}) => escapeHtml(value)},
                {dataField: 'name', text: t('Name'), flex: 1, hideable: false, renderer: ({record}) => me.groupCell(record)},
                GridPanel.rowMenuColumn()
            ]
        }]
    }

    /**
     * @summary The grid of the card.
     * @returns {GO.grid.GridPanel}
     */
    get grid() {
        return this.getReference('grid')
    }

    /**
     * @summary Wires the paging, the member names and the load errors of the grid.
     */
    onConstructed() {
        super.onConstructed();

        let me   = this,
            grid = me.grid;

        grid.body.on('scrollEdge', () => grid.store.loadMore().catch(() => {}));
        grid.store.on({
            load     : me.loadNames,
            loadMore : me.loadNames,
            loadError: ({error}) => notifyError(me, error),
            scope    : me
        })
    }

    /**
     * Called by the System settings dialog when it opens
     */
    load() {
        return this.grid.store.load().catch(() => {})
    }

    /**
     * @param {Object} group
     * @returns {String} HTML: name, first members
     * @protected
     */
    groupCell(group) {
        return `<div class="go-groups-cell"><div class="go-groups-name">${escapeHtml(group.name ?? '')}</div><small>${escapeHtml(this.membersText(group))}</small></div>`
    }

    /**
     * @summary The members line of a group: the first members' names and how many more.
     * @param {Object} group
     * @returns {String} the names of the first members (as far as loaded), "and n more"
     * @protected
     */
    membersText(group) {
        let me      = this,
            users   = group.users || [],
            members = users.slice(0, MEMBERS).map(id => me.names.get(String(id))).filter(Boolean).join(', '),
            more    = users.length - MEMBERS;

        more > 0 && (members += fmt(t(' and {count} more'), {count: more}));

        return members
    }

    /**
     * @summary Member names of the loaded groups, then the rows render again
     * @protected
     */
    async loadNames() {
        let me   = this,
            grid = me.grid,
            ids  = new Set();

        grid.store.items.forEach(g => (g.users || []).slice(0, MEMBERS).forEach(id => me.names.has(String(id)) || ids.add(String(id))));

        if (!ids.size) {
            return
        }

        try {
            (await client.get('Principal', [...ids], ['id', 'name'])).forEach(p => me.names.set(String(p.id), p.name));
            ids.forEach(id => me.names.has(id) || me.names.set(id, ''))
        } catch (e) {
            return
        }

        !me.isDestroyed && !grid.isDestroyed && grid.refreshRows()
    }

    /**
     * @summary Default permissions of new groups (go.defaultpermissions.ShareWindow for "Group")
     */
    async openDefaults() {
        let me = this;

        const {default: DefaultAclDialog} = await import('../defaultpermissions/ShareWindow.mjs');

        me.isDestroyed || Neo.create(DefaultAclDialog, {appName: me.appName, windowId: me.windowId, forEntity: 'Group', entityTitle: t('Groups')})
    }
}

export default Neo.setupClass(SystemSettingsGroupGrid);
