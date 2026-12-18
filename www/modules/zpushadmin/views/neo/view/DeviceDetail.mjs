import Button       from '../../../../../views/neo/src/button/Button.mjs';
import Panel        from '../../../../../views/neo/src/detail/Panel.mjs';
import PropertyList from '../../../../../views/neo/src/detail/PropertyList.mjs';
import client       from '../../../../../views/neo/src/jmap/Client.mjs';
import {notify, notifyError} from '../../../../../views/neo/src/Notify.mjs';
import ConfirmDialog from '../../../../../views/neo/src/view/ConfirmDialog.mjs';
import {decodeEntities} from '../../../../../views/neo/src/Format.mjs';
import {t as coreT, translator} from '../../../../../views/neo/src/Translate.mjs';

const t = translator('legacy', 'zpushadmin');

/**
 * deviceErrors is nl2br() of the raw Z-Push text (DeviceController::afterDisplay()): back to plain text
 * @param {String|null} value
 * @returns {String}
 */
function brToText(value) {
    return String(value ?? '').replace(/<br\s*\/?>/gi, '')
}

/**
 * The store and display actions send formatted attributes (HTML entities): plain text
 * @param {Object} data
 * @returns {Object}
 */
export function decodeRecord(data) {
    return Object.fromEntries(Object.entries(data || {}).map(([key, value]) => [key, typeof value === 'string' && key !== 'deviceErrors' ? decodeEntities(value) : value]))
}

/**
 * @summary Right pane of GO.legacy.zpushadmin.view.Main on GO.detail.Panel (classic DevicePanel): the device's details
 * from Z-Push (zpushadmin/device/display). Toolbar: Resync (zpushadmin/admin/resyncDevice), Refresh, Edit, ⋮ Print.
 * Devices are no JMAP entity: no links, no standard cards, no push; deleting is the grid's.
 *
 * Events: edit {record} (GO.detail.Panel; Main opens the device dialog)
 * @class GO.legacy.zpushadmin.view.DeviceDetail
 * @extends GO.detail.Panel
 */
class DeviceDetail extends Panel {
    static config = {
        className: 'GO.legacy.zpushadmin.view.DeviceDetail',
        hasLinks : false
    }

    /**
     * @summary Resync and Refresh left of Edit.
     * @returns {Array}
     */
    createToolbarItems() {
        let me = this;

        return ['->', {
            module   : Button,
            reference: 'resyncButton',
            icon     : 'sync',
            text     : t('Resync'),
            disabled : true,
            handler  : () => me.resync()
        }, {
            module   : Button,
            reference: 'reloadButton',
            icon     : 'refresh',
            tooltip  : coreT('Refresh'),
            disabled : true,
            handler  : () => me.reload()
        }]
    }

    /**
     * @summary The device card: label / value lines.
     * @returns {Object[]}
     */
    createBody() {
        return [{module: PropertyList, reference: 'list'}]
    }

    /**
     * @summary ⋮ without Delete: the grid deletes devices.
     * @returns {Object[]}
     */
    createMoreMenu() {
        return super.createMoreMenu().filter(item => item.id !== 'delete' && !item.separator)
    }

    /**
     * @summary The device's details from Z-Push (zpushadmin/device/display).
     * @param {String} id
     * @returns {Promise<Object>} zpushadmin/device/display data
     */
    async fetchRecord(id) {
        return decodeRecord((await client.legacy('zpushadmin/device/display', {id})).data)
    }

    /**
     * @summary Administrators only (the module): always editable.
     * @returns {Boolean}
     */
    canEdit() {
        return true
    }

    /**
     * @summary Title of the device card and of a print.
     * @param {Object} device
     * @returns {String}
     */
    getTitle(device) {
        return t('Device') + ': ' + (device.device_id || '')
    }

    /**
     * @summary Shows the device's lines and enables Resync and Refresh.
     * @param {Object|null} device
     */
    renderRecord(device) {
        let me   = this,
            list = me.getReference('list');

        me.getReference('resyncButton').disabled = !device;
        me.getReference('reloadButton').disabled = !device;

        list.title = device ? me.getTitle(device) : '';
        list.setLines(device && [
            [t('Name'), device.deviceName],
            [t('Device Type'), device.device_type],
            [t('Model'), device.deviceModel],
            [t('Imei'), device.deviceImei],
            [t('Operating system'), device.deviceOS],
            [t('Language'), device.deviceOSLanguage],
            [t('Operator'), device.deviceOperator],
            [t('Phone number'), device.devicePhoneNumber],
            [t('Ip-Address'), device.remote_addr],
            [t('Activesync version'), device.deviceASVersion || device.as_version],
            [coreT('Comments'), device.comment],
            [t('Errors'), {vdom: {tag: 'pre', cls: ['go-zpa-errors'], text: brToText(device.deviceErrors)}}]
        ].filter(([, value]) => !(value?.vdom && !value.vdom.text)))
    }

    /**
     * @summary Z-Push sends all data to the device again
     */
    async resync() {
        let me     = this,
            device = me.record;

        if (!device?.device_id) {
            return
        }

        const yes = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            title   : t('Resync Device'),
            message : t('Do you really want to resynchronize ALL data on the device?')
        });

        if (!yes || me.isDestroyed) {
            return
        }

        const mask = coreT('Loading...');

        me.isLoading = mask;

        try {
            await client.legacy('zpushadmin/admin/resyncDevice', {deviceId: device.device_id, username: device.username});
            notify(me, t('Resync Device') + ': ' + device.device_id)
        } catch (e) {
            notifyError(me, e)
        } finally {
            // the detail's own load mask may have come meanwhile: only take ours away
            me.isDestroyed || me.isLoading !== mask || (me.isLoading = false)
        }
    }
}

export default Neo.setupClass(DeviceDetail);
