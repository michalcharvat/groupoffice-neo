import Field    from './Field.mjs';
import MenuList from '../menu/List.mjs';
import client   from '../jmap/Client.mjs';
import {t}      from '../Translate.mjs';

/** ms after the last key before the suggestions are fetched (GOUI AutocompleteField buffer) */
const BUFFER = 300;

/**
 * @summary GOUI AutocompleteField: a text box that suggests records while typing; picking one sets
 * the value (the record's id, or what pickerRecordToValue returns) and shows its text.
 * The ▾ button lists the suggestions for the current text, Enter picks the first one,
 * clearing the text clears the value.
 *
 * Over a JMAP entity:
 *
 *     {module: AutocompleteField, name: 'noteBookId', entity: 'NoteBook', labelText: t('Note book')}
 *
 * Or any source: fetch(text) returns the records, valueToText(value) the text of a value
 * that was not picked (a loaded form):
 *
 *     {module: AutocompleteField, name: 'country', fetch: async text => COUNTRIES.filter(...),
 *      displayField: 'name', valueProperty: 'code', valueToText: code => NAMES[code]}
 *
 * Free text (ExtJS editable combo with `forceSelection: false`, the trip origin of sf/drivelog): with
 * `forceSelection: false` the value is the typed text and the records only suggest; picking one puts its
 * value in, Enter keeps what was typed:
 *
 *     {module: AutocompleteField, name: 'origin', forceSelection: false, displayField: 'text', valueProperty: 'text',
 *      fetch: async text => (await places()).filter(p => p.toLowerCase().includes(text.toLowerCase())).map(text => ({text}))}
 *
 * GOUI LocationField: `multiline: true` types into a textarea as tall as its lines (Enter adds a line while no
 * suggestions show), `menuItem(record)` gives a suggestion's `detail` / `icon` besides its text, and `buttons`
 * are icon buttons after the input, each shown while its `hidden(value)` is not true (read when the box renders: a value set
 * or picked, not every typed key):
 *
 *     {module: AutocompleteField, name: 'location', forceSelection: false, multiline: true, displayField: 'address',
 *      valueProperty: 'address', fetch, menuItem: r => ({text: r.name, detail: r.address}),
 *      buttons: [{icon: 'open_in_browser', title: t('Open'), hidden: v => !/^https?:\/\//.test(v || ''), handler: v => open(v)}]}
 *
 * Keyboard: ArrowDown moves the focus into the suggestions (opening them first), where the arrow keys and Enter
 * pick one and Escape goes back to the input.
 *
 * Events: select ({record}) after a pick, besides change / userChange of the value.
 * @class GO.form.AutocompleteField
 * @extends GO.form.Field
 */
class AutocompleteField extends Field {
    static config = {
        className: 'GO.form.AutocompleteField',
        ntype    : 'go-autocompletefield',
        baseCls  : ['go-field', 'go-autocompletefield'],
        /**
         * JMAP entity, e.g. "NoteBook" (when there is no fetch)
         * @member {String|null} entity=null
         */
        entity: null,
        /**
         * Property with the shown text
         * @member {String} displayField='name'
         */
        displayField: 'name',
        /**
         * Property that becomes the value (GOUI valueProperty)
         * @member {String} valueProperty='id'
         */
        valueProperty: 'id',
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
         * Entity/get properties, null: valueProperty and displayField
         * @member {String[]|null} properties=null
         */
        properties: null,
        /**
         * Suggestions shown
         * @member {Number} limit=10
         */
        limit: 10,
        /**
         * async (text) => records, instead of the JMAP entity
         * @member {Function|null} fetch=null
         */
        fetch: null,
        /**
         * (record) => value of a picked record, null: record[valueProperty]
         * @member {Function|null} pickerRecordToValue=null
         */
        pickerRecordToValue: null,
        /**
         * async (value) => text of a value that was not picked (GOUI valueToTextField),
         * null: the entity's displayField, or the value itself
         * @member {Function|null} valueToText=null
         */
        valueToText: null,
        /**
         * @member {String} placeholder=''
         */
        placeholder: '',
        /**
         * false: the typed text is the value, the suggestions only help (ExtJS combo forceSelection)
         * @member {Boolean} forceSelection=true
         */
        forceSelection: true,
        /**
         * Most characters the input takes (input maxlength), null: no limit
         * @member {Number|null} maxLength=null
         */
        maxLength: null,
        /**
         * A textarea as tall as its lines instead of an input
         * @member {Boolean} multiline=false
         */
        multiline: false,
        /**
         * More of a suggestion's menu item than its text: record => {text, detail, icon, iconColor}, null for none
         * @member {Function|null} menuItem=null
         */
        menuItem: null,
        /**
         * Icon buttons after the input: [{icon, title, handler: value => …, hidden: value => Boolean}]
         * @member {Object[]} buttons=[]
         */
        buttons: []
    }

    /** Text in the input */
    inputText = ''
    /** bumped by every fetch: only the latest result shows */
    queryGeneration = 0
    /** bumped by value changes: drops pending texts of older values */
    textGeneration = 0
    /** @member {Number|null} bufferTimer=null */
    bufferTimer = null
    /** @member {GO.menu.List|null} menu=null */
    menu = null
    /** the text the open suggestions were fetched for */
    menuText = null
    /** timeStamp of the Escape keydown that closed the suggestions (ownsEscapeKey()) */
    escapeTimeStamp = null
    /** the value whose text the input shows, so setting it again keeps what was typed */
    shownValue = undefined

    /**
     * @summary Wires the input, the ▾ and the `buttons`, and shows the text of the value.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.addDomListeners([
            {input  : me.onInput,   delegate: '.go-autocomplete-input', scope: me},
            {keydown: me.onKeyDown, delegate: '.go-autocomplete-input', scope: me},
            {click  : me.onTriggerClick, delegate: '.go-field-trigger', scope: me},
            {click  : me.onButtonClick, delegate: '.go-autocomplete-button', scope: me}
        ]);

        me.showValueText()
    }

    destroy(...args) {
        clearTimeout(this.bufferTimer);
        this.closeMenu();
        super.destroy(...args)
    }

    afterSetValue(value, oldValue) {
        super.afterSetValue(value, oldValue);
        oldValue !== undefined && this.showValueText()
    }

    /**
     * Shows the text of the value in the input
     * @protected
     */
    async showValueText() {
        let me         = this,
            value      = me.value,
            generation = ++me.textGeneration;

        if (Neo.isEqual(value, me.shownValue)) {
            return
        }

        me.shownValue = value;

        if (value === null || value === undefined || value === '') {
            me.setInputText('');
            return
        }

        let text;

        try {
            text = await me.textOf(value)
        } catch (e) {
            text = null
        }

        !me.isDestroyed && generation === me.textGeneration && me.setInputText(String(text ?? value))
    }

    /**
     * @summary The text of a value: valueToText(), the value itself for free text, else the entity's displayField.
     * @param {*} value
     * @returns {Promise<String|null>}
     * @protected
     */
    async textOf(value) {
        let me = this;

        if (me.valueToText) {
            return me.valueToText(value)
        }

        // free text: the value is the text
        if (!me.forceSelection) {
            return String(value)
        }

        if (me.entity && me.valueProperty === 'id') {
            const [record] = await client.get(me.entity, [String(value)], ['id', me.displayField]);
            return record?.[me.displayField] ?? null
        }

        return null
    }

    /**
     * @param {String} text
     * @protected
     */
    setInputText(text) {
        this.inputText = text;
        this.renderControl()
    }

    /**
     * @summary The input (a textarea with `multiline`), the `buttons` and the ▾.
     * @returns {Object[]} vdom
     */
    createControl() {
        let me       = this,
            editable = !me.readOnly && !me.disabled;

        return [{
            tag         : me.multiline ? 'textarea' : 'input',
            id          : me.id + '__input',
            type        : me.multiline ? null : 'text',
            rows        : me.multiline ? (me.inputText.match(/\n/g) || []).length + 1 : null,
            cls         : ['go-field-input', 'go-autocomplete-input'],
            autocomplete: 'off',
            placeholder : me.placeholder,
            value       : me.inputText,
            maxLength   : me.maxLength ?? null,
            ...me.inputFlags()
        }, ...me.buttons.map((button, i) => !button.hidden?.(me.value) && {
            tag         : 'button',
            type        : 'button',
            cls         : ['go-field-trigger', 'go-autocomplete-button'],
            title       : button.title || null,
            'data-index': String(i),
            cn          : [{tag: 'i', cls: ['go-icon'], text: button.icon}]
        }), editable && {
            tag  : 'button',
            type : 'button',
            cls  : ['go-field-trigger'],
            title: t('Show options'),
            cn   : [{tag: 'i', cls: ['go-icon'], text: 'expand_more'}]
        }].filter(Boolean)
    }

    /**
     * @param {String} text
     * @returns {Promise<Object[]>} the suggestions for a text
     * @protected
     */
    async query(text) {
        let me = this;

        if (me.fetch) {
            return (await me.fetch(text)) || []
        }

        let filter = {...me.jmapFilter};

        text && (filter = {operator: 'AND', conditions: [filter, {text}]});

        const {list} = await client.queryGet(me.entity, {
            filter,
            sort      : me.jmapSort,
            limit     : me.limit,
            properties: me.properties || [...new Set(['id', me.valueProperty, me.displayField])]
        });

        return list
    }

    /**
     * @param {Object} record
     * @returns {*} the value of a picked record
     * @protected
     */
    recordToValue(record) {
        return this.pickerRecordToValue ? this.pickerRecordToValue(record) : record[this.valueProperty]
    }

    /**
     * @summary Typing: free text becomes the value at once; the suggestions follow after a pause.
     * @param {Object} data neo input event
     */
    onInput({value}) {
        let me = this;

        if (me.readOnly || me.disabled) {
            return
        }

        me.inputText = value ?? '';
        // keep the vdom and vnode in sync, or setting the picked text later is no change
        me.syncInputValue(me.boxNode.cn[0], me.inputText);

        // multiline: as many rows as lines
        if (me.multiline) {
            const rows = (me.inputText.match(/\n/g) || []).length + 1;
            rows !== me.boxNode.cn[0].rows && (me.boxNode.cn[0].rows = rows) && me.update()
        }

        // typing makes pending suggestions, picks and value texts outdated
        clearTimeout(me.bufferTimer);
        me.queryGeneration++;
        me.textGeneration++;

        if (!me.inputText.trim()) {
            me.closeMenu();
            me.queryGeneration++;
            me.shownValue = null;
            me.userChange(null);
            return
        }

        // free text: what was typed is the value (as typed, a form may trim it on save)
        if (!me.forceSelection) {
            me.shownValue = me.inputText;
            me.userChange(me.inputText)
        }

        me.bufferTimer = setTimeout(() => me.showMenu(), BUFFER)
    }

    /**
     * Enter turns the typed text into a value: it never submits the form (form/submitOnEnter.mjs)
     * @returns {Boolean}
     */
    ownsEnterKey() {
        return true
    }

    /**
     * @summary Escape that closes the suggestions does not close the dialog as well (GO.Window onEscape()). The
     * field's keydown and the dialog's may come in either order: the closing key is remembered by its timeStamp.
     * @param {Object} [data] neo keydown event
     * @returns {Boolean}
     */
    ownsEscapeKey(data) {
        return this.menuOpen() || (data?.timeStamp != null && data.timeStamp === this.escapeTimeStamp)
    }

    /**
     * @summary Enter picks the first suggestion (free text: keeps the text), Escape closes them, ArrowDown moves
     * into them (opening them first).
     * @param {Object} data neo keydown event
     */
    onKeyDown({key, timeStamp}) {
        let me = this;

        if (me.readOnly || me.disabled) {
            return
        }

        if (key === 'Enter' && !me.forceSelection) {
            // free text: Enter keeps the typed value and closes the suggestions
            clearTimeout(me.bufferTimer);
            me.queryGeneration++;
            me.closeMenu()
        } else if (key === 'Enter' && me.inputText.trim()) {
            clearTimeout(me.bufferTimer);
            me.pickFirst()
        } else if (key === 'Escape') {
            me.escapeTimeStamp = me.menuOpen() ? timeStamp ?? null : null;
            clearTimeout(me.bufferTimer);
            me.queryGeneration++;
            me.closeMenu()
        } else if (key === 'ArrowDown') {
            clearTimeout(me.bufferTimer);
            // typing left them open without focus: hand it to the first item, else (none, or for older text) open them with it
            if (me.menuOpen() && me.menuText === me.inputText.trim()) {
                // not mounted yet: it takes the focus as it mounts
                me.menu.mounted ? me.menu.focusOnArrival() : (me.menu.focusOnMount = true)
            } else {
                me.showMenu(false, true)
            }
        }
    }

    /**
     * Suggestions opened while typing don't take the focus, so they don't close with it:
     * close them when the focus leaves the field and did not go into them. A lookup still running then is dropped,
     * so its late answer does not open them after the user moved on.
     */
    onFocusLeave(data) {
        super.onFocusLeave?.(data);

        let me = this;

        clearTimeout(me.bufferTimer);

        setTimeout(() => {
            if (!me.isDestroyed && !me.containsFocus && !(me.menuOpen() && me.menu.containsFocus)) {
                me.queryGeneration++;
                me.closeMenu()
            }
        }, 200)
    }

    /**
     * @summary The ▾ button opens or closes the suggestions; a `buttons` button is not it.
     * @param {Object} data neo click event
     */
    onTriggerClick(data) {
        if (data?.path?.some(node => node.cls?.includes('go-autocomplete-button'))) {
            return
        }

        this.menuOpen() ? this.closeMenu() : this.showMenu(true)
    }

    /**
     * @summary Runs the handler of a `buttons` button with the value.
     * @param {Object} data neo click event
     */
    onButtonClick(data) {
        const index = data.path.find(node => node.cls?.includes('go-autocomplete-button'))?.data?.index;
        index !== undefined && this.buttons[Number(index)]?.handler?.(this.value)
    }

    /**
     * @returns {Boolean} the suggestions show (a menu destroys itself when it closes)
     * @protected
     */
    menuOpen() {
        return !!this.menu && !this.menu.isDestroyed
    }

    /**
     * Enter: the first suggestion for the text
     * @protected
     */
    async pickFirst() {
        let me         = this,
            generation = ++me.queryGeneration,
            records;

        try {
            records = await me.query(me.inputText.trim())
        } catch (e) {
            console.error('AutocompleteField', e);
            return
        }

        // typing, Escape, a reset or a disable meanwhile drop the answer
        !me.isDestroyed && generation === me.queryGeneration && !me.readOnly && !me.disabled && records[0] && me.pick(records[0])
    }

    /**
     * @param {Object} record
     */
    pick(record) {
        let me    = this,
            value = me.recordToValue(record),
            // a keyboard pick in the menu: the focus goes back to the input, not to the page
            refocus = me.menuOpen() && me.menu.containsFocus;

        clearTimeout(me.bufferTimer);
        me.queryGeneration++;
        me.closeMenu();
        me.shownValue = value;
        me.textGeneration++;
        me.setInputText(String(record[me.displayField] ?? value ?? ''));
        me.userChange(value);
        refocus && me.focus(me.id + '__input');
        me.fire('select', {record})
    }

    /**
     * @summary The suggestions for the typed text below the box
     * @param {Boolean} [all=false] the ▾ button: all suggestions, not only those of the text
     * @param {Boolean} [focus=false] the menu takes the focus (ArrowDown), else typing goes on in the input
     */
    async showMenu(all = false, focus = false) {
        let me         = this,
            generation = ++me.queryGeneration,
            text       = all && Neo.isEqual(me.value, me.shownValue) && me.value !== null ? '' : me.inputText.trim(),
            records;

        try {
            records = await me.query(text)
        } catch (e) {
            console.error('AutocompleteField', e);
            return
        }

        // ArrowDown, then Tab before the answer: the menu must not take the focus back from the next field
        if (me.isDestroyed || generation !== me.queryGeneration || me.readOnly || me.disabled || (focus && !me.containsFocus)) {
            return
        }

        me.closeMenu();
        me.menuText = text;

        me.menu = MenuList.showAt({
            appName     : me.appName,
            windowId    : me.windowId,
            target      : me.id,
            align       : {edgeAlign: 't0-b0'},
            focusOnMount: focus,
            cls     : ['go-menu', 'go-autocomplete-menu'],
            items   : records.length
                ? records.slice(0, me.limit).map(record => ({
                    text   : String(record[me.displayField] ?? ''),
                    ...me.menuItem?.(record),
                    handler: () => me.pick(record)
                }))
                : [{text: t('No items to display'), disabled: true}]
        });

        // Escape in the menu hands the focus back to the input (neo looks for a component, the input is a node)
        me.menu.getFocusReturnTarget = () => ({
            focus: (data = {}) => me.focus({...(Neo.isObject(data) ? data : {}), children: false, id: me.id + '__input'})
        })
    }

    /**
     * Hides the suggestions: the menu destroys itself once unmounted (MenuList.showAt()),
     * also when the close comes from its own item click
     * @protected
     */
    closeMenu() {
        this.menuOpen() && (this.menu.hidden = true);
        this.menu = null
    }

    reset(value = null) {
        let me = this;

        clearTimeout(me.bufferTimer);
        me.queryGeneration++;
        me.closeMenu();
        super.reset(value);
        // also when the value stays: the input shows its text again, not what was typed
        me.shownValue = undefined;
        me.showValueText()
    }
}

export default Neo.setupClass(AutocompleteField);
