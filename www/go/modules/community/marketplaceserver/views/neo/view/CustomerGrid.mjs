import {escapeHtml, statusHtml} from '../../../../../../../views/neo/src/Format.mjs';
import EntityList   from '../../../../../../../views/neo/src/grid/EntityList.mjs';
import GridPanel    from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import client       from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notify, notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {t as coreT, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import ConfirmDialog from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import {customerStatus} from '../marketplaceserverRules.mjs';
import {CustomerModel} from '../model/models.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * @summary The Customers tab (classic CustomerGrid): user, company, status (active / pending verification / disabled),
 * Stripe customer id and creation date, newest first; search (company and user), Add (a manual customer for any user,
 * GO.community.marketplaceserver.view.CustomerDialog), double click Edit. The row ⋮ holds the account actions: Disable account,
 * or Enable account / Verify & enable, Resend verification e-mail (unverified accounts), Issue token (the plain token
 * shown once) and Delete. Loads when the main view asks (load()).
 * @class GO.community.marketplaceserver.view.CustomerGrid
 * @extends GO.grid.EntityList
 */
class CustomerGrid extends EntityList {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.view.CustomerGrid'
         * @protected
         */
        className: 'GO.community.marketplaceserver.view.CustomerGrid',
        mayAdd   : true
    }

    /**
     * @summary The grid and its store.
     * @param {Object} config
     */
    construct(config) {
        const me = this;

        super.construct({
            ...config,
            toolbar: {batchEdit: false},
            grid   : {
                stateId           : 'community-marketplaceserver-customer-grid',
                navigateOnRowClick: false,
                autoExpandColumn  : 'user',
                emptyIcon         : 'store',
                emptyText         : t('No customers yet. Customers appear here after they register from the marketplace client.'),
                entityActions     : {
                    dialog      : () => import('./CustomerDialog.mjs'),
                    displayField: 'displayName',
                    rowMenuItems: (record, {edit, delete: del}) => [edit, ...me.accountItems(record), {separator: true}, {
                        text   : t('Issue token'),
                        icon   : 'vpn_key',
                        handler: () => me.issueToken(record)
                    }, del]
                },
                store: {
                    entity    : 'MarketplaceServerCustomer',
                    model     : CustomerModel,
                    properties: ['id', 'userId', 'displayName', 'companyName', 'verifiedAt', 'enabled',
                        'stripeCustomerId', 'createdAt', 'permissionLevel'],
                    relations : ['user'],
                    jmapSort  : [{property: 'createdAt', isAscending: false}]
                },
                columns: [{
                    dataField: 'user',
                    text     : coreT('User'),
                    width    : 200,
                    renderer : ({value}) => value ? escapeHtml(value.displayName) : '-'
                }, {
                    dataField: 'companyName',
                    text     : t('Company'),
                    width    : 180,
                    renderer : ({value}) => value ? escapeHtml(value) : '-'
                }, {
                    dataField: 'verifiedAt',
                    text     : t('Status'),
                    width    : 150,
                    sortable : false,
                    renderer : ({record}) => {
                        const {text, tone} = customerStatus(record);
                        return statusHtml(t(text), tone)
                    }
                }, {
                    dataField: 'stripeCustomerId',
                    text     : t('Stripe customer ID'),
                    width    : 220,
                    renderer : ({value}) => escapeHtml(value)
                }, {
                    dataField: 'createdAt',
                    text     : coreT('Created at'),
                    width    : 140,
                    type     : 'datecolumn'
                }, GridPanel.rowMenuColumn()]
            }
        })
    }

    /**
     * @summary The account state items of a row (classic showMoreMenu()).
     * @param {Object} record
     * @returns {Object[]}
     */
    accountItems(record) {
        const me = this;

        if (record.enabled) {
            return [{text: t('Disable account'), icon: 'block', handler: () => me.setEnabled(record, false)}]
        }

        return [{
            text   : record.verifiedAt ? t('Enable account') : t('Verify & enable'),
            icon   : 'check_circle',
            handler: () => me.setEnabled(record, true)
        }, ...record.verifiedAt ? [] : [{
            text   : t('Resend verification e-mail'),
            icon   : 'email',
            handler: () => me.resendVerification(record)
        }]]
    }

    /**
     * @summary Enables or disables the customer's account (MarketplaceServerCustomer/setEnabled), then reads the rows
     * again: the status comes from the server.
     * @param {Object} record
     * @param {Boolean} enabled
     * @returns {Promise<void>}
     */
    async setEnabled(record, enabled) {
        const me = this;

        try {
            await client.call('MarketplaceServerCustomer/setEnabled', {customerId: record.id, enabled});
            me.isDestroyed || await me.getGrid().store.load()
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Sends the verification e-mail again; the server skips accounts not awaiting a first verification.
     * @param {Object} record
     * @returns {Promise<void>}
     */
    async resendVerification(record) {
        const me = this;

        try {
            const response = await client.call('MarketplaceServerCustomer/resendVerification', {customerId: record.id});

            me.isDestroyed || notify(me, response?.skipped
                ? t('This account is not awaiting verification — no e-mail was sent.')
                : t('Verification e-mail sent.'), {title: t('Customers')})
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Issues a fresh API token (MarketplaceServerApiToken/issue) and shows it once.
     * @param {Object} record
     * @returns {Promise<void>}
     */
    async issueToken(record) {
        const me = this;

        try {
            const {token} = await client.call('MarketplaceServerApiToken/issue', {customerId: record.id});

            // classic go.Window with the token in a code block and Close
            me.isDestroyed || await ConfirmDialog.alert({appName: me.appName, windowId: me.windowId, title: t('Issue token'),
                messageHtml: `<p>${escapeHtml(t('Copy this token now. It will not be shown again.'))}</p>` +
                    `<pre style="white-space:pre-wrap;word-break:break-all">${escapeHtml(token)}</pre>`})
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Loads the rows (the main view calls it when the tab opens).
     * @returns {Promise<*>}
     */
    load() {
        return this.getGrid().store.load()
    }
}

export default Neo.setupClass(CustomerGrid);
