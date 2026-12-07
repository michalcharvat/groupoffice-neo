import Chips              from '../../../../../../../views/neo/src/form/Chips.mjs';
import {t}                from '../util.mjs';
import {addressBookNames} from '../view/fields.mjs';

/**
 * @summary Pick organizations of a contact (ExtJS OrganizationCombo): ▾ lists the organizations matching
 * the typed text with their address books, Enter adds the first match.
 *
 * Existing organizations only; set `textInputToValue` to create one from the typed text:
 *
 *     {module: OrganizationChips, name: 'profile.organizationIds'}
 *     {module: OrganizationChips, textInputToValue: text => this.findOrCreateOrganization(text)}
 *
 * @class GO.addressbook.form.OrganizationChips
 * @extends GO.form.Chips
 */
class OrganizationChips extends Chips {
    static config = {
        /**
         * @member {String} className='GO.addressbook.form.OrganizationChips'
         * @protected
         */
        className    : 'GO.addressbook.form.OrganizationChips',
        name         : 'organizationIds',
        labelText    : t('Organizations'),
        placeholder  : t('Type a name and press Enter'),
        entity       : 'Contact',
        jmapFilter   : {isOrganization: true},
        jmapSort     : [{property: 'name', isAscending: true}],
        // an AclItemEntity: Contact/get needs addressBookId among the properties
        properties   : ['id', 'name', 'addressBookId'],
        // the address book of each organization: equal names in personal address books
        recordDetails: addressBookNames
    }
}

export default Neo.setupClass(OrganizationChips);
