import GridPanel    from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import JmapStore    from '../../../../../../../views/neo/src/data/JmapStore.mjs';
import client       from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {parseYmd}   from '../../../../../../../views/neo/src/DateUtil.mjs';
import {escapeHtml, formatDate, formatUserDateTime, smartDateTime, userFormat} from '../../../../../../../views/neo/src/Format.mjs';
import ContactModel from '../model/Contact.mjs';
import {contactAvatarHtml, indexChar, renderName, settings, t, typeName} from '../util.mjs';

// GOUI loads 20 per scroll step; 40 fills a tall screen in one request
const PAGE_SIZE = 40;

const GENDERS = {M: 'Male', F: 'Female', N: 'Non-binary', P: "Won't say"};

/** The contact properties the grid, the detail and the contact menu read */
export const CONTACT_PROPERTIES = ['id', 'name', 'firstName', 'middleName', 'lastName', 'prefixes', 'suffixes', 'isOrganization',
    'addressBookId', 'jobTitle', 'department', 'gender', 'color', 'photoBlobId', 'starred', 'groups', 'organizationIds',
    'emailAddresses', 'phoneNumbers', 'addresses', 'dates', 'urls', 'notes', 'IBAN', 'BIC', 'nameBank', 'vatNo',
    'vatReverseCharge', 'registrationNumber', 'debtorNumber', 'buyerReference', 'age', 'birthday', 'actionAt', 'lastContactAt',
    'createdAt', 'modifiedAt', 'createdBy', 'modifiedBy', 'permissionLevel', 'filesFolderId', 'goUserId'];

/** Names of principals (created/modified by), organizations and address books by id */
const principalNames    = new Map(),
      organizationNames = new Map();

/** Address book names by id; Main adds the books of its tree */
export const addressBookNames = new Map();

const esc = escapeHtml;

const dateRenderer = ({value}) => value ? `<span title="${esc(formatUserDateTime(value))}">${esc(smartDateTime(value, false))}</span>` : '';

const ymdRenderer = ({value}) => {
    const date = parseYmd(value);
    return date ? esc(formatDate(date, userFormat.dateFormat)) : ''
};

/** "a, b" of a property of the contact's addresses (ExtJS ContactGrid convert functions) */
const addressPart = part => ({record}) => esc([...new Set((record.addresses || []).map(a => a[part]).filter(Boolean))].join(', '));

/**
 * @summary A contact as a row of the phone list: the avatar, the name as the user sorts names, the organizations or
 * else the first e-mail address (GO.grid.GridPanel `phoneList.tile`).
 * @param {Object} contact
 * @returns {Object} GO.list.ListTile slots
 */
export function contactTile(contact) {
    const organizations = (contact.organizationIds || []).map(id => organizationNames.get(String(id))).filter(Boolean).join(', ');

    return {
        leading : {name: contact.name, blobId: contact.photoBlobId, color: contact.color, icon: contact.isOrganization ? 'business' : null, square: !!contact.isOrganization},
        title   : renderName(contact),
        subtitle: organizations || contact.emailAddresses?.[0]?.email || ''
    }
}

/**
 * @summary The index letter of a contact (the index column, the phone list's sections): the first letter of the name,
 * or of the last name when the user sorts names by last name (not for an organization); null when the store is not
 * sorted by a name, so no letters show.
 * @param {Object} contact
 * @param {Neo.data.Store} store
 * @returns {String|null}
 */
export function contactSection(contact, store) {
    const property = store?.sorters?.[0]?.property;

    if (property && !['name', 'firstName', 'lastName'].includes(property)) {
        return null
    }

    return indexChar(contact.isOrganization || settings.sortBy !== 'lastName' ? contact.name : contact.lastName)
}

/**
 * @summary ExtJS ContactGrid columns. Visible: the index letter, the avatar (when `name` is enabled) and `enabledColumns` (keys as ExtJS:
 * name, organizations, addressbook, lastContactAt, emailAddresses …); the others are in the column menu.
 * @param {String[]} enabledColumns
 * @returns {Object[]}
 */
function createColumns(enabledColumns) {
    const columns = [{
        // letter of the alphabet when it changes (ExtJS index column)
        dataField: 'indexChar',
        text     : '',
        menuText : t('Index character'),
        hidden   : false,
        width    : 48,
        sortable : false,
        renderer : ({record, rowIndex, store}) => {
            const char = contactSection(record, store),
                  prev = rowIndex > 0 ? store.getAt(rowIndex - 1) : null;

            return char && (!prev || contactSection(prev, store) !== char) ? `<span class="go-addressbook-index">${esc(char)}</span>` : ''
        }
    }, {
        dataField: 'photoBlobId',
        text     : '',
        menuText : t('Icon'),
        // ExtJS: shown with the name
        hidden   : !enabledColumns.includes('name'),
        width    : 56,
        sortable : false,
        renderer : ({record}) => contactAvatarHtml(record, ['go-avatar-small'])
    }, {
        dataField: 'id',
        text     : 'ID',
        width    : 80
    }, {
        // the sort follows "sort names by" of the user (go.User.addressBookSettings.sortBy)
        dataField: settings.sortBy === 'lastName' ? 'lastName' : 'name',
        stateKey : 'name',
        text     : t('Name'),
        // ExtJS dp(220): the center is narrow next to the detail
        width    : 220,
        hideable : false,
        renderer : ({record}) => {
            const color = record.color ? ` style="color:#${esc(String(record.color).replace(/[^0-9a-f]/gi, ''))}"` : '';
            return `<span${color}>${esc(renderName(record))}</span>`
        }
    }, {
        dataField: 'gender',
        text     : t('Gender'),
        width    : 120,
        renderer : ({value}) => GENDERS[value] ? esc(t(GENDERS[value])) : ''
    }, {
        dataField: 'organizationIds',
        stateKey : 'organizations',
        text     : t('Organizations'),
        width    : 240,
        sortable : false,
        renderer : ({value}) => esc((value || []).map(id => organizationNames.get(String(id)) ?? '').filter(Boolean).join(', '))
    }, {
        dataField: 'addressBookId',
        stateKey : 'addressbook',
        text     : t('Address Book'),
        width    : 200,
        renderer : ({value}) => esc(addressBookNames.get(String(value)) ?? '')
    }, {
        dataField: 'lastContactAt',
        text     : t('Last contact at'),
        width    : 140,
        cellAlign: 'right',
        renderer : dateRenderer
    }, {
        dataField: 'createdAt',
        text     : t('Created at'),
        width    : 140,
        cellAlign: 'right',
        renderer : dateRenderer
    }, {
        dataField: 'modifiedAt',
        text     : t('Modified at'),
        width    : 140,
        cellAlign: 'right',
        renderer : dateRenderer
    }, {
        dataField: 'createdBy',
        stateKey : 'creator',
        text     : t('Created by'),
        width    : 160,
        renderer : ({value}) => value ? esc(principalNames.get(String(value)) ?? '') : ''
    }, {
        dataField: 'modifiedBy',
        stateKey : 'modifier',
        text     : t('Modified by'),
        width    : 160,
        renderer : ({value}) => value ? esc(principalNames.get(String(value)) ?? '') : ''
    }, ...[
        ['jobTitle', t('Job title')],
        ['department', t('Department')],
        ['registrationNumber', t('Registration number')],
        ['debtorNumber', t('Customer number')],
        ['IBAN', 'IBAN'],
        ['vatNo', t('VAT number')],
        ['firstName', t('First name')],
        ['middleName', t('Middle name')]
    ].map(([dataField, text]) => ({
        dataField, text, width: 160, renderer: ({value}) => esc(value)
    })), {
        // the name column already sorts by last name for "Last, First" users
        dataField: settings.sortBy === 'lastName' ? 'lastNameColumn' : 'lastName',
        stateKey : 'lastName',
        text     : t('Last name'),
        width    : 160,
        sortable : settings.sortBy !== 'lastName',
        renderer : ({record}) => esc(record.lastName)
    }, {
        dataField: 'phoneNumbers',
        text     : t('Phone numbers'),
        width    : 240,
        sortable : false,
        renderer : ({value}) => esc((value || []).map(p => p.number).join(', '))
    }, {
        dataField: 'emailAddresses',
        text     : t('E-mail addresses'),
        width    : 240,
        sortable : false,
        renderer : ({value}) => esc((value || []).map(m => m.email).join(', '))
    }, ...[
        ['address', t('Address')],
        ['zipCode', t('ZIP code')],
        ['city', t('City')],
        ['state', t('State')],
        ['country', t('Country')]
    ].map(([dataField, text]) => ({
        dataField, text, width: 200, renderer: addressPart(dataField)
    })), {
        dataField: 'birthday',
        text     : typeName('dateTypes', 'birthday') || t('Birthday'),
        width    : 120,
        renderer : ({record}) => ymdRenderer({value: (record.dates || []).find(d => d.type === 'birthday')?.date})
    }, {
        dataField: 'age',
        text     : t('Age'),
        width    : 80
    }, {
        dataField: 'actionAt',
        text     : t('Action date'),
        width    : 120,
        renderer : ymdRenderer
    }];

    return columns.map(column => column.hideable === false || 'hidden' in column ? column
        : {...column, hidden: !enabledColumns.includes(column.stateKey || column.dataField)})
}

/**
 * @summary The contacts grid (ExtJS go.modules.community.addressbook.ContactGrid): the index letter, the avatar, the
 * name as the user sorts names, organizations, address book, dates, a column per custom field; more contacts load on
 * scroll; the organization, address book and creator names are read after each page.
 *
 * `enabledColumns` (ExtJS too) names the visible columns, default name, organizations and last contact; the others
 * are in the column menu. The host filters the JmapStore and loads it.
 *
 *     {module: ContactGrid, reference: 'grid', flex: 1}
 *     {module: ContactGrid, stateId: 'contact-duplicate', enabledColumns: ['name', 'organizations', 'emailAddresses', 'phoneNumbers', 'addressbook']}
 *
 * @class GO.community.addressbook.view.ContactGrid
 * @extends GO.grid.GridPanel
 */
class ContactGrid extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.community.addressbook.view.ContactGrid'
         * @protected
         */
        className: 'GO.community.addressbook.view.ContactGrid'
    }

    /**
     * @summary The grid's defaults: GO.grid.GridPanel reads rowLines, multiSelect, the store and the columns from the
     * instance config. The columns follow the user's "sort names by", read when the grid is created.
     * @param {Object} config
     * @param {String[]} [config.enabledColumns=['name', 'organizations', 'lastContactAt']]
     */
    construct({enabledColumns = ['name', 'organizations', 'lastContactAt'], ...config}) {
        super.construct({
            cls        : ['go-addressbook-grid'],
            rowLines   : 2, // avatar column
            emptyText  : t('No items to display'), // ExtJS ContactGrid
            emptyIcon  : 'description',
            // GO.grid.GridPanel: store load errors notified
            notifyLoadError: true,
            stateId    : 'contact-grid',
            // a column per custom field, hidden ones in the column menu
            customFieldsEntity: 'Contact',
            multiSelect: true,
            store      : {
                module    : JmapStore,
                entity    : 'Contact',
                model     : ContactModel,
                pageSize  : PAGE_SIZE,
                scrollLoad: true,
                serverSortProperties: {createdBy: 'creator', modifiedBy: 'modifier', addressBookId: 'addressBook'},
                sorters   : [{property: settings.sortBy === 'lastName' ? 'lastName' : 'name', direction: 'ASC'}],
                properties: CONTACT_PROPERTIES
            },
            columns: createColumns(enabledColumns),
            ...config
        })
    }

    /**
     * @summary Reads the organization, address book and creator names after each page.
     */
    onConstructed() {
        const result = super.onConstructed();

        this.store.on({load: this.loadNames, loadMore: this.loadNames, scope: this});
        return result
    }

    /**
     * @summary Names for the organizations, address book and creator/modifier columns, then the rows render again
     * @protected
     */
    async loadNames() {
        let me     = this,
            orgs   = new Set(),
            people = new Set(),
            books  = new Set();

        me.store.items.forEach(c => {
            (c.organizationIds || []).forEach(id => organizationNames.has(String(id)) || orgs.add(String(id)));
            [c.createdBy, c.modifiedBy].forEach(id => id && !principalNames.has(String(id)) && people.add(String(id)));
            c.addressBookId && !addressBookNames.has(String(c.addressBookId)) && books.add(String(c.addressBookId))
        });

        if (!orgs.size && !people.size && !books.size) {
            return
        }

        const fetch = async (entity, ids, map, props) => {
            if (!ids.size) {
                return
            }

            try {
                (await client.get(entity, [...ids], props)).forEach(e => map.set(String(e.id), e.name));
            } catch (e) {
                return
            }

            ids.forEach(id => map.has(id) || map.set(id, ''))
        };

        await Promise.all([
            fetch('Contact', orgs, organizationNames, ['id', 'name', 'addressBookId']),
            fetch('Principal', people, principalNames, ['id', 'name']),
            fetch('AddressBook', books, addressBookNames, ['id', 'name'])
        ]);

        // the rows and the phone tiles (organization names)
        !me.isDestroyed && me.refreshRows()
    }
}

export default Neo.setupClass(ContactGrid);
