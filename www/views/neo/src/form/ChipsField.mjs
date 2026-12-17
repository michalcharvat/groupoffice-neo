import Field          from './Field.mjs';
import {isLightColor} from '../Format.mjs';
import {resolveRoute} from '../links/linkTypes.mjs';
import {t}            from '../Translate.mjs';

/**
 * @summary GOUI ChipsField: values as chips with a remove button, typed text becomes a chip
 * on Enter, "," or ";". Backspace in the empty input removes the last chip. In the empty input
 * ArrowLeft/ArrowRight select a chip and Delete/Backspace remove the selected one (GOUI ChipsField).
 *
 * Value: an array. textInputToValue(text) turns typed text into a value (may return a
 * Promise; null/'' rejects it), chipRenderer(value) gives a chip's text (may return a
 * Promise, e.g. an entity name by id). The renderer may also return `{text, color}`: the chip
 * then has that background (hex, with or without "#") and black or white text, whichever reads
 * (Format.isLightColor()).
 *
 *     {module: ChipsField, name: 'tags', labelText: t('Tags')}
 *     {module: ChipsField, name: 'userIds', textInputToValue: async text => findUserId(text),
 *      chipRenderer: async id => (await client.get('User', [id], ['displayName']))[0]?.displayName}
 *
 * clickable: true opens the entity of a chip (chipEntity(value) → {entity, id}) in the module
 * that shows it (ModuleRegistry `routes`, as link chips); the remove button still removes.
 * Chips gives chipEntity from its `entity`.
 *
 * chipsBelow (default, GO 26 go.form.Chips): the chips are listed below the box, each with a
 * delete button big enough to tap; false keeps them inside the box (GOUI, e.g. RecipientCombo).
 */
class ChipsField extends Field {
    static config = {
        className: 'GO.form.ChipsField',
        ntype    : 'go-chipsfield',
        baseCls  : ['go-field', 'go-chipsfield'],
        /**
         * (value) => String | {text, color} | a Promise of either
         * @member {Function|null} chipRenderer=null
         */
        chipRenderer: null,
        /**
         * (value) => {entity, id} of a chip, null: none
         * @member {Function|null} chipEntity=null
         */
        chipEntity: null,
        /**
         * Chips below the box (GO 26 classic) instead of inside it (GOUI)
         * @member {Boolean} chipsBelow=true
         */
        chipsBelow: true,
        /**
         * A click on a chip with an entity opens it
         * @member {Boolean} clickable=false
         */
        clickable: false,
        /**
         * Placeholder of the input
         * @member {String} placeholder=''
         */
        placeholder: '',
        /**
         * (text) => value | Promise<value>; null or '' rejects the text
         * @member {Function|null} textInputToValue=null
         */
        textInputToValue: null,
        /**
         * @member {Array} value=[]
         */
        value: []
    }

    /** Text in the input */
    inputText = ''
    /** bumped by reset() and value changes from outside: drops pending conversions */
    valueGeneration = 0
    /** JSON of a value → chip text */
    chipTexts = new Map()
    /** JSON of a value → chip background "#rrggbb" */
    chipColors = new Map()
    /** addTexts() runs (async textInputToValue); flush() waits for them */
    pendingAdds = new Set()
    /** Index of the chip selected with the arrow keys, -1: none */
    selectedIndex = -1

    /**
     * @summary The text input of the field box.
     */
    get inputNode() {
        // by id: subclasses add buttons after the input (Chips, CreateLinkField)
        return this.boxNode.cn.find(node => node.id === this.id + '__input')
    }

    /**
     * @summary The list of chips right below the box, above the hint (chipsBelow), added on
     * first use.
     */
    get chipsNode() {
        const cn = this.vdom.cn;

        cn[2]?.cls?.includes('go-chips-list') || cn.splice(2, 0, {cls: ['go-chips-list'], removeDom: true, cn: []});
        return cn[2]
    }

    /**
     * @summary Id of the box (input and buttons), e.g. to open a menu under it.
     */
    get boxId() {
        return this.id + '__box'
    }

    get hintNode() {
        return this.vdom.cn.find(node => node.cls?.includes('go-field-hint'))
    }

    construct(config) {
        super.construct(config);

        let me = this;

        me.addDomListeners([
            {input  : me.onInput,    delegate: '.go-chips-input', scope: me},
            {keydown: me.onKeyDown,  delegate: '.go-chips-input', scope: me},
            {click  : me.onBoxClick, scope: me}
        ])
    }

    beforeSetValue(value) {
        return Array.isArray(value) ? [...value] : (value === null || value === undefined || value === '' ? [] : [value])
    }

    afterSetValue(value, oldValue) {
        // the indexes changed: the Delete key re-selects after its own change (onKeyDown())
        this.selectedIndex = -1;
        super.afterSetValue(value, oldValue);
        this.resolveTexts()
    }

    getSubmitValue() {
        return [...(this.value || [])]
    }

    get isDirty() {
        return !Neo.isEqual(this.getSubmitValue(), this.originalConfig.value || [])
    }

    /**
     * @param {*} value
     * @returns {String}
     * @protected
     */
    static key(value) {
        return JSON.stringify(value)
    }

    /**
     * @summary Remembers the text and colour of a chip from what chipRenderer returned.
     * @param {*} value
     * @param {String|Object|null} result a text or {text, color}
     * @protected
     */
    setChip(value, result) {
        const key   = ChipsField.key(value),
              isObj = result !== null && typeof result === 'object',
              text  = isObj ? result.text : result,
              color = isObj ? ChipsField.normalizeColor(result.color) : null;

        this.chipTexts.set(key, String(text ?? value));
        color ? this.chipColors.set(key, color) : this.chipColors.delete(key)
    }

    /**
     * @summary A hex colour as "#rrggbb" (or "#rgb"); anything else is no colour.
     * @param {*} color e.g. "FF0000", "#f00"
     * @returns {String|null}
     */
    static normalizeColor(color) {
        const hex = String(color ?? '').trim().replace(/^#/, '');

        return /^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex) ? '#' + hex : null
    }

    /**
     * @summary Fetches the texts (and colours) of chips not shown yet (async chipRenderer).
     * @protected
     */
    async resolveTexts() {
        let me      = this,
            missing = (me.value || []).filter(v => !me.chipTexts.has(ChipsField.key(v)));

        if (!missing.length) {
            return
        }

        await Promise.all(missing.map(async v => {
            let text;

            try {
                text = me.chipRenderer ? await me.chipRenderer(v) : v
            } catch (e) {
                text = null
            }

            // the field may be destroyed meanwhile (its dialog saved and closed)
            me.isDestroyed || me.setChip(v, text)
        }));

        !me.isDestroyed && me.renderControl()
    }

    /**
     * @summary Hash of the entity a chip shows, when the field is clickable.
     * @param {*} value
     * @returns {String|null}
     * @protected
     */
    chipRoute(value) {
        const entity = this.clickable && this.chipEntity?.(value);

        return entity?.entity && entity.id != null ? resolveRoute(entity.entity, entity.id) : null
    }

    /**
     * @summary The chips (clickable ones marked go-chip-link).
     * @returns {Object[]} vdom
     */
    createChips() {
        let me       = this,
            editable = !me.readOnly && !me.disabled;

        return (me.value || []).map((v, index) => ({
            cls : ['go-chip', me.chipRoute(v) && 'go-chip-link', me.chipColors.has(ChipsField.key(v)) && 'go-chip-colored',
                index === me.selectedIndex && 'go-chip-selected'].filter(Boolean),
            data: {index: String(index)},
            style: me.chipStyle(v),
            cn  : [
                // a button opens a clickable chip from the keyboard too
                me.chipRoute(v)
                    ? {tag: 'button', type: 'button', cls: ['go-chip-text'], text: me.chipTexts.get(ChipsField.key(v)) ?? '…'}
                    : {tag: 'span', cls: ['go-chip-text'], text: me.chipTexts.get(ChipsField.key(v)) ?? '…'},
                editable && {tag: 'button', type: 'button', cls: ['go-chip-remove'], title: t('Remove'),
                    cn: [{tag: 'i', cls: ['go-icon'], text: me.chipsBelow ? 'delete' : 'cancel'}]}
            ].filter(Boolean)
        }))
    }

    /**
     * @summary The input, after the chips unless they are below the box (chipsBelow).
     * @returns {Object[]} vdom
     */
    createControl() {
        let me = this;

        return [
            ...(me.chipsBelow ? [] : me.createChips()),
            {
                tag         : 'input',
                id          : me.id + '__input',
                type        : 'text',
                cls         : ['go-field-input', 'go-chips-input'],
                autocomplete: 'off',
                // below the box the chips leave the input empty: the placeholder stays (GO 26)
                placeholder : me.value?.length && !me.chipsBelow ? '' : me.placeholder,
                value       : me.inputText,
                ...me.inputFlags()
            },
            // the focus stays in the input: a screen reader hears the chip the arrow keys selected
            {tag: 'span', cls: ['go-chips-live'], role: 'status', 'aria-live': 'polite',
                text: me.selectedIndex > -1 ? me.chipTexts.get(ChipsField.key(me.value?.[me.selectedIndex])) ?? '' : ''}
        ]
    }

    /**
     * @summary Rebuilds the box and, with chipsBelow, the chip list below it.
     */
    renderControl() {
        let me = this;

        me.boxNode.id = me.boxId;

        if (me.chipsBelow) {
            const node = me.chipsNode;

            node.cn        = me.createChips();
            node.removeDom = !node.cn.length
        }

        super.renderControl()
    }

    /**
     * @summary Background and readable text colour of a coloured chip.
     * @param {*} value
     * @returns {Object|null} vdom style
     * @protected
     */
    chipStyle(value) {
        const color = this.chipColors.get(ChipsField.key(value));

        return color ? {backgroundColor: color, color: isLightColor(color) ? '#000' : '#fff'} : null
    }

    /**
     * @summary Removes a chip by its remove button, opens a clickable chip's entity, focuses
     * the input elsewhere.
     * @param {Object} data
     * @param {Object[]} data.path
     */
    onBoxClick({path}) {
        let me     = this,
            remove = path.find(node => node.cls?.includes('go-chip-remove')),
            chip   = path.find(node => node.cls?.includes('go-chip'));

        if (!remove && chip?.cls.includes('go-chip-link')) {
            const route = me.chipRoute(me.value?.[Number(chip.data?.index)]);

            route && Neo.Main.setRoute({value: route, windowId: me.windowId});
            return
        }

        if (remove && chip && !me.readOnly && !me.disabled) {
            const index = Number(chip.data?.index),
                  value = [...me.value];

            value.splice(index, 1);
            me.userChange(value);
            return
        }

        path.some(node => node.cls?.includes('go-field-box')) && !remove && me.focus(me.id + '__input')
    }

    onInput({value}) {
        let me = this;

        if (me.readOnly || me.disabled) {
            return
        }

        me.inputText = value ?? '';

        // keep the vdom and vnode in sync with the DOM, or a later render (clearing the input
        // after a separator or a pick) is no change
        me.syncInputValue(me.inputNode, me.inputText);

        // "," and ";" separate values (also when pasted)
        if (/[,;]/.test(me.inputText)) {
            const parts = me.inputText.split(/[,;]/);

            me.inputText = parts.pop();
            me.addTexts(parts)
        }
    }

    /**
     * Enter turns the typed text into a value: it never submits the form (form/submitOnEnter.mjs).
     * Ctrl/Cmd+Enter does submit (GOUI Form): flush() turns the typed text into a chip first.
     * @param {Object} [data] keydown event data
     * @returns {Boolean}
     */
    ownsEnterKey(data) {
        return !(data?.ctrlKey || data?.metaKey)
    }

    /**
     * @summary Selects the chip at index (GOUI ChipsField select()): past the last chip, none.
     * @param {Number} index
     * @protected
     */
    selectChip(index) {
        let me = this;

        if (index < 0) {
            return
        }

        me.selectedIndex = index < (me.value?.length || 0) ? index : -1;
        me.renderControl()
    }

    /**
     * @summary No chip selected any more (another key, a menu opened).
     */
    clearChipSelection() {
        if (this.selectedIndex > -1) {
            this.selectedIndex = -1;
            this.renderControl()
        }
    }

    onKeyDown({key}) {
        let me       = this,
            selected = me.selectedIndex;

        if (me.readOnly || me.disabled) {
            return
        }

        // the arrow keys select chips in the empty input, Delete/Backspace remove the selected one
        if (!me.inputText && me.value?.length) {
            if (key === 'ArrowLeft') {
                me.selectChip(selected < 0 ? me.value.length - 1 : selected - 1);
                return
            }

            if (key === 'ArrowRight' && selected > -1) {
                me.selectChip(selected + 1);
                return
            }

            if ((key === 'Delete' || key === 'Backspace') && selected > -1) {
                const value = [...me.value];

                value.splice(selected, 1);
                me.userChange(value);
                // the next chip, none past the last (GOUI)
                me.selectChip(selected);
                return
            }
        }

        // any other key types again: no chip selected
        me.clearChipSelection();

        if (key === 'Enter' || key === 'Tab') {
            if (me.inputText.trim()) {
                const text = me.inputText;

                me.inputText = '';
                me.addTexts([text])
            }
        } else if (key === 'Backspace' && !me.inputText && me.value?.length) {
            me.userChange(me.value.slice(0, -1))
        }
    }

    /**
     * @summary Typed texts → values (textInputToValue), added as chips.
     * @param {String[]} texts
     * @param {Function|null} [convert=textInputToValue] (text) => value | Promise<value>
     * @returns {Promise<void>}
     * @protected
     */
    addTexts(texts, convert = this.textInputToValue) {
        const run = this.convertTexts(texts, convert);

        const done = () => this.pendingAdds.delete(run);

        this.pendingAdds.add(run);
        // then(done, done): a rejection stays the caller's, the cleanup promise never rejects
        run.then(done, done);
        return run
    }

    /**
     * @summary Before a save (Dialog.flushFields()): typed text not yet confirmed becomes a chip,
     * as on Enter, and the conversions still running finish.
     * @returns {Promise<void>}
     */
    async flush() {
        let me = this;

        if (me.inputText.trim() && !me.readOnly && !me.disabled) {
            const text = me.inputText;

            me.inputText = '';
            me.addTexts([text])
        }

        await Promise.all(me.pendingAdds)
    }

    /**
     * @param {String[]} texts
     * @param {Function|null} convert
     * @protected
     */
    async convertTexts(texts, convert) {
        let me         = this,
            generation = me.valueGeneration,
            values     = [];

        for (const text of texts.map(s => s.trim()).filter(Boolean)) {
            let value;

            try {
                value = convert ? await convert.call(me, text) : text
            } catch (e) {
                value = null
            }

            if (value !== null && value !== undefined && value !== '') {
                // the typed text is the chip text unless a renderer knows better
                me.chipRenderer || me.chipTexts.set(ChipsField.key(value), String(value));
                values.push(value)
            }
        }

        // destroyed, or reset / loaded with another value meanwhile
        if (me.isDestroyed || generation !== me.valueGeneration) {
            return
        }

        const current = me.value || [],
              added   = values.filter(v => !current.some(c => Neo.isEqual(c, v)));

        if (added.length) {
            me.userChange([...current, ...added])
        }

        // the input shows inputText (what is left after the separator)
        me.renderControl()
    }

    reset(value = []) {
        this.valueGeneration++;
        // a dropped conversion must not hold up the save of the new value
        this.pendingAdds.clear();
        this.inputText = '';
        super.reset(value)
    }

    set(values, ...args) {
        // setValues() → set({value}): a value from outside replaces pending typed chips
        if (values && Object.hasOwn(values, 'value')) {
            this.valueGeneration++;
            this.pendingAdds.clear()
        }
        return super.set(values, ...args)
    }
}

export default Neo.setupClass(ChipsField);
