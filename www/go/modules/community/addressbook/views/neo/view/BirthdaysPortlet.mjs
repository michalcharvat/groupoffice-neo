import GridPanel     from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import {setDataAndFireLoad} from '../../../../../../../views/neo/src/data/setData.mjs';
import {parseYmd, userNow} from '../../../../../../../views/neo/src/DateUtil.mjs';
import {avatarHtml, escapeHtml, formatDate, userFormat} from '../../../../../../../views/neo/src/Format.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {t as coreT, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import EntitySelectDialog from '../../../../../../../views/neo/src/form/multiselect/Window.mjs';

const t = translator('community', 'addressbook');

/**
 * @summary Start page portlet "Upcoming birthdays" (classic go.modules.community.addressbook.BirthdaysPortlet, a
 * go.grid.GridPanel): the persons with a birthday in the next 30 days, in the address books chosen with "Settings"
 * (User.birthdayPortletAddressBooks, all readable ones when none), soonest first: avatar, name, address book,
 * birthday and the age they turn. A click opens the contact.
 *
 * @class GO.community.addressbook.BirthdaysPortlet
 * @extends GO.grid.GridPanel
 */
class BirthdaysPortlet extends GridPanel {
    static config = {
        /**
         * @member {String} className='GO.community.addressbook.BirthdaysPortlet'
         * @protected
         */
        className: 'GO.community.addressbook.BirthdaysPortlet',
        autoExpandColumn: 'name',
        columns: [{
            dataField: 'photoBlobId',
            text     : '',
            width    : 56,
            hideable : false,
            sortable : false,
            renderer : ({record}) => avatarHtml(record.name, [], {blobId: record.photoBlobId})
        }, {
            dataField: 'name',
            text     : coreT('Name'),
            sortable : false
        }, {
            dataField: 'book',
            text     : coreT('Address book'),
            width    : 160,
            sortable : false
        }, {
            dataField: 'birthday',
            text     : t('Birthday'),
            width    : 120,
            sortable : false,
            renderer : ({value}) => escapeHtml(value ? formatDate(value, userFormat.dateFormat) : '')
        }, {
            dataField: 'age',
            text     : coreT('Age'),
            width    : 100,
            sortable : false
        }]
    }

    /**
     * @summary The grid's defaults: GO.grid.GridPanel reads autoHeight and the store from the instance config.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            cls      : ['go-birthdays-portlet'],
            rowLines : 2,
            autoHeight: true,
            emptyRow : true,
            emptyText: coreT('No items to display'),
            emptyIcon: 'cake',
            store    : {
                keyProperty: 'id',
                model      : {fields: ['id', 'name', 'photoBlobId', 'book', 'birthday', 'age'].map(name => ({name, ...name === 'id' ? {type: 'String'} : {}}))}
            },
            ...config
        })
    }

    /**
     * @summary Opens the clicked contact and loads.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.on('rowClick', ({record}) => record && Neo.Main.setRoute({value: 'addressbook/contact/' + record.id, windowId: me.windowId}));
        me.refresh()
    }

    /**
     * @summary Lists the persons (no organizations) of the chosen address books with a birthday in the next 30 days.
     * @returns {Promise<void>}
     */
    async refresh() {
        let me = this;

        try {
            const [user] = await client.get('User', [client.user.id], ['id', 'birthdayPortletAddressBooks']),
                  books  = user?.birthdayPortletAddressBooks || [],
                  filter = {isOrganization: false, birthday: 'now..30 days', ...books.length ? {addressBookId: books} : {}};

            const {list} = await client.queryGet('Contact', {
                filter,
                limit     : 100,
                properties: ['id', 'name', 'dates', 'photoBlobId', 'addressBookId']
            });

            const bookIds = [...new Set(list.map(c => c.addressBookId))],
                  names   = bookIds.length ? new Map((await client.get('AddressBook', bookIds, ['id', 'name'])).map(b => [String(b.id), b.name])) : new Map();

            if (me.isDestroyed) {
                return
            }

            const today = userNow();
            today.setHours(0, 0, 0, 0);

            const rows = list.map(contact => {
                const birthday = parseYmd(contact.dates?.find(d => d.type === 'birthday')?.date);

                if (!birthday) {
                    return null
                }

                // the next birthday: this year, or next year when it has passed
                let next = new Date(today.getFullYear(), birthday.getMonth(), birthday.getDate());
                next < today && (next = new Date(today.getFullYear() + 1, birthday.getMonth(), birthday.getDate()));

                return {id: String(contact.id), name: contact.name, photoBlobId: contact.photoBlobId, book: names.get(String(contact.addressBookId)) || '',
                    birthday, next, age: next.getFullYear() - birthday.getFullYear()}
            }).filter(Boolean).sort((a, b) => a.next - b.next);

            setDataAndFireLoad(me.store, rows)
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary The address books of the portlet: User.birthdayPortletAddressBooks
     */
    async openSettings() {
        let me = this;

        try {
            const [user] = await client.get('User', [client.user.id], ['id', 'birthdayPortletAddressBooks']);

            const ids = await EntitySelectDialog.ask({
                appName : me.appName,
                windowId: me.windowId,
                title   : t('Address books'),
                entity  : 'AddressBook',
                value   : user?.birthdayPortletAddressBooks || []
            });

            if (ids) {
                await client.set('User', {update: {[client.user.id]: {birthdayPortletAddressBooks: ids.map(Number)}}});
                me.refresh()
            }
        } catch (e) {
            notifyError(me, e)
        }
    }
}

export default Neo.setupClass(BirthdaysPortlet);
