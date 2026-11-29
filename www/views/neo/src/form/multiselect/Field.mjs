import Field  from '../../../node_modules/neo.mjs/src/form/field/Base.mjs';
import client from '../../jmap/Client.mjs';
import {avatarColor, initials} from '../../Format.mjs';
import {t}    from '../../Translate.mjs';

const PAGE_SIZE = 40;

/**
 * @summary Checkbox list over a JMAP entity as one form field: the value is the array of checked
 * ids (ExtJS go.users.UserGroupGrid / go.groups.GroupUserGrid, a grid with a check column).
 * A search box filters, the list loads more on scroll. Like GO.permissions.SharePanel the
 * whole list is this field's own vdom: fields inside would end up in the form values.
 *
 * Named after ExtJS go.form.multiselect.Field; it is a checkbox list, not a grid.
 *
 *     {module: EntityCheckList, name: 'groups', entity: 'Group', jmapFilter: {hideUsers: true}}
 *
 * The value is an array of ids in the type they came in (a loaded 2 stays 2, a checked row
 * gives the record's id). With `idField` it is record-shaped like ExtJS: [{groupId: 2}]; a
 * loaded item keeps its other properties.
 *
 *     {module: EntityCheckList, name: 'groups', entity: 'Group', idField: 'groupId'}
 *
 * Subclasses describe a row in rowData(record) and may load extra data per page in
 * prepare(list) (GO.users.UserGroupGrid: member names).
 */
class EntityCheckList extends Field {
    static config = {
        className: 'GO.form.multiselect.Field',
        ntype    : 'go-multiselect-field',
        baseCls  : ['go-multiselect-field'],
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
         * Entity/query filter, without the search text. Changing it reloads.
         * @member {Object} jmapFilter_={}
         */
        jmapFilter_: {},
        /**
         * @member {Object[]} jmapSort=[{property: 'name', isAscending: true}]
         */
        jmapSort: [{property: 'name', isAscending: true}],
        /**
         * Title left of the search box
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
         * The checked ids as strings; getSubmitValue() gives them typed or record-shaped
         * @member {String[]|null} value=null
         */
        value: null,
        _vdom:
        {cn: [
            {cls: ['go-multiselect-field-tbar'], cn: [
                {tag: 'span', cls: ['go-multiselect-field-title']},
                {flex: 1},
                {tag: 'input', type: 'search', cls: ['go-multiselect-field-search'], autocomplete: 'off'}
            ]},
            {cls: ['go-multiselect-field-list'], role: 'list', cn: []}
        ]}
    }

    /** Loaded records */
    records = []
    total = 0
    searchText = ''
    loading = false
    loadGeneration = 0
    #searchTimer = null

    get titleNode()  {return this.vdom.cn[0].cn[0]}
    get searchNode() {return this.vdom.cn[0].cn[2]}
    get listNode()   {return this.vdom.cn[1]}

    /**
     * @summary Builds the toolbar and the checkbox list.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.listNode.id   = me.id + '__list';
        me.searchNode.id = me.id + '__search';
        me.searchNode.placeholder = t('Search');
        me.titleNode.text   = me.title || '';
        me.titleNode.removeDom = !me.title;
        me.checkable || me.addCls('go-multiselect-field-plain');

        me.addDomListeners([
            {click : me.onRowClick,    delegate: '.go-multiselect-field-row',    scope: me},
            {input : me.onSearchInput, delegate: '.go-multiselect-field-search', scope: me},
            {scroll: me.onListScroll,  delegate: '.go-multiselect-field-list',   scope: me}
        ])
    }

    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);
        value && !this.loadGeneration && this.load()
    }

    afterSetJmapFilter(value, oldValue) {
        oldValue !== undefined && this.loadGeneration && this.load()
    }

    afterSetReadOnly(value, oldValue) {
        let me = this;

        me.toggleCls('go-readonly', value);
        oldValue !== undefined && me.renderList()
    }

    destroy(...args) {
        clearTimeout(this.#searchTimer);
        super.destroy(...args)
    }

    /**
     * Reloads from the first page
     * @returns {Promise<void>}
     */
    load() {
        let me = this;

        me.records = [];
        me.total   = 0;

        return me.loadPage(++me.loadGeneration)
    }

    /**
     * @param {Number} generation
     * @returns {Promise<void>}
     * @protected
     */
    async loadPage(generation) {
        let me = this,
            list, total;

        if (!me.entity) {
            return
        }

        me.loading = true;

        try {
            ({list, total} = await client.queryGet(me.entity, {
                filter    : {...me.jmapFilter, ...me.searchText ? {text: me.searchText} : {}},
                sort      : me.jmapSort,
                position  : me.records.length,
                limit     : PAGE_SIZE,
                properties: me.properties
            }));

            if (me.isDestroyed || generation !== me.loadGeneration) {
                return
            }

            await me.prepare(list)
        } catch (e) {
            if (!me.isDestroyed && generation === me.loadGeneration) {
                me.loading = false;
                me.renderList(e.message || String(e))
            }
            return
        }

        if (me.isDestroyed || generation !== me.loadGeneration) {
            return
        }

        me.records = me.records.concat(list.filter(r => !me.records.some(o => o.id === r.id)));
        me.total   = total;
        me.loading = false;
        me.renderList()
    }

    /**
     * Extra data a page of records needs for rowData()
     * @param {Object[]} list
     * @returns {Promise<void>}
     */
    async prepare(list) {
    }

    /**
     * @param {Object} record
     * @returns {Object} {name, description, avatarId}
     */
    rowData(record) {
        return {name: String(record.name ?? ''), description: record.description || '', avatarId: record.avatarId}
    }

    /**
     * @param {String} [error]
     * @protected
     */
    renderList(error) {
        let me      = this,
            checked = new Set((me.value || []).map(String)),
            rows;

        if (error) {
            rows = [{cls: ['go-empty'], text: error}]
        } else if (!me.records.length) {
            rows = me.loading ? [] : [{cls: ['go-empty'], text: t('No items to display')}]
        } else {
            rows = me.records.map(record => me.createRow(record, checked.has(String(record.id))))
        }

        me.listNode.cn = rows;
        me.update()
    }

    /**
     * @summary The vdom of one row: checkbox, name and description.
     * @param {Object} record
     * @param {Boolean} checked
     * @returns {Object} vdom
     * @protected
     */
    createRow(record, checked) {
        const {name, description, avatarId} = this.rowData(record),
              checkable = this.checkable;

        checked = checkable && checked;

        return {
            cls        : ['go-multiselect-field-row', ...checked ? ['go-multiselect-field-checked'] : []],
            role       : 'listitem',
            'data-id'  : String(record.id),
            cn: [
                EntityCheckList.avatar(name, avatarId), {
                    cls: ['go-multiselect-field-text'],
                    cn : [
                        {cls: ['go-multiselect-field-name'], text: name},
                        {tag: 'small', text: description || '', removeDom: !description}
                    ]
                }, checkable ? {
                    tag           : 'span',
                    cls           : ['go-check', ...checked ? ['go-checked'] : []],
                    role          : 'checkbox',
                    'aria-checked': String(checked),
                    'aria-label'  : name
                } : null
            ].filter(Boolean)
        }
    }

    /**
     * Avatar like GO.permissions.SharePanel
     * @param {String} name
     * @param {String} [avatarId] blob id
     * @returns {Object} vdom
     */
    static avatar(name, avatarId) {
        return avatarId ? {
            tag: 'img',
            cls: ['go-avatar', 'go-avatar-small'],
            alt: '',
            src: client.baseUrl + 'api/thumb.php?blob=' + encodeURIComponent(avatarId) + '&w=64&h=64&zc=1'
        } : {
            tag  : 'span',
            cls  : ['go-avatar', 'go-avatar-small'],
            style: {backgroundColor: avatarColor(name)},
            text : initials(name)
        }
    }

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

        const previous = me.valueItems || new Map();

        // the selection is typed here, so submitting doesn't depend on the rows loaded then; a string
        // id (a toggle, the DOM) keeps the item it had, or takes the loaded record's id
        me.valueItems = new Map();

        return value.map(item => {
            if (typeof item === 'string') {
                item = previous.has(item) ? previous.get(item) : (me.records?.find(r => String(r.id) === item)?.id ?? item)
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

    afterSetValue(value, oldValue) {
        super.afterSetValue(value, oldValue);
        oldValue !== undefined && this.renderList()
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

    onRowClick(data) {
        let me = this,
            id = data.path?.find(node => node.data?.id)?.data.id,
            oldValue = me.value;

        if (!id || me.readOnly || me.disabled || !me.checkable) {
            return
        }

        const value = new Set(me.value || []);
        value.has(id) ? value.delete(id) : value.add(id);

        me.value = [...value];
        me.fireUserChangeEvent(me.value, oldValue)
    }

    onSearchInput(data) {
        let me = this;

        clearTimeout(me.#searchTimer);

        me.#searchTimer = setTimeout(() => {
            const text = String(data.value || '').trim();

            if (!me.isDestroyed && text !== me.searchText) {
                me.searchText = text;
                me.load()
            }
        }, 300)
    }

    async onListScroll(data) {
        let me = this;

        if (me.loading || me.records.length >= me.total || data.target?.id !== me.listNode.id) {
            return
        }

        const {clientHeight, scrollHeight} = await Neo.main.DomAccess.getScrollingDimensions({id: me.listNode.id, windowId: me.windowId});

        if (!me.loading && data.scrollTop + clientHeight >= scrollHeight - 60) {
            me.loadPage(me.loadGeneration)
        }
    }
}

export default Neo.setupClass(EntityCheckList);
