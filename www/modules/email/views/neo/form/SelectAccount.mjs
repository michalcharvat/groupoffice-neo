import ComboBox from '../../../../../views/neo/src/form/ComboBox.mjs';
import client   from '../../../../../views/neo/src/jmap/Client.mjs';
import {t}      from '../util.mjs';

/**
 * @summary Pick an e-mail account (ExtJS GO.email.SelectAccount): the rows of email/account/store by
 * user name, the value is the account id. Pass the store's filters in `baseParams`, e.g. the accounts a user
 * may write (sync settings):
 *
 *     {module: SelectAccount, name: 'syncSettings.account_id', baseParams: {permissionLevel: LEVEL_WRITE}, emptySubmitValue: 0}
 *
 * @class GO.legacy.email.form.SelectAccount
 * @extends GO.form.ComboBox
 */
class SelectAccount extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.legacy.email.form.SelectAccount'
         * @protected
         */
        className    : 'GO.legacy.email.form.SelectAccount',
        selectOnFocus: true,
        url          : 'email/account/store',
        name         : 'account_id',
        labelText    : t('E-mail Account'),
        labelPosition: 'inline',
        displayField : 'username',
        valueField   : 'id',
        /**
         * Submitted without an account, e.g. 0 for a NOT NULL column (sync_settings.account_id)
         * @member {Number|null} emptySubmitValue=null
         */
        emptySubmitValue: null
    }

    /**
     * @returns {Number|String|null} the account id, else emptySubmitValue
     */
    getSubmitValue() {
        return super.getSubmitValue() ?? this.emptySubmitValue
    }

    /**
     * @summary A preset id off the first page: its name through email/account/display (ExtJS SelectAccount.setValue())
     * @param {Number|String} id
     * @returns {Promise<Object|null>}
     * @protected
     */
    async resolveLegacyValue(id) {
        let me  = this,
            row = await super.resolveLegacyValue(id);

        if (row) {
            return row
        }

        try {
            const {data} = await client.legacy('email/account/display', {id});
            return data?.username ? me.textValue({[me.valueField]: id, [me.displayField]: data.username}) : null
        } catch (e) {
            // no access or deleted: ComboBox shows the id
            return null
        }
    }

    /**
     * @summary 0 is "no account" (e.g. sync_settings.account_id NOT NULL DEFAULT 0, ExtJS setValue(!id)): shown
     * empty, submitted as 0
     * @param {Object|Number|String|null} value
     * @param {Object|null} oldValue
     * @returns {Object|null}
     * @protected
     */
    beforeSetValue(value, oldValue) {
        let me = this;

        if (value === 0 || value === '0') {
            value = me.textValue({[me.valueField]: 0, [me.displayField]: ''})
        }

        return super.beforeSetValue(value, oldValue)
    }
}

export default Neo.setupClass(SelectAccount);
