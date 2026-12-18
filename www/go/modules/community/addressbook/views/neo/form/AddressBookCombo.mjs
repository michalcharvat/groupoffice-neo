import ComboBox      from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import {LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import {t}           from '../util.mjs';

/**
 * @summary Pick an address book (ExtJS go.modules.community.addressbook.AddresBookCombo): the books the
 * user may write in, by name.
 *
 * Pass another `jmapFilter` for a picker that needs other books, e.g. the import, which only adds contacts:
 *
 *     {module: AddressBookCombo, required: true}
 *     {module: AddressBookCombo, name: null, jmapFilter: {permissionLevel: LEVEL_CREATE}}
 *
 * @class GO.community.addressbook.form.AddressBookCombo
 * @extends GO.form.ComboBox
 */
class AddressBookCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.addressbook.form.AddressBookCombo'
         * @protected
         */
        className    : 'GO.community.addressbook.form.AddressBookCombo',
        selectOnFocus: true,
        entity       : 'AddressBook',
        name         : 'addressBookId',
        labelText    : t('Address book'),
        labelPosition: 'inline',
        displayField : 'name',
        properties   : ['id', 'name'],
        jmapFilter   : {permissionLevel: LEVEL_WRITE},
        jmapSort     : [{property: 'name', isAscending: true}]
    }
}

export default Neo.setupClass(AddressBookCombo);
