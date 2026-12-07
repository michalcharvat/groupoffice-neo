import Field    from './Field.mjs';
import MenuList from '../menu/List.mjs';
import {t}      from '../Translate.mjs';

/**
 * @summary GOUI SelectField: fixed options in the GO field box. Looks like the neo combo boxes
 * (text and an expand trigger) and opens a GO menu, not the browser's select list. Option
 * values may be any scalar or null; the option is matched loosely ("30" == 30).
 *
 *     {module: SelectField, name: 'privacy', labelText: t('Visibility'),
 *      options: [{value: 'public', text: t('Public')}, {value: 'private', text: t('Private')}]}
 *
 * An option's `detail` shows as a second, muted line below its text in the list and `badge` as a count at
 * its end (sf/bakalari child: name, school, unread messages); the field shows the text only.
 *
 *     options: children.map(c => ({value: c.id, text: c.label, detail: c.school, badge: c.unread || null}))
 *
 * `onCreate` adds a "+" in the box (classic ComboPlus) for options that are not JMAP entities (those have
 * `GO.form.ComboBox` `createDialog`): it opens whatever creates one and resolves to the new option, or null when
 * the user cancelled. The option joins `options` when its value is missing there and becomes the value (a user change):
 *
 *     {module: SelectField, name: 'contactListId', createText: t('Create contact list'),
 *      onCreate: async () => {const list = await CreateDialog.ask(); return list && {value: list.id, text: list.name}}}
 *
 * Events: create ({option}) after a created option became the value.
 * @class GO.form.SelectField
 * @extends GO.form.Field
 */
class SelectField extends Field {
    static config = {
        className: 'GO.form.SelectField',
        ntype    : 'go-selectfield',
        baseCls  : ['go-field', 'go-selectfield'],
        /**
         * @member {Object[]} options_=[] {value, text}
         */
        options_: [],
        /**
         * async (field) => {value, text} | null: shows the "+" that creates an option (see the class docs)
         * @member {Function|null} onCreate=null
         */
        onCreate: null,
        /**
         * Tooltip and label of the "+", null: "Add"
         * @member {String|null} createText=null
         */
        createText: null
    }

    /** @member {GO.menu.List|null} menu=null */
    menu = null

    construct(config) {
        super.construct(config);

        let me = this;

        me.addDomListeners([
            {click  : me.onBoxClick, scope: me},
            {keydown: me.onKeyDown,  delegate: '.go-selectfield-expand', scope: me}
        ])
    }

    destroy(...args) {
        this.hideMenu();
        super.destroy(...args)
    }

    afterSetOptions(value, oldValue) {
        if (oldValue !== undefined) {
            // an open menu would offer the old options
            this.hideMenu();
            this.renderControl()
        }
    }

    /**
     * Index of the option of a value
     * @param {*} value
     * @returns {Number}
     */
    indexOf(value) {
        return this.options.findIndex(o => (o.value ?? null) === (value ?? null) || (o.value != null && value != null && String(o.value) === String(value)))
    }

    createControl() {
        let me     = this,
            option = me.options[me.indexOf(me.value)],
            items  = [{cls: ['go-selectfield-text'], text: option?.text || ' '}];

        if (!me.readOnly && !me.disabled) {
            me.onCreate && items.push({
                tag         : 'button',
                type        : 'button',
                cls         : ['go-field-tool', 'go-selectfield-create'],
                id          : me.id + '__create',
                title       : me.createText || t('Add'),
                'aria-label': me.createText || t('Add'),
                cn          : [{tag: 'i', cls: ['go-icon'], 'aria-hidden': 'true', text: 'add'}]
            });

            items.push({
                tag            : 'button',
                type           : 'button',
                cls            : ['go-field-tool', 'go-selectfield-expand'],
                id             : me.id + '__expand',
                // the focusable control: it announces the label and the selected option
                'aria-label'   : [me.labelText, option?.text].filter(Boolean).join(': ') || null,
                'aria-haspopup': 'menu',
                'aria-expanded': me.isMenuOpen() ? 'true' : 'false',
                cn             : [{tag: 'i', cls: ['go-icon'], 'aria-hidden': 'true', text: 'expand_more'}]
            })
        }

        return items
    }

    /**
     * @returns {Boolean}
     */
    isMenuOpen() {
        return !!this.menu && !this.menu.isDestroyed
    }

    hideMenu() {
        const menu = this.menu;

        this.menu = null;
        menu && !menu.isDestroyed && menu.destroy()
    }

    onBoxClick({path}) {
        let me = this;

        if (path.some(node => node.cls?.includes('go-selectfield-create'))) {
            !me.readOnly && !me.disabled && me.create();
            return
        }

        !me.readOnly && !me.disabled && path.some(node => node.cls?.includes('go-field-box')) && me.showMenu()
    }

    /**
     * @summary The "+": runs onCreate and makes the option it resolves to the value.
     * @returns {Promise<void>}
     */
    async create() {
        let me = this,
            option;

        me.hideMenu();

        try {
            option = await me.onCreate(me)
        } catch (e) {
            console.error('SelectField onCreate', e);
            return
        }

        // cancelled, or the field went away or got locked meanwhile
        if (!option || me.isDestroyed || me.readOnly || me.disabled) {
            return
        }

        me.indexOf(option.value) < 0 && (me.options = [...me.options, option]);
        me.userChange(option.value ?? null);
        me.fire('create', {option})
    }

    /** Arrow down / up on the trigger opens the options, as on a select */
    onKeyDown({key}) {
        let me = this;

        if ((key === 'ArrowDown' || key === 'ArrowUp') && !me.readOnly && !me.disabled) {
            me.showMenu()
        }
    }

    /** @summary Opens the options below the field, as wide as the field; the selected one is checked. */
    async showMenu() {
        let me = this;

        if (me.isMenuOpen()) {
            return
        }

        const rect = await me.getDomRect(me.id);

        // destroyed, locked, or a second click opened it meanwhile
        if (me.isDestroyed || me.readOnly || me.disabled || me.isMenuOpen()) {
            return
        }

        const selected = me.indexOf(me.value);

        const menu = me.menu = MenuList.showAt({
            appName : me.appName,
            cls     : ['go-menu', ...me.options.some(o => o.detail) ? ['go-menu-detail-below'] : []],
            windowId: me.windowId,
            target  : me.id,
            align   : {edgeAlign: 't0-b0', axisLock: true},
            width   : rect?.width || 240,
            items   : me.options.map((o, i) => ({
                id     : 'option-' + i,
                // vdom text: neo escapes it
                text   : o.text,
                detail : o.detail ?? null,
                badge  : o.badge ?? null,
                // a blank icon on the others keeps the texts in line
                icon   : i === selected ? 'check' : ' ',
                // the field may have been locked while the menu was open
                handler: () => !me.readOnly && !me.disabled && me.userChange(o.value ?? null)
            }))
        });

        // closed by the user (hideMenu() lets go of it first)
        menu.on('destroy', () => {
            if (me.menu === menu) {
                me.menu = null;
                me.isDestroyed || me.renderControl()
            }
        });

        me.renderControl()
    }
}

export default Neo.setupClass(SelectField);
