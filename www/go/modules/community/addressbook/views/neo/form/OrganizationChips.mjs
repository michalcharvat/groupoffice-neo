import Chips              from '../../../../../../../views/neo/src/form/Chips.mjs';
import {t}                from '../util.mjs';
import {addressBookNames} from '../view/fields.mjs';
import client             from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {LEVEL_READ}       from '../../../../../../../views/neo/src/Acl.mjs';
import EntityPanel        from '../../../../../../../views/neo/src/form/EntityPanel.mjs';
import {notifyError}      from '../../../../../../../views/neo/src/Notify.mjs';

/**
 * @summary Pick organizations of a contact (ExtJS OrganizationCombo): ▾ lists the organizations matching
 * the typed text with their address books, Enter adds the first match.
 *
 * Existing organizations only; set `textInputToValue` to create one from the typed text (ExtJS allowNew):
 *
 *     {module: OrganizationChips, textInputToValue(text) { return findOrCreateOrganization(text, addressBookId, this) }}
 *
 * @class GO.community.addressbook.form.OrganizationChips
 * @extends GO.form.Chips
 */
class OrganizationChips extends Chips {
    static config = {
        /**
         * @member {String} className='GO.community.addressbook.form.OrganizationChips'
         * @protected
         */
        className    : 'GO.community.addressbook.form.OrganizationChips',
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

/**
 * @summary The typed name is an existing organization of a readable address book or becomes a new one in the
 * given address book (ExtJS OrganizationCombo allowNew)
 * @param {String} name
 * @param {Number|String|null|Function} addressBookId where a new organization goes, or an async function giving it
 * @param {Neo.component.Base} component (appName, windowId) shows the error when the organization cannot be created
 * @returns {Promise<String|null>} organization id, null (the chip is dropped) on an error
 */
export async function findOrCreateOrganization(name, addressBookId, component) {
    name = String(name || '').trim();

    if (!name) {
        return null
    }

    try {
        const {list} = await client.queryGet('Contact', {
            filter    : {isOrganization: true, name, permissionLevel: LEVEL_READ},
            sort      : [{property: 'name', isAscending: true}],
            limit     : 10,
            properties: ['id', 'name', 'addressBookId']
        });

        // the name filter matches whole names: anything else is a new organization
        const match = list.find(c => c.name.toLowerCase() === name.toLowerCase());

        if (match) {
            return match.id
        }

        const bookId   = typeof addressBookId === 'function' ? await addressBookId() : addressBookId,
              response = await client.set('Contact', {create: {org: {name, isOrganization: true, addressBookId: bookId}}});

        if (response.notCreated?.org) {
            throw new Error(EntityPanel.describeError(response.notCreated.org))
        }

        return response.created?.org?.id || null
    } catch (e) {
        // ChipsField drops a failed chip silently: tell the user why the organization is gone
        component?.isDestroyed || notifyError(component, e);
        return null
    }
}

export default Neo.setupClass(OrganizationChips);
