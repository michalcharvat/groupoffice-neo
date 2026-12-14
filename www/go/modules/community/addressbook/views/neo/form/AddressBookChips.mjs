import Chips from '../../../../../../../views/neo/src/form/Chips.mjs';
import {t}   from '../util.mjs';

/**
 * @summary Pick several address books (ExtJS go.form.Chips with entityStore "AddressBook"): ▾ lists the address
 * books matching the typed text, by name; Enter adds the first match.
 *
 *     {module: AddressBookChips, name: 'settings.autoLinkAddressBookIds'}
 *
 * @class GO.addressbook.form.AddressBookChips
 * @extends GO.form.Chips
 */
class AddressBookChips extends Chips {
    static config = {
        /**
         * @member {String} className='GO.addressbook.form.AddressBookChips'
         * @protected
         */
        className  : 'GO.addressbook.form.AddressBookChips',
        name       : 'addressBookIds',
        labelText  : t('Address book'),
        placeholder: t('Type a name and press Enter'),
        entity     : 'AddressBook',
        jmapSort   : [{property: 'name', isAscending: true}],
        properties : ['id', 'name']
    }
}

export default Neo.setupClass(AddressBookChips);
