import ChipsField from './ChipsField.mjs';
import MenuList   from '../menu/List.mjs';
import client     from '../jmap/Client.mjs';
import {fmt, t}   from '../Translate.mjs';
import {notifyError} from '../Notify.mjs';

/**
 * @summary GOUI AutocompleteChips over a JMAP entity: the value is an array of entity ids shown
 * as chips with their names. The ▾ button lists the entities (filtered by the typed
 * text, the chosen ones left out as in GO 26) in a menu (also ArrowDown in the input); a
 * click adds one. Enter adds the first match of the text.
 *
 * Named after ExtJS go.form.Chips; it works like GOUI AutocompleteChips.
 *
 *     {module: Chips, name: 'categories', entity: 'TaskCategory', labelText: t('Categories')}
 *
 * options lists local records instead of an entity (ExtJS comboStore), e.g. the options of a
 * Multi select custom field; one with `enabled: false` keeps its chip but is not offered:
 *
 *     {module: Chips, name: 'colors', displayField: 'text', options: [{id: 1, text: 'Red'}]}
 *
 * multiSelect (GOUI `rowSelectionConfig: {multiSelect: true}`): the menu lists the chosen ones too, each with a
 * check box; it stays open while the user ticks and unticks, and on close the ticked ones are added and the
 * unticked ones removed (values not in the menu stay):
 *
 *     {module: Chips, name: 'categories', entity: 'TaskCategory', multiSelect: true}
 *
 * setJmapFilter() changes the offered entities (e.g. the categories of the chosen list).
 *
 * queryArgs adds Entity/query arguments (e.g. {viewType: 'combo'}); displayRenderer(entity)
 * gives the text of a chip and menu entry instead of displayField.
 *
 * colorField colours each chip by a property of its entity (ChipsField `{text, color}`).
 *
 * createNew (classic ComboBox allowNew): the menu offers "Create '…'" for any typed text, also
 * when entries match; Enter creates unless an entry has exactly that name. It is called when
 * the user picks it, so it reads the host's current values (e.g. the chosen company):
 *
 *     {module: Chips, name: 'tagIds', entity: 'Tag', colorField: 'color',
 *      createNew: async text => {
 *          const {created} = await client.set('Tag', {create: {n: {name: text, companyId: me.companyId}}});
 *          return created.n.id
 *      }}
 */
class Chips extends ChipsField {
    static config = {
        className: 'GO.form.Chips',
        ntype    : 'go-chips',
        baseCls  : ['go-field', 'go-chipsfield', 'go-chips'],
        /**
         * JMAP entity, e.g. "TaskCategory"
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * Local records [{id, <displayField>, enabled}] instead of the entity, null: query the entity
         * @member {Object[]|null} options=null
         */
        options: null,
        /**
         * Property with the chip text
         * @member {String} displayField='name'
         */
        displayField: 'name',
        /**
         * Extra Entity/query filter
         * @member {Object} jmapFilter={}
         */
        jmapFilter: {},
        /**
         * @member {Object[]} jmapSort=[]
         */
        jmapSort: [],
        /**
         * Extra Entity/query arguments, e.g. {viewType: 'combo'}
         * @member {Object|null} queryArgs=null
         */
        queryArgs: null,
        /**
         * entity => plain text of a chip and menu entry instead of its displayField (list the
         * properties it reads in `properties`), null: displayField
         * @member {Function|null} displayRenderer=null
         */
        displayRenderer: null,
        /**
         * Entity/get properties, null: id and displayField (an AclItemEntity such as Contact
         * also needs the property its permissions come from, e.g. addressBookId)
         * @member {String[]|null} properties=null
         */
        properties: null,
        /**
         * Entries in the menu
         * @member {Number} limit=50
         */
        limit: 50,
        /**
         * (record) => value of a picked entity, null: its id (GOUI pickerRecordToValue)
         * @member {Function|null} pickerRecordToValue=null
         */
        pickerRecordToValue: null,
        /**
         * async (records) => muted text per menu entry, e.g. the address book of each
         * organization so equal names can be told apart; null: none
         * @member {Function|null} recordDetails=null
         */
        recordDetails: null,
        /**
         * Entity property with the chip background (hex), null: plain chips
         * @member {String|null} colorField=null
         */
        colorField: null,
        /**
         * async (text, field) => id (or value) of a new entity named text, null: no create;
         * returning null creates nothing
         * @member {Function|null} createNew=null
         */
        createNew: null,
        /**
         * Check boxes in the menu, which stays open; applied when it closes (GOUI multiSelect list)
         * @member {Boolean} multiSelect=false
         */
        multiSelect: false
    }

    /** @member {GO.menu.List|null} menu=null */
    menu = null

    /**
     * @summary Defaults of chipEntity, chipRenderer and textInputToValue from the entity.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        // clickable: a chip opens its entity (a picked value other than the id brings its own)
        me.chipEntity ??= id => me.entity && id !== null && typeof id !== 'object' ? {entity: me.entity, id} : null;

        me.chipRenderer ??= async id => {
            const record = me.options
                ? me.options.find(o => String(o.id) === String(id))
                : (await client.get(me.entity, [String(id)], me.getProperties()))[0];
            // the id stays in the value, so a save keeps it
            return {text: record ? me.recordText(record) ?? '#' + id : t('Not found or no access!'), color: me.colorField ? record?.[me.colorField] : null}
        };

        // a value given at construction was set before the renderer existed: its chips show the raw ids
        if (!config.chipRenderer && me.value?.length) {
            me.chipTexts.clear();
            me.chipColors.clear();
            me.resolveTexts()
        }

        // Enter / "," : the first entity matching the text that is not chosen yet (as the menu);
        // with createNew one of exactly that name, else a new one
        me.textInputToValue ??= async text => {
            const generation = me.valueGeneration,
                  chosen     = new Set((me.value || []).map(v => me.valueKey(v))),
                  records    = await me.query(text, me.createNew ? me.limit : 1 + chosen.size),
                  lower      = text.toLowerCase(),
                  record  = me.createNew
                      ? records.find(r => String(r[me.displayField] ?? '').toLowerCase() === lower)
                      : records.find(r => !chosen.has(me.valueKey(me.recordToValue(r))));

            if (!record) {
                // shortcut: an exact match beyond the first `limit` hits is not seen and gets created again
                // a reset or load meanwhile drops the text: create nothing for it
                return me.createNew && generation === me.valueGeneration ? me.createEntity(text) : null
            }

            return me.rememberRecord(record)
        }
    }

    /**
     * @summary Entity/get and query properties: the configured ones, else id, displayField and colorField.
     * @returns {String[]}
     * @protected
     */
    getProperties() {
        let me = this;

        return [...new Set([...(me.properties || ['id', me.displayField]), me.colorField].filter(Boolean))]
    }

    /**
     * @summary Text of an entity: displayRenderer(record) when set, else its displayField.
     * @param {Object} record
     * @returns {String|undefined}
     * @protected
     */
    recordText(record) {
        return this.displayRenderer ? this.displayRenderer(record) : record[this.displayField]
    }

    /** lower-case text → pending createNew(): Enter and the menu entry create it once */
    pendingCreates = new Map()

    /**
     * @summary Keeps the chip text and colour of a fetched entity, so its chip needs no Entity/get.
     * @param {Object} record
     * @returns {*} its value
     * @protected
     */
    rememberRecord(record) {
        let me    = this,
            value = me.recordToValue(record);

        me.setChip(value, {text: me.recordText(record) ?? '', color: me.colorField ? record[me.colorField] : null});
        return value
    }

    /**
     * @summary Creates an entity from the typed text (createNew); the user sees why it failed.
     * @param {String} text
     * @returns {Promise<*>} its value, null when nothing was created
     * @protected
     */
    createEntity(text) {
        let me  = this,
            key = text.toLowerCase();

        if (!me.pendingCreates.has(key)) {
            me.pendingCreates.set(key, (async () => {
                try {
                    return (await me.createNew(text, me)) ?? null
                } catch (e) {
                    me.isDestroyed || notifyError(me, e);
                    return null
                } finally {
                    me.pendingCreates.delete(key)
                }
            })())
        }

        return me.pendingCreates.get(key)
    }

    /**
     * @summary The "Create '…'" menu entry: creates the entity and adds its chip.
     * @param {String} text
     * @protected
     */
    async createFromMenu(text) {
        let me = this;

        me.inputText = '';
        // back to the input now: after a slow create the user may have moved on
        me.focus(me.id + '__input');
        await me.addTexts([text], () => me.createEntity(text))
    }

    /**
     * @param {Object} record
     * @returns {*} the value of a picked entity
     * @protected
     */
    recordToValue(record) {
        return this.pickerRecordToValue ? this.pickerRecordToValue(record) : record.id
    }

    /** bumped by setJmapFilter() and every showMenu(): only the latest query shows */
    queryGeneration = 0

    destroy(...args) {
        this.closeMenu();
        super.destroy(...args)
    }

    /**
     * @param {Object} filter replaces jmapFilter
     */
    setJmapFilter(filter) {
        this.jmapFilter = {...filter};
        // a pending or open menu shows entities of the old filter
        this.queryGeneration++;
        this.closeMenu()
    }

    /**
     * isDestroyed is undefined on live neo instances: test for truthy
     * @protected
     */
    closeMenu() {
        const menu = this.menu;

        this.menu = null;

        if (menu && !menu.isDestroyed) {
            // multiSelect: the ticks count also when the menu is closed by code (setJmapFilter())
            const onClose = menu.onClose;

            menu.onClose = null;
            onClose?.();
            menu.destroy()
        }
    }

    /**
     * @summary Entity/query + get of the entities matching a text, within jmapFilter.
     * @param {String} text
     * @param {Number} limit
     * @returns {Promise<Object[]>}
     * @protected
     */
    async query(text, limit) {
        let me     = this,
            filter = {...me.jmapFilter};

        if (me.options) {
            const lower = (text || '').toLowerCase();

            return me.options
                .filter(o => o.enabled !== false && String(me.recordText(o) ?? '').toLowerCase().includes(lower))
                .slice(0, limit)
        }

        text && (filter = {operator: 'AND', conditions: [filter, {text}]});

        const {list} = await client.queryGet(me.entity, {
            filter,
            sort      : me.jmapSort,
            limit,
            properties: me.getProperties(),
            queryArgs : me.queryArgs
        });

        return list
    }

    createControl() {
        let me      = this,
            control = super.createControl();

        if (!me.readOnly && !me.disabled) {
            control.push({
                tag  : 'button',
                type : 'button',
                cls  : ['go-chips-trigger'],
                title: t('Show options'),
                cn   : [{tag: 'i', cls: ['go-icon'], text: 'expand_more'}]
            })
        }

        return control
    }

    /**
     * @summary ArrowDown in the input opens the menu: it takes the focus, so the arrow keys,
     * Enter and Escape work in it.
     * @param {Object} data
     */
    onKeyDown(data) {
        let me = this;

        if (data.key === 'ArrowDown' && !me.readOnly && !me.disabled) {
            // Backspace after the menu must not remove a chip chosen before
            me.clearChipSelection();
            me.showMenu();
            return
        }

        super.onKeyDown(data)
    }

    onBoxClick(data) {
        if (data.path.some(node => node.cls?.includes('go-chips-trigger'))) {
            this.showMenu();
            return
        }

        super.onBoxClick(data)
    }

    /**
     * @summary Shows the menu of the entities not chosen yet: a click adds one.
     */
    async showMenu() {
        let me         = this,
            generation = ++me.queryGeneration,
            text       = me.inputText.trim(),
            records, details;

        if (me.readOnly || me.disabled) {
            return
        }

        // the chosen ones are left out (GO 26 go.form.Chips): ask for that many more; multiSelect ticks them instead
        const chosen = new Set((me.value || []).map(v => me.valueKey(v))),
              extra  = me.multiSelect ? 0 : chosen.size;

        try {
            records = (await me.query(text, me.limit + extra))
                .filter(record => me.multiSelect || !chosen.has(me.valueKey(me.recordToValue(record))))
                .slice(0, me.limit)
        } catch (e) {
            console.error('AutocompleteChips', e);
            return
        }

        // the details are extra: the menu shows without them when they fail
        try {
            details = (me.recordDetails && await me.recordDetails(records)) || []
        } catch (e) {
            console.error('AutocompleteChips details', e);
            details = []
        }

        if (me.isDestroyed || generation !== me.queryGeneration) {
            return
        }

        // measured once the rows are there (the page may have scrolled meanwhile): the menu must not leave the field
        // (MenuList.dropDownMaxHeight()); under the box, over the chips below it (GO 26 combo)
        const [fieldRect, viewRect] = await me.getDomRect([me.boxId, 'document.body']).catch(() => null) || [];

        if (me.isDestroyed || generation !== me.queryGeneration) {
            return
        }

        me.closeMenu();

        const values = records.map(record => me.rememberRecord(record)),
              items  = records.map((record, index) => ({
                  text   : String(me.recordText(record) ?? ''),
                  detail : details[index] || null,
                  ...me.multiSelect
                      ? {checked: chosen.has(me.valueKey(values[index])), keepOpen: true}
                      // the search text is used up: a later Enter or flush() must not add its first match
                      : {handler: () => { me.inputText = ''; me.addValue(values[index]) }}
              }));

        me.menu = MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : me.boxId,
            align   : {edgeAlign: 't0-b0', axisLock: true},
            ...fieldRect && viewRect ? {maxHeight: MenuList.dropDownMaxHeight(fieldRect, viewRect)} : {},
            items   : [
                // first, so Enter on the opened menu creates it
                ...me.createNew && text ? [{text: fmt(t("Create '{text}'"), {text}), icon: 'add', handler: () => me.createFromMenu(text)}] : [],
                ...items.length || (me.createNew && text) ? items : [{text: t('No items to display'), disabled: true}]
            ]
        });

        if (me.multiSelect && items.length) {
            const menu    = me.menu,
                  offset  = menu.store.getCount() - items.length,
                  initial = items.map(item => item.checked);

            // the store is still there: the menu is destroyed after it closed
            menu.onClose = () => {
                menu.onClose = null;
                me.isDestroyed || me.applyChecked(values, initial, values.map((v, i) => !!menu.store.getAt(offset + i)?.checked))
            }
        }
    }

    /**
     * @summary multiSelect: adds the values ticked in the closed menu and removes the unticked ones (GOUI
     * patchValue()). Only entries whose tick the user changed count: a chip removed or added while the menu was
     * open stays so, and values that were not in the menu stay.
     * @param {Array} values the values of the menu entries
     * @param {Boolean[]} initial their tick when the menu opened
     * @param {Boolean[]} checked their tick when it closed
     * @protected
     */
    applyChecked(values, initial, checked) {
        let me      = this,
            current = me.value || [],
            changed = new Map();

        // the text only filtered the menu: a later Enter or flush() must not add its first match
        me.inputText = '';

        values.forEach((v, i) => checked[i] !== initial[i] && changed.set(me.valueKey(v), checked[i] ? v : null));

        if (!changed.size) {
            return
        }

        const next = current.filter(v => changed.get(me.valueKey(v)) !== null),
              keys = new Set(next.map(v => me.valueKey(v)));

        changed.forEach((v, key) => v !== null && !keys.has(key) && (keys.add(key), next.push(v)));

        if (next.length !== current.length || next.some((v, i) => v !== current[i])) {
            me.userChange(next)
        }
    }

    /**
     * Compare key of a value: ids as strings, objects as JSON
     * @param {*} value
     * @returns {String}
     * @protected
     */
    valueKey(value) {
        return value !== null && typeof value === 'object' ? ChipsField.key(value) : String(value)
    }

    /**
     * Adds a value (an id, or what pickerRecordToValue returns) unless it is chosen already
     * (e.g. by an Enter that finished while the menu opened)
     * @param {*} value
     */
    addValue(value) {
        let me      = this,
            current = me.value || [],
            key     = me.valueKey(value);

        current.some(v => me.valueKey(v) === key) || me.userChange([...current, value])
    }
}

export default Neo.setupClass(Chips);
