import Container  from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import Field      from '../../../node_modules/neo.mjs/src/form/field/Base.mjs';
import JmapStore  from '../../data/JmapStore.mjs';
import GridPanel  from '../../grid/GridPanel.mjs';
import ListToolbar from '../../grid/ListToolbar.mjs';
import {avatarHtml, escapeHtml} from '../../Format.mjs';
import {t}        from '../../Translate.mjs';

const PAGE_SIZE = 40;

/**
 * @summary The form field behind a GO.form.multiselect.Field: the checked ids. Hidden: the grid shows them. A field
 * of its own so the form collects it and the grid, toolbar and search of the list stay standard components.
 *
 * The value is kept as string ids; each id keeps the item it came in for getSubmitValue(): an id in its type (a
 * loaded 2 stays 2, a checked row gives the record's id), or with `idField` the record-shaped item ([{groupId: 2}])
 * with its other properties.
 * @class GO.form.multiselect.ValueField
 * @extends Neo.form.field.Base
 */
export class ValueField extends Field {
    static config = {
        className: 'GO.form.multiselect.ValueField',
        hidden   : true,
        /**
         * Property of a value item that holds the id: the value is [{<idField>: id}] (ExtJS idField)
         * @member {String|null} idField=null
         */
        idField: null,
        /**
         * The checked ids as strings; getSubmitValue() gives them typed or record-shaped
         * @member {String[]|null} value=null
         */
        value: null
    }

    /**
     * The list whose rows show the value
     * @member {GO.form.multiselect.Field|null} owner=null
     */
    owner = null

    /**
     * @summary Takes ids or idField records as string ids and keeps each item for getSubmitValue();
     * a copy, so toggles do not alter the record it came from.
     * @param {Array|null} value
     * @returns {String[]}
     */
    beforeSetValue(value) {
        let me = this;

        if (!Array.isArray(value)) {
            return []
        }

        const previous = me.valueItems || new Map(),
              rows     = me.owner?.grid?.store.items || [];

        // the selection is typed here, so submitting doesn't depend on the rows loaded then; a string
        // id (a toggle) keeps the item it had, or takes the loaded record's id
        me.valueItems = new Map();

        return value.map(item => {
            if (typeof item === 'string') {
                item = previous.has(item) ? previous.get(item) : (rows.find(r => String(r.id) === item)?.id ?? item)
            }

            const id = me.itemId(item);
            id !== null && me.valueItems.set(String(id), item);
            return id === null ? null : String(id)
        }).filter(id => id !== null)
    }

    /**
     * @summary The id of a value item: the item itself, or its idField.
     * @param {*} item
     * @returns {*} null for none
     * @protected
     */
    itemId(item) {
        return (item && typeof item === 'object' ? item[this.idField] : item) ?? null
    }

    /**
     * The rows follow every value, also one set silently (form.setValues(values, true) fires no change)
     * @param {String[]} value
     * @param {String[]} oldValue
     */
    afterSetValue(value, oldValue) {
        super.afterSetValue(value, oldValue);
        this.owner?.syncRows()
    }

    /**
     * @summary Resets to a new value whose ids take only its own types, not those of the value before.
     * @param {Array|null} [value=null]
     */
    reset(value = null) {
        this.valueItems = null;
        super.reset(value)
    }

    /**
     * @summary The checked ids in the type they came in, or [{<idField>: id}] with idField.
     * @returns {Array}
     */
    getSubmitValue() {
        let me = this;

        return (me.value || []).map(id => {
            const item = me.valueItems?.has(id) ? me.valueItems.get(id) : id;

            if (!me.idField) {
                return me.itemId(item)
            }

            return item && typeof item === 'object' ? {...item} : {[me.idField]: item}
        })
    }

    /**
     * @summary Other ids than loaded (order and id type do not matter).
     * @returns {Boolean}
     */
    get isDirty() {
        const sorted = v => [...(v || [])].map(item => String(this.itemId(item))).sort();
        return !Neo.isEqual(sorted(this.value), sorted(this.originalConfig.value))
    }
}

Neo.setupClass(ValueField);

/**
 * @summary Entities to check as one form field, ExtJS go.form.multiselect.Field / go.users.UserGroupGrid /
 * go.groups.GroupUserGrid: a GO.grid.ListToolbar (title, tbsearch) over a GO.grid.GridPanel on a JmapStore with a
 * name column and a check column. The value is the array of checked ids, in a hidden form field named `name`
 * (GO.form.multiselect.ValueField); the search stays an unnamed field, so the form collects the ids only.
 *
 *     {module: MultiselectField, name: 'groups', entity: 'Group', jmapFilter: {hideUsers: true}}
 *
 * The value is an array of ids in the type they came in (a loaded 2 stays 2, a checked row gives the record's id).
 * With `idField` it is record-shaped like ExtJS: [{groupId: 2}]; a loaded item keeps its other properties.
 *
 *     {module: MultiselectField, name: 'groups', entity: 'Group', idField: 'groupId'}
 *
 * Subclasses describe a row in rowData(record) ({name, description, avatarId}) and put related entities on the
 * records with `relations` (JmapStore relations, e.g. the first members of a group: GO.users.UserGroupGrid).
 * A change of the value, by a check or set, fires `change` {value, oldValue}.
 * @class GO.form.multiselect.Field
 * @extends Neo.container.Base
 */
class MultiselectField extends Container {
    static config = {
        className: 'GO.form.multiselect.Field',
        ntype    : 'go-multiselect-field',
        baseCls  : ['go-multiselect-field', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * Name of the form field
         * @member {String|null} name=null
         */
        name: null,
        /**
         * JMAP entity
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * Entity/get properties
         * @member {String[]} properties=['id', 'name']
         */
        properties: ['id', 'name'],
        /**
         * Related entities put on the records (JmapStore relations)
         * @member {Array|null} relations=null
         */
        relations: null,
        /**
         * Entity/query filter, without the search text. Changing it reloads.
         * @member {Object} jmapFilter_={}
         */
        jmapFilter_: {},
        /**
         * @member {Object[]} jmapSort=[{property: 'name', isAscending: true}]
         */
        jmapSort: [{property: 'name', isAscending: true}],
        /**
         * Extra Entity/query arguments next to filter and sort, e.g. {viewType: 'combo'} (ExtJS storeBaseParams)
         * @member {Object|null} queryArgs=null
         */
        queryArgs: null,
        /**
         * Title left of the search
         * @member {String|null} title=null
         */
        title: null,
        /**
         * Checks can't be changed (e.g. a user's groups for non-admins)
         * @member {Boolean} readOnly_=false
         */
        readOnly_: false,
        /**
         * false: a plain list without checks (GO.groups.GroupMemberWindow)
         * @member {Boolean} checkable=true
         */
        checkable: true,
        /**
         * Property of a value item that holds the id: the value is [{<idField>: id}] (ExtJS idField)
         * @member {String|null} idField=null
         */
        idField: null,
        /**
         * Class of the hidden value field (a subclass keeps more than the ids: GO.legacy.sync.view.SyncBooksField)
         * @member {Function} valueFieldModule=ValueField
         */
        valueFieldModule: ValueField
    }

    /** A load was started (mounting) */
    started = false

    /**
     * @summary Builds the toolbar, the grid and the value field.
     * @param {Object} config
     */
    construct(config) {
        // the initial value goes to the value field
        const {value, ...rest} = config;

        super.construct(rest);

        let me = this;

        me.items = [{
            module    : ListToolbar,
            reference : 'listToolbar',
            gridRef   : 'grid',
            flex      : 'none',
            showMore  : false,
            startItems: me.title ? [{ntype: 'component', tag: 'h4', cls: ['go-toolbar-title'], flex: 'none', text: me.title}] : []
        }, {
            module         : GridPanel,
            // a phone: avatar, name and description, a tick instead of the avatar once checked (as GO.view.RecipientPicker);
            // a tap checks or unchecks the row (onConstructed()). More columns (sync books' default) keep the table.
            phoneList      : me.createColumns().some(column => column.dataField !== 'name' && column.type !== 'check') ? false
                : {tile: record => me.phoneTile(record)},
            reference      : 'grid',
            flex           : 1,
            rowLines       : 2, // avatar, name + description
            emptyText      : t('No items to display'),
            emptyIcon      : 'description',
            notifyLoadError: true,
            mayEditCell    : () => !me.readOnly,
            store          : {
                module    : JmapStore,
                entity    : me.entity,
                model     : {
                    keyProperty: 'id',
                    // no type on id: a checked row gives the id in the type the server sent
                    fields: [...new Set([...me.properties, ...(me.relations || []).map(r => r.name || r), '_meta', 'selected'])].map(name => ({name}))
                },
                pageSize  : PAGE_SIZE,
                scrollLoad: true,
                jmapFilter: {...me.jmapFilter},
                jmapSort  : me.jmapSort,
                queryArgs : me.queryArgs,
                properties: me.properties,
                relations : me.relations,
                toRecords : list => list.map(record => ({...record, selected: me.isChecked(record.id)}))
            },
            columns: me.createColumns()
        }, {
            module   : me.valueFieldModule,
            reference: 'valueField',
            name     : me.name,
            idField  : me.idField,
            value    : value ?? null
        }]
    }

    /**
     * @summary The grid columns: the name and, unless `checkable: false`, the check box.
     * @returns {Object[]}
     * @protected
     */
    createColumns() {
        let me = this;

        return [{
            dataField: 'name',
            text     : t('Name'),
            flex     : 1,
            hideable : false,
            sortable : false,
            renderer : ({record}) => me.nameCell(record)
        }, ...me.checkable ? [{
            type     : 'check',
            dataField: 'selected',
            text     : '',
            width    : 64,
            hideable : false,
            sortable : false
        }] : []]
    }

    /**
     * @summary Wires the paging and the checks.
     */
    onConstructed() {
        super.onConstructed();

        let me   = this,
            grid = me.grid;

        me.valueField.owner = me;
        // every value change, a check or a set one (RecipientPicker clears its groups this way)
        me.valueField.on('change', ({value, oldValue}) => me.fire('change', {component: me, value, oldValue}));
        grid.body.on('scrollEdge', () => grid.store.loadMore().catch(() => {}));
        grid.on({afterEdit: me.onAfterEdit, scope: me});
        grid.on('phoneTap', ({record}) => me.checkable && me.onAfterEdit({record, dataField: 'selected', value: !me.isChecked(record.id)}))
    }

    /**
     * @summary The phone tile of a row: avatar (a tick once checked), name and description.
     * @param {Object} record
     * @returns {Object} GO.list.ListTile slots
     */
    phoneTile(record) {
        const {name, description, avatarId, icon} = this.rowData(record);

        return {leading: this.isChecked(record.id) ? 'check_circle' : icon || {name, blobId: avatarId}, title: name, subtitle: description}
    }

    /**
     * @returns {GO.grid.GridPanel}
     */
    get grid() {
        return this.getReference('grid')
    }

    /**
     * @returns {GO.form.multiselect.ValueField}
     */
    get valueField() {
        return this.getReference('valueField')
    }

    /**
     * The checked ids as strings
     * @returns {String[]|null}
     */
    get value() {
        return this.valueField?.value ?? null
    }

    set value(value) {
        this.valueField.value = value
    }

    /**
     * Other ids than loaded
     * @returns {Boolean}
     */
    get isDirty() {
        return !!this.valueField?.isDirty
    }

    /**
     * @returns {Array} the checked ids in their type, or idField records
     */
    getSubmitValue() {
        return this.valueField.getSubmitValue()
    }

    /**
     * @summary Sets the value and takes it as unmodified.
     * @param {Array|null} [value=null]
     */
    reset(value = null) {
        this.valueField.reset(value)
    }

    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);
        value && !this.started && this.load()
    }

    afterSetJmapFilter(value, oldValue) {
        oldValue !== undefined && this.started && this.grid && this.load()
    }

    afterSetReadOnly(value, oldValue) {
        this.toggleCls('go-readonly', value);
        oldValue !== undefined && this.grid?.repaintCells()
    }

    /**
     * Reloads from the first page with the jmapFilter; the search text stays
     * @returns {Promise<void>}
     */
    load() {
        let me     = this,
            store  = me.grid.store,
            // keys the jmapFilter no longer has (also one replaced before the first load) are dropped
            stale  = Object.keys(store.jmapFilter || {}).filter(key => key !== 'text' && !(key in me.jmapFilter));

        me.started = true;

        return store.setFilter({...Object.fromEntries(stale.map(key => [key, undefined])), ...me.jmapFilter}).catch(() => {})
    }

    /**
     * @param {*} id
     * @returns {Boolean}
     * @protected
     */
    isChecked(id) {
        return this.checkable && (this.value || []).includes(String(id))
    }

    /**
     * Check boxes of the loaded rows from the value
     */
    syncRows() {
        this.grid?.store.items.forEach(record => {
            const selected = this.isChecked(record.id);

            record.selected !== selected && record.set({selected})
        })
    }

    /**
     * @summary A check box: puts the record's id in the value or takes it out
     * @param {Object} data {record, dataField, value}
     */
    onAfterEdit({record, dataField, value}) {
        let me    = this,
            field = me.valueField,
            old   = field.value,
            id    = String(record.id);

        if (dataField !== 'selected') {
            return
        }

        // a click before the list turned read-only
        if (me.readOnly) {
            me.syncRows();
            return
        }

        field.value = value ? [...(old || []).filter(o => o !== id), id] : (old || []).filter(o => o !== id);
        field.fireUserChangeEvent(field.value, old)
    }

    /**
     * @param {Object} record
     * @returns {Object} {name, description, avatarId, icon} (an icon instead of the avatar)
     */
    rowData(record) {
        return {name: String(record.name ?? ''), description: record.description || '', avatarId: record.avatarId}
    }

    /**
     * Name cell: avatar, name and description
     * @param {Object} record
     * @returns {String} HTML
     * @protected
     */
    nameCell(record) {
        const {name, description, avatarId, icon} = this.rowData(record);

        return avatarCell(avatarHtml(name, ['go-avatar-small'], icon ? {icon, color: '9e9e9e'} : {blobId: avatarId}), name, description)
    }
}

/**
 * A grid cell of an avatar with a name and a secondary line (ExtJS .user / .wrap / .username)
 * @param {String} avatar HTML
 * @param {String} name
 * @param {String} [description]
 * @returns {String} HTML
 */
export function avatarCell(avatar, name, description = '') {
    return `<div class="go-avatar-cell">${avatar}<div class="go-avatar-cell-text"><div>${escapeHtml(name)}</div>` +
        `<small>${escapeHtml(description || '')}</small></div></div>`
}

export default Neo.setupClass(MultiselectField);
