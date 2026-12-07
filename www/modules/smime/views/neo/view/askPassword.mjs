import PasswordPrompt from '../../../../../views/neo/src/PasswordPrompt.mjs';
import {t}            from '../api.mjs';

/**
 * Asks the password of the user's S/MIME certificate (ExtJS GO.dialog.PasswordDialog in PluginEmailComposer and
 * GO.email.MessagePanel): before sending a signed or encrypted message, and to decrypt one
 * @param {Object} cmp the asking component (appName, windowId)
 * @param {Boolean} [wrong=false] the last password was wrong
 * @returns {Promise<String|null>} null: cancelled
 */
export default function askPassword(cmp, wrong=false) {
    const message = t('Please enter the password of your SMIME certificate.');

    return PasswordPrompt.ask({
        appName : cmp.appName,
        windowId: cmp.windowId,
        title   : 'SMIME ' + t('Password'),
        message : wrong ? t('The SMIME password was incorrect.') + ' ' + message : message
    })
}
