import Button       from '../../../../../../../views/neo/src/button/Button.mjs';
import {escapeHtml, formatNumber, formatUserDateTime, statusHtml} from '../../../../../../../views/neo/src/Format.mjs';
import EntityList   from '../../../../../../../views/neo/src/grid/EntityList.mjs';
import GridPanel    from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import {t as coreT, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import {flagHtml, isRetired, labelOf, PRODUCT_TYPES} from '../marketplaceserverRules.mjs';
import {ProductModel} from '../model/models.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * Type filter buttons: reference → product type (null: all)
 * @type {Array[]}
 */
const TYPE_BUTTONS = [['typeAll', null, () => coreT('All')], ['typeModule', 'module', () => t('Modules')],
    ['typeCollection', 'collection', () => t('Collections')]];

/**
 * @summary The Products tab (classic ProductGrid): the catalog sorted by sort order, a type filter (All / Modules /
 * Collections, one pressed at a time), search, Add, double click / row ⋮ Edit and Delete
 * (GO.community.marketplaceserver.view.ProductDialog). A product whose "available until" day is over shows that date red.
 * Loads when the main view asks (load()).
 * @class GO.community.marketplaceserver.view.ProductGrid
 * @extends GO.grid.EntityList
 */
class ProductGrid extends EntityList {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.view.ProductGrid'
         * @protected
         */
        className: 'GO.community.marketplaceserver.view.ProductGrid',
        mayAdd   : true
    }

    /**
     * @summary The type buttons, the grid and its store.
     * @param {Object} config
     */
    construct(config) {
        const me = this;

        super.construct({
            ...config,
            toolbar  : {batchEdit: false},
            // one segmented group like the client toolbar (classic: toggleGroup)
            tbarStart: [{
                ntype : 'container',
                cls   : ['go-segments'],
                flex  : 'none',
                layout: {ntype: 'hbox'},
                items : TYPE_BUTTONS.map(([reference, type, text]) => ({
                    module : Button,
                    cls    : ['go-segment'],
                    reference,
                    text   : text(),
                    pressed: type === null,
                    handler: () => me.setType(type)
                }))
            }],
            grid: {
                stateId           : 'community-marketplaceserver-product-grid',
                navigateOnRowClick: false,
                autoExpandColumn: 'title',
                emptyIcon       : 'store',
                emptyText       : t('No products yet. Add one to build your catalog.'),
                entityActions   : {dialog: () => import('./ProductDialog.mjs'), displayField: 'title'},
                store           : {
                    entity    : 'MarketplaceServerProduct',
                    model     : ProductModel,
                    properties: ['id', 'type', 'moduleName', 'title', 'price', 'currency', 'active', 'availableUntil',
                        'sortOrder', 'permissionLevel'],
                    jmapSort  : [{property: 'sortOrder', isAscending: true}]
                },
                columns: [{
                    dataField: 'title',
                    text     : coreT('Title'),
                    width    : 200,
                    renderer : ({value}) => escapeHtml(value)
                }, {
                    dataField: 'type',
                    text     : t('Type'),
                    width    : 120,
                    renderer : ({value}) => escapeHtml(labelOf(PRODUCT_TYPES, value, t))
                }, {
                    dataField: 'moduleName',
                    text     : t('Module name'),
                    width    : 160,
                    renderer : ({value}) => escapeHtml(value)
                }, {
                    dataField: 'price',
                    text     : t('Price'),
                    width    : 110,
                    cellAlign: 'right',
                    renderer : ({value, record}) => value === null || value === undefined ? '' :
                        escapeHtml(formatNumber(value) + ' ' + (record.currency || ''))
                }, {
                    dataField: 'active',
                    text     : t('Active'),
                    width    : 70,
                    cellAlign: 'center',
                    renderer : ({value}) => flagHtml(value)
                }, {
                    dataField: 'availableUntil',
                    text     : t('Available until'),
                    width    : 130,
                    renderer : ({value}) => {
                        const day = value ? formatUserDateTime(value, null, 'date') : '';
                        // a closed window (retired product) stands out
                        return isRetired(value, new Date()) ? statusHtml(day, 'danger') : escapeHtml(day)
                    }
                }, {
                    dataField: 'sortOrder',
                    text     : coreT('Sort order'),
                    width    : 90,
                    cellAlign: 'right'
                }, GridPanel.rowMenuColumn()]
            }
        })
    }

    /**
     * @summary Shows one product type (null: all), the pressed button follows.
     * @param {String|null} type
     */
    setType(type) {
        const me = this;

        TYPE_BUTTONS.forEach(([reference, value]) => me.getReference(reference).pressed = value === type);
        me.getGrid().store.setFilter({type: type || undefined})
    }

    /**
     * @summary Loads the rows (the main view calls it when the tab opens).
     * @returns {Promise<*>}
     */
    load() {
        return this.getGrid().store.load()
    }
}

export default Neo.setupClass(ProductGrid);
