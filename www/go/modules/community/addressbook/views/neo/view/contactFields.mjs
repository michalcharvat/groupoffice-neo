import {blobUrl, escapeHtml, formatDate, userFormat} from '../../../../../../../views/neo/src/Format.mjs';
import {parseYmd}  from '../../../../../../../views/neo/src/DateUtil.mjs';
import {iconListHtml, nameHeaderHtml} from '../../../../../../../views/neo/src/detail/cells.mjs';
import {showComposer} from '../../../../../../../views/neo/src/Mail.mjs';
import {phoneClick} from '../../../../../../../views/neo/src/phoneMenu.mjs';
import {streetAddress} from '../../../../../../../views/neo/src/util.mjs';
import {contactAvatarHtml, t, transformUrl, typeName} from '../util.mjs';

const GENDERS = {M: 'Male', F: 'Female', N: 'Non-binary', P: "Won't say"};

const e = escapeHtml;

/**
 * @summary An icon list (classic: the list's icon on its first row only).
 * @param {String} icon
 * @param {Object[]} rows {value, label}
 * @returns {{html: String}} '' without rows
 */
const list = (icon, rows) => ({html: iconListHtml(rows.map((row, i) => ({icon: i === 0 ? icon : '', ...row})))});

/**
 * @summary A value that runs its field's action on click and Enter (GO.detail.Panel onFieldAction()); no href: a mailto:
 * link would leave the composer out, phoneClick() / streetAddress() open their own target.
 * @param {String} field the field key
 * @param {String} cls
 * @param {Number} index the row, `data-index`
 * @param {String} text
 * @param {String} [id] DOM id (the phone menu aligns to it)
 * @returns {{html: String}}
 */
const link = (field, cls, index, text, id = '') => ({html: `<a${id ? ` id="${e(id)}"` : ''} class="${cls} go-field-action" data-field="${field}" data-index="${index}" role="button" tabindex="0">${e(text)}</a>`});

/**
 * @param {String|null} ymd
 * @returns {String} the date in the user's format
 */
const formatYmd = ymd => {
    const date = parseYmd(ymd);
    return date ? formatDate(date, userFormat.dateFormat) : ''
};

/**
 * @summary The fields of the contact detail (ModuleRegistry `detailFields` Contact), placed by ContactDetail's field
 * cards and the layout. The keys of the company values are the v1 keys, so stored `hiddenFields` keep hiding them.
 * @module GO.community.addressbook.view.contactFields
 */
export default [{
    key  : 'name',
    label: () => t('Name'),
    cell : false,
    value: c => {
        const color  = c.color ? ` style="color:#${e(String(c.color).replace(/[^0-9a-f]/gi, ''))}"` : '',
              avatar = contactAvatarHtml(c, ['go-addressbook-avatar']),
              urls   = (c.urls || []).map(u => `<a class="go-addressbook-url" href="${e(transformUrl(u.url, u.type))}" target="_blank" rel="noopener" title="${e(typeName('urlTypes', u.type))}: ${e(u.url)}"><i class="go-icon">${u.type === 'homepage' ? 'home' : 'link'}</i></a>`).join('');

        return {html: nameHeaderHtml({
            avatar  : c.photoBlobId ? `<a href="${e(blobUrl(c.photoBlobId, {inline: true}))}" target="_blank" rel="noopener">${avatar}</a>` : avatar,
            title   : {html: `<span${color}>${e([c.prefixes, c.name, c.suffixes].filter(Boolean).join(' '))}</span>`},
            subtitle: [c.jobTitle, c.department].filter(Boolean).join(' - ') || null,
            aside   : urls
        })}
    }
}, {
    key   : 'emailAddresses',
    label : () => t('E-mail addresses'),
    cell  : false,
    value : c => list('email', (c.emailAddresses || []).map((m, i) =>
        ({value: link('emailAddresses', 'go-addressbook-email', i, m.email), label: typeName('emailTypes', m.type)}))),
    // ExtJS ContactDetail: go.showComposer, which falls back to mailto: without the e-mail module
    action: (c, node, panel) => {
        const address = c.emailAddresses?.[Number(node.data?.index)];

        address?.email && showComposer({
            appName : panel.appName,
            windowId: panel.windowId,
            to      : address.email,
            name    : c.name,
            // the composer fills the template's contact tags
            entity  : 'Contact',
            entityId: c.id
        })
    }
}, {
    key   : 'phoneNumbers',
    label : () => t('Phone numbers'),
    cell  : false,
    value : (c, panel) => list('phone', (c.phoneNumbers || []).map((p, i) =>
        ({value: link('phoneNumbers', 'go-addressbook-phone', i, p.number, `${panel.id}__phone-${i}`), label: typeName('phoneTypes', p.type)}))),
    // calls it or shows the phone menu (src/phoneMenu.mjs)
    action: (c, node, panel) => {
        const number = c.phoneNumbers?.[Number(node.data?.index)]?.number;

        number && phoneClick(panel, {target: node.id, entity: 'Contact', id: c.id, number, name: c.name})
    }
}, {
    key   : 'addresses',
    label : () => t('Addresses'),
    cell  : false,
    value : c => list('location_on', (c.addresses || []).map((a, i) => {
        const text = a.formatted || [a.address, [a.zipCode, a.city].filter(Boolean).join(' '), a.state, a.country].filter(Boolean).join('\n');
        return {value: link('addresses', 'go-addressbook-address', i, text), label: typeName('addressTypes', a.type)}
    })),
    // shows a map
    action: (c, node, panel) => {
        const address = c.addresses?.[Number(node.data?.index)];

        address && streetAddress(panel, address)
    }
}, {
    key  : 'dates',
    label: () => t('Dates'),
    cell : false,
    value: c => list('cake', (c.dates || []).map(d => ({value: formatYmd(d.date), label: typeName('dateTypes', d.type)})))
}, {
    // with the gender, as one list (classic: the icon on the address book row only)
    key  : 'addressBook',
    label: () => t('Address book'),
    cell : false,
    // the panel caches the names (ContactDetail getAddressBookName())
    value: async (c, panel) => {
        const name = await panel.getAddressBookName?.(c.addressBookId);

        return list('import_contacts', [
            name && {value: name, label: t('Address book')},
            GENDERS[c.gender] && !c.isOrganization && {value: t(GENDERS[c.gender]), label: t('Gender')}
        ].filter(Boolean))
    }
}, {
    key  : 'IBAN',
    label: 'IBAN',
    value: c => c.IBAN
}, {
    key  : 'BIC',
    label: 'BIC',
    value: c => c.BIC
}, {
    key  : 'vatNo',
    label: () => t('VAT number'),
    value: c => c.vatNo
}, {
    key  : 'vatReverseCharge',
    label: () => t('Reverse charge VAT'),
    show : c => !!(c.IBAN || c.vatNo || c.registrationNumber || c.debtorNumber || c.buyerReference || c.vatReverseCharge),
    value: c => c.vatReverseCharge ? t('Yes') : t('No')
}, {
    key  : 'registrationNumber',
    label: () => t('Registration number'),
    value: c => c.registrationNumber
}, {
    key  : 'debtorNumber',
    label: () => t('Customer number'),
    value: c => c.debtorNumber
}, {
    key  : 'buyerReference',
    label: () => t('Buyer reference'),
    value: c => c.buyerReference
}];
