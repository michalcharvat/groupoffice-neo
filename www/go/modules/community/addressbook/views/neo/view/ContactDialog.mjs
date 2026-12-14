import OrganizationChips from '../form/OrganizationChips.mjs';
import TextArea       from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/TextArea.mjs';
import {LEVEL_READ, LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';
import BoolCheckBox   from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import DateField      from '../../../../../../../views/neo/src/form/DateField.mjs';
import LanguageCombo  from '../../../../../../../views/neo/src/form/LanguageCombo.mjs';
import AddressBookCombo from '../form/AddressBookCombo.mjs';
import {fieldset}     from '../../../../../../../views/neo/src/form/fieldset.mjs';
import {fieldRow}     from '../../../../../../../views/neo/src/form/fieldRow.mjs';
import client         from '../../../../../../../views/neo/src/jmap/Client.mjs';
import Dialog     from '../../../../../../../views/neo/src/form/Dialog.mjs';
import {settings, t}  from '../util.mjs';
import ConfirmDialog  from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import {notifyError}  from '../../../../../../../views/neo/src/Notify.mjs';
import ColorField     from '../../../../../../../views/neo/src/form/ColorField.mjs';
import ImageField     from '../../../../../../../views/neo/src/form/ImageField.mjs';
import {icdOptions}   from './icd.mjs';
import {NAME_PARTS, addressList, column, dateList, emailList, fullName, nameParts, phoneList, select, text, urlList} from './fields.mjs';

/**
 * @summary Create or edit a contact or organization (ExtJS ContactDialog): name (with its parts
 * for persons), photo, colour, job, organizations, address book, e-mail addresses, phone
 * numbers, addresses, dates, URLs; "Business" (organizations) and "Notes" tabs, custom
 * fields.
 *
 * New contacts pass values: {addressBookId, isOrganization}.
 */
class ContactDialog extends Dialog {
    static config = {
        className : 'GO.addressbook.view.ContactDialog',
        cls       : ['go-addressbook-contact-dialog'],
        entityName: 'Contact',
        hasLinks  : true,
        title     : t('Contact'),
        wrapperStyle: {
            height   : '85vh',
            maxHeight: '90vh',
            width    : '800px'
        }
    }

    /**
     * The contact is an organization (no field: from values or the loaded entity)
     * @member {Boolean} isOrganization=false
     */
    isOrganization = false

    /**
     * formReady has set isOrganization
     * @member {Boolean} typeKnown=false
     */
    typeKnown = false

    /**
     * @summary Wires the address book, ICD and organization handling; disables saving of a read-only contact.
     */
    onConstructed() {
        const result = super.onConstructed(),
              me     = this;

        me.addCard({
            header   : {text: t('Business')},
            reference: 'businessCard',
            cls      : ['go-form-card', 'go-scroll', 'go-fieldsets-divided'],
            items    : [
                fieldset(t('Information'), [
                    // ExtJS ICDCombo: the schemes of the first address's country
                    select('icd', t('ICD'), [], {reference: 'icdField', editable: true}),
                    text('registrationNumber', t('Registration number')),
                    text('debtorNumber', t('Customer number')),
                    text('buyerReference', t('Buyer reference'), {maxLength: 100}),
                    {ntype: 'component', cls: ['go-field-hint'], flex: 'none', text: t('The reference the customer wants on its invoices, like the Leitweg-ID of a German public authority')}
                ]),
                fieldset(t('Bank details'), [
                    text('nameBank', t('Name bank')),
                    text('IBAN', 'IBAN'),
                    text('BIC', 'BIC'),
                    {module: BoolCheckBox, name: 'vatReverseCharge', valueLabel: t('Reverse charge VAT')},
                    text('vatNo', t('VAT number'))
                ])
            ]
        });

        me.addCard({
            header: {text: t('Notes')},
            items : [{module: TextArea, name: 'notes', labelText: t('Notes'), labelPosition: 'inline', flex: 1}]
        });

        me.form.on('fieldChange', me.onFieldChange, me);

        // the dialog opens with the focus in the name: a click into it shows the parts then
        me.getReference('nameField').addDomListeners({click: () => me.showNameParts(true)});

        // the ICD options before the values are set, so the loaded scheme shows its name
        me.form.on('beforeload', ({data}) => me.updateIcdOptions(data.addresses, data.icd));
        me.updateIcdOptions();

        // another address book: the groups belong to the old one (ExtJS onBeforeSubmit)
        me.form.on('beforesave', ({data, isNew}) => {
            !isNew && 'addressBookId' in data && (data.groups = [])
        });

        me.on('formReady', () => {
            const data = me.form.entityData || {};

            me.isOrganization = !!data.isOrganization;
            me.typeKnown      = true;
            me.setOrganization(me.isOrganization);

            me.setSaveDisabled(!!me.form.currentId && (data.permissionLevel ?? LEVEL_WRITE) < LEVEL_WRITE)
        });

        return result
    }

    /**
     * @summary The fields of the contact form.
     * @returns {Object[]}
     */
    createFormItems() {
        const genders = [[null, t('Unknown')], ['M', t('Male')], ['F', t('Female')], ['N', t('Non-binary')], ['P', t("Won't say")]];

        return [{
            ntype : 'container',
            // go-scroll: modules add their fieldsets here (sf/invoices "Invoicing")
            cls   : ['go-scroll', 'go-ab-dialog-scroll', 'go-fieldsets-divided'],
            flex  : 1,
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [fieldset('', [{
                ntype : 'container',
                flex  : 'none',
                layout: {ntype: 'hbox', align: 'start'},
                style : {gap: '16px'},
                items : [{
                    ntype : 'container',
                    flex  : 1,
                    layout: {ntype: 'vbox', align: 'stretch'},
                    style : {gap: '8px'},
                    items : [{
                        ntype : 'container',
                        flex  : 'none',
                        layout: {ntype: 'hbox', align: 'start'},
                        style : {gap: '8px'},
                        items : [{
                            // ExtJS NameField: the name parts show while the name or a part has the focus
                            ntype    : 'container',
                            flex     : 1,
                            layout   : {ntype: 'vbox', align: 'stretch'},
                            style    : {gap: '8px'},
                            listeners: {focusLeave: () => this.showNameParts(false)},
                            items    : [
                                text('name', t('Name'), {
                                    reference: 'nameField',
                                    required : true,
                                    flex     : 'none',
                                    listeners: {focusEnter: () => this.onNameFocus()}
                                }),
                                // NameField's menu in ExtJS: the parts give the name
                                nameParts('', {reference: 'nameParts', hidden: true})
                            ]
                        }, {module: ColorField, name: 'color', labelText: t('Color'), width: 120, flex: 'none'}]
                    }, {
                        ntype : 'container',
                        flex  : 'none',
                        layout: {ntype: 'hbox', align: 'start'},
                        style : {gap: '8px'},
                        items : [
                            text('jobTitle', t('Job title'), {reference: 'jobTitleField', flex: 1}),
                            select('gender', t('Gender'), genders, {reference: 'genderField', width: 160, flex: 'none'})
                        ]
                    }, text('department', t('Department'), {reference: 'departmentField', flex: 'none'})]
                }, {
                    module   : ImageField,
                    name     : 'photoBlobId',
                    reference: 'photoField',
                    flex     : 'none'
                }]
            }, {
                module          : OrganizationChips,
                reference       : 'organizationsField',
                flex            : 'none',
                // Enter: an existing organization or a new one (ExtJS Chips allowNew)
                textInputToValue: text => this.findOrCreateOrganization(text)
            }, {
                module   : AddressBookCombo,
                reference: 'addressBookField',
                required : true,
                flex     : 'none',
                listeners: {valueNotFound: ({component, value}) => this.onAddressBookNotFound(component, value)}
            }]),
            // ExtJS column layout: two columns, one below the other when narrow
            fieldset(t('Communication'), [fieldRow([
                column([...emailList(), {module: LanguageCombo}]),
                column(phoneList())
            ])]),
            fieldset('', addressList()),
            fieldset(t('Other'), [fieldRow([
                column([
                    {module: DateField, name: 'actionAt', labelText: t('Action date'), labelPosition: 'inline', width: 200, flex: 'none'},
                    ...dateList()
                ]),
                column(urlList())
            ])])]
        }]
    }

    /**
     * @summary The default address book was deleted or is no longer readable (ExtJS valuenotfound): says so, clears the
     * field and makes the next picked book the default.
     * @param {GO.addressbook.form.AddressBookCombo} combo
     * @param {String|Number} id
     */
    async onAddressBookNotFound(combo, id) {
        const abSettings = await settings.load().catch(() => ({}));

        // the user may have picked a book while the settings loaded
        if (this.isDestroyed || combo.isDestroyed || String(id) !== String(abSettings.defaultAddressBookId) ||
            String(combo.getSubmitValue()) !== String(id)) {
            return
        }

        combo.value = null;
        ConfirmDialog.alert({appName: this.appName, windowId: this.windowId, title: t('Error'),
            message: t("Your default address book wasn't found. Please select an address book and it will be set as default.")});

        // typing fires userChange too: wait for a picked book
        const listenerId = combo.on('userChange', async ({value}) => {
            const defaultAddressBookId = value?.id;

            if (!defaultAddressBookId) {
                return
            }

            combo.un('userChange', listenerId);

            try {
                await client.set('User', {update: {[client.user.id]: {addressBookSettings: {defaultAddressBookId}}}});
                settings.value && (settings.value.defaultAddressBookId = defaultAddressBookId)
            } catch (e) {
                this.isDestroyed || notifyError(this, e)
            }
        })
    }

    /**
     * @summary The dialog opens with the focus on its first field, the name: that focus shows no name parts
     * (classic: they show once the user goes into the name).
     * @protected
     */
    focusOnArrival() {
        let me = this;

        // only the first arrival: a popout's return asks again while the name may have the focus already
        me.arrivalFocus = !me.arrived && me.getFirstField() === me.getReference('nameField');
        me.arrived      = true;
        super.focusOnArrival()
    }

    /**
     * @summary The name got the focus: the name parts show, except for the dialog's own focus on opening.
     * @protected
     */
    onNameFocus() {
        if (this.arrivalFocus) {
            this.arrivalFocus = false;
            return
        }

        this.showNameParts(true)
    }

    /**
     * ExtJS NameField menu: the name parts of a person show while the name area has focus
     * @param {Boolean} show
     */
    showNameParts(show) {
        // before formReady it is not known yet whether this is a person
        this.getReference('nameParts').hidden = !show || !this.typeKnown || this.isOrganization
    }

    /**
     * @summary Organizations chips: the typed name is an existing organization of a readable address book or becomes
     * a new one in the contact's address book (ExtJS Chips allowNew)
     * @param {String} name
     * @returns {Promise<String|null>} organization id
     */
    async findOrCreateOrganization(name) {
        name = String(name || '').trim();

        if (!name) {
            return null
        }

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

        const addressBookId = this.getReference('addressBookField').getSubmitValue(),
              response      = await client.set('Contact', {create: {org: {name, isOrganization: true, addressBookId}}});

        return response.created?.org?.id || null
    }

    /**
     * Name parts → name; the title follows the name
     * @param {Object} data {component, value}
     */
    onFieldChange({component}) {
        let me = this;

        if (me.settingName) {
            return
        }

        if (!me.isOrganization && NAME_PARTS.includes(component?.name)) {
            const name = me.buildFullName();

            if (name) {
                me.settingName = true;
                me.getReference('nameField').value = name;
                me.settingName = false
            }
        }

        if (['addresses', 'countryCode'].includes(component?.name)) {
            const icd = me.getReference('icdField');
            me.updateIcdOptions(me.getReference('addressesField').getSubmitValue(), icd.getSubmitValue())
        }

        component?.name === 'name' || NAME_PARTS.includes(component?.name) ? me.updateTitle() : null
    }

    /**
     * ICD combo: the schemes of the first address with a country (ExtJS loadCountry() on
     * focus, with a "Please add an address with a country" alert when there is none)
     * @param {Object[]} [addresses]
     * @param {String|null} [value] the current ICD, kept as an option
     */
    updateIcdOptions(addresses, value = null) {
        const field       = this.getReference('icdField'),
              countryCode = (addresses || []).find(a => a?.countryCode)?.countryCode || null,
              options     = icdOptions(countryCode, value);

        field.store.data      = options;
        field.placeholderText = countryCode ? '' : t('Please add an address with a country');

        // the store's records changed: select the value's new record
        if (value && options.some(o => o.id === value)) {
            field.value = value
        }
    }

    /**
     * @summary The name the parts give.
     * @returns {String} "First Middle Last"
     */
    buildFullName() {
        return fullName(this.getReference('nameParts'))
    }

    updateTitle() {
        let me   = this,
            name = me.getReference('nameField')?.value;

        me.title = (me.isOrganization ? t('Organization') : t('Contact')) + (name ? ': ' + name : '')
    }

    /**
     * ExtJS setOrganization(): persons have name parts, gender, department and
     * organizations; organizations a "Business" tab and a line of business
     * @param {Boolean} isOrganization
     */
    setOrganization(isOrganization) {
        let me = this;

        me.showNameParts(false);

        ['genderField', 'departmentField', 'organizationsField'].forEach(ref => {
            const cmp = me.getReference(ref);
            cmp && (cmp.hidden = isOrganization)
        });

        me.getReference('jobTitleField').labelText = isOrganization ? t('LOB') : t('Job title');
        me.getReference('photoField').placeholderIcon = isOrganization ? 'business' : 'person';

        const cards = me.cards,
              index = cards.getCardContainer().items.indexOf(me.getReference('businessCard'));

        if (index > -1) {
            cards.getTabBar().items[index].hidden = !isOrganization
        }

        me.updateTitle()
    }
}

export default Neo.setupClass(ContactDialog);
