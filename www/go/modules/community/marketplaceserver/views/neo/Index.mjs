import ModuleRegistry from '../../../../../../views/neo/src/ModuleRegistry.mjs';
import relations      from '../../../../../../views/neo/src/Relations.mjs';
import {translator}   from '../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'marketplaceserver');

// classic Module.js entities
relations.register('MarketplaceServerRelease', {product: {store: 'MarketplaceServerProduct', fk: 'productId'}});
relations.register('MarketplaceServerCustomer', {user: {store: 'User', fk: 'userId'}});
relations.register('MarketplaceServerApiToken', {customer: {store: 'MarketplaceServerCustomer', fk: 'customerId'}});
relations.register('MarketplaceServerEntitlement', {
    customer: {store: 'MarketplaceServerCustomer', fk: 'customerId'},
    product : {store: 'MarketplaceServerProduct', fk: 'productId'}
});
relations.register('MarketplaceServerActivity', {
    customer: {store: 'MarketplaceServerCustomer', fk: 'customerId'},
    product : {store: 'MarketplaceServerProduct', fk: 'productId'}
});

ModuleRegistry.register({
    package   : 'community',
    name      : 'marketplaceserver',
    title     : t('Marketplace server'),
    capability: 'go:community:marketplaceserver',
    // classic iconCls ic-store (Paper theme: "store")
    icon      : 'store',
    // classic MainPanel has tabs for module managers only (an empty panel for the others): no view without mayManage
    mainViewAvailable: () => ModuleRegistry.isAvailable('community', 'marketplaceserver', 'mayManage'),
    mainView  : () => import('./view/MarketplaceServerMain.mjs')
});
