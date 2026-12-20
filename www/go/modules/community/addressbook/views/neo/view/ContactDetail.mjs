import {LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import {textToHtml} from '../../../../../../../views/neo/src/Format.mjs';
import Card          from '../../../../../../../views/neo/src/detail/Card.mjs';
import Panel         from '../../../../../../../views/neo/src/detail/Panel.mjs';
import PropertyList  from '../../../../../../../views/neo/src/detail/PropertyList.mjs';
import ReadMore      from '../../../../../../../views/neo/src/detail/ReadMore.mjs';
import DateField     from '../../../../../../../views/neo/src/form/DateField.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notify, notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {t} from '../util.mjs';

/**
 * @summary Right pane: the selected contact on GO.detail.Panel (ExtJS ContactDetail): name with avatar, e-mail
 * addresses, phone numbers, addresses, dates, address book, company details, notes, then as classic the custom
 * fields, other modules' cards, links, comments, action date, files and history. Toolbar as classic: edit, add
 * link, links, files, ⋮ (the host's contact menu, `menuItems`; Star is in it).
 *
 * The contact card and Company are field cards: the panel fills them with the fields of view/contactFields.mjs
 * (ModuleRegistry `detailFields` Contact), placed by the layout; their actions (e-mail, phone, address) run there.
 *
 * The host shows a contact with setRecord(contact).
 * Events: edit {record} (GO.detail.Panel)
 * @class GO.community.addressbook.view.ContactDetail
 * @extends GO.detail.Panel
 */
class ContactDetail extends Panel {
    static config = {
        className : 'GO.community.addressbook.view.ContactDetail',
        baseCls   : ['go-addressbook-detail', 'go-detail-panel', 'neo-container'],
        entityName: 'Contact',
        cards     : ['customFields', 'links', 'comments', {
            // ExtJS addActionDate(): saved right away; an input, left out of print
            module   : Card,
            reference: 'actionDateCard',
            cls      : ['go-addressbook-action-date', 'go-print-hide'],
            title    : t('Action date'),
            hidden   : true,
            items    : [{
                module       : DateField,
                reference    : 'actionDate',
                labelText    : t('Action date'),
                labelPosition: 'inline',
                hideLabel    : true,
                width        : 200
            }]
        }, 'files', 'history']
    }

    /**
     * Address book names by id (the detail shows the contact's address book)
     * @member {Map} addressBookNames
     */
    addressBookNames = new Map()

    /**
     * Items of ⋮ for the contact, set by the host: contact => Promise<Object[]|null>
     * @member {Function|null} menuItems=null
     */
    menuItems = null

    /**
     * @summary The contact card, Company and Notes (ExtJS: links clickable, long text cut off with "More").
     * @returns {Object[]}
     */
    createBody() {
        return [
            {module: PropertyList, reference: 'contactCard', header: false, layoutTitle: t('Contact'),
                fields: ['name', 'emailAddresses', 'phoneNumbers', 'addresses', 'dates', 'addressBook']},
            {module: PropertyList, reference: 'companyCard', title: t('Company'), columns: 2,
                fields: ['IBAN', 'BIC', 'vatNo', 'vatReverseCharge', 'registrationNumber', 'debtorNumber', 'buyerReference']},
            {module: Card, reference: 'notesCard', title: t('Notes'), hidden: true, items: [{module: ReadMore, reference: 'notes'}]}
        ]
    }

    /**
     * @summary Saves the action date on change.
     */
    onConstructed() {
        super.onConstructed();

        this.getReference('actionDate').on('change', ({value}) => this.onActionDateChange(value))
    }

    /**
     * @summary The host's contact menu for ⋮.
     * @param {Object} record
     * @param {Object[]} items
     * @returns {Promise<Object[]|null>|Object[]} the host's contact menu
     */
    loadMoreMenu(record, items) {
        return this.menuItems ? this.menuItems(record) : items
    }

    /**
     * @summary The action date and the notes; the field cards fill themselves (GO.detail.Panel renderFields()).
     * @param {Object|null} contact
     */
    renderRecord(contact) {
        let me         = this,
            actionCard = me.getReference('actionDateCard');

        actionCard.hidden = !contact;

        if (contact) {
            // no change event: setting the loaded value is not an edit
            me.settingActionDate = true;
            me.getReference('actionDate').set({value: contact.actionAt || null, readOnly: (contact.permissionLevel || 0) < LEVEL_WRITE});
            me.settingActionDate = false
        }

        me.getReference('notesCard').hidden = !contact?.notes;
        me.getReference('notes').setHtml(textToHtml(contact?.notes))
    }

    /**
     * @summary The name of an address book, cached (the addressBook field).
     * @param {Number|String} id
     * @returns {Promise<String>} '' when it can't be read
     */
    async getAddressBookName(id) {
        let me = this;

        if (!id) {
            return ''
        }

        if (!me.addressBookNames.has(String(id))) {
            try {
                const [ab] = await client.get('AddressBook', [id], ['id', 'name']);
                me.addressBookNames.set(String(id), ab?.name || '')
            } catch (e) {
                return ''
            }
        }

        return me.addressBookNames.get(String(id))
    }

    /**
     * @summary Saves a changed action date right away (ExtJS addActionDate()).
     */
    async onActionDateChange(value) {
        let me      = this,
            contact = me.record;

        if (me.settingActionDate || !contact || (contact.actionAt || null) === (value || null)) {
            return
        }

        try {
            await client.set('Contact', {update: {[contact.id]: {actionAt: value || null}}});
            notify(me, t('Saved successfully'), {title: t('Success')})
        } catch (e) {
            notifyError(me, e)
        }
    }

    /**
     * @summary Title of a print and the delete question: the contact's name.
     * @param {Object} contact
     * @returns {String}
     */
    getTitle(contact) {
        return contact.name || ''
    }
}

export default Neo.setupClass(ContactDetail);
