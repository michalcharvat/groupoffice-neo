import Container           from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import TextField           from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Button              from '../../button/Button.mjs';
import {QUERY_FILTERS}     from '../../grid/ListToolbar.mjs';
import LookupSettingsDialog from '../../systemsettings/LookupSettingsDialog.mjs';
import LookupSettingsPanel from '../../systemsettings/LookupSettingsPanel.mjs';

/**
 * @summary The demo's lookup definitions: address books (search `text` and `name:`) and note books.
 * @returns {Object[]}
 */
function lookups() {
    const nameField = () => [{module: TextField, name: 'name', labelText: 'Name', labelPosition: 'inline', required: true, flex: 'none'}];

    return [{
        itemId       : 'addressBook',
        tab          : 'Address books',
        entity       : 'AddressBook',
        dialogTitle  : 'Address book',
        properties   : ['id', 'name', 'permissionLevel'],
        columns      : [{text: 'Name', field: 'name', flex: true, sortable: true}],
        searchFilters: [...QUERY_FILTERS, {name: 'name', type: 'string', multiple: true, title: 'Name'}],
        share        : true,
        fields       : nameField
    }, {
        itemId     : 'noteBook',
        tab        : 'Note books',
        entity     : 'NoteBook',
        dialogTitle: 'Note book',
        properties : ['id', 'name', 'permissionLevel'],
        columns    : [{text: 'Name', field: 'name', flex: true, sortable: true}],
        fields     : nameField
    }]
}

/**
 * @summary Dev demo: GO.systemsettings.LookupSettingsPanel with top tabs (as a module's System settings
 * card, ModuleRegistry `systemSettings: {lookups}`) and the same definitions in a LookupSettingsDialog
 * (left tabs). The address book search takes "name: Work, Home" and "-name: Work" (searchFilters); the Name
 * headers sort on the server (ActionTable `sortable`, EntityListPanel jmapSort).
 * @class GO.dev.demo.LookupSettings
 * @extends Neo.container.Base
 */
class LookupSettingsDemo extends Container {
    static config = {
        className: 'GO.dev.demo.LookupSettings',
        layout   : {ntype: 'vbox', align: 'stretch'},
        cls      : ['go-gap-md'],
        style    : {padding: '16px'},
        items    : [{
            ntype: 'component',
            flex : 'none',
            html : '<p>GO.systemsettings.LookupSettingsPanel over AddressBook and NoteBook (top tabs, as a System settings card). ' +
                   'Search the address books with plain text, "name: Work, Home" or "-name: Work". ' +
                   'Click the Name header to sort on the server, again to reverse. ' +
                   'The button opens the same tabs in a LookupSettingsDialog (left tabs).</p>'
        }, {
            module   : Button,
            flex     : 'none',
            text     : 'Open LookupSettingsDialog',
            reference: 'dialogButton'
        }, {
            module   : LookupSettingsPanel,
            reference: 'panel',
            flex     : 1,
            style    : {maxWidth: '720px'},
            lookups  : lookups()
        }]
    }

    /**
     * @summary Loads the lists and wires the dialog button.
     */
    onConstructed() {
        super.onConstructed();

        const me = this;

        me.getReference('panel').load();
        me.getReference('dialogButton').handler = () => Neo.create(LookupSettingsDialog, {
            appName : me.appName,
            windowId: me.windowId,
            title   : 'Settings',
            lookups : lookups()
        })
    }
}

export default Neo.setupClass(LookupSettingsDemo);
