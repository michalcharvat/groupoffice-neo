import {toIsoAt}    from '../../../../../../../views/neo/src/DateUtil.mjs';
import {escapeHtml, formatUserDateTime, statusHtml} from '../../../../../../../views/neo/src/Format.mjs';
import EntityList   from '../../../../../../../views/neo/src/grid/EntityList.mjs';
import GridPanel    from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import client       from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {setDataAndFireLoad} from '../../../../../../../views/neo/src/data/setData.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {t as coreT, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import ConfirmDialog from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import {EntitlementModel} from '../model/models.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * Customer filter while no customer is picked: matches no entitlement (the server's customerId filter ignores
 * empty values, so an empty one would list every license), also when the search sets the store filter
 * @type {Number}
 */
const NO_CUSTOMER = -1;

/**
 * @summary The licenses (entitlements) of one customer (classic EntitlementGrid in panel mode, as the Entitlements
 * tab uses it): product, expires at ("Never"), source and status (Active / Revoked), newest first, search. Empty and
 * Add disabled until setCustomer(); Add grants a product to that customer (GO.community.marketplaceserver.view.EntitlementDialog,
 * titled with the customer's name). Double click / row ⋮ Edit, Revoke (asks) or Restore, Delete.
 * @class GO.community.marketplaceserver.view.EntitlementGrid
 * @extends GO.grid.EntityList
 */
class EntitlementGrid extends EntityList {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.view.EntitlementGrid'
         * @protected
         */
        className: 'GO.community.marketplaceserver.view.EntitlementGrid',
        addDenied: 'disable'
    }

    /**
     * The customer the list shows, null: none picked
     * @member {String|null} customerId=null
     */
    customerId = null

    /**
     * The picked customer's name (the Add dialog's title)
     * @member {String|null} customerLabel=null
     */
    customerLabel = null

    /**
     * @summary The grid and its store, scoped to no customer.
     * @param {Object} config
     */
    construct(config) {
        const me = this;

        super.construct({
            ...config,
            toolbar: {batchEdit: false},
            grid   : {
                stateId           : 'community-marketplaceserver-entitlement-grid',
                navigateOnRowClick: false,
                autoExpandColumn  : 'product',
                emptyIcon         : 'store',
                emptyText         : t('Select a customer to see their licenses.'),
                entityActions     : {
                    dialog      : () => import('./EntitlementDialog.mjs'),
                    rowMenuItems: (record, {edit, delete: del}) => [edit, record.revokedAt ? {
                        text   : t('Restore'),
                        icon   : 'check_circle',
                        handler: () => me.setRevoked(record, false)
                    } : {
                        text   : t('Revoke'),
                        icon   : 'block',
                        handler: () => me.confirmRevoke(record)
                    }, {separator: true}, del]
                },
                store: {
                    entity    : 'MarketplaceServerEntitlement',
                    model     : EntitlementModel,
                    properties: ['id', 'customerId', 'productId', 'expiresAt', 'revokedAt', 'source', 'permissionLevel'],
                    relations : ['product'],
                    jmapFilter: {customerId: NO_CUSTOMER},
                    jmapSort  : [{property: 'id', isAscending: false}]
                },
                columns: [{
                    dataField: 'product',
                    text     : t('Product'),
                    width    : 220,
                    renderer : ({value}) => value ? escapeHtml(value.title) : '-'
                }, {
                    dataField: 'expiresAt',
                    text     : t('Expires at'),
                    width    : 140,
                    renderer : ({value}) => escapeHtml(value ? formatUserDateTime(value, null, 'date') : t('Never'))
                }, {
                    dataField: 'source',
                    text     : t('Source'),
                    width    : 120,
                    renderer : ({value}) => escapeHtml(value)
                }, {
                    dataField: 'revokedAt',
                    text     : t('Status'),
                    width    : 100,
                    renderer : ({value}) => value ? statusHtml(t('Revoked'), 'danger') : escapeHtml(t('Active'))
                }, GridPanel.rowMenuColumn()]
            }
        })
    }

    /**
     * @summary Shows one customer's licenses; Add grants to them.
     * @param {String} customerId
     * @param {String} customerLabel
     */
    setCustomer(customerId, customerLabel) {
        const me   = this,
              grid = me.getGrid();

        me.customerId    = String(customerId);
        me.customerLabel = customerLabel;
        me.mayAdd        = true;
        me.addValues     = {customerId: me.customerId};
        grid.emptyText   = t('No licenses for this customer yet. Use Add to grant a product.');
        // the old customer's rows must not stay actionable while (or when) the new query fails
        setDataAndFireLoad(grid.store, []);
        grid.store.setFilter({customerId: me.customerId}).catch(() => {})
    }

    /**
     * @summary No customer picked (the customer left the list): no licenses shown, Add disabled.
     */
    clearCustomer() {
        const me   = this,
              grid = me.getGrid();

        me.customerId    = null;
        me.customerLabel = null;
        me.mayAdd        = false;
        me.addValues     = null;
        grid.emptyText   = t('Select a customer to see their licenses.');
        setDataAndFireLoad(grid.store, []);
        grid.store.setFilter({customerId: NO_CUSTOMER}).catch(() => {})
    }

    /**
     * @summary Add: a grant for the picked customer, the dialog titled with their name.
     * @returns {Promise<*>}
     */
    onAdd() {
        const me = this;

        return me.customerId ? me.getGrid().openDialog({values: {customerId: me.customerId}, customerLabel: me.customerLabel}) : null
    }

    /**
     * @summary Revoke after the classic question (the grant is kept and can be restored).
     * @param {Object} record
     * @returns {Promise<void>}
     */
    async confirmRevoke(record) {
        const me = this;

        if (await ConfirmDialog.ask({appName: me.appName, windowId: me.windowId, title: t('Revoke'),
            message: t("Revoke this license? The customer's instances lose it at their next refresh (within hours). The grant is kept and can be restored.")})) {
            me.isDestroyed || await me.setRevoked(record, true)
        }
    }

    /**
     * @summary Revokes (revokedAt now) or restores (null) a license; the list reloads with the push.
     * @param {Object} record
     * @param {Boolean} revoke
     * @returns {Promise<void>}
     */
    async setRevoked(record, revoke) {
        const me = this;

        try {
            const response = await client.set('MarketplaceServerEntitlement', {
                      update: {[record.id]: {revokedAt: revoke ? toIsoAt(new Date()) : null}}
                  }),
                  failed   = response?.notUpdated?.[record.id];

            if (failed) {
                throw new Error(failed.description || coreT('Failed to save'))
            }
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }
}

export default Neo.setupClass(EntitlementGrid);
