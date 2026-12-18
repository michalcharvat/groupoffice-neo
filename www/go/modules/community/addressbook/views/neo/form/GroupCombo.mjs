import ComboBox from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import {t}      from '../util.mjs';

/**
 * @summary Pick an address book group (AddressBookGroup) by name, optionally of one address book only.
 *
 * The address book has no classic group combo: classic dialogs configured a `go.form.ComboBox` over the
 * `AddressBookGroup` store inline (e.g. sf/smartemailing ListMappingDialog). `addressBookId` limits the groups to a
 * book; setAddressBookId() follows a book picker and clears a group of another book. Typing searches the group name
 * (the ComboBox `text` filter, AddressBookGroup textFilterColumns()).
 *
 *     {module: GroupCombo}                                   // every group the user can read, value groupId
 *     {module: GroupCombo, addressBookId: 3, name: 'sourceId'}
 *     bookCombo.on('change', ({value}) => groupCombo.setAddressBookId(value?.id ?? null))
 *
 * @class GO.community.addressbook.form.GroupCombo
 * @extends GO.form.ComboBox
 */
class GroupCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.addressbook.form.GroupCombo'
         * @protected
         */
        className    : 'GO.community.addressbook.form.GroupCombo',
        entity       : 'AddressBookGroup',
        name         : 'groupId',
        labelText    : t('Group'),
        labelPosition: 'inline',
        displayField : 'name',
        // an AclItemEntity: AddressBookGroup/get needs addressBookId among the properties
        properties   : ['id', 'name', 'addressBookId'],
        jmapSort     : [{property: 'name', isAscending: true}],
        /**
         * Only groups of this address book (or these books); null: every readable group
         * @member {Number|Number[]|null} addressBookId=null
         */
        addressBookId: null
    }

    /**
     * @summary The address book filter under the caller's `jmapFilter`.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        if (me.addressBookId) {
            me.jmapFilter = {addressBookId: me.addressBookId, ...me.jmapFilter};
            me.store.jmapFilter = {...me.jmapFilter}
        }
    }

    /**
     * @summary Lists the groups of another address book (null: every book); a picked (or typed over) group of another
     * book is cleared.
     * @param {Number|Number[]|null} addressBookId
     * @returns {Promise<void>}
     */
    async setAddressBookId(addressBookId) {
        let me      = this,
            books   = [].concat(addressBookId ?? []).map(String),
            // a group typed over is held in valueBeforeInput: a blur would restore it
            current = me.value || me.valueBeforeInput,
            // unknown while a preset id is still being fetched: keep it
            bookId  = current?.addressBookId;

        me.addressBookId = addressBookId;

        if (current && books.length && bookId !== undefined && bookId !== null && !books.includes(String(bookId))) {
            me.clear()
        }

        await me.setJmapFilter({addressBookId: addressBookId || undefined})
    }
}

export default Neo.setupClass(GroupCombo);
