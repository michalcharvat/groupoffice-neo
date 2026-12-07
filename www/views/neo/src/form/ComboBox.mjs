import ComboBox  from '../../node_modules/neo.mjs/src/form/field/ComboBox.mjs';
import Trigger   from '../../node_modules/neo.mjs/src/form/field/trigger/Base.mjs';
import JmapStore from '../data/JmapStore.mjs';
import relations from '../Relations.mjs';
import JsonStore from '../data/JsonStore.mjs';
import TextList, {comboListConfig} from '../list/TextList.mjs';
import client    from '../jmap/Client.mjs';
import clearCombo from './clearCombo.mjs';
import {t}       from '../Translate.mjs';

/**
 * @summary The "+" of a ComboBox with a createDialog (classic go.form.ComboBoxReset createDialog)
 */
class CreateTrigger extends Trigger {
    static config = {
        className: 'GO.form.ComboBoxCreateTrigger',
        baseCls  : ['neo-field-trigger', 'go-combobox-create'],
        iconCls  : 'fa fa-plus',
        type     : 'create',
        weight   : 30
    }

    construct(config) {
        super.construct(config);
        this.vdom.title = t('Add')
    }

    /**
     * Text.afterSetReadOnly(false) shows the triggers again: not this one without create permission
     * @returns {Boolean}
     */
    getHiddenState() {
        const {field} = this;
        return !field.createDialog || !field.mayCreate
    }

    onTriggerClick() {
        this.field.openCreateDialog()
    }
}

Neo.setupClass(CreateTrigger);

/**
 * @summary ComboBox over a JMAP entity, like GOUI's ComboBox with a JmapDataSource.
 *
 * Named after ExtJS go.form.ComboBox; it is a neo ComboBox over a JMAP entity, not an Ext combo with a store.
 *
 * - Typing queries the server (`filterName`, default the entity's "text" filter),
 *   50 records at a time; scrolling the list to its end loads the next page.
 * - The value is the entity id: form.setValues({noteBookId: 5}) shows the name
 *   (fetched with Entity/get when the record is not loaded), getSubmitValue() /
 *   form.getValues() return the id.
 * - `field.value` holds the entity object ({id, name, …}) or null.
 *
 *     {module: ComboBox, name: 'noteBookId', entity: 'NoteBook',
 *      jmapFilter: {permissionLevel: 30}, labelText: t('Notebook')}
 *
 * - With `url` the field queries a legacy controller instead (ExtJS GO.form.ComboBox over a
 *   GO.data.JsonStore): the typed text goes as `query` (filterName), `baseParams` with every
 *   request, `start`/`limit` page. A preset id shows `remoteText` (the form load's
 *   remoteComboTexts, see setRemoteText()), else the row of the first page with that id.
 *
 *     {module: ComboBox, name: 'account_id', url: 'email/account/store', displayField: 'username',
 *      valueField: 'id', remoteText: response.remoteComboTexts.account_id}
 *
 * - `displayRenderer(entity)` returns the plain text of an entity, for the list and the input,
 *   instead of its displayField (the list escapes it). List the properties it reads in
 *   `properties`: they are fetched for the list and for a preset id.
 *   Leave `typeAhead` off: its hint completes from displayField, not from the rendered text.
 *
 *     {module: ComboBox, name: 'flagId', entity: 'AmdFlag', properties: ['id', 'countryName', 'register', 'mid'],
 *      displayRenderer: flag => `${flag.countryName} (${flag.register}), MID: ${flag.mid}`}
 *
 * - `relations` (as JmapStore `relations`, GO.Relations) puts related entities on the list records
 *   and on the entity of a preset id, e.g. a list showing "parent / name" while the input shows displayField:
 *
 *     {module: ComboBox, name: 'parentId', entity: 'AmdFormBuilderFolder', relations: ['parentFolder'],
 *      listConfig: {displayRenderer: f => f.parentFolder ? `${f.parentFolder.name} / ${f.name}` : f.name}}
 *
 * - `listConfig` adds options to the drop-down, a GO.list.TextList (escaped text); name a `module` only for another list class.
 *
 * - `createDialog` adds a "+" trigger that opens that Dialog for a new entity
 *   (with `createValues`) and selects it once saved; closing it unsaved keeps the
 *   value. `mayCreate = false` hides the "+" (the module knows the create permission).
 */
class JmapComboBox extends ComboBox {
    static config = {
        className: 'GO.form.ComboBox',
        baseCls  : ['go-combobox', 'neo-combobox', 'neo-pickerfield', 'neo-textfield'],
        /**
         * JMAP entity, e.g. "NoteBook"
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * Legacy controller route instead of an entity, e.g. "email/account/store" (see the class docs)
         * @member {String|null} url=null
         */
        url: null,
        /**
         * Parameters of every request with `url`
         * @member {Object} baseParams={}
         */
        baseParams: {},
        /**
         * Text of the next preset id with `url` (ExtJS remoteText), used once
         * @member {String|null} remoteText=null
         */
        remoteText: null,
        /**
         * Extra Entity/query filter, e.g. {permissionLevel: 30}
         * @member {Object} jmapFilter={}
         */
        jmapFilter: {},
        /**
         * Entity/query sort, e.g. [{property: 'name', isAscending: true}]
         * @member {Object[]} jmapSort=[]
         */
        jmapSort: [],
        /**
         * Extra Entity/query arguments for the store, e.g. {viewType: 'combo'}
         * @member {Object|null} queryArgs=null
         */
        queryArgs: null,
        /**
         * Filter that receives the typed text (GOUI ComboBox.filterName), null: "text", with `url` "query"
         * @member {String|null} filterName=null
         */
        filterName: null,
        /**
         * Properties for Entity/get, null for all
         * @member {String[]|null} properties=null
         */
        properties: null,
        /**
         * Relations to resolve on the records and a preset id's entity (JmapStore `relations`), e.g. ['parentFolder']
         * @member {Array<String|Object>|null} relations=null
         */
        relations: null,
        /**
         * Records per request
         * @member {Number} pageSize=50
         */
        pageSize: 50,
        /**
         * The remote store queries; no local filter on displayField
         * @member {Boolean} useFilter=false
         */
        useFilter: false,
        /**
         * The typeahead hint completes from the loaded page only
         * @member {Boolean} typeAhead=false
         */
        typeAhead: false,
        /**
         * One request per pause in typing
         * @member {Number} filterDelay=300
         */
        filterDelay: 300,
        /**
         * Must stay null: the field builds its JmapStore from entity and jmapFilter
         * @member {Object|null} store=null
         */
        store: null,
        /**
         * Dialog that creates a new entity: the class or () => import() of its module
         * @member {Function|null} createDialog=null
         */
        createDialog: null,
        /**
         * Values of the new entity, or a function(field) returning them
         * @member {Object|Function|null} createValues=null
         */
        createValues: null,
        /**
         * Create permission: false hides the "+"
         * @member {Boolean} mayCreate_=true
         */
        mayCreate_: true,
        /**
         * Plain text of an entity instead of its displayField: entity => String (see the class docs)
         * @member {Function|null} displayRenderer=null
         */
        displayRenderer: null,
        /**
         * Options of the drop-down list, a GO.list.TextList unless it names another module
         * @member {Object} listConfig={module: TextList}
         */
        listConfig: {module: TextList},
        errorTextNoMatch: data => t('No match') + ': ' + data.input,
        width: null
    }

    /**
     * Counts doFilter() calls: only the last one opens the picker
     * @member {Number} filterGeneration=0
     */
    filterGeneration = 0
    /**
     * The text the store was last queried with
     * @member {String|undefined} lastQuery
     */
    lastQuery = undefined
    /**
     * Counts value resolutions (Entity/get of a preset id)
     * @member {Number} resolveGeneration=0
     */
    resolveGeneration = 0
    /**
     * Values whose displayField already is their text (placeholder, remoteText): no displayRenderer
     * @member {WeakSet} textValues
     */
    textValues = new WeakSet()

    /**
     * @summary Creates the store: a JsonStore with `url`, else a JmapStore of the entity.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.filterName ??= me.url ? 'query' : 'text';

        // JmapStore only: a url store gets no relations
        const rels = me.url ? [] : me.relations || [];

        me.store = Neo.create({
            ...me.url
                ? {module: JsonStore, url: me.url, baseParams: {...me.baseParams}}
                : {module: JmapStore, entity: me.entity, jmapFilter: {...me.jmapFilter}, jmapSort: me.jmapSort, queryArgs: me.queryArgs, properties: me.properties, relations: me.relations},
            keyProperty: me.valueField,
            // records keep model fields only: the list renders the other properties too (avatars)
            model     : {
                fields: [
                    {name: me.valueField},
                    {name: me.displayField, type: 'String'},
                    ...(me.properties || [])
                        .filter(name => name !== me.valueField && name !== me.displayField)
                        .map(name => ({name})),
                    // a relation path such as 'customFields.user' lands on its top-level property
                    // `{name, limit}` puts the count of all in `_meta`, as on a value lookup
                    ...[...new Set([...rels.map(rel => (rel.name || rel).split('.')[0]), ...rels.some(rel => rel.limit) ? ['_meta'] : []])]
                        .filter(name => name !== me.valueField && name !== me.displayField && !me.properties?.includes(name))
                        .map(name => ({name}))
                ]
            },
            pageSize  : me.pageSize,
            scrollLoad: true
        });

        // created here: destroyed here
        me.ownJmapStore = me.store;

        me.displayRenderer && (me.listConfig = {...me.listConfig, displayRenderer: me.displayRenderer});

        if (me.createDialog) {
            me.triggers = [...me.triggers, CreateTrigger];
            me.afterSetMayCreate(me.mayCreate)
        }
    }

    /**
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMayCreate(value, oldValue) {
        const trigger = this.getTrigger('create');
        trigger && (trigger.hidden = this.readOnly || trigger.getHiddenState())
    }

    /**
     * Opens createDialog for a new entity and selects it once saved
     * @returns {Promise<Object|null>} the window, null without createDialog
     */
    async openCreateDialog() {
        let me     = this,
            dialog = me.createDialog,
            values = me.createValues;

        if (!dialog || !me.mayCreate || me.readOnly) {
            return null
        }

        // a class, or () => import() of its module
        dialog.isClass || (dialog = (await dialog()).default);

        // destroyed, or the permission went while the module loaded
        if (me.isDestroyed || !me.mayCreate || me.readOnly) {
            return null
        }

        me.pickerIsMounted && me.hidePicker();

        const win = Neo.create(dialog, {
            appName : me.appName,
            windowId: me.windowId,
            values  : {...(typeof values === 'function' ? values(me) : values)}
        });

        win.on('save', () => {
            if (me.isDestroyed) {
                return
            }

            // the loaded pages miss the new entity: query again on the next open
            me.lastQuery = null;
            me.value     = win.form.currentId
        });

        return win
    }

    destroy(...args) {
        const store = this.ownJmapStore;

        super.destroy(...args);
        store && !store.isDestroyed && store.destroy()
    }

    /**
     * @summary Changes the extra query filter (e.g. another address book; with `url` the baseParams) and queries again when loaded
     * or loading: the answer of the old filter is dropped and a doFilter() waiting for it
     * opens nothing (the rows may belong to the old filter, e.g. another vessel)
     * @param {Object} filter conditions to merge, undefined removes one
     * @returns {Promise<void>}
     */
    async setJmapFilter(filter) {
        let me = this;

        me.url ? (me.baseParams = {...me.baseParams, ...filter}) : (me.jmapFilter = {...me.jmapFilter, ...filter});
        // a doFilter() still running opens nothing
        me.filterGeneration++;

        if (me.store.isLoaded || me.store.isLoading) {
            // the rows are the old filter's: an open before the new answer (or after it failed) queries again
            me.store.isLoaded = false;
            me.pickerIsMounted && me.hidePicker();
            await me.store.setFilter(filter).catch(() => {})
        } else {
            Object.assign(me.url ? me.store.baseParams : me.store.jmapFilter, filter)
        }
    }

    /**
     * A listConfig without its own list class keeps GO.list.TextList (escaped text)
     * @param {Object|null} value
     * @param {Object|null} oldValue
     * @returns {Object}
     */
    beforeSetListConfig(value, oldValue) {
        return super.beforeSetListConfig(comboListConfig(value), oldValue)
    }

    /**
     * @summary Ids resolve to the loaded record or, until Entity/get answers, to a
     * placeholder that already submits the id.
     * @param {Number|Object|String|null} value
     * @param {Number|Object|String|null} oldValue
     * @returns {Object|null}
     * @protected
     */
    beforeSetValue(value, oldValue) {
        let me = this,
            {displayField, valueField} = me,
            record;

        me.resolveGeneration++;

        if (value === null || value === undefined || value === '') {
            return null
        }

        // record or entity object
        if (typeof value === 'object') {
            return value
        }

        if (!me.ownJmapStore) {
            // construction: the store is created in construct(), a store of neo's ComboBox may be there before
            me.pendingValue = value;
            return null
        }

        record = me.store.get(value);

        if (record) {
            return record
        }

        me.resolveValue(value);

        return me.textValue({[valueField]: value, [displayField]: ''})
    }

    /**
     * @summary Marks a value whose displayField is shown as it is, without displayRenderer
     * @param {Object} value
     * @returns {Object} value
     * @protected
     */
    textValue(value) {
        this.textValues.add(value);
        return value
    }

    /**
     * @summary The input shows displayRenderer(value) when set
     * @param {Object|null} value
     * @protected
     */
    updateInputValueFromValue(value) {
        let me = this;

        if (me.displayRenderer && value && typeof value === 'object' && !me.textValues.has(value)) {
            me.inputValue = String(me.displayRenderer(value) ?? '');
            return
        }

        super.updateInputValueFromValue(value)
    }

    /**
     * @summary Fetches the display text of a preset id
     * @param {Number|String} id
     * @protected
     */
    async resolveValue(id) {
        let me         = this,
            generation = me.resolveGeneration,
            entity;

        try {
            entity = me.url ? await me.resolveLegacyValue(id) : (await client.get(me.entity, [id], me.properties))[0];
            // destroyed, or the value changed meanwhile: no relation request
            if (!me.isCurrentResolve(generation, id)) {
                return
            }
            // a failed relation still shows the entity
            entity && me.relations?.length && !me.url && await relations.get(me.entity, [entity], me.relations)
                .catch(e => console.warn('JmapComboBox: cannot resolve relations', me.entity, e));
        } catch (e) {
            console.warn('JmapComboBox: cannot load', me.entity || me.url, id, e);
            return
        }

        if (!me.isCurrentResolve(generation, id)) {
            return
        }

        // the value stays, so a save keeps it; a legacy url row may only be off the first page: its id
        me.showResolvedValue(entity || me.textValue({[me.valueField]: id, [me.displayField]: me.url ? String(id) : t('Not found or no access!')}))
    }

    /**
     * @summary False when the field was destroyed or its value changed while resolveValue() waited
     * @param {Number} generation resolveGeneration when the resolution started
     * @param {Number|String} id
     * @returns {Boolean}
     * @protected
     */
    isCurrentResolve(generation, id) {
        return !this.isDestroyed && generation === this.resolveGeneration && this._value?.[this.valueField] === id
    }

    /**
     * @summary A preset id with `url`: remoteText (once, for this id), else its row of the first page
     * @param {Number|String} id
     * @returns {Promise<Object|null>}
     * @protected
     */
    async resolveLegacyValue(id) {
        let me      = this,
            {store} = me,
            text    = me.remoteText;

        if (text != null) {
            me.remoteText = null;
            return me.textValue({[me.valueField]: id, [me.displayField]: text})
        }

        if (store.isLoading) {
            // a query runs (an earlier preset id, typing): its rows may hold this id
            await new Promise(resolve => {
                const done = () => {store.un({load: done, loadError: done}); resolve()};
                store.on({load: done, loadError: done})
            })
        } else if (!store.isLoaded) {
            await store.load()
        }

        return store.get(id) || null
    }

    /**
     * @summary The display text of a preset id (ExtJS setRemoteText()), e.g. from remoteComboTexts of a
     * legacy form load: shown now for an id that is not a loaded row, else kept for the next preset id
     * @param {String} text
     */
    setRemoteText(text) {
        let me = this,
            id = me._value?.[me.valueField];

        if (id == null) {
            me.remoteText = text;
            return
        }

        if (!me.store.get(id)) {
            me.resolveGeneration++; // a running resolveValue() keeps this text
            me.showResolvedValue(me.textValue({...me._value, [me.displayField]: text}))
        }
    }

    /**
     * @summary Silent: the value (id) is unchanged, only its text arrived
     * @param {Object} value
     * @protected
     */
    showResolvedValue(value) {
        let me = this;

        me._value = value;

        me.programmaticValueChange = true;
        me.updateInputValueFromValue(me._value);
        me.programmaticValueChange = false;
        // neo's afterSetInputValue() flushes the input only through a changed cls (none with a placeholderText)
        me.update()
    }

    onConstructed() {
        super.onConstructed();

        let me = this;

        if (me.pendingValue != null) {
            const value = me.pendingValue;
            me.pendingValue = null;
            me.value = value
        }
    }

    /**
     * Queries the server with the typed text, then shows the result
     * @param {String|null} value null: no text filter (picker trigger)
     * @protected
     */
    async doFilter(value) {
        let me         = this,
            {store}    = me,
            generation = ++me.filterGeneration,
            query      = value || undefined;

        // loading: the rows are not those of lastQuery yet
        if (!store.isLoaded || store.isLoading || query !== me.lastQuery) {
            me.lastQuery = query;

            try {
                // null: a newer load (filter, push) replaced this one, the rows may be older
                if (await store.setFilter({[me.filterName]: query}) === null) {
                    return
                }
            } catch (e) {
                // the rows are not of this text: the next open queries again
                me.lastQuery = null;
                console.warn('JmapComboBox query failed', e);
                return
            }
        }

        // destroyed, typing went on meanwhile, or focus left the field (the picker closed)
        if (me.isDestroyed || generation !== me.filterGeneration || !me.containsFocus) {
            return
        }

        if (me.listStore.getCount()) {
            me.showPicker();
            me.addScrollListener();

            let {list}           = me,
                {selectionModel} = list,
                id               = me.value?.[me.valueField],
                record           = id != null ? me.listStore.get(id) : null,
                index            = record ? me.listStore.indexOf(record) : -1;

            // silent: deselectAll() fires "noChange", which closes the picker (ComboBox)
            selectionModel.suspendEvents = true;
            record ? selectionModel.select(record) : selectionModel.deselectAll();
            selectionModel.suspendEvents = false;

            list._focusIndex = -1; // silent update to ensure afterSetFocusIndex() always gets called
            list.focusIndex  = index > -1 ? index : 0
        } else {
            me.picker?.hide()
        }
    }

    /**
     * The value may be a plain entity object, not a record of the list
     * @param {Object|null} value
     * @param {Object|null} oldValue
     * @protected
     */
    afterSetValue(value, oldValue) {
        let me = this;

        me.programmaticValueChange = true;
        // skip ComboBox.afterSetValue(): it selects the value object in the list
        Object.getPrototypeOf(ComboBox.prototype).afterSetValue.call(me, value, oldValue);
        me.programmaticValueChange = false
    }

    /**
     * @see clearCombo()
     */
    clear() {
        clearCombo(this, () => super.clear())
    }

    /**
     * Typing empties the value silently (neo.mjs updateValueFromInputValue()), so a field whose record was erased and
     * left empty sees no change when it commits null. This fires that change, from the record the typing started from
     * (userChange already fired while typing, from onInputValueChange()).
     * @param {Object} data
     * @protected
     */
    onFocusLeave(data) {
        let me     = this,
            before = me.valueBeforeInput;

        super.onFocusLeave(data);

        if (before && !me.value) {
            me.fireChangeEvent(null, before)
        }
    }

    /**
     * @returns {Number|String|null}
     */
    getSubmitValue() {
        return this.value?.[this.valueField] ?? null
    }

    /**
     * Next page when the list is scrolled to its end (GOUI scrollLoad)
     * @protected
     */
    addScrollListener() {
        let me = this;

        if (me.scrollListenerAdded || !me.picker) {
            return
        }

        me.scrollListenerAdded = true;
        me.picker.addDomListeners({scroll: me.onPickerScroll, scope: me})
    }

    /**
     * @param {Object} data
     * @protected
     */
    async onPickerScroll(data) {
        let me      = this,
            {store} = me,
            id      = data.target?.id;

        if (!id || !store.hasMore() || store.isLoading) {
            return
        }

        const {clientHeight, scrollHeight} = await Neo.main.DomAccess.getScrollingDimensions({id, windowId: me.windowId});

        if (data.scrollTop + clientHeight >= scrollHeight - 40) {
            store.loadMore().catch(() => {})
        }
    }
}

export default Neo.setupClass(JmapComboBox);
