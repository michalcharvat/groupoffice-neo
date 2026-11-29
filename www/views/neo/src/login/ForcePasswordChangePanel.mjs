import PasswordField from '../../node_modules/neo.mjs/src/form/field/Password.mjs';
import {t}           from '../Translate.mjs';
import AuthenticatorPanel from './AuthenticatorPanel.mjs';

/**
 * @summary Login step that makes the user choose a new password.
 *
 * Login step "forcepasswordchange" (go.login.ForcePasswordChangePanel) of a user an admin
 * marked "force password change": a new password; the login view adds the password of the
 * login (currentPassword, go\core\auth\ForcePasswordChange). Core's own step, LoginView finds it without a module.
 */
class ForcePasswordChangePanel extends AuthenticatorPanel {
    static config = {
        className: 'GO.login.ForcePasswordChangePanel'
    }

    /**
     * @summary The new password, twice.
     * @returns {Object[]}
     */
    createFields() {
        return [{
            ntype: 'component',
            cls  : ['go-login-text'],
            text : t('A password change is required. Please enter a new password.')
        }, {
            module       : PasswordField,
            name         : 'password',
            labelText    : t('Password'),
            labelPosition: 'inline',
            autoComplete : 'new-password',
            required     : true
        }, {
            module       : PasswordField,
            name         : 'confirmPassword',
            labelText    : t('Confirm password'),
            labelPosition: 'inline',
            autoComplete : 'new-password',
            required     : true
        }]
    }

    /**
     * @summary The new password, null while invalid or not confirmed.
     * @returns {Promise<Object|null>}
     */
    async getAuthenticatorData() {
        const confirm = await this.getField('confirmPassword');

        // the mismatch error of an earlier try would keep the form invalid
        confirm.error = null;

        const values = await super.getAuthenticatorData();

        if (!values) {
            return null
        }

        const data = passwordChangeData(values);

        if (!data) {
            confirm.error = t("The passwords didn't match")
        }

        return data
    }

    /**
     * @summary Text of a server validation error code.
     * @param {String} field
     * @param {Number} code GO ErrorCode
     * @returns {String|null}
     */
    errorText(field, code) {
        return {1: t('Password is required'), 5: t('Not found')}[code] || null
    }

    /**
     * @summary Shows the server's errors at the password fields.
     * @param {Object|Array} errors
     */
    async setErrors(errors) {
        // the user's validation errors (min length, ...) may name other properties: show them at the password
        const mapped = {};

        Object.entries(errors || {}).forEach(([key, error]) => mapped[key === 'confirmPassword' ? key : 'password'] ??= error);
        await super.setErrors(Array.isArray(errors) ? errors : mapped)
    }

    /**
     * @summary Empties the fields and focuses the password.
     */
    async clear() {
        await super.clear();

        const field = await this.getField('password');
        field && this.timeout(50).then(() => field.isDestroyed || field.focus(field.getInputElId()))
    }
}

/**
 * The authenticator's data, null when the passwords differ
 * @param {Object} values {password, confirmPassword}
 * @returns {Object|null} {password}
 */
export function passwordChangeData({password, confirmPassword}) {
    return password === confirmPassword ? {password} : null
}

export default Neo.setupClass(ForcePasswordChangePanel);
