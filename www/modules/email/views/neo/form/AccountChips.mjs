import Chips  from '../../../../../views/neo/src/form/Chips.mjs';
import client from '../../../../../views/neo/src/jmap/Client.mjs';
import {t}    from '../util.mjs';

/**
 * @summary Pick several e-mail accounts as chips (classic: core go.form.Chips over a GO.data.JsonStore of
 * email/account/store, displayField "email", e.g. sf/dmarcreport "Monitor accounts"), value = account ids.
 *
 * The multi-value counterpart of GO.legacy.email.form.SelectAccount: the ▾ menu lists the accounts of email/account/store
 * matching the typed text (its `query`), by e-mail address (else the user name). Pass the store's filters in
 * `baseParams`, as for SelectAccount. A stored id the user cannot see any more stays in the value and shows "#id".
 *
 *     {module: AccountChips, name: 'settings.emailAccountIds', labelText: t('Monitor accounts')}
 *     {module: AccountChips, baseParams: {permissionLevel: LEVEL_WRITE}}
 *
 * @class GO.legacy.email.form.AccountChips
 * @extends GO.form.Chips
 */
class AccountChips extends Chips {
    static config = {
        /**
         * @member {String} className='GO.legacy.email.form.AccountChips'
         * @protected
         */
        className    : 'GO.legacy.email.form.AccountChips',
        name         : 'accountIds',
        labelText    : t('E-mail accounts'),
        labelPosition: 'inline',
        displayField : 'text',
        /**
         * Parameters of every email/account/store request (its filters, e.g. permissionLevel)
         * @member {Object} baseParams={}
         */
        baseParams: {}
    }

    /**
     * All accounts of the store, loaded once for the chips of preset ids
     * @member {Promise<Object[]>|null} allAccounts=null
     * @protected
     */
    allAccounts = null

    /**
     * @summary A preset id's chip shows its account from one load of every account, not a request per chip.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            chipRenderer: async id => {
                // a failed load is not kept: the next chip asks again
                const accounts = await (this.allAccounts ??= this.query('', 0).catch(() => (this.allAccounts = null, []))),
                      account  = accounts.find(a => String(a.id) === String(id));

                return {text: account ? account.text : '#' + id}
            },
            ...config
        })
    }

    /**
     * @summary The rows of email/account/store matching a text, as {id, text}.
     * @param {String} text
     * @param {Number} limit 0: every account
     * @returns {Promise<Object[]>}
     * @protected
     */
    async query(text, limit) {
        const {results = []} = await client.legacy('email/account/store', {
            ...this.baseParams,
            ...text ? {query: text} : {},
            start: 0,
            limit
        });

        return results.map(row => ({id: Number(row.id), text: row.email || row.username || String(row.id)}))
    }
}

export default Neo.setupClass(AccountChips);
