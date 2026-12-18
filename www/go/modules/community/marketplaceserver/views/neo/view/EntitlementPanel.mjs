import {escapeHtml}  from '../../../../../../../views/neo/src/Format.mjs';
import EntityList    from '../../../../../../../views/neo/src/grid/EntityList.mjs';
import ModulePanel   from '../../../../../../../views/neo/src/modules/ModulePanel.mjs';
import {t as coreT, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import {customerName} from '../marketplaceserverRules.mjs';
import {CustomerModel} from '../model/models.mjs';
import EntitlementGrid from './EntitlementGrid.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * @summary The Entitlements tab (classic EntitlementPanel): west a searchable customer list (company, else the
 * user's name), center the picked customer's licenses (GO.community.marketplaceserver.view.EntitlementGrid). A click on a
 * customer scopes the licenses to them; when a reload (search, a push) drops that customer from the list, the
 * licenses are cleared and Add is disabled again. Loads when the main view asks (load()).
 * @class GO.community.marketplaceserver.view.EntitlementPanel
 * @extends GO.modules.ModulePanel
 */
class EntitlementPanel extends ModulePanel {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.view.EntitlementPanel'
         * @protected
         */
        className: 'GO.community.marketplaceserver.view.EntitlementPanel',
        stateName: 'marketplaceserver-entitlements',
        regions  : {center: {width: 0}, east: false}
    }

    /**
     * @summary The customer list.
     * @returns {Object}
     */
    createWest() {
        const me = this;

        return {
            module   : EntityList,
            toolbar  : {batchEdit: false, showMore: false},
            tbarStart: [me.hideWestButton()],
            grid     : {
                multiSelect       : false,
                navigateOnRowClick: true,
                autoExpandColumn  : 'companyName',
                emptyIcon         : 'store',
                emptyText         : coreT('No records to display'),
                store             : {
                    entity    : 'MarketplaceServerCustomer',
                    model     : CustomerModel,
                    properties: ['id', 'userId', 'companyName', 'displayName'],
                    jmapSort  : [{property: 'companyName', isAscending: true}]
                },
                columns: [{
                    dataField: 'companyName',
                    text     : t('Customer'),
                    sortable : false,
                    renderer : ({record}) => escapeHtml(customerName(record))
                }]
            },
            listeners: {navigate: ({record}) => me.onCustomer(record)}
        }
    }

    /**
     * @summary The licenses of the picked customer.
     * @returns {Object}
     */
    createCenter() {
        return {module: EntitlementGrid, reference: 'grantList', tbarStart: [this.showWestButton()]}
    }

    /**
     * @summary No east panel (the regions leave it out).
     * @returns {null}
     */
    createEast() {
        return null
    }

    /**
     * @summary Clears the licenses when a reload of the customers drops the picked one.
     */
    onConstructed() {
        super.onConstructed();

        const me = this;

        me.getReference('west').getGrid().store.on('load', () => {
            const grid = me.getReference('grantList'),
                  id   = grid?.customerId;

            id && !me.getReference('west').getGrid().store.get(id) && grid.clearCustomer()
        })
    }

    /**
     * @summary A customer was clicked: show their licenses (on a phone: the center).
     * @param {Object} record
     */
    onCustomer(record) {
        const me = this;

        if (record) {
            me.getReference('grantList').setCustomer(record.id, customerName(record));
            me.activatePanel('center')
        }
    }

    /**
     * @summary Loads the customers and the (empty) license list, which then explains itself.
     * @returns {Promise<*>}
     */
    load() {
        const me = this;

        return Promise.all([
            me.getReference('west').getGrid().store.load(),
            me.getReference('grantList').getGrid().store.load()
        ])
    }
}

export default Neo.setupClass(EntitlementPanel);
