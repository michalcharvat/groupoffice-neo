import Container    from '../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import AddressBookCombo from '../form/AddressBookCombo.mjs';
import {fieldset}   from '../../../../../../../views/neo/src/form/fieldset.mjs';
import {settings, t} from '../util.mjs';
import client      from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {select}     from './fields.mjs';

/**
 * Address book card of My account (ExtJS SettingsPanel): User.addressBookSettings,
 * saved with the User.
 */
class SettingsPanel extends Container {
    static config = {
        className: 'GO.community.addressbook.view.SettingsPanel',
        baseCls  : ['go-addressbook-settings', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        items    : [fieldset(t('Display options for address books'), [{
            module   : AddressBookCombo,
            name     : 'addressBookSettings.defaultAddressBookId',
            labelText: t('Default address book')
        }, select('addressBookSettings.startIn', t('Start in'), [
            ['allcontacts', t('All contacts')],
            ['starred', t('Starred')],
            ['default', t('Default address book')],
            ['remember', t('Last selected address book')]
        ], {clearable: false})])]
    }

    /**
     * After a save the address book module reads the new settings (UserSettingsDialog
     * calls onLoad() after every load). Only the own account: a user manager may open another one.
     */
    onLoad(user) {
        user?.addressBookSettings && String(user.id) === String(client.user.id) && (settings.value = {...settings.value, ...user.addressBookSettings})
    }

    /**
     * After a save of the own account: reads the saved settings (a new default address book), the dialog
     * calls onLoad() on load only
     * @returns {Promise<void>}
     */
    async onSave() {
        settings.value = null;
        await settings.load().catch(() => {})
    }
}

export default Neo.setupClass(SettingsPanel);
