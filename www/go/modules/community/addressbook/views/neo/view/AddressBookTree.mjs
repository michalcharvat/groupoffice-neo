import TreePanel from '../../../../../../../views/neo/src/tree/TreePanel.mjs';
import client   from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {LEVEL_READ, LEVEL_WRITE} from '../../../../../../../views/neo/src/Acl.mjs';

/**
 * @summary West panel tree (ExtJS AddressBookTree + TreeLoader): address books with a checkbox,
 * their groups below them. The row menu is the TreePanel `nodeMenu` (`menu` event).
 *
 * Node ids: "AddressBook-<id>" and "AddressBookGroup-<id>"; node.entity is 'AddressBook'
 * or 'AddressBookGroup', node.data the entity.
 *
 * Events: nodeSelect {node} (a row was clicked), checkChange {node, checked}, menu {node, target} (TreePanel)
 */
class AddressBookTree extends TreePanel {
    static config = {
        className: 'GO.addressbook.view.AddressBookTree',
        baseCls  : ['go-tree', 'go-addressbook-tree', 'neo-list'],
        /**
         * Text filter on the address books (the sidebar search)
         * @member {String} searchText=''
         */
        searchText: ''
    }

    construct(config) {
        config.nodeProvider ??= node => this.loadNodes(node);

        super.construct(config);

        let me = this;

        client.watch(['AddressBook', 'AddressBookGroup']);

        me.removeStateListener = client.on('stateChange', ({changed}) => {
            if (changed.includes('AddressBook') || changed.includes('AddressBookGroup')) {
                me.reloadKeepingChecks()
            }
        })
    }

    destroy(...args) {
        this.removeStateListener?.();
        super.destroy(...args)
    }

    /**
     * Address books (readable ones, like the ExtJS tree), or the groups of one
     * @param {Object|null} node
     * @returns {Promise<Object[]>}
     */
    async loadNodes(node) {
        let me = this;

        if (!node) {
            const filter = {permissionLevel: LEVEL_READ};
            me.searchText && (filter.text = me.searchText);

            const {list} = await client.queryGet('AddressBook', {
                filter,
                sort: [{property: 'name', isAscending: true}]
            });

            return list.map(ab => ({
                id      : 'AddressBook-' + ab.id,
                text    : ab.name,
                entity  : 'AddressBook',
                data    : ab,
                check   : me.checkedIds?.has(String(ab.id)) || false,
                // contacts can't be moved into it (AddressBookMain onTreeDrop())
                cls     : ab.permissionLevel < LEVEL_WRITE ? ['go-no-drop'] : undefined,
                // without groups a leaf
                children: ab.groups?.length ? undefined : []
            }))
        }

        if (node.entity !== 'AddressBook') {
            return []
        }

        const {list} = await client.queryGet('AddressBookGroup', {
            filter: {addressBookId: node.data.id},
            sort  : [{property: 'name', isAscending: true}]
        });

        return list.map(group => ({
            id      : 'AddressBookGroup-' + group.id,
            text    : group.name,
            icon    : 'group',
            entity  : 'AddressBookGroup',
            data    : {...group, permissionLevel: node.data.permissionLevel},
            cls     : node.data.permissionLevel < LEVEL_WRITE ? ['go-no-drop'] : undefined,
            children: []
        }))
    }

    /**
     * Reload after a change on the server; checked address books stay checked
     * @returns {Promise<void>}
     */
    reloadKeepingChecks() {
        let me = this;

        me.checkedIds = new Set(me.getCheckedAddressBookIds());
        return me.reload().catch(e => console.error('AddressBookTree', e))
    }

    /**
     * @param {String} text
     */
    search(text) {
        this.searchText = text || '';
        this.reloadKeepingChecks()
    }

    /**
     * @returns {String[]} ids of the checked address books
     */
    getCheckedAddressBookIds() {
        return this.getChecked().filter(node => node.entity === 'AddressBook').map(node => String(node.data.id))
    }

    /**
     * @returns {Object[]} address book nodes
     */
    getAddressBookNodes() {
        return this.roots
    }

    /**
     * Checks only the given address books (no checkChange events)
     * @param {String[]} ids
     */
    setCheckedAddressBooks(ids) {
        let me  = this,
            set = new Set(ids.map(String));

        me.roots.forEach(node => {
            const checked = set.has(String(node.data.id));

            if (node.check !== checked) {
                node.check = checked;
                me.updateItem(node.id)
            }
        })
    }

    /**
     * @summary Fires nodeSelect on a click on the row itself, not on its caret, checkbox or menu icon
     * @param {Object} data
     */
    onClick(data) {
        const plain = !data.path.some(node => ['go-tree-caret', 'go-check', 'go-row-menu'].some(c => node.cls?.includes(c))),
              node  = this.nodeFromPath(data.path);

        super.onClick(data);

        plain && node && this.fire('nodeSelect', {node})
    }
}

export default Neo.setupClass(AddressBookTree);
