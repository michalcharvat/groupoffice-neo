import Container       from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Model           from '../../node_modules/neo.mjs/src/data/Model.mjs';
import TabContainer    from '../../node_modules/neo.mjs/src/tab/Container.mjs';
import Toolbar         from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button          from '../button/Button.mjs';
import SearchButton    from '../toolbar/SearchButton.mjs';
import TableTitle      from '../component/TableTitle.mjs';
import JmapStore       from '../data/JmapStore.mjs';
import MultiselectField from '../form/multiselect/Field.mjs';
import GridPanel            from '../grid/GridPanel.mjs';
import client          from '../jmap/Client.mjs';
import ModuleRegistry  from '../ModuleRegistry.mjs';
import {escapeHtml} from '../Format.mjs';
import {principalAvatarHtml} from '../form/PrincipalList.mjs';
import {notifyError}   from '../Notify.mjs';
import {fmt, t, translator} from '../Translate.mjs';
import ConfirmDialog   from './ConfirmDialog.mjs';
import Window          from '../Window.mjs';
import FilterPanel     from '../filter/FilterPanel.mjs';
import NavMenu         from '../NavMenu.mjs';
import AddressBookTree from '../../../../go/modules/community/addressbook/views/neo/view/AddressBookTree.mjs';
import {CONTACT_FILTERS} from '../../../../go/modules/community/addressbook/views/neo/filters.mjs';
import {settings as addressBookSettings, t as tAddressBook} from '../../../../go/modules/community/addressbook/views/neo/util.mjs';

/** Titles of the newsletters list tabs come from that module's language file */
const tNewsletters = translator('business', 'newsletters');

/** "Add all results" fetches the records in pages of this size */
const PAGE = 500;

class PrincipalModel extends Model {
    static config = {
        className  : 'GO.model.RecipientPickerPrincipal',
        keyProperty: 'id',
        fields     : [
            {name: 'id', type: 'String'},
            {name: 'name', type: 'String'},
            {name: 'email', type: 'String'},
            {name: 'description', type: 'String'},
            {name: 'avatarId'}
        ]
    }
}

Neo.setupClass(PrincipalModel);

class ContactModel extends Model {
    static config = {
        className  : 'GO.model.RecipientPickerContact',
        keyProperty: 'id',
        fields     : [
            {name: 'id', type: 'String'},
            {name: 'name', type: 'String'},
            {name: 'emailAddresses'},
            {name: 'isOrganization', type: 'Boolean'}
        ]
    }
}

Neo.setupClass(ContactModel);

/**
 * @summary An address list of the newsletters module (id and name)
 */
class AddressListModel extends Model {
    static config = {
        className  : 'GO.model.RecipientPickerAddressList',
        keyProperty: 'id',
        fields     : [
            {name: 'id', type: 'String'},
            {name: 'name', type: 'String'}
        ]
    }
}

Neo.setupClass(AddressListModel);

const userToRecipient    = r => ({entity: 'User', id: String(r.id), name: r.name || '', email: r.email || null, avatarId: r.avatarId || null}),
      contactToRecipient = r => ({entity: 'Contact', id: String(r.id), name: r.name || '', email: r.emailAddresses?.[0]?.email || null, avatarId: null});

/**
 * A tab of address lists of the newsletters module: the selected lists add their members
 * (classic SelectContactDialogPanel / SelectUserDialogPanel)
 * @param {String} listType 'Contact' or 'User'
 * @param {Function} title
 * @returns {Object} SOURCES entry
 */
const addressListSource = (listType, title) => ({
    title,
    entity    : 'AddressList',
    model     : AddressListModel,
    filter    : {listType},
    properties: ['id', 'name'],
    isList    : true,
    available : () => client.hasCapability('go:business:newsletters'),
    /**
     * @param {String[]} addressListIds
     * @returns {Promise<Object[]>} recipients
     */
    async members(addressListIds) {
        const filter = {addressListId: addressListIds, ...(listType === 'Contact' ? {hasEmailAddresses: true} : {})};

        // the server joins each list: a member of two selected lists comes twice
        if (listType === 'Contact') {
            const {ids} = await client.call('Contact/query', {filter});
            return ids.length ? (await client.get('Contact', [...new Set(ids)], SOURCES.Contact.properties)).map(contactToRecipient) : []
        }

        const {ids} = await client.call('User/query', {filter});
        return ids.length ? (await client.get('Principal', [...new Set(ids)], SOURCES.User.properties)).map(userToRecipient) : []
    }
});

/**
 * The kinds of people the picker offers, one tab each (GOUI UserPicker, AddressBookPicker).
 * toRecipient() turns a record into {entity, id, name, email, avatarId}.
 */
const SOURCES = {
    User: {
        title      : () => t('Users'),
        entity     : 'Principal',
        model      : PrincipalModel,
        filter     : {entity: 'User'},
        properties : ['id', 'name', 'email', 'description', 'avatarId'],
        emailColumn: {dataField: 'email', renderer: ({value}) => escapeHtml(value || '')},
        // a user's Principal description is the username
        extraColumns: [{dataField: 'description', text: t('Username'), width: 130, renderer: ({value}) => escapeHtml(value || '')}],
        toRecipient: userToRecipient
    },
    Contact: {
        title      : () => t('Contacts'),
        entity     : 'Contact',
        model      : ContactModel,
        filter     : {hasEmailAddresses: true},
        properties : ['id', 'name', 'emailAddresses', 'isOrganization', 'addressBookId'],
        // the addressbook module may be off for this user
        available  : () => ModuleRegistry.getAvailable().some(m => m.name === 'addressbook'),
        emailColumn: {dataField: 'emailAddresses', sortable: false, renderer: ({value}) => escapeHtml((value || [])[0]?.email || '')},
        toRecipient: contactToRecipient
    },
    ContactList: addressListSource('Contact', () => tNewsletters('Contact lists')),
    UserList   : addressListSource('User', () => tNewsletters('User lists'))
};

/**
 * @summary "Select people" (GOUI RecipientPicker): users, filtered by group, contacts with an
 * e-mail address and, with the newsletters module, the members of contact and user lists.
 * The contacts tab narrows like the classic SelectDialogPanel: address books and their groups
 * (addressbook AddressBookTree, starting in the user's last or default address book),
 * organizations or persons and the saved filters (GO.filter.FilterPanel).
 * "Add selected" and "Add all results" (not on the list tabs) fire `select` and close.
 *
 *     Neo.create(RecipientPicker, {appName, windowId, listeners: {select: ({recipients}) => ...}})
 *
 * `singleSelect` picks one person (no "Add all results", a double click adds the row); `searchText` starts
 * every tab searched for it (ExtJS go.util.SelectDialog, email UnknownRecipientsDialog). The grids show
 * their total below the rows.
 *
 * Recipient: {entity: 'User'|'Contact', id, name, email, avatarId}
 */
class RecipientPicker extends Window {
    static config = {
        className   : 'GO.view.RecipientPicker',
        cls         : ['go-recipient-picker'],
        modal       : true,
        resizable   : true,
        title       : t('Select people'),
        wrapperStyle: {height: 'min(600px, 90vh)', width: 'min(800px, 96vw)'},
        containerConfig: {layout: {ntype: 'vbox', align: 'stretch'}},
        /**
         * Tabs: keys of SOURCES
         * @member {String[]} sources=['User', 'Contact', 'ContactList', 'UserList']
         */
        sources: ['User', 'Contact', 'ContactList', 'UserList'],
        /**
         * One person at a time
         * @member {Boolean} singleSelect=false
         */
        singleSelect: false,
        /**
         * Text the tabs start searched for, '' for none
         * @member {String} searchText=''
         */
        searchText: ''
    }

    /**
     * @summary Builds one tab per available source and the buttons.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me      = this,
            sources = me.sources.filter(key => SOURCES[key] && (SOURCES[key].available?.() ?? true) && !(me.singleSelect && SOURCES[key].isList));

        me.tabSources = sources;

        me.items = [{
            module             : TabContainer,
            reference          : 'tabs',
            flex               : 1,
            removeInactiveCards: false,
            items              : sources.map(key => me.createTab(key)),
            listeners          : {activeIndexChange: () => me.getReference('addAll').hidden = me.singleSelect || !!SOURCES[me.activeSource]?.isList}
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : ['->', {
                module   : Button,
                reference: 'addAll',
                hidden   : me.singleSelect || !!SOURCES[sources[0]]?.isList,
                text     : t('Add all results'),
                handler  : () => me.addAll()
            }, {
                module : Button,
                ui     : 'primary',
                text   : t('Add selected'),
                handler: () => me.addSelected()
            }]
        }]
    }

    /**
     * @summary The tab of a source: a grid with a search, for users also the group filter.
     * @param {String} key of SOURCES
     * @returns {Object} tab config
     */
    createTab(key) {
        let me     = this,
            source = SOURCES[key],
            grid   = {
                module     : GridPanel,
                reference  : 'grid-' + key,
                flex       : 1,
                rowLines   : source.isList ? 1 : 2, // avatar column
                multiSelect: !me.singleSelect,
                totalDisplay: true,
                store      : {
                    module    : JmapStore,
                    entity    : source.entity,
                    model     : source.model,
                    jmapFilter: {...source.filter, ...me.searchText ? {text: me.searchText} : {}},
                    pageSize  : 100,
                    scrollLoad: true,
                    sorters   : [{property: 'name', direction: 'ASC'}],
                    properties: source.properties
                },
                columns: source.isList ? [{
                    dataField: 'name',
                    text     : t('Name'),
                    flex     : 1,
                    hideable : false,
                    renderer : ({value}) => escapeHtml(value || '')
                }] : [{
                    dataField: 'id',
                    text     : '',
                    width    : 56,
                    sortable : false,
                    hideable : false,
                    renderer : ({record}) => principalAvatarHtml(record)
                }, {
                    dataField: 'name',
                    text     : t('Name'),
                    flex     : 1,
                    hideable : false,
                    renderer : ({value}) => escapeHtml(value || '')
                }, ...source.extraColumns || [], {
                    text : t('E-mail'),
                    width: 220,
                    ...source.emailColumn
                }]
            },
            // the grid's totalDisplay count goes in it
            title  = {module: TableTitle, title: source.title()},
            search = {
                module   : SearchButton,
                reference: 'search-' + key,
                listeners: {search: ({text}) => me.getReference('grid-' + key).store.setFilter({text: text || undefined}).catch(() => {})}
            };

        const body = key === 'Contact' ? {
            ntype : 'container',
            layout: {ntype: 'hbox', align: 'stretch'},
            items : [me.createContactSide(), {
                ntype : 'container',
                flex  : 1,
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [{module: Toolbar, flex: 'none', items: [title, '->', search]}, grid]
            }]
        } : key === 'User' ? {
            ntype : 'container',
            layout: {ntype: 'hbox', align: 'stretch'},
            items : [{
                module    : MultiselectField,
                reference : 'groups',
                cls       : ['go-recipient-picker-groups'],
                entity    : 'Group',
                jmapFilter: {hideUsers: true},
                title     : t('Groups'),
                flex      : 'none',
                listeners : {change: ({value}) => me.getReference('grid-User').store.setFilter({groupId: value?.length ? value : undefined}).catch(() => {})}
            }, {
                ntype : 'container',
                flex  : 1,
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [{module: Toolbar, flex: 'none', items: [title, '->', search]}, grid]
            }]
        } : {
            ntype : 'container',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{module: Toolbar, flex: 'none', items: [title, '->', search]}, grid]
        };

        return {
            module: Container,
            header: {text: source.title()},
            layout: 'fit',
            items : [body]
        }
    }

    /**
     * @summary West of the contacts: address books with groups, organization or person, saved filters
     * (classic SelectDialogPanel side panel)
     * @returns {Object}
     */
    createContactSide() {
        let me = this;

        return {
            ntype : 'container',
            cls   : ['go-recipient-picker-side', 'go-scroll'],
            flex  : 'none',
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module: Toolbar,
                flex  : 'none',
                items : [{
                    ntype: 'component',
                    tag  : 'h4',
                    cls  : ['go-toolbar-title'],
                    text : tAddressBook('Address books')
                }, '->', {
                    module   : SearchButton,
                    cls      : ['small'],
                    listeners: {search: ({text}) => me.getReference('addressBookTree').search(text)}
                }]
            }, {
                module   : AddressBookTree,
                reference: 'addressBookTree',
                flex     : 'none',
                listeners: {
                    nodeSelect : ({node}) => me.onAddressBookSelect(node),
                    checkChange: () => me.setAddressBookFilter(me.checkedAddressBookIds()),
                    load       : () => me.onAddressBookTreeLoad()
                }
            }, {
                module   : NavMenu,
                reference: 'contactType',
                flex     : 'none',
                store    : {
                    keyProperty: 'id',
                    model      : {fields: [{name: 'id', type: 'String'}, {name: 'name'}, {name: 'icon'}, {name: 'color'}]},
                    data       : [
                        {id: 'all',          name: tAddressBook('All contacts'), icon: 'select_all', color: 'blue'},
                        {id: 'organization', name: tAddressBook('Organization'), icon: 'business',   color: 'green'},
                        {id: 'person',       name: tAddressBook('Contact'),      icon: 'person',     color: 'blue'}
                    ]
                }
            }, {
                module   : FilterPanel,
                flex     : 'none',
                entity   : 'Contact',
                filters  : CONTACT_FILTERS,
                listeners: {filterChange: ({filter}) => me.setContactFilter({savedFilter: filter})}
            }]
        }
    }

    /**
     * @param {Object} filter conditions of the contacts grid, undefined removes one
     */
    setContactFilter(filter) {
        this.getReference('grid-Contact')?.store.setFilter(filter).catch(() => {})
    }

    /**
     * The user's choice of address books (and group); the first is remembered (classic setAddressBookIds())
     * @param {String[]|undefined} ids undefined for all
     * @param {String} [groupId]
     */
    setAddressBookFilter(ids, groupId) {
        this.addressBookUserChoice = true;
        ids && addressBookSettings.rememberLast(ids[0]);
        this.setContactFilter({addressBookId: ids, groupId})
    }

    /**
     * @returns {String[]|undefined} checked address books, undefined for all
     */
    checkedAddressBookIds() {
        const ids = this.getReference('addressBookTree').getCheckedAddressBookIds();

        return ids.length ? ids : undefined
    }

    /**
     * A click on an address book shows only that one, on a group that group (classic selectionchange)
     * @param {Object} node
     */
    onAddressBookSelect(node) {
        const isBook = node.entity === 'AddressBook',
              bookId = String(isBook ? node.data.id : node.data.addressBookId);

        this.getReference('addressBookTree').setCheckedAddressBooks([bookId]);
        this.setAddressBookFilter([bookId], isBook ? undefined : String(node.data.id))
    }

    /**
     * The first load checks the user's last (startIn "remember") or default address book (classic SelectDialogPanel)
     * @returns {Promise<void>}
     */
    async onAddressBookTreeLoad() {
        let me = this;

        if (me.addressBookStarted) {
            return
        }

        me.addressBookStarted = true;

        const abSettings = await addressBookSettings.load().catch(() => ({})),
              id         = abSettings.startIn === 'remember' && abSettings.lastAddressBookId > 0 ? abSettings.lastAddressBookId : abSettings.defaultAddressBookId,
              tree       = me.getReference('addressBookTree');

        // not when the user picked books meanwhile (setAddressBookFilter())
        if (id && !me.isDestroyed && !me.addressBookUserChoice && tree.getAddressBookNodes().some(node => String(node.data.id) === String(id))) {
            tree.setCheckedAddressBooks([String(id)]);
            me.setContactFilter({addressBookId: [String(id)]})
        }
    }

    /**
     * @summary Loads the grids and wires their paging, errors and double click.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        const contactType = me.getReference('contactType');

        contactType?.selectionModel.on('selectionChange', () => {
            const [item] = contactType.selectionModel.getSelection(),
                  id     = item ? String(contactType.getItemRecordId(item)) : 'all';

            me.setContactFilter({isOrganization: id === 'all' ? undefined : id === 'organization'})
        });

        me.tabSources.forEach(key => {
            const grid = me.getReference('grid-' + key);

            if (grid) {
                grid.body.on('scrollEdge', () => grid.store.loadMore().catch(() => {}));
                grid.store.on('loadError', ({error}) => notifyError(me, error));
                grid.store.load().catch(() => {});
                // classic list panels add the lists on double click, a single select picker the person
                (SOURCES[key].isList || me.singleSelect) && grid.on('rowDoubleClick', () => me.addSelected())
            }

            me.searchText && me.getReference('search-' + key)?.showSearch(me.searchText)
        })
    }

    /**
     * Keys of SOURCES, one per tab
     * @member {String[]} tabSources=[]
     */
    tabSources = []

    /**
     * Key of SOURCES of the shown tab
     * @returns {String|null}
     */
    get activeSource() {
        return this.tabSources[this.getReference('tabs')?.activeIndex ?? 0] || null
    }

    /**
     * @param {Object[]} recipients
     */
    finish(recipients) {
        this.fire('select', {recipients});
        this.close()
    }

    /**
     * @summary The selected people, or the members of the selected lists, fire `select`.
     * @returns {Promise<void>}
     */
    async addSelected() {
        let me     = this,
            key    = me.activeSource,
            source = SOURCES[key];

        if (!source) {
            return
        }

        const records = me.getReference('grid-' + key).getSelectedRecords();

        if (!source.isList) {
            records.length && me.finish(records.map(source.toRecipient));
            return
        }

        if (!records.length) {
            return
        }

        try {
            const recipients = await source.members(records.map(r => r.id));

            me.isDestroyed || me.finish(recipients)
        } catch (e) {
            notifyError(me, e)
        }
    }

    /**
     * @summary Everything the tab's filter finds (GOUI: after a confirm with the count), loaded under a "Loading..." mask
     */
    async addAll() {
        let me     = this,
            key    = me.activeSource,
            source = SOURCES[key];

        if (!source) {
            return
        }

        const filter = me.getReference('grid-' + key).store.getJmapFilter();

        try {
            const {total} = await client.call(source.entity + '/query', {filter, limit: 0, calculateTotal: true});

            if (!total || me.isDestroyed) {
                return
            }

            const confirmed = await ConfirmDialog.ask({
                appName : me.appName,
                windowId: me.windowId,
                title   : t('Confirm'),
                message : fmt(t('Are you sure you want to select all {count} results?'), {count: total})
            });

            if (!confirmed || me.isDestroyed) {
                return
            }

            const records = [];

            // ExtJS SelectDialogPanel: "Loading..." while every page of the results loads
            me.isLoading = t('Loading...');

            for (let position = 0; position < total; position += PAGE) {
                const {list} = await client.queryGet(source.entity, {
                    filter,
                    sort      : [{property: 'name', isAscending: true}],
                    position,
                    limit     : PAGE,
                    properties: source.properties
                });

                records.push(...list);

                if (list.length < PAGE) {
                    break
                }
            }

            me.isDestroyed || me.finish(records.map(source.toRecipient))
        } catch (e) {
            notifyError(me, e)
        } finally {
            me.isDestroyed || me.isLoading !== t('Loading...') || (me.isLoading = false)
        }
    }
}

export default Neo.setupClass(RecipientPicker);
