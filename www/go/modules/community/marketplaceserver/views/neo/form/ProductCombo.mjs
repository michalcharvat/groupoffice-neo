import ComboBox     from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * @summary Pick a MarketplaceServerProduct by title (classic product combos of EntitlementDialog, sorted by sort
 * order, and ReleaseDialog, module products only by title: `jmapFilter: {type: 'module'}`).
 *
 *     {module: ProductCombo, required: true}
 *     {module: ProductCombo, labelText: t('Module'), jmapFilter: {type: 'module'}, jmapSort: [{property: 'title', isAscending: true}]}
 *
 * @class GO.community.marketplaceserver.form.ProductCombo
 * @extends GO.form.ComboBox
 */
class ProductCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.form.ProductCombo'
         * @protected
         */
        className    : 'GO.community.marketplaceserver.form.ProductCombo',
        entity       : 'MarketplaceServerProduct',
        name         : 'productId',
        labelText    : t('Product'),
        labelPosition: 'inline',
        displayField : 'title',
        properties   : ['id', 'title', 'type', 'moduleName'],
        jmapSort     : [{property: 'sortOrder', isAscending: true}]
    }
}

export default Neo.setupClass(ProductCombo);
