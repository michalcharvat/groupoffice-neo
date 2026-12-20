import ComboBox  from '../../node_modules/neo.mjs/src/form/field/ComboBox.mjs';
import Trigger   from '../../node_modules/neo.mjs/src/form/field/trigger/Base.mjs';
import JmapStore from '../data/JmapStore.mjs';
import relations from '../Relations.mjs';
import JsonStore from '../data/JsonStore.mjs';
import TextList, {comboListConfig} from '../list/TextList.mjs';
import client    from '../jmap/Client.mjs';
import clearCombo from './clearCombo.mjs';
import {notifyError} from '../Notify.mjs';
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
 *
 * - `allowNew` (classic go.form.ComboBox allowNew; entity combos only): typed text that is no entry's text puts
 *   "Create new: <text>" above the list; a click on it, or Enter when nothing matches, creates the entity with the
 *   text in displayField (plus the values of an `allowNew` object) and selects it. With a `createDialog` that
 *   dialog opens with those values instead. `mayCreate = false` offers nothing.
 *
 *     {module: ComboBox, name: 'pierId', entity: 'AmdEsbJobsPier', allowNew: {companyId: 5}}
 *
 * - `minChars` (classic minChars): typed text shorter than that does not query; the trigger still lists all.
 *
 * - `selectOnFocus` (every text field, form/textSelectOnFocus.mjs): entering the field selects its text.
 *
 * - Event `valueNotFound` {component, value} (classic `valuenotfound`): a preset id of an entity combo that Entity/get
 *   does not return (deleted, no access). The field shows "Not found or no access!" first; a listener may clear it.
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
        /**
         * true or the extra values of the new entity: typed text can create one (see the class docs)
         * @member {Boolean|Object|null} allowNew=null
         */
        allowNew: null,
        /**
         * Typed characters before a query (classic minChars), 0: from the first
         * @member {Number} minChars=0
         */
        minChars: 0,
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
     * Called with the record the user picks and the field (ExtJS "beforeselect" listener); false keeps the pick
     * from happening: the value stays and the list stays open. E.g. `beforeSelect: record => record.active !== false`
     * (with `active` in `properties` when those are set)
     * @member {Function|null} beforeSelect=null
     */
    beforeSelect = null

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

        // allowNew: Enter on "Create new" only (a keys binding would keep every combo from submitting its dialog)
        me.addDomListeners({keydown: me.onCreateKeyDown, scope: me});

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
        trigger && (trigger.hidden = this.readOnly || trigger.getHiddenState());
        // an open "Create new" goes with the permission
        !value && this.list && (this.list.createText = null)
    }

    /**
     * @summary A read-only field offers no "Create new" (allowNew)
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetReadOnly(value, oldValue) {
        super.afterSetReadOnly(value, oldValue);
        value && this.list && (this.list.createText = null)
    }

    /**
     * Opens createDialog for a new entity and selects it once saved
     * @param {Object} [extraValues] values on top of createValues (allowNew: the typed text)
     * @returns {Promise<Object|null>} the window, null without createDialog
     */
    async openCreateDialog(extraValues) {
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
            values  : {...(typeof values === 'function' ? values(me) : values), ...extraValues}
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

    /**
     * @summary Creates the entity of the typed text (allowNew) and selects it; with createDialog that dialog opens
     * with the text instead. A failure is notified and changes nothing.
     * @param {String} text
     * @returns {Promise<void>}
     */
    async createFromText(text) {
        let me       = this,
            values   = {...Neo.typeOf(me.allowNew) === 'Object' ? me.allowNew : {}, [me.displayField]: text},
            input    = me.lastManualInput,
            picked   = false,
            onSelect = () => { picked = true },
            created;

        // one at a time: a double click or Enter must not create twice
        if (me.creating || !me.mayAllowNew() || !text) {
            return
        }

        me.creating = true;
        me.list && (me.list.createText = null);
        me.pickerIsMounted && me.hidePicker();

        try {
            if (me.createDialog) {
                await me.openCreateDialog(values);
                return
            }

            me.on('select', onSelect);

            try {
                created = (await client.set(me.entity, {create: {new: values}})).created.new
            } catch (e) {
                me.isDestroyed || notifyError(me, e);
                return
            }

            if (!me.isDestroyed) {
                // the loaded pages miss the new entity: query again on the next open
                me.lastQuery = null;
                // a record picked or text typed meanwhile stays; leaving the field (forceSelection) does not count
                !picked && me.lastManualInput === input && (me.value = created.id)
            }
        } finally {
            me.creating = false;
            me.isDestroyed || me.un('select', onSelect)
        }
    }

    /**
     * @summary allowNew is on and the user may create: an entity combo, mayCreate, not read-only
     * @returns {Boolean}
     * @protected
     */
    mayAllowNew() {
        const me = this;

        return !!me.allowNew && !me.url && me.mayCreate && !me.readOnly
    }

    /**
     * @summary The text of a list record as the list shows it (displayRenderer or displayField)
     * @param {Object} record
     * @returns {String}
     * @protected
     */
    recordText(record) {
        const me = this;

        return String((me.displayRenderer ? me.displayRenderer(record) : record[me.displayField]) ?? '')
    }

    /**
     * @summary The text the list offers to create (allowNew): typed text that is no record's text, else null.
     * shortcut: only the loaded page is compared, an exact name beyond it is offered again (the server creates a
     * duplicate); ask the server for an exact match when that bites.
     * @param {String|undefined} query
     * @returns {String|null}
     * @protected
     */
    newText(query) {
        const me   = this,
              text = query?.trim();

        if (!text || !me.mayAllowNew()) {
            return null
        }

        const lower = text.toLocaleLowerCase();

        return me.listStore.items.some(record => me.recordText(record).trim().toLocaleLowerCase() === lower) ? null : text
    }

    /**
     * @summary The drop-down, listening to its "Create new: …" item (allowNew), its rows lined up with the field
     * @returns {Neo.list.Base}
     * @protected
     */
    createPickerComponent() {
        const me   = this,
              list = super.createPickerComponent();

        list.on('createClick', ({text}) => me.createFromText(text));
        // the rows' text under the field's (Picker.scss): neo pads an inline-label input wider
        list.toggleCls('go-picker-label-outside', me.labelPosition !== 'inline');

        return list
    }

    /**
     * @summary The text Enter creates: the open list offers only "Create new: …" (allowNew), else null
     * @returns {String|null}
     * @protected
     */
    enterCreateText() {
        const me = this;

        return me.pickerIsMounted && !me.listStore.getCount() && me.list?.createText || null
    }

    /**
     * @summary Enter creates the offered entry when the list has nothing else (allowNew)
     * @param {Object} data neo keydown event
     * @protected
     */
    onCreateKeyDown({altKey, ctrlKey, key, keyCode, metaKey, shiftKey}) {
        // not a modified Enter, nor the one confirming an IME composition (keyCode 229), as submitOnEnter
        const text = key === 'Enter' && keyCode !== 229 && !(altKey || ctrlKey || metaKey || shiftKey) && this.enterCreateText();

        text && this.createFromText(text)
    }

    /**
     * @summary The dialog does not submit on the Enter that creates (form/submitOnEnter.mjs)
     * @returns {Boolean}
     */
    ownsEnterKey() {
        return !!(this.creating || this.enterCreateText())
    }

    /**
     * @summary Typed text below minChars (or cleared) drops a query still running for longer text at once, before
     * the buffered filter runs: its result must not open the list. With allowNew any typing drops it and the
     * "Create new" of the old text: a late answer must not offer to create text that is gone.
     * @param {String} inputValue
     * @protected
     */
    updateValueFromInputValue(inputValue) {
        const me    = this,
              typed = !me.programmaticValueChange,
              short = typed && me.minChars > 0 && String(inputValue ?? '').trim().length < me.minChars;

        super.updateValueFromInputValue(inputValue);

        if (short || (typed && me.allowNew)) {
            ++me.filterGeneration;
            me.list && (me.list.createText = null);
            short && me.picker?.hide()
        }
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
        me.showResolvedValue(entity || me.textValue({[me.valueField]: id, [me.displayField]: me.url ? String(id) : t('Not found or no access!')}));

        entity || me.url || me.fire('valueNotFound', {component: me, value: id})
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
        // classic minChars: typing already dropped the queries of longer text (updateValueFromInputValue()); this
        // late buffered call leaves a trigger's list alone
        if (value && String(value).trim().length < this.minChars) {
            return
        }

        let me         = this,
            {store}    = me,
            generation = ++me.filterGeneration,
            query      = value || undefined,
            createText;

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

        createText = me.newText(query);

        if (me.listStore.getCount() || createText) {
            me.showPicker();
            me.addScrollListener();
            me.list.createText = createText;

            let {list} = me,
                index      = me.selectValueInList();

            list._focusIndex = -1; // silent update to ensure afterSetFocusIndex() always gets called
            // only "Create new: …" (allowNew): no item to focus
            me.listStore.getCount() && (list.focusIndex = index > -1 ? index : 0)
        } else {
            me.picker?.hide()
        }
    }

    /**
     * Marks the value's record in the list, silently
     * @returns {Number} its index, -1: not in the list
     * @protected
     */
    selectValueInList() {
        let me               = this,
            {selectionModel} = me.list,
            id               = me.value?.[me.valueField],
            record           = id != null ? me.listStore.get(id) : null;

        // silent: deselectAll() fires "noChange", which closes the picker (ComboBox)
        selectionModel.suspendEvents = true;
        record ? selectionModel.select(record) : selectionModel.deselectAll();
        selectionModel.suspendEvents = false;

        return record ? me.listStore.indexOf(record) : -1
    }

    /**
     * Asks beforeSelect() first: false keeps the value and the open list
     * @param {Object} data
     * @protected
     */
    async onListItemSelectionChange(data) {
        let me       = this,
            selected = data.selection?.[0];

        if (me.beforeSelect && selected != null) {
            let {list} = me,
                record = selected;

            if (typeof selected === 'string') {
                const id = list.getItemRecordId(selected);
                record = me.listStore.get(id) || (list.useInternalId ? me.listStore.items.find(r => list.getRecordId(r) === id) : null)
            }

            if (record && me.beforeSelect(record, me) === false) {
                me.selectValueInList();
                return
            }
        }

        return super.onListItemSelectionChange(data)
    }

    /**
     * @summary Loads the store and takes its first record as the value (ExtJS selectFirst()).
     * A load still running is replaced, so the first record is of the current filter.
     * @returns {Promise<Object|null>} the record (ExtJS: its id), null when the store has none
     */
    async selectFirst() {
        let me = this;

        if (me.isDestroyed) {
            return null
        }

        const {store} = me;

        // null: a newer load replaced this one, take the first record of that one
        if ((!store.isLoaded || store.isLoading) && await store.load() === null) {
            return me.selectFirst()
        }

        const record = me.isDestroyed ? null : store.getAt(0) || null;

        record && (me.value = record);
        return record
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
            before = me.valueBeforeInput,
            active = me.forceSelection && !me.value && me.beforeSelect && me.listStore.get(me.activeRecordId);

        // forceSelection takes the focused record on leave: not one beforeSelect() refuses
        active && me.beforeSelect(active, me) === false && (me.activeRecordId = null);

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
            await store.loadMore().catch(() => {});
            // an exact name on the new page needs no "Create new"
            !me.isDestroyed && me.list?.createText && (me.list.createText = me.newText(me.list.createText))
        }
    }
}

export default Neo.setupClass(JmapComboBox);
