import ComboBox     from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * @summary Pick a MarketplaceServerCustomer (classic CustomerCombo): by the server's displayName (the company, else
 * the owning user's name, else "#id"; it needs `userId` loaded), typing searches the company and the user. Empty
 * means "All customers" (its placeholder), as the Activity filter uses it.
 *
 *     {module: CustomerCombo, labelText: t('Customer'), listeners: {change: …}}
 *
 * @class GO.community.marketplaceserver.form.CustomerCombo
 * @extends GO.form.ComboBox
 */
class CustomerCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.form.CustomerCombo'
         * @protected
         */
        className      : 'GO.community.marketplaceserver.form.CustomerCombo',
        entity         : 'MarketplaceServerCustomer',
        name           : 'customerId',
        labelText      : t('Customer'),
        labelPosition  : 'inline',
        placeholderText: t('All customers'),
        displayField   : 'displayName',
        properties     : ['id', 'userId', 'companyName', 'displayName'],
        jmapSort       : [{property: 'companyName', isAscending: true}]
    }
}

export default Neo.setupClass(CustomerCombo);
