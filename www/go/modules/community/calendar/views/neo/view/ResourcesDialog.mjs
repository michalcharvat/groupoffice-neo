import Toolbar      from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import {LEVEL_MANAGE} from '../../../../../../../views/neo/src/Acl.mjs';
import Button       from '../../../../../../../views/neo/src/button/Button.mjs';
import SplitButton  from '../../../../../../../views/neo/src/button/SplitButton.mjs';
import JmapStore    from '../../../../../../../views/neo/src/data/JmapStore.mjs';
import {setDataAndFireLoad} from '../../../../../../../views/neo/src/data/setData.mjs';
import {escapeHtml} from '../../../../../../../views/neo/src/Format.mjs';
import GridPanel    from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import {selectRow}  from '../../../../../../../views/neo/src/grid/selectRow.mjs';
import client       from '../../../../../../../views/neo/src/jmap/Client.mjs';
import MenuList     from '../../../../../../../views/neo/src/menu/List.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {fmt, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import SearchButton from '../../../../../../../views/neo/src/toolbar/SearchButton.mjs';
import ConfirmDialog from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import Window, {headerTools} from '../../../../../../../views/neo/src/Window.mjs';
import calendarData from '../data.mjs';
import ResourceDialog from './ResourceDialog.mjs';
import ResourceGroupDialog from './ResourceGroupDialog.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Manage resources (GOUI ResourcesWindow): resource groups on the left, the resources of
 * the selected group on the right that the user may manage, with search, both as GOUI tables (GO.grid.GridPanel).
 * Adding, deleting and the group menu need the module's mayChangeResources; a double click or Edit opens a resource,
 * Delete removes the selected one.
 */
class ResourcesDialog extends Window {
    static config = {
        className   : 'GO.community.calendar.ResourcesDialog',
        cls         : ['go-cal-resources-dialog'],
        modal       : true,
        resizable   : true,
        headerConfig: headerTools('maximize', 'close'),
        title       : t('Manage resources'),
        wrapperStyle: {height: '600px', width: '900px'},
        containerConfig: {layout: {ntype: 'hbox', align: 'stretch'}}
    }

    /** @member {String|null} groupId selected group */
    groupId = null
    /** @member {String|undefined} search text of the resources' search button */
    search = undefined

    /**
     * @summary The group grid on the left, the resource grid of the selected group on the right.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me     = this,
            change = !!calendarData.rights.mayChangeResources,
            name   = {dataField: 'name', text: t('Name'), flex: 1, renderer: ({value}) => escapeHtml(value)};

        me.items = [{
            ntype : 'container',
            cls   : ['go-cal-resources-groups'],
            width : 300,
            flex  : 'none',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module: Toolbar,
                flex  : 'none',
                items : [{ntype: 'component', tag: 'h3', text: t('Group')}, '->', {
                    module : Button,
                    icon   : 'add',
                    ui     : 'secondary',
                    hidden : !change,
                    handler: () => me.openGroup(null)
                }]
            }, {
                module     : GridPanel,
                reference  : 'groupGrid',
                flex       : 1,
                hideHeaders: true,
                store      : {keyProperty: 'id', model: {keyProperty: 'id', fields: ['id', 'name'].map(name => ({name}))}},
                columns    : [name, GridPanel.actionColumn({icon: 'more_vert', title: t('More options'), hidden: () => !change,
                    handler: (record, grid, buttonId) => me.showGroupMenu(record, buttonId)})]
            }]
        }, {
            ntype : 'container',
            cls   : ['go-cal-resources-main'],
            flex  : 1,
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module: Toolbar,
                flex  : 'none',
                items : [{ntype: 'component', tag: 'h3', text: t('Resources')}, '->', {
                    module   : SearchButton,
                    listeners: {search: ({text}) => me.loadResources(text)}
                }, {
                    module : SplitButton,
                    icon   : 'add',
                    tooltip: t('Add'),
                    hidden : !change,
                    handler: () => me.openResource(null)
                }]
            }, {
                module         : GridPanel,
                reference      : 'resourceGrid',
                flex           : 1,
                notifyLoadError: true,
                store          : {
                    module    : JmapStore,
                    entity    : 'Calendar',
                    model     : {fields: ['id', 'name', 'color', 'groupId'].map(name => ({name}))},
                    jmapSort  : [{property: 'sortOrder', isAscending: true}, {property: 'name', isAscending: true}],
                    properties: ['id', 'name', 'color', 'groupId']
                },
                columns: [{
                    dataField: 'color', text: '', menuText: t('Color'), width: 48, sortable: false,
                    renderer : ({value}) => `<i class="go-icon" style="color:#${escapeHtml(value || '69554f')}">square</i>`
                }, name, GridPanel.actionColumn({icon: 'more_vert', title: t('More options'),
                    handler: (record, grid, buttonId) => me.showResourceMenu(record, buttonId)})],
                listeners: {
                    rowDoubleClick: ({record}) => record && me.openResource(record.id),
                    // GOUI table 'delete': for those who may change resources
                    deleteKey     : ({records}) => records[0] && change && me.destroyEntity('Calendar', records[0].id, records[0].name)
                }
            }]
        }]
    }

    /**
     * @summary Loads the groups, selects the first and follows the group selection.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.getReference('groupGrid').view.selectionModel.on('selectionChange', () => {
            const record = me.getReference('groupGrid').getSelectedRecords()[0];
            record && String(record.id) !== String(me.groupId) && me.selectGroup(record.id)
        });

        me.removeListener = calendarData.on('change', ({type}) => {
            type === 'resourceGroups' && me.renderGroups()
        });

        calendarData.loadResourceGroups().then(() => {
            if (me.isDestroyed) {
                return
            }
            me.renderGroups();
            me.selectGroup(me.groupId ?? calendarData.resourceGroups[0]?.id ?? null)
        }).catch(e => notifyError(me, e))
    }

    /**
     * @summary Stops following the calendar data.
     * @param {...*} args
     */
    destroy(...args) {
        this.removeListener?.();
        super.destroy(...args)
    }

    /**
     * @summary Lists the resource groups, the selected one selected.
     */
    renderGroups() {
        const grid = this.getReference('groupGrid');

        setDataAndFireLoad(grid.store, calendarData.resourceGroups.map(g => ({id: String(g.id), name: g.name})));
        this.groupId && selectRow(grid, String(this.groupId))
    }

    /**
     * @summary Shows the resources of a group.
     * @param {String|null} id
     */
    selectGroup(id) {
        let me = this;

        me.groupId = id;
        id && selectRow(me.getReference('groupGrid'), String(id));
        me.loadResources()
    }

    /**
     * @summary Loads the resources of the selected group the user manages (GOUI), optionally searched.
     * @param {String} [text=this.search] search text
     */
    loadResources(text = this.search) {
        let me    = this,
            store = me.getReference('resourceGrid').store;

        me.search = text || undefined;

        if (!me.groupId) {
            setDataAndFireLoad(store, []);
            return
        }

        store.setFilter({isResource: true, groupId: me.groupId, permissionLevel: LEVEL_MANAGE, text: me.search}).catch(() => {})
    }

    /**
     * @summary Edit / Delete of a resource group.
     * @param {Object} g record of the group
     * @param {String} target DOM id of the ⋮ button
     */
    showGroupMenu(g, target) {
        let me = this;

        MenuList.showAt({appName: me.appName, windowId: me.windowId, target, items: [
            {text: t('Edit'), icon: 'edit', handler: () => me.openGroup(g.id)},
            {separator: true},
            {text: t('Delete'), icon: 'delete', handler: () => me.destroyEntity('ResourceGroup', g.id, g.name, t('Could not delete non-empty resource group'))}
        ]})
    }

    /**
     * @summary Edit / Delete of a resource.
     * @param {Object} r record of the resource
     * @param {String} target DOM id of the ⋮ button
     */
    showResourceMenu(r, target) {
        let me = this;

        MenuList.showAt({appName: me.appName, windowId: me.windowId, target, items: [
            {text: t('Edit'), icon: 'edit', handler: () => me.openResource(r.id)},
            {separator: true},
            {text: t('Delete'), icon: 'delete', disabled: !calendarData.rights.mayChangeResources, handler: () => me.destroyEntity('Calendar', r.id, r.name)}
        ]})
    }

    /**
     * @summary Deletes a resource or group after a confirmation.
     * @param {String} entity Calendar or ResourceGroup
     * @param {String} id
     * @param {String} name shown in the question
     * @param {String} [failText] message instead of the server's error
     */
    async destroyEntity(entity, id, name, failText) {
        let me = this;

        const ok = await ConfirmDialog.ask({appName: me.appName, windowId: me.windowId, message: fmt(t("Are you sure you want to delete '{item}'?"), {item: name})});

        if (!ok) {
            return
        }

        try {
            await client.set(entity, {destroy: [id]});
            if (entity === 'ResourceGroup' && String(id) === String(me.groupId)) {
                me.groupId = null;
                me.loadResources()
            }
        } catch (e) {
            notifyError(me, failText ? new Error(failText) : e)
        }
    }

    openGroup(id) {
        Neo.create(ResourceGroupDialog, {appName: this.appName, windowId: this.windowId, entityId: id})
    }

    openResource(id) {
        Neo.create(ResourceDialog, {appName: this.appName, windowId: this.windowId, entityId: id, values: id ? {} : {groupId: this.groupId}})
    }
}

export default Neo.setupClass(ResourcesDialog);
