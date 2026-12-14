import Hidden         from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Hidden.mjs';
import TextArea       from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField      from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import Button         from '../../../../../../../views/neo/src/button/Button.mjs';
import FormGroup     from '../../../../../../../views/neo/src/form/FormGroup.mjs';
import FormContainer from '../../../../../../../views/neo/src/form/FormContainer.mjs';
import DateField      from '../../../../../../../views/neo/src/form/DateField.mjs';
import LocalCombo     from '../../../../../../../views/neo/src/form/LocalCombo.mjs';
import SelectCountry  from '../../../../../../../views/neo/src/form/SelectCountry.mjs';
import client         from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {t, typeOptions} from '../util.mjs';

/**
 * Field configs shared by the contact dialog and the profile card in My account
 * (ExtJS EmailAddressesField, PhoneNumbersField, AddressesField, DatesField, UrlsField).
 * `prefix` puts them below a property, e.g. 'profile.' for User.profile.
 */

/**
 * Combo over fixed options
 * @param {String} name
 * @param {String} labelText
 * @param {Array[]} options [[id, name]]
 * @param {Object} [config]
 * @returns {Object}
 */
export function select(name, labelText, options, config = {}) {
    return {
        module       : LocalCombo,
        name,
        labelText,
        labelPosition: 'inline',
        width        : null,
        displayField : 'name',
        valueField   : 'id',
        editable     : false,
        store        : {keyProperty: 'id', data: options.map(([id, name]) => ({id, name}))},
        ...config
    }
}

/**
 * @param {String} name
 * @param {String} labelText
 * @param {Object} [config]
 * @returns {Object}
 */
export const text = (name, labelText, config = {}) => ({module: TextField, name, labelText, labelPosition: 'inline', ...config});

/** Name parts that make the full name, in order */
export const NAME_PARTS = ['firstName', 'middleName', 'lastName'];

/**
 * @summary The name parts of ExtJS NameField's menu (first, middle, last, initials; prefix, suffix, salutation)
 * as two rows; the caller joins NAME_PARTS into the name (fullName()).
 * @param {String} [prefix=''] e.g. 'profile.'
 * @param {Object} [config] e.g. {reference: 'nameParts'}
 * @returns {Object} container config
 */
export function nameParts(prefix = '', config = {}) {
    const row = items => ({ntype: 'container', layout: {ntype: 'hbox', align: 'start'}, style: {gap: '8px'}, items});

    return {
        ntype : 'container',
        flex  : 'none',
        layout: {ntype: 'vbox', align: 'stretch'},
        style : {gap: '8px'},
        items : [row([
            text(prefix + 'firstName', t('First'), {flex: 1}),
            text(prefix + 'middleName', t('Middle'), {width: 120, flex: 'none'}),
            text(prefix + 'lastName', t('Last'), {flex: 1}),
            text(prefix + 'initials', t('Initials'), {width: 90, flex: 'none'})
        ]), row([
            text(prefix + 'prefixes', t('Prefix'), {flex: 1}),
            text(prefix + 'suffixes', t('Suffix'), {flex: 1}),
            text(prefix + 'salutation', t('Salutation'), {flex: 2})
        ])],
        ...config
    }
}

/**
 * @summary "First Middle Last" from the fields of nameParts()
 * @param {Neo.container.Base} container the nameParts() container
 * @param {String} [prefix='']
 * @returns {String}
 */
export function fullName(container, prefix = '') {
    return NAME_PARTS.map(name => container.down({name: prefix + name})?.value).filter(Boolean).join(' ')
}

/**
 * One column of a fieldRow(): the items stacked
 * @param {Object[]} items
 * @returns {Object}
 */
export const column = items => ({ntype: 'container', layout: {ntype: 'vbox', align: 'stretch'}, style: {gap: '8px'}, items});

/**
 * FormGroup of typed values (FormGroup in ExtJS): type combo, the value field(s), remove
 * button; an "add" link below
 * @param {String} name e.g. 'emailAddresses'
 * @param {String} langKey e.g. 'emailTypes'
 * @param {String} defaultType
 * @param {Function} valueFields () => field configs
 * @param {String} addText
 * @returns {Object[]} the FormGroup and its add button
 */
export function typedList(name, langKey, defaultType, valueFields, addText) {
    const reference = name.replace(/\./g, '-') + 'Field';

    return [{
        module    : FormGroup,
        name,
        reference,
        flex      : 'none',
        style     : {gap: '8px'},
        buildField: () => ({
            module: FormContainer,
            cls   : ['go-ab-row'],
            style : {gap: '8px'},
            items : [
                {module: Hidden, name: 'id'},
                select('type', t('Type'), typeOptions(langKey), {width: 140, flex: 'none', clearable: false}),
                ...valueFields(),
                FormGroup.removeButton({flex: 'none'})
            ]
        })
    }, {
        // classic FormGroup add button: text only, a link
        module : Button,
        cls    : ['go-link-button'],
        text   : addText,
        flex   : 'none',
        style  : {alignSelf: 'start'},
        // the FormGroup is the button's sibling
        handler: data => data.component.parent.getReference(reference).addValue({type: defaultType})
    }]
}

export const emailList = (prefix = '') => typedList(prefix + 'emailAddresses', 'emailTypes', 'work',
    () => [text('email', t('E-mail'), {flex: 1, required: true, inputType: 'email'})],
    t('Add e-mail address'));

export const phoneList = (prefix = '') => typedList(prefix + 'phoneNumbers', 'phoneTypes', 'work',
    () => [text('number', t('Number'), {flex: 1, required: true})],
    t('Add phone number'));

export const dateList = (prefix = '') => typedList(prefix + 'dates', 'dateTypes', 'birthday',
    () => [{module: DateField, name: 'date', labelText: t('Date'), labelPosition: 'inline', required: true, flex: 1}],
    t('Add date'));

export const urlList = (prefix = '') => typedList(prefix + 'urls', 'urlTypes', 'homepage',
    () => [text('url', 'URL', {flex: 1, required: true})],
    t('Add online url'));

/**
 * Addresses: street, ZIP, city, state, country (the server fills the country name from
 * countryCode); latitude/longitude kept
 * @param {String} [prefix]
 * @returns {Object[]}
 */
export const addressList = (prefix = '') => typedList(prefix + 'addresses', 'addressTypes', 'work', () => [{
    ntype : 'container',
    flex  : 1,
    layout: {ntype: 'vbox', align: 'stretch'},
    style : {gap: '8px'},
    items : [
        {module: TextArea, name: 'address', labelText: t('Address'), labelPosition: 'inline', height: 72},
        {
            ntype : 'container',
            layout: {ntype: 'hbox', align: 'start'},
            style : {gap: '8px'},
            items : [
                text('zipCode', t('ZIP code'), {width: 120, flex: 'none'}),
                text('city', t('City'), {flex: 1})
            ]
        }, {
            ntype : 'container',
            layout: {ntype: 'hbox', align: 'start'},
            style : {gap: '8px'},
            items : [
                text('state', t('State'), {flex: 1}),
                {module: SelectCountry, name: 'countryCode', labelText: t('Country'), flex: 1}
            ]
        },
        {module: Hidden, name: 'latitude'},
        {module: Hidden, name: 'longitude'}
    ]
}], t('Add street address'));

/**
 * @summary The address book name of each contact, for Chips recordDetails.
 * Organizations of the same name in different (personal) address books can then be told apart.
 * @param {Object[]} records contacts with addressBookId
 * @returns {Promise<String[]>}
 */
export async function addressBookNames(records) {
    const ids   = [...new Set(records.map(r => String(r.addressBookId)))],
          books = ids.length ? await client.get('AddressBook', ids, ['id', 'name']) : [],
          names = new Map(books.map(b => [String(b.id), b.name]));

    return records.map(r => names.get(String(r.addressBookId)) || '')
}
