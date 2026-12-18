import Toolbar         from '../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button          from '../../../../../views/neo/src/button/Button.mjs';
import SearchButton    from '../../../../../views/neo/src/toolbar/SearchButton.mjs';
import ModulePanel     from '../../../../../views/neo/src/modules/ModulePanel.mjs';
import GridPanel       from '../../../../../views/neo/src/grid/GridPanel.mjs';
import JsonStore       from '../../../../../views/neo/src/data/JsonStore.mjs';
import {notifyError} from '../../../../../views/neo/src/Notify.mjs';
import ConfirmDialog   from '../../../../../views/neo/src/view/ConfirmDialog.mjs';
import {escapeHtml} from '../../../../../views/neo/src/Format.mjs';
import {fmt, t as coreT, translator} from '../../../../../views/neo/src/Translate.mjs';
import DeviceDetail    from './DeviceDetail.mjs';
import DeviceDialog    from './DeviceDialog.mjs';
import {decodeRecord} from './DeviceDetail.mjs';

const t = translator('legacy', 'zpushadmin');

const text = ({value}) => escapeHtml(value ?? '');

/**
 * Status of a device as the grid shows it (DevicesGrid "Status")
 * @param {Object} record
 * @returns {String} HTML
 */
function status(record) {
    const [cls, label] = statusOf(record);
    return `<span class="go-zpa-status go-zpa-${cls}">${escapeHtml(label)}</span>`
}

/** [cls, label] of a device's state */
const statusOf = record => record.new ? ['new', t('New')] : record.can_connect ? ['enabled', t('Enabled')] : ['disabled', t('Disabled')];

/**
 * @summary A device as a row of the phone list: user, device type · status, last synchronisation attempt
 * @param {Object} record
 * @returns {Object} GO.list.ListTile slots
 */
const deviceTile = record => ({
    leading : 'smartphone',
    title   : record.username || record.device_id,
    subtitle: [record.device_type, statusOf(record)[1]].filter(Boolean).join(' · '),
    // the legacy store sends the date formatted in the user's format
    trailing: record.mtime
});

/**
 * @summary ActiveSync management (GO.zpushadmin.MainPanel, administrators): the devices that
 * synchronize with Z-Push (zpushadmin/device/store) with search and delete, the selected
 * device's details from Z-Push in the east (GO.legacy.zpushadmin.view.DeviceDetail), edit (may connect,
 * comment).
 */
class Main extends ModulePanel {
    static config = {
        className: 'GO.legacy.zpushadmin.view.Main',
        cls      : ['go-zpushadmin'],
        stateName: 'zpushadmin',
        regions  : {west: false, center: {width: 0}, east: {width: 400, minWidth: 200}}
    }

    /**
     * Search text
     * @member {String} query=''
     */
    query = ''

    /**
     * @summary The toolbar and the device grid.
     * @returns {Object}
     */
    createCenter() {
        let me = this;

        return {
            ntype : 'container',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module: Toolbar,
                flex  : 'none',
                cls   : ['go-bg-mid', 'go-border-bottom'],
                items : [{
                    ntype: 'component',
                    cls  : ['go-zpa-title'],
                    text : t('ActiveSync management')
                }, '->', {
                    module   : Button,
                    reference: 'deleteButton',
                    icon     : 'delete',
                    tooltip  : coreT('Delete'),
                    disabled : true,
                    handler  : () => me.deleteSelected()
                }, {
                    module   : SearchButton,
                    listeners: {search: ({text}) => me.search(text || '')}
                }, {
                    module : Button,
                    icon   : 'refresh',
                    tooltip: coreT('Refresh'),
                    handler: () => me.load()
                }]
            }, {
                module     : GridPanel,
                reference  : 'grid',
                flex       : 1,
                multiSelect: true,
                stateId    : 'zpushadmin-devices',
                phoneList  : {tile: deviceTile},
                store      : {
                    module     : JsonStore,
                    url        : 'zpushadmin/device/store',
                    // all devices (a server has few): the grid sorts them itself
                    pageSize   : 0,
                    remoteSort : false,
                    toRecord   : decodeRecord,
                    sorters    : [{property: 'mtime', direction: 'DESC'}],
                    model      : {fields: ['id', 'device_id', 'device_type', 'remote_addr', 'can_connect', 'ctime', 'mtime',
                        'new', 'username', 'comment', 'as_version'].map(name => ({name}))}
                },
                columns: [
                    {dataField: 'can_connect', text: coreT('Status'), width: 100, renderer: ({record}) => status(record)},
                    {dataField: 'username', text: coreT('User'), width: 160, renderer: text},
                    {dataField: 'device_id', text: t('Device ID'), width: 200, renderer: text},
                    {dataField: 'device_type', text: t('Device Type'), width: 140, renderer: text},
                    {dataField: 'as_version', text: t('Activesync version'), width: 120, renderer: text},
                    {dataField: 'remote_addr', text: t('Ip-Address'), width: 130, renderer: text},
                    {dataField: 'ctime', text: t('First synchronisation attempt'), width: 160, renderer: text},
                    {dataField: 'mtime', text: t('Last synchronisation attempt'), width: 160, renderer: text},
                    {dataField: 'comment', text: coreT('Comments'), flex: 1, renderer: text}
                ]
            }]
        }
    }

    /**
     * @summary The selected device's details.
     * @returns {Object}
     */
    createEast() {
        let me = this;

        return {
            module   : DeviceDetail,
            reference: 'detail',
            listeners: {edit: ({record}) => me.edit(record.id)}
        }
    }

    /**
     * @summary Wires the grid selection and loads the devices.
     */
    onConstructed() {
        super.onConstructed();

        let me   = this,
            grid = me.getReference('grid');

        grid.view.selectionModel.on('selectionChange', () => me.onSelectionChange());
        grid.on('rowDoubleClick', ({record}) => record && me.edit(record.id));
        grid.store.on('load', () => me.onSelectionChange());
        // phone: back from the device to the list
        me.getReference('detail').getReference('toolbar').insert(0, me.showCenterButton());

        me.load()
    }

    /**
     * @summary Loads all devices
     * @returns {Promise<void>}
     */
    load() {
        return this.getReference('grid').store.load().catch(e => this.isDestroyed || notifyError(this, e))
    }

    /**
     * @summary Searches the devices.
     * @param {String} query
     */
    search(query) {
        this.getReference('grid').store.setFilter({query}).catch(e => this.isDestroyed || notifyError(this, e))
    }

    /**
     * @returns {Object[]} selected records
     */
    getSelected() {
        return this.getReference('grid').getSelectedRecords()
    }

    /**
     * @summary Enables delete and shows the single selected device in the detail.
     */
    onSelectionChange() {
        let me       = this,
            selected = me.getSelected();

        me.getReference('deleteButton').disabled = !selected.length;

        const id     = selected.length === 1 ? String(selected[0].id) : null,
              detail = me.getReference('detail');

        id !== detail.requestedId && detail.load(id);
        id && me.activatePanel('east')
    }

    /**
     * @summary Opens the device dialog of a device
     * @param {String|Number} id
     */
    async edit(id) {
        let me = this;

        if (!id) {
            return
        }

        try {
            const dialog = await DeviceDialog.open({appName: me.appName, windowId: me.windowId, remoteModelId: id});

            dialog.on('save', async () => {
                const grid     = me.getReference('grid'),
                      selected = grid.getSelectedRecords().map(record => String(record.id));

                await me.load();

                if (me.isDestroyed) {
                    return
                }

                // a selection now: the reload kept it or the user picked meanwhile; the detail shows the saved values
                if (grid.getSelectedRecords().length) {
                    me.getReference('detail').reload();
                    return
                }

                // the reload dropped the selection, which emptied the detail: select the devices again
                const records = grid.store.items.filter(record => selected.includes(String(record.id)));

                records.length ? grid.selectTraitRecords(records) : me.getReference('detail').reload()
            })
        } catch (e) {
            notifyError(me, e)
        }
    }

    /**
     * @summary Deletes the selected devices after a confirmation.
     */
    async deleteSelected() {
        let me       = this,
            selected = me.getSelected();

        if (!selected.length) {
            return
        }

        const yes = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            title   : coreT('Confirm delete'),
            message : selected.length === 1
                ? fmt(coreT("Are you sure you want to delete '{item}'?"), {item: selected[0].device_id})
                : fmt(coreT('Are you sure you want to delete the {count} selected items?'), {count: selected.length})
        });

        if (!yes || me.isDestroyed) {
            return
        }

        try {
            await me.getReference('grid').store.deleteRecords(selected.map(r => r.id))
        } catch (e) {
            notifyError(me, e)
        }
    }
}

export default Neo.setupClass(Main);
