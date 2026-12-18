import ComboBox      from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import PrincipalList from '../../../../../../../views/neo/src/form/PrincipalList.mjs';
import relations     from '../../../../../../../views/neo/src/Relations.mjs';
import {LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import {escapeHtml}  from '../../../../../../../views/neo/src/Format.mjs';
import {contactAvatarHtml, renderName, settings, t} from '../util.mjs';

// ExtJS Module.js entities Contact relations: the list rows name the organizations and the address book
relations.register('Contact', {
    organizations: {store: 'Contact', fk: 'organizationIds'},
    addressbook  : {store: 'AddressBook', fk: 'addressBookId'}
});

/**
 * @summary A row of the ContactCombo list (ExtJS ContactCombo tpl): the avatar, the name, the first e-mail address
 * and "organizations - address book".
 * @param {Object} contact with the `organizations` and `addressbook` relations
 * @returns {String} HTML
 */
export function contactItemHtml(contact) {
    const email = contact.emailAddresses?.[0]?.email,
          orgs  = (contact.organizations || []).filter(Boolean).map(o => o.name).join(', '),
          small = [orgs, contact.addressbook?.name].filter(Boolean).join(' - ');

    return contactAvatarHtml(contact, ['go-avatar-small'])
        + `<span class="go-principal-text"><span class="go-principal-name">${escapeHtml(renderName(contact))}</span>`
        + (email ? `<span class="go-principal-description">${escapeHtml(email)}</span>` : '')
        + (small ? `<span class="go-principal-description">${escapeHtml(small)}</span>` : '')
        + '</span>'
}

/**
 * @summary The ContactCombo list: rows of contactItemHtml() in core PrincipalList's look.
 * @class GO.community.addressbook.form.ContactList
 * @extends GO.form.PrincipalList
 */
class ContactList extends PrincipalList {
    static config = {
        /**
         * @member {String} className='GO.community.addressbook.form.ContactList'
         * @protected
         */
        className: 'GO.community.addressbook.form.ContactList',
        // the combo replaces `cls` of its list
        baseCls  : ['go-principal-list', 'neo-list']
    }

    /**
     * @summary The row: contactItemHtml()
     * @param {Object} record
     * @returns {String} HTML
     */
    createItemContent(record) {
        return contactItemHtml(record)
    }
}

Neo.setupClass(ContactList);

/**
 * @summary Pick a contact or an organization (ExtJS go.modules.community.addressbook.ContactCombo): the contacts the
 * user may write (`permissionLevel`), persons by default; `isOrganization: true` organizations only, `null` both;
 * `addressBookId` limits the books. Names follow the user's "sort names by"; the list shows the avatar, the e-mail
 * address, the organizations and the address book. The "+" creates one in `newAddressBookId`, else the user's
 * default address book; typed text that is no contact offers "Create new: …" for the same dialog (classic allowNew).
 * `createDialog: null` turns both off.
 *
 *     {module: ContactCombo}                                            // contactId, persons
 *     {module: ContactCombo, name: 'organizationId', isOrganization: true, labelText: t('Organization')}
 *     {module: ContactCombo, isOrganization: null, addressBookId: [3, 5], createDialog: null}
 *
 * @class GO.community.addressbook.form.ContactCombo
 * @extends GO.form.ComboBox
 */
class ContactCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.addressbook.form.ContactCombo'
         * @protected
         */
        className    : 'GO.community.addressbook.form.ContactCombo',
        entity       : 'Contact',
        name         : 'contactId',
        labelText    : t('Contact'),
        labelPosition: 'inline',
        displayField : 'name',
        // Contact is an AclItemEntity: Contact/get needs addressBookId; renderName() reads the name parts
        properties   : ['id', 'name', 'firstName', 'middleName', 'lastName', 'isOrganization', 'addressBookId',
                        'organizationIds', 'emailAddresses', 'photoBlobId', 'color'],
        relations    : ['organizations', 'addressbook'],
        displayRenderer: renderName,
        listConfig   : {module: ContactList},
        createDialog : () => import('../view/ContactDialog.mjs'),
        allowNew     : true,
        createValues : combo => ({
            isOrganization: combo.isOrganization === true,
            addressBookId : combo.newAddressBookId || settings.value?.defaultAddressBookId || undefined
        }),
        /**
         * true: organizations only, false: persons only, null: both
         * @member {Boolean|null} isOrganization=false
         */
        isOrganization: false,
        /**
         * Only contacts of this address book (or these books)
         * @member {Number|Number[]|null} addressBookId=null
         */
        addressBookId: null,
        /**
         * The contacts the user has at least this level on
         * @member {Number} permissionLevel=LEVEL_WRITE
         */
        permissionLevel: LEVEL_WRITE,
        /**
         * Address book of a contact made with the "+", default the user's default address book
         * @member {Number|null} newAddressBookId=null
         */
        newAddressBookId: null
    }

    /**
     * @summary The combo filter (permission, type, address book) under the caller's `jmapFilter`, and the sort of the
     * user's "sort names by" once the address book settings are read.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.jmapFilter = {
            permissionLevel: me.permissionLevel,
            ...typeof me.isOrganization === 'boolean' ? {isOrganization: me.isOrganization} : {},
            ...me.addressBookId ? {addressBookId: me.addressBookId} : {},
            ...me.jmapFilter
        };
        me.store.jmapFilter = {...me.jmapFilter};
        // classic always created through ContactDialog: without one, typed text creates nothing
        me.createDialog || (me.allowNew = null);

        // the first query and the "+" defaults wait for the user's address book settings
        me.settingsReady = settings.load().catch(() => {}).then(() => me.applySort())
    }

    /**
     * @summary Queries once the user's sort is known.
     * @param {String} value
     * @returns {Promise<*>}
     */
    async doFilter(value) {
        await this.settingsReady;
        return this.isDestroyed ? undefined : super.doFilter(value)
    }

    /**
     * @summary Opens ContactDialog once the user's default address book is known.
     * @param {Object} [extraValues] the typed name of "Create new" (allowNew)
     * @returns {Promise<*>}
     */
    async openCreateDialog(extraValues) {
        await this.settingsReady;
        return this.isDestroyed ? undefined : super.openCreateDialog(extraValues)
    }

    /**
     * @summary ExtJS sortInfo: organizations by name, persons by the user's "sort names by".
     * @protected
     */
    applySort() {
        if (this.isDestroyed) {
            return
        }

        const property = this.isOrganization !== true && settings.sortBy === 'lastName' ? 'lastName' : 'name';
        this.store.jmapSort = [{property, isAscending: true}]
    }

    /**
     * @summary Shows organizations (true), persons (false) or both (null) and queries again (ExtJS setIsOrganization()).
     * @param {Boolean|null} isOrganization
     * @returns {Promise<void>}
     */
    async setIsOrganization(isOrganization) {
        this.isOrganization = isOrganization;
        this.applySort();
        await this.setJmapFilter({isOrganization: typeof isOrganization === 'boolean' ? isOrganization : undefined})
    }
}

export default Neo.setupClass(ContactCombo);
