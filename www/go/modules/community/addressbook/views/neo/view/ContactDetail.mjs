import {LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import {blobUrl, escapeHtml, formatDate, textToHtml, userFormat} from '../../../../../../../views/neo/src/Format.mjs';
import {parseYmd}  from '../../../../../../../views/neo/src/DateUtil.mjs';
import Card          from '../../../../../../../views/neo/src/detail/Card.mjs';
import {iconListHtml, nameHeaderHtml} from '../../../../../../../views/neo/src/detail/cells.mjs';
import Panel         from '../../../../../../../views/neo/src/detail/Panel.mjs';
import PropertyList  from '../../../../../../../views/neo/src/detail/PropertyList.mjs';
import ReadMore      from '../../../../../../../views/neo/src/detail/ReadMore.mjs';
import DateField     from '../../../../../../../views/neo/src/form/DateField.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {showComposer} from '../../../../../../../views/neo/src/Mail.mjs';
import {notify, notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {phoneClick} from '../../../../../../../views/neo/src/phoneMenu.mjs';
import {streetAddress} from '../../../../../../../views/neo/src/util.mjs';
import {contactAvatarHtml, t, transformUrl, typeName} from '../util.mjs';

const GENDERS = {M: 'Male', F: 'Female', N: 'Non-binary', P: "Won't say"};

/**
 * @param {String|null} ymd
 * @returns {String} the date in the user's format
 */
const formatYmd = ymd => {
    const date = parseYmd(ymd);
    return date ? formatDate(date, userFormat.dateFormat) : ''
};

/**
 * @summary Right pane: the selected contact on GO.detail.Panel (ExtJS ContactDetail): name with avatar, e-mail
 * addresses, phone numbers, addresses, dates, address book, company details, notes, then as classic the custom
 * fields, other modules' cards, links, comments, action date, files and history. Toolbar as classic: edit, add
 * link, links, files, ⋮ (the host's contact menu, `menuItems`; Star is in it).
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
            {module: PropertyList, reference: 'contactCard', header: false, layoutTitle: t('Contact')},
            {module: PropertyList, reference: 'companyCard', title: t('Company')},
            {module: Card, reference: 'notesCard', title: t('Notes'), hidden: true, items: [{module: ReadMore, reference: 'notes'}]}
        ]
    }

    /**
     * @summary Saves the action date on change and handles clicks on the contact card.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.getReference('actionDate').on('change', ({value}) => me.onActionDateChange(value));
        me.getReference('contactCard').addDomListeners({click: me.onBodyClick, keydown: me.onBodyKeyDown, scope: me})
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
     * @summary Enter and Space on a link of the body work like a click.
     * @param {Object} data
     */
    onBodyKeyDown(data) {
        // the address links are role=button: Enter and Space activate them
        (data.key === 'Enter' || data.key === ' ') && this.onBodyClick(data)
    }

    /**
     * @summary An e-mail address opens the composer (ExtJS ContactDetail: go.showComposer), which
     * falls back to mailto: without the e-mail module; a phone number calls it or shows the phone menu (src/phoneMenu.mjs), an address shows a map.
     * @param {Object} data
     */
    onBodyClick(data) {
        let me      = this,
            contact = me.record,
            path    = data.path || [],
            phone   = path.find(n => n.cls?.includes('go-addressbook-phone')),
            street  = path.find(n => n.cls?.includes('go-addressbook-address')),
            node    = path.find(n => n.cls?.includes('go-addressbook-email')),
            address = node && contact?.emailAddresses?.[Number(node.data?.email)];

        if (phone) {
            const number = contact?.phoneNumbers?.[Number(phone.data?.phone)]?.number;
            number && phoneClick(me, {target: phone.id, entity: 'Contact', id: contact.id, number, name: contact.name});
            return
        }

        if (street) {
            const adr = contact?.addresses?.[Number(street.data?.address)];
            adr && streetAddress(me, adr);
            return
        }

        address?.email && showComposer({
            appName : me.appName,
            windowId: me.windowId,
            to      : address.email,
            name    : contact.name,
            // the composer fills the template's contact tags
            entity  : 'Contact',
            entityId: contact.id
        })
    }

    /**
     * @summary The contact's cards and the action date.
     * @param {Object|null} contact
     */
    async renderRecord(contact) {
        let me         = this,
            actionCard = me.getReference('actionDateCard'),
            // a later contact wins over this one's address book lookup
            generation = me.renderGeneration = (me.renderGeneration || 0) + 1;

        actionCard.hidden = !contact;

        if (contact) {
            // no change event: setting the loaded value is not an edit
            me.settingActionDate = true;
            me.getReference('actionDate').set({value: contact.actionAt || null, readOnly: (contact.permissionLevel || 0) < LEVEL_WRITE});
            me.settingActionDate = false
        }

        me.getReference('notesCard').hidden = !contact?.notes;
        me.getReference('notes').setHtml(textToHtml(contact?.notes));

        if (!contact) {
            me.getReference('contactCard').setHtml('');
            me.getReference('companyCard').setHtml('');
            return
        }

        // at once: the links of the previous contact must not stay clickable while the address book name loads
        const cached = me.addressBookNames.get(String(contact.addressBookId));
        me.renderContact(contact, cached || '');

        if (cached === undefined && contact.addressBookId) {
            const addressBookName = await me.getAddressBookName(contact.addressBookId);
            !me.isDestroyed && generation === me.renderGeneration && addressBookName && me.renderContact(contact, addressBookName)
        }
    }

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
     * @summary The contact card (header, e-mail, phones, addresses, dates and the other values) and Company.
     * @param {Object} c contact
     * @param {String} addressBookName
     */
    renderContact(c, addressBookName) {
        const e     = escapeHtml,
              color = c.color ? ` style="color:#${e(String(c.color).replace(/[^0-9a-f]/gi, ''))}"` : '',
              // classic: the list's icon on its first row only
              list  = (icon, rows) => iconListHtml(rows.map((row, i) => ({icon: i === 0 ? icon : '', ...row}))),
              link  = (cls, data, text, id = '') => ({html: `<a${id ? ` id="${id}"` : ''} class="${cls}" ${data} role="button" tabindex="0">${e(text)}</a>`});

        const avatar = contactAvatarHtml(c, ['go-addressbook-avatar']),
              urls   = (c.urls || []).map(u => `<a class="go-addressbook-url" href="${e(transformUrl(u.url, u.type))}" target="_blank" rel="noopener" title="${e(typeName('urlTypes', u.type))}: ${e(u.url)}"><i class="go-icon">${u.type === 'homepage' ? 'home' : 'link'}</i></a>`).join('');

        // no href: a mailto: link would leave the composer out (onBodyClick())
        const emails = (c.emailAddresses || []).map((m, i) => ({value: link('go-addressbook-email', `data-email="${i}"`, m.email), label: typeName('emailTypes', m.type)})),
              // no href either: phoneClick() / streetAddress() open them in a new window target (onBodyClick())
              phones = (c.phoneNumbers || []).map((p, i) => ({value: link('go-addressbook-phone', `data-phone="${i}"`, p.number, `${this.id}__phone-${i}`), label: typeName('phoneTypes', p.type)})),
              addresses = (c.addresses || []).map((a, i) => {
                  const text = a.formatted || [a.address, [a.zipCode, a.city].filter(Boolean).join(' '), a.state, a.country].filter(Boolean).join('\n');
                  return {value: link('go-addressbook-address', `data-address="${i}"`, text), label: typeName('addressTypes', a.type)}
              }),
              dates  = (c.dates || []).map(d => ({value: formatYmd(d.date), label: typeName('dateTypes', d.type)})),
              other  = [];

        addressBookName && other.push({value: addressBookName, label: t('Address book')});
        GENDERS[c.gender] && !c.isOrganization && other.push({value: t(GENDERS[c.gender]), label: t('Gender')});

        this.getReference('contactCard').setHtml(nameHeaderHtml({
            avatar  : c.photoBlobId ? `<a href="${e(blobUrl(c.photoBlobId, {inline: true}))}" target="_blank" rel="noopener">${avatar}</a>` : avatar,
            title   : {html: `<span${color}>${e([c.prefixes, c.name, c.suffixes].filter(Boolean).join(' '))}</span>`},
            subtitle: [c.jobTitle, c.department].filter(Boolean).join(' - ') || null,
            aside   : urls
        }) + list('email', emails) + list('phone', phones) + list('location_on', addresses) + list('cake', dates) + list('import_contacts', other));

        // keyed: the layout of the detail may hide them (GO.ViewLayout)
        this.getReference('companyCard').setCells([
            c.IBAN && ['s6 pad', 'IBAN', c.IBAN, {field: 'IBAN'}],
            c.BIC && ['s6 pad', 'BIC', c.BIC, {field: 'BIC'}],
            c.vatNo && ['s6 pad', t('VAT number'), c.vatNo, {field: 'vatNo'}],
            (c.IBAN || c.vatNo || c.registrationNumber || c.debtorNumber || c.buyerReference || c.vatReverseCharge) && ['s6 pad', t('Reverse charge VAT'), c.vatReverseCharge ? t('Yes') : t('No'), {field: 'vatReverseCharge'}],
            c.registrationNumber && ['s6 pad', t('Registration number'), c.registrationNumber, {field: 'registrationNumber'}],
            c.debtorNumber && ['s6 pad', t('Customer number'), c.debtorNumber, {field: 'debtorNumber'}],
            c.buyerReference && ['s6 pad', t('Buyer reference'), c.buyerReference, {field: 'buyerReference'}]
        ])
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
