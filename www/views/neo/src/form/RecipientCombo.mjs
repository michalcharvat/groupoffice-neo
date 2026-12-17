import ChipsField from './ChipsField.mjs';
import MenuList   from '../menu/List.mjs';
import client     from '../jmap/Client.mjs';
import {parseAddress} from '../Mail.mjs';
import {t}        from '../Translate.mjs';
import {thumbUrl} from '../Format.mjs';

/** "user@example.com" */
export const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

/** ms after the last key before suggestions are looked up */
const SUGGEST_DELAY = 250;

/**
 * @summary E-mail recipients as chips (GOUI goui-docs RecipientsField, an AutocompleteChips): typing
 * suggests the e-mail addresses of users and contacts (Search/email) in a GO.menu.List below the box, as
 * GO.form.AutocompleteField: Enter or Tab picks the first one, ArrowDown moves into the list (arrow keys,
 * Enter; Escape back to the input), a click picks one. Typed addresses ("john@example.com", "John Doe <john@example.com>") become
 * chips on Enter, "," or ";". The trigger button opens GO.view.RecipientPicker.
 *
 * Value: [{name, email}]. A chip that is no valid address is shown in red and makes the field invalid.
 *
 *     {module: RecipientCombo, name: 'to', labelText: t('To')}
 */
class RecipientCombo extends ChipsField {
    static config = {
        className: 'GO.form.RecipientCombo',
        ntype    : 'go-recipientcombo',
        baseCls  : ['go-field', 'go-chipsfield', 'go-recipientcombo'],
        // many recipients: inside the box, as in every mail client
        chipsBelow: false,
        /**
         * Suggestions while typing. shortcut: at most 20 (one Search/email page), page with `position` if more is needed
         * @member {Number} limit=10
         */
        limit: 10,
        /**
         * Show the button that opens GO.view.RecipientPicker
         * @member {Boolean} picker=true
         */
        picker: true
    }

    /** suggestions {name, email, entity} shown below the input */
    suggestions = []
    /** @member {GO.menu.List|null} menu=null the shown suggestions */
    menu = null
    /** bumped per lookup: only the latest answer shows */
    suggestGeneration = 0
    /** the text the shown suggestions are for: after more typing Enter adds the text instead */
    suggestText = ''

    /**
     * @summary The input is not the last control node: the picker button follows it
     * @returns {Object}
     */
    get inputNode() {
        return this.boxNode.cn.find(node => node.id === this.id + '__input')
    }

    /**
     * @summary Sets the chip text and the text parser before the field builds.
     */
    construct(config) {
        // before super: an initial value resolves its chip texts during construction
        config = {
            chipRenderer    : v => v?.name ? v.name : (v?.email ?? ''),
            textInputToValue: text => RecipientCombo.parse(text),
            ...config
        };

        super.construct(config);

        let me = this;

        me.addDomListeners([
            {focusout: me.onFocusOut, scope: me}
        ])
    }

    /**
     * @summary Stops a pending lookup and closes the suggestions.
     */
    destroy(...args) {
        clearTimeout(this.suggestTimer);
        this.closeMenu();
        super.destroy(...args)
    }

    /**
     * @summary "John Doe <john@example.com>", "<john@example.com>" or "john@example.com" → {name, email} (Mail.mjs parseAddress())
     * @param {String} text
     * @returns {Object|null} null for empty text
     */
    static parse(text) {
        return parseAddress(text)
    }

    /**
     * @param {Object} recipient
     * @returns {Boolean}
     */
    static isValidRecipient(recipient) {
        return EMAIL.test(recipient?.email || '')
    }

    /**
     * @summary Turns plain addresses into recipients ({name, email}).
     */
    beforeSetValue(value) {
        // plain addresses from outside (e.g. "a@example.com") become {name, email}
        return super.beforeSetValue(value).map(v => typeof v === 'string' ? RecipientCombo.parse(v) : v).filter(Boolean)
    }

    /**
     * Compare key: the address, case-insensitive
     * @param {Object} v
     * @returns {String}
     */
    static emailKey(v) {
        return String(v?.email || '').toLowerCase()
    }

    /**
     * @summary The validation error: a recipient with an invalid e-mail address.
     */
    getError() {
        const error = super.getError();

        if (error) {
            return error
        }

        const invalid = (this.value || []).find(v => !RecipientCombo.isValidRecipient(v));

        return invalid ? t('Please enter a valid e-mail address') + ': ' + (invalid.email || '') : null
    }

    /**
     * @summary Renders the chips, the text input and the picker button.
     */
    createControl() {
        let me       = this,
            control  = super.createControl(),
            values   = me.value || [],
            editable = !me.readOnly && !me.disabled;

        // chips: the address as tooltip, invalid ones marked
        values.forEach((v, index) => {
            const chip = control[index];

            if (chip) {
                chip.title = v.name ? `${v.name} <${v.email}>` : v.email;
                RecipientCombo.isValidRecipient(v) || chip.cls.push('go-chip-invalid')
            }
        });

        // aria for the suggestion list
        const input = control.find(node => node.id === me.id + '__input');

        Object.assign(input, {
            role               : 'combobox',
            'aria-autocomplete': 'list',
            'aria-expanded'    : String(me.menuOpen()),
            'aria-controls'    : me.menuOpen() ? me.menu.id : null
        });

        if (editable && me.picker) {
            control.push({
                tag  : 'button',
                type : 'button',
                cls  : ['go-chips-trigger', 'go-recipients-picker-btn'],
                title: t('Select people'),
                cn   : [{tag: 'i', cls: ['go-icon'], text: 'person_add'}]
            })
        }

        return control
    }

    /**
     * @summary The picker button opens GO.view.RecipientPicker.
     */
    onBoxClick(data) {
        if (data.path.some(node => node.cls?.includes('go-recipients-picker-btn'))) {
            this.openPicker();
            return
        }

        super.onBoxClick(data)
    }

    onInput(data) {
        let me = this;

        super.onInput(data);

        clearTimeout(me.suggestTimer);
        me.suggestTimer = setTimeout(() => me.loadSuggestions(), SUGGEST_DELAY)
    }

    /**
     * @summary Keys while suggestions show: ArrowDown, Enter, Tab, Escape.
     */
    onKeyDown(data) {
        let me    = this,
            count = me.suggestions.length;

        if (count) {
            switch (data.key) {
                case 'ArrowDown':
                    // into the list: not mounted yet, it takes the focus as it mounts
                    if (me.menuOpen()) {
                        me.menu.mounted ? me.menu.focusOnArrival() : (me.menu.focusOnMount = true)
                    }
                    return;
                case 'Enter':
                case 'Tab':
                    // the list closed by Escape in it: no pick
                    if (me.menuOpen() && me.suggestText === me.inputText.trim()) {
                        // Tab: the browser moves the focus on (the worker can't prevent it)
                        me.pick(0, data.key === 'Enter');
                        return
                    }
                    break;
                case 'Escape':
                    me.closeSuggestions();
                    return
            }
        }

        super.onKeyDown(data)
    }

    /**
     * @summary Before a save: the first suggestion of the typed text is picked, as on Enter.
     * @returns {Promise<void>}
     */
    flush() {
        let me = this;

        if (me.menuOpen() && me.suggestions.length && me.suggestText === me.inputText.trim() && !me.readOnly && !me.disabled) {
            me.pick(0, false)
        }

        return super.flush()
    }

    /**
     * @summary Closes the suggestions once the focus left the field and the list.
     */
    onFocusOut() {
        let me = this;

        // no lookup after leaving; a click on a suggestion comes after the focus left the input; the focus in the list keeps it
        clearTimeout(me.suggestTimer);
        setTimeout(() => me.isDestroyed || me.containsFocus || (me.menuOpen() && me.menu.containsFocus) || me.closeSuggestions(), 200)
    }

    /**
     * @summary Drops the suggestions and a pending lookup.
     */
    closeSuggestions() {
        let me = this;

        me.suggestGeneration++;

        if (me.suggestions.length || me.menuOpen()) {
            me.suggestions = [];
            me.closeMenu();
            me.renderControl()
        }
    }

    /**
     * @summary Whether the suggestion menu is open.
     * @returns {Boolean} the suggestions show (a menu destroys itself when it closes)
     * @protected
     */
    menuOpen() {
        return !!this.menu && !this.menu.isDestroyed
    }

    /**
     * @summary Hides the suggestions: the menu destroys itself once unmounted (MenuList.showAt())
     * @protected
     */
    closeMenu() {
        this.menuOpen() && (this.menu.hidden = true);
        this.menu = null
    }

    /**
     * @summary Shows the suggestions in a GO.menu.List below the box; the input keeps the focus.
     * @protected
     */
    showMenu() {
        let me = this;

        me.closeMenu();

        me.menu = MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : me.id,
            align   : {edgeAlign: 't0-b0'},
            // typing goes on in the input; ArrowDown moves the focus into the list
            focusOnMount: false,
            cls     : ['go-menu', 'go-autocomplete-menu', 'go-recipients-menu'],
            items   : me.suggestions.map((s, index) => ({
                text   : s.name || s.email,
                ...(s.name || s.extra) && {detail: [s.name && s.email, s.extra && `(${s.extra})`].filter(Boolean).join(' ')},
                ...s.photoBlobId && {image: thumbUrl(s.photoBlobId, 40)},
                icon   : s.entity === 'User' ? 'person' : 'contact_mail',
                handler: () => me.pick(index)
            }))
        });

        // Escape in the menu hands the focus back to the input (neo looks for a component, the input is a node)
        me.menu.getFocusReturnTarget = () => ({
            focus: (data = {}) => me.focus({...(Neo.isObject(data) ? data : {}), children: false, id: me.id + '__input'})
        })
    }

    /**
     * Users and contacts matching the typed text, from Search/email like the ExtJS combo: every address of a
     * contact, ordered by the last mail to it (e-mail setting), the department, the modules' searchemail hooks
     * @param {String} text
     * @returns {Promise<Object[]>} [{name, email, entity, photoBlobId, extra}]
     */
    async suggest(text) {
        const {list} = await client.call('Search/email', {filter: {text}}),
              seen   = new Set();

        // a user and their own contact share the address: the first one in the server order is kept
        return list.filter(r => {
            const key = String(r.email || '').toLowerCase();
            return key && !seen.has(key) && seen.add(key)
        }).slice(0, this.limit).map(r => ({
            name       : r.name || '',
            email      : r.email,
            entity     : r.entity,
            photoBlobId: r.photoBlobId || null,
            extra      : r.extra || ''
        }))
    }

    /**
     * @summary Loads the suggestions for the typed text.
     */
    async loadSuggestions() {
        let me         = this,
            text       = me.inputText.trim(),
            generation = ++me.suggestGeneration;

        if (!text || me.readOnly || me.disabled) {
            me.closeSuggestions();
            return
        }

        let list;

        try {
            list = await me.suggest(text)
        } catch (e) {
            console.error('RecipientsField', e);
            return
        }

        if (me.isDestroyed || generation !== me.suggestGeneration || text !== me.inputText.trim()) {
            return
        }

        const chosen = new Set((me.value || []).map(RecipientCombo.emailKey));

        me.suggestText = text;
        me.suggestions = list.filter(s => !chosen.has(RecipientCombo.emailKey(s)));
        me.suggestions.length ? me.showMenu() : me.closeMenu();
        me.renderControl()
    }

    /**
     * @summary Adds a suggestion as a recipient and closes the suggestions.
     * @param {Number} index of a suggestion
     * @param {Boolean} [refocus=true] back to the input (not after Tab)
     */
    pick(index, refocus = true) {
        let me = this,
            s  = me.suggestions[index];

        if (!s) {
            return
        }

        me.inputText   = '';
        me.suggestions = [];
        me.closeMenu();
        me.suggestGeneration++;
        me.addRecipients([{name: s.name, email: s.email}]);
        me.renderControl();
        refocus && me.focus(me.id + '__input')
    }

    /**
     * @summary Adds recipients that are not in the field yet (same address)
     * @param {Object[]} recipients [{name, email}]
     */
    addRecipients(recipients) {
        let me      = this,
            current = me.value || [],
            keys    = new Set(current.map(RecipientCombo.emailKey)),
            added   = [];

        recipients.forEach(r => {
            const key = RecipientCombo.emailKey(r);

            if (key && !keys.has(key)) {
                keys.add(key);
                added.push({name: r.name || '', email: r.email})
            }
        });

        added.length && me.userChange([...current, ...added])
    }

    /**
     * @summary Adds typed or pasted addresses as recipients, skipping those already there.
     */
    async addTexts(texts) {
        // a typed address that is already a chip is not added twice
        let me   = this,
            keys = new Set((me.value || []).map(RecipientCombo.emailKey));

        me.closeSuggestions();

        return super.addTexts(texts.filter(text => {
            const key = RecipientCombo.emailKey(RecipientCombo.parse(text));
            return key && !keys.has(key) && keys.add(key)
        }))
    }

    /**
     * @summary GO.view.RecipientPicker; people without an e-mail address are skipped
     */
    async openPicker() {
        let me = this;

        me.closeSuggestions();

        const {default: RecipientPicker} = await import('../view/RecipientPicker.mjs');

        if (me.isDestroyed) {
            return
        }

        Neo.create(RecipientPicker, {
            appName  : me.appName,
            windowId : me.windowId,
            listeners: {
                select: ({recipients}) => me.isDestroyed || me.addRecipients(recipients.filter(r => r.email))
            }
        })
    }
}

export default Neo.setupClass(RecipientCombo);
