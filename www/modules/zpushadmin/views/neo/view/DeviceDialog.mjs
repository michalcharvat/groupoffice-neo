import TextArea         from '../../../../../views/neo/node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField        from '../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import BoolCheckBox     from '../../../../../views/neo/src/form/BoolCheckBox.mjs';
import TabbedFormDialog from '../../../../../views/neo/src/dialog/TabbedFormDialog.mjs';
import {translator}     from '../../../../../views/neo/src/Translate.mjs';

const t = translator('legacy', 'zpushadmin');

/**
 * @summary An ActiveSync device (GO.zpushadmin.DeviceDialog, zpushadmin/device/load|submit): whether
 * it may connect and a comment; id and type are shown only.
 *
 *     DeviceDialog.open({appName, windowId, remoteModelId: id}) // → the dialog, after loading
 */
class DeviceDialog extends TabbedFormDialog {
    static config = {
        className        : 'GO.zpushadmin.view.DeviceDialog',
        title            : t('Device'),
        wrapperStyle     : {height: 'auto', left: 'calc(50vw - 260px)', top: '15vh', width: 'min(520px, 100vw)'},
        formControllerUrl: 'zpushadmin/device'
    }

    /**
     * @summary The fields of the loaded device
     * @param {Object} data
     * @returns {Object}
     */
    static loadValues(data) {
        return {
            device_id  : data.device_id || '',
            device_type: data.device_type || '',
            can_connect: !!data.can_connect,
            comment    : data.comment || ''
        }
    }

    createFormItems() {
        return [{
            module       : TextField,
            name         : 'device_id',
            labelText    : t('Device'),
            labelPosition: 'inline',
            readOnly     : true,
            clearable    : false
        }, {
            module       : TextField,
            name         : 'device_type',
            labelText    : t('Device Type'),
            labelPosition: 'inline',
            readOnly     : true,
            clearable    : false
        }, {
            module    : BoolCheckBox,
            name      : 'can_connect',
            valueLabel: t('Can connect')
        }, {
            module       : TextArea,
            name         : 'comment',
            labelText    : t('Comments'),
            labelPosition: 'inline',
            height       : 120
        }]
    }

    addCustomFields() {
        // a legacy record without custom fields
    }
}

export default Neo.setupClass(DeviceDialog);
