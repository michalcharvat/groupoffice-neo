import Toolbar        from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import {addDays, parseYmd, userNow, weekStart} from '../../../../../../../views/neo/src/DateUtil.mjs';
import {escapeHtml}   from '../../../../../../../views/neo/src/Format.mjs';
import BoolCheckBox   from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import DateRangeField from '../../../../../../../views/neo/src/form/DateRangeField.mjs';
import EntityList     from '../../../../../../../views/neo/src/grid/EntityList.mjs';
import ModulePanel, {westFields} from '../../../../../../../views/neo/src/modules/ModulePanel.mjs';
import {t as coreT, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import {ACTIVITY_TYPES, amountText, labelOf} from '../marketplaceserverRules.mjs';
import CustomerCombo  from '../form/CustomerCombo.mjs';
import {ActivityModel} from '../model/models.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * @summary The Activity tab (classic ActivityPanel with ActivityGrid): the read-only marketplace audit log (downloads,
 * purchases, refunds, registrations, grants …), newest first, with search; west the filters as in the history log:
 * the period (this week when the tab opens), a customer and the event types (none ticked: all). No add, edit or
 * delete: the system writes these rows. Loads when the main view asks (load()).
 * @class GO.community.marketplaceserver.view.ActivityPanel
 * @extends GO.modules.ModulePanel
 */
class ActivityPanel extends ModulePanel {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.view.ActivityPanel'
         * @protected
         */
        className: 'GO.community.marketplaceserver.view.ActivityPanel',
        stateName: 'marketplaceserver-activity',
        regions  : {center: {width: 0}, east: false}
    }

    /**
     * The period was set once (load())
     * @member {Boolean} loaded=false
     */
    loaded = false

    /**
     * @summary The filters: period, customer, event types.
     * @returns {Object}
     */
    createWest() {
        const me      = this,
              apply   = () => me.loaded && me.applyFilters();

        return {
            ntype : 'container',
            cls   : ['go-scroll'],
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module: Toolbar,
                flex  : 'none',
                items : ['->', me.hideWestButton()]
            }, westFields([{
                module       : DateRangeField,
                reference    : 'period',
                labelText    : coreT('Date'),
                labelPosition: 'inline',
                listeners    : {change: apply}
            }, {
                module   : CustomerCombo,
                reference: 'customer',
                listeners: {change: apply}
            }]), {
                module: Toolbar,
                flex  : 'none',
                items : [{ntype: 'component', tag: 'h4', cls: ['go-toolbar-title'], text: coreT('Actions')}]
            }, westFields(ACTIVITY_TYPES.map(([type]) => ({
                module    : BoolCheckBox,
                reference : 'type-' + type,
                valueLabel: labelOf(ACTIVITY_TYPES, type, t),
                listeners : {change: apply}
            })))]
        }
    }

    /**
     * @summary The activity log.
     * @returns {Object}
     */
    createCenter() {
        return {
            module   : EntityList,
            reference: 'activityList',
            tbarStart: [this.showWestButton()],
            toolbar  : {batchEdit: false, showMore: false},
            grid     : {
                stateId           : 'community-marketplaceserver-activity-grid',
                navigateOnRowClick: false,
                multiSelect       : false,
                autoExpandColumn  : 'moduleName',
                emptyIcon         : 'history',
                emptyText         : t('No activity for the selected filters. Widen the date range or clear the filters.'),
                store             : {
                    entity    : 'MarketplaceServerActivity',
                    model     : ActivityModel,
                    properties: ['id', 'createdAt', 'type', 'customerId', 'productId', 'moduleName', 'version',
                        'hostname', 'amount', 'currency', 'ref', 'ip'],
                    relations : ['customer', 'product'],
                    jmapSort  : [{property: 'createdAt', isAscending: false}]
                },
                columns: [{
                    dataField: 'createdAt',
                    text     : t('When'),
                    width    : 150,
                    type     : 'datecolumn',
                    shortDate: false
                }, {
                    dataField: 'type',
                    text     : t('Event'),
                    width    : 150,
                    renderer : ({value}) => escapeHtml(labelOf(ACTIVITY_TYPES, value, t))
                }, {
                    dataField: 'customer',
                    text     : t('Customer'),
                    width    : 160,
                    sortable : false,
                    renderer : ({value, record}) => escapeHtml(value?.companyName || (record.customerId ? '#' + record.customerId : '-'))
                }, {
                    dataField: 'moduleName',
                    text     : t('Item'),
                    width    : 200,
                    sortable : false,
                    renderer : ({value, record}) => {
                        const label = value || record.product?.title;
                        return escapeHtml(label ? (record.version ? label + ' ' + record.version : label) : '-')
                    }
                }, {
                    dataField: 'amount',
                    text     : t('Amount'),
                    width    : 110,
                    cellAlign: 'right',
                    renderer : ({value, record}) => escapeHtml(amountText(value, record.currency))
                }, {
                    dataField: 'ref',
                    text     : t('Reference'),
                    width    : 180,
                    sortable : false,
                    renderer : ({value, record}) => escapeHtml(value || record.ip || '')
                }]
            }
        }
    }

    /**
     * @summary No east panel (the regions leave it out).
     * @returns {null}
     */
    createEast() {
        return null
    }

    /**
     * @summary The west filters as the store filter (createdAt, customerId, actions); empty ones are left out.
     * @returns {Promise<*>}
     */
    applyFilters() {
        const me      = this,
              actions = ACTIVITY_TYPES.map(([type]) => type).filter(type => me.getReference('type-' + type).checked);

        return me.getReference('activityList').getGrid().store.setFilter({
            createdAt : me.getReference('period').value || undefined,
            customerId: me.getReference('customer').getSubmitValue() || undefined,
            actions   : actions.length ? actions : undefined
        })
    }

    /**
     * @summary First open: the period is this week (classic setThisWeek()), then the log loads.
     * @returns {Promise<*>}
     */
    load() {
        const me    = this,
              today = parseYmd(userNow());

        if (!me.loaded) {
            me.getReference('period').setRange(weekStart(today), addDays(weekStart(today), 6));
            me.loaded = true
        }

        return me.applyFilters()
    }
}

export default Neo.setupClass(ActivityPanel);
