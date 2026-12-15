import ModuleRegistry from '../../../../../../views/neo/src/ModuleRegistry.mjs';
import {translator}  from '../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'marketplace');

ModuleRegistry.register({
    package   : 'community',
    name      : 'marketplace',
    title     : t('Marketplace'),
    capability: 'go:community:marketplace',
    entities  : ['MarketplaceRepository'],
    // System settings → Marketplace: administrators and users with the module's mayManage right
    systemSettings: {
        title  : t('Marketplace'),
        // classic ic-shopping-cart
        icon   : 'shopping_cart',
        iconCls: 'fa fa-shopping-cart',
        itemId : 'marketplace',
        panel  : () => import('./view/SystemSettingsPanel.mjs')
    }
});
