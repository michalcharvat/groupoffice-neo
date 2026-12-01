import Button        from './button/Button.mjs';
import Window, {headerTools} from './Window.mjs';
import FormContainer from '../node_modules/neo.mjs/src/form/Container.mjs';
import PasswordField from '../node_modules/neo.mjs/src/form/field/Password.mjs';
import Toolbar       from '../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {t} from './Translate.mjs';

/**
 * @summary Password field that keeps what was typed: neo trims a text field's value on input and its input on
 * focus leave, so ' pw ' became 'pw' and ' ' became ''.
 * @protected
 */
class TypedPasswordField extends PasswordField {
    static config = {
        className: 'GO.PasswordPromptField'
    }

    /**
     * The input's value as typed, null before any typing
     * @member {String|null} typedValue=null
     */
    typedValue = null

    /**
     * True while neo applies typed input or trims it on focus leave, so beforeSetValue() can tell those from a
     * programmatic set
     * @member {Boolean} typing=false
     * @protected
     */
    typing = false

    /**
     * @summary Runs one of neo's own handlers that set the (trimmed) typed value, keeping typedValue.
     * @param {Function} fn
     * @protected
     */
    whileTyping(fn) {
        this.typing = true;

        try {
            fn()
        } finally {
            this.typing = false
        }
    }

    onInputValueChange(data) {
        this.typedValue = data.value;
        this.whileTyping(() => super.onInputValueChange(data));
        // neo clears an external error only when the trimmed value changes: typing spaces only kept "Required field"
        data.value && this.externalError && (this.error = null)
    }

    beforeSetValue(value, oldValue) {
        // a value not typed (reset(), a programmatic set) replaces the typed one; beforeSet runs even when the
        // value does not change (typed 'x ' then value = 'x'), afterSet does not
        this.typing || (this.typedValue = null);
        return super.beforeSetValue(value, oldValue)
    }

    onFocusLeave(data) {
        const me = this;

        me.whileTyping(() => super.onFocusLeave(data));

        // neo wrote the trimmed value into the input: put the spaces back, or typing on would drop them
        const inputEl = me.getInputEl();

        if (Neo.isString(me.typedValue) && inputEl && inputEl.value !== me.typedValue) {
            inputEl.value = me.typedValue;
            me.update()
        }
    }
}

Neo.setupClass(TypedPasswordField);

/**
 * @summary Asks for a password (go.PasswordPrompt).
 *
 * const password = await PasswordPrompt.ask({appName, windowId, title, message}) // null: cancelled
 * const password = await PasswordPrompt.ask({appName, windowId, allowEmpty: true}) // '' on OK with an empty field
 *
 * The password is returned as typed, never trimmed.
 */
class PasswordPrompt extends Window {
    static config = {
        className: 'GO.PasswordPrompt',
        cls      : ['go-confirm-dialog', 'go-password-prompt'],
        modal    : true,
        headerConfig: headerTools('close'),
        resizable: false,
        title    : t('Password'),
        // no animateTarget: position explicitly, .neo-floating parks it off-screen
        wrapperStyle: {left: 'calc(50vw - 200px)', top: '30vh', width: '400px'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * @member {String} message=''
         */
        message: '',
        /**
         * OK with an empty field answers '' instead of asking for a value (an optional password)
         * @member {Boolean} allowEmpty=false
         */
        allowEmpty: false
    }

    /**
     * Entered password, null when cancelled
     * @member {String|null} answer=null
     */
    answer = null

    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            ntype: 'component',
            cls  : ['go-confirm-message'],
            text : me.message
        }, {
            module   : FormContainer,
            reference: 'form',
            keys     : {Enter: () => me.onOk()},
            items    : [{
                module      : TypedPasswordField,
                name        : 'password',
                reference   : 'password',
                labelText   : t('Password'),
                labelPosition: 'inline',
                autoComplete: 'current-password'
                // no `required`: neo validates on focus leave and showed "Required" before the
                // user typed anything; onOk() shows it
            }]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            items : ['->', {
                module : Button,
                text   : t('Cancel'),
                handler: () => me.close()
            }, {
                module : Button,
                ui     : 'primary',
                text   : t('Ok'),
                handler: () => me.onOk()
            }]
        }]
    }

    /**
     * Focuses the field once mounted: neo's focusOnMount gives the focus to the first focusable
     * item (the header's close tool) on mount, which can come after a timer
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        const field = value && this.getReference('password');
        field && field.focus(field.getInputElId())
    }

    /**
     * @summary Closes with the entered password; an empty field is refused unless allowEmpty.
     */
    async onOk() {
        let me    = this,
            field = me.getReference('password'),
            value = field.typedValue ?? field.value ?? '';

        if (!value && !me.allowEmpty) {
            // typing clears it (neo resets an external error on a value change)
            field.error = t('Required field');
            return
        }

        me.answer = value;
        me.close()
    }

    /**
     * @summary Asks for a password.
     * @param {Object} config appName, windowId, title, message, allowEmpty
     * @returns {Promise<String|null>} the password as typed, null when cancelled
     */
    static ask(config) {
        return new Promise(resolve => {
            const dialog = Neo.create(PasswordPrompt, config);
            dialog.on('close', () => resolve(dialog.answer))
        })
    }
}

export default Neo.setupClass(PasswordPrompt);
