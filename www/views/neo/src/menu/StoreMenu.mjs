import client from '../jmap/Client.mjs';
import {t}    from '../Translate.mjs';
import List   from './List.mjs';

/**
 * @summary A menu filled with the records of a JMAP entity (ExtJS go.menu.StoreMenu): loaded when it
 * shows the first time, "Loading..." until then, one item per record.
 *
 *     {module: Button, text: t('Template'), menu: {
 *         module    : StoreMenu,
 *         entity    : 'EmailTemplate',
 *         filter    : {module: {name: 'newsletters', package: 'business'}},
 *         properties: ['id', 'name', 'subject'],
 *         itemConfig: (record, index) => ({icon: 'description'}),   // ExtJS createitem
 *         listeners : {recordClick: ({record}) => ...}               // ExtJS itemclick
 *     }}
 *
 * Instead of `entity` a `loader` () => Promise<Object[]> gives the records (a custom method).
 * `load` {records} fires after the items were made. reload() loads again on the next show.
 * @class GO.menu.StoreMenu
 * @extends GO.menu.List
 */
class StoreMenu extends List {
    static config = {
        className: 'GO.menu.StoreMenu',
        /**
         * JMAP entity of the records
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * Entity/query filter
         * @member {Object|null} filter=null
         */
        filter: null,
        /**
         * Entity/query sort, default by name
         * @member {Object[]} sort=[{property: 'name', isAscending: true}]
         */
        sort: [{property: 'name', isAscending: true}],
        /**
         * Entity/get properties, null: all
         * @member {String[]|null} properties=null
         */
        properties: null,
        /**
         * () => Promise<Object[]>: the records instead of an Entity/query
         * @member {Function|null} loader=null
         */
        loader: null,
        /**
         * Record property shown as the item text (ExtJS displayField)
         * @member {String} textField='name'
         */
        textField: 'name',
        /**
         * (record, index) => extra item config (icon, detail, disabled, handler)
         * @member {Function|null} itemConfig=null
         */
        itemConfig: null,
        items: [{text: t('Loading...'), disabled: true}]
    }

    /**
     * The loaded records, null: not loaded
     * @member {Object[]|null} records=null
     */
    records = null

    /**
     * The running load
     * @member {Promise|null} loading=null
     */
    loading = null

    /**
     * The items are being replaced while the menu is open, see setItemsKeepingFocus()
     * @member {Boolean} replacingItems=false
     */
    replacingItems = false

    /**
     * Bumped by reload(): an older load does not install its records
     * @member {Number} generation=0
     */
    generation = 0

    /**
     * @summary Loads the records the first time the menu shows.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);
        value && !this.records && this.load()
    }

    /**
     * @summary Loads the records and makes the items.
     * @returns {Promise<Object[]>}
     */
    load() {
        let me = this;

        const generation = me.generation;

        return me.loading ??= (async () => {
            try {
                const records = me.loader ? await me.loader() : (await client.queryGet(me.entity, {
                    filter: me.filter || undefined, sort: me.sort, properties: me.properties || undefined
                })).list;

                if (me.isDestroyed || generation !== me.generation) {
                    return records
                }

                me.records = records;
                me.setItemsKeepingFocus(records.length ? records.map((record, index) => me.createRecordItem(record, index))
                                                       : [{text: t('No items to display'), disabled: true}]);
                me.fire('load', {records});
                return records
            } catch (e) {
                console.error('GO.menu.StoreMenu', e);
                me.isDestroyed || generation !== me.generation || me.setItemsKeepingFocus([{text: t('Failed to load'), disabled: true}]);
                return []
            } finally {
                generation === me.generation && (me.loading = null)
            }
        })()
    }

    /**
     * @summary Replaces the items; an open menu stays open. The focused "Loading..." item goes away with
     * the old items, and neo closes a root menu that loses the focus: that leave (to nowhere) is ignored
     * and the menu takes the focus back. A move to another element still closes it.
     * @param {Object[]} items
     * @protected
     */
    setItemsKeepingFocus(items) {
        let me = this;

        if (!me.mounted) {
            me.items = items;
            return
        }

        me.replacingItems = true;
        me.items = items;

        // the leave arrives from the main thread some time after the items changed: hold the flag
        // until it came (onFocusLeave()) or the focus is in the menu again, at most a second
        me.timeout(1000).then(() => me.replacingItems = false)
    }

    /**
     * @summary The focus is back in the menu: leaves count again.
     * @param {Object} data
     */
    onFocusEnter(data) {
        super.onFocusEnter(data);
        this.replacingItems = false
    }

    /**
     * @summary The focus lost with the replaced items (to nowhere) goes back to the menu instead of closing it.
     * @param {Object} data
     */
    onFocusLeave(data) {
        let me = this;

        if (me.replacingItems && !data.relatedTarget) {
            me.replacingItems = false;
            me.mounted && !me.isDestroyed && me.focus(me.id, true);
            return
        }

        super.onFocusLeave(data)
    }

    /**
     * @summary Loads the records again on the next show.
     */
    reload() {
        let me = this;

        me.generation++;
        me.loading = null;
        me.records = null;
        me.setItemsKeepingFocus([{text: t('Loading...'), disabled: true}]);
        me.mounted && me.load()
    }

    /**
     * @summary The item of a record: its text, `itemConfig()` on top; a click fires recordClick.
     * @param {Object} record
     * @param {Number} index
     * @returns {Object}
     * @protected
     */
    createRecordItem(record, index) {
        let me = this;

        return {
            text   : String(record[me.textField] ?? ''),
            handler: () => me.fire('recordClick', {record, index}),
            ...me.itemConfig?.(record, index)
        }
    }
}

export default Neo.setupClass(StoreMenu);
