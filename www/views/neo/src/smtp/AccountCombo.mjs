import ComboBox from '../form/ComboBox.mjs';
import {t}          from '../Translate.mjs';

/**
 * @summary Pick an SMTP account (go.smtp.AccountCombo), shown as "fromName: fromEmail" (two accounts may
 * share an address); typing searches the server's text filter (host, sender name and address)
 *
 *     {module: AccountCombo, name: 'smtpAccountId'}
 */
class AccountCombo extends ComboBox {
    static config = {
        className    : 'GO.smtp.AccountCombo',
        selectOnFocus: true,
        entity       : 'SmtpAccount',
        name         : 'smtpAccountId',
        labelPosition: 'inline',
        displayField : 'fromEmail',
        properties   : ['id', 'fromName', 'fromEmail'],
        displayRenderer: account => account.fromName ? account.fromName + ': ' + account.fromEmail : account.fromEmail
    }

    construct(config) {
        super.construct(config);
        config.labelText || (this.labelText = t('Account (SMTP)'))
    }
}

export default Neo.setupClass(AccountCombo);
