import PasswordField from '../../node_modules/neo.mjs/src/form/field/Password.mjs';
import Trigger       from '../../node_modules/neo.mjs/src/form/field/trigger/Base.mjs';
import {writeText}   from '../clipboard.mjs';
import {notify}      from '../Notify.mjs';
import {t}           from '../Translate.mjs';
import {generatePassword, loadCoreSettings} from '../users/password.mjs';

/**
 * @summary The generate trigger of GO.form.PasswordGeneratorField.
 * @class GO.form.PasswordGeneratorTrigger
 * @extends Neo.form.field.trigger.Base
 */
class GenerateTrigger extends Trigger {
    static config = {
        /**
         * @member {String} className='GO.form.PasswordGeneratorTrigger'
         * @protected
         */
        className: 'GO.form.PasswordGeneratorTrigger',
        baseCls  : ['neo-field-trigger', 'go-password-generate-trigger'],
        iconCls  : 'fa fa-rotate',
        type     : 'generate'
    }

    construct(config) {
        super.construct(config);
        // icon only: tooltip, role and accessible name
        Object.assign(this.vdom, {role: 'button', title: t('Generate password'), 'aria-label': t('Generate password')})
    }

    /**
     * @summary Generates a password into the field.
     * @protected
     */
    onTriggerClick() {
        this.field.generate()
    }
}

Neo.setupClass(GenerateTrigger);

/**
 * @summary A password field with a "generate password" trigger (ExtJS go.form.PasswordGeneratorField):
 * the trigger fills in a random password (generatePassword() of src/users/password.mjs), copies it
 * to the clipboard and says so (shows it when the browser refuses the copy), and fires `generated`.
 *
 *     {module: PasswordGeneratorField, labelText: t('Password'), length: 16,
 *      listeners: {generated: ({password}) => confirmField.value = password}}
 *
 * Name "password" and autocomplete "new-password" by default, like ExtJS. The user and
 * account dialogs keep their own generate button, which also fills the confirmation field.
 * @class GO.form.PasswordGeneratorField
 * @extends Neo.form.field.Password
 */
class PasswordGeneratorField extends PasswordField {
    static config = {
        /**
         * @member {String} className='GO.form.PasswordGeneratorField'
         * @protected
         */
        className   : 'GO.form.PasswordGeneratorField',
        /**
         * @member {String} ntype='go-passwordgeneratorfield'
         * @protected
         */
        ntype       : 'go-passwordgeneratorfield',
        autoComplete: 'new-password',
        /**
         * Length of a generated password; longer when the field's minLength or the "Minimum password length"
         * system setting requires it
         * @member {Number} length=12
         */
        length      : 12,
        name        : 'password',
        triggers    : [GenerateTrigger]
    }

    /**
     * passwordMinLength of the core settings, loaded on construction (0 until then)
     * @member {Number} settingsMinLength=0
     */
    settingsMinLength = 0
    /**
     * Resolves when settingsMinLength is known (or could not be loaded)
     * @member {Promise<void>|null} settingsPromise=null
     */
    settingsPromise = null

    onConstructed() {
        super.onConstructed();

        // the server checks the length on save as well
        this.settingsPromise = loadCoreSettings().then(settings => {
            !this.isDestroyed && (this.settingsMinLength = parseInt(settings.passwordMinLength) || 0)
        }).catch(e => console.warn('PasswordGeneratorField: no core settings', e))
    }

    /**
     * @summary Fills in a new password as the user's value, copies it and fires `generated` {component, password}.
     * @returns {Promise<String>} the password
     */
    async generate() {
        let me = this;

        await me.settingsPromise;

        if (me.isDestroyed) {
            return ''
        }

        const password = generatePassword(Math.max(me.length, me.minLength || 0, me.settingsMinLength)),
              oldValue = me.value;

        me.clean = false;
        me.value = password;
        me.fireUserChangeEvent(password, oldValue);
        me.fire('generated', {component: me, password});

        // right after the click: browsers allow clipboard writes only shortly after a user gesture
        const copied = await writeText(me.windowId, password).catch(() => false);

        // not copied: show it once, the field masks it
        !me.isDestroyed && notify(me, copied ? t('The generated password has been copied to your clipboard.') : t('Password') + ': ' + password, {title: t('Password'), closable: !copied});

        return password
    }

    /**
     * @summary The text, '' when empty like a plain text field (GO.form.EntityPanel sends '' for those, not null).
     * @returns {String}
     */
    getSubmitValue() {
        return super.getSubmitValue() ?? ''
    }
}

export default Neo.setupClass(PasswordGeneratorField);
