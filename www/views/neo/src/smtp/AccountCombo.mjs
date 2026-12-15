import ComboBox from '../form/ComboBox.mjs';
import {t}          from '../Translate.mjs';

/**
 * @summary Pick an SMTP account (go.smtp.AccountCombo), shown by its sender address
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
        properties   : ['id', 'fromName', 'fromEmail']
    }

    construct(config) {
        super.construct(config);
        config.labelText || (this.labelText = t('Account (SMTP)'))
    }
}

export default Neo.setupClass(AccountCombo);
