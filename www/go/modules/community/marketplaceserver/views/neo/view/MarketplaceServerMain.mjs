import Container    from '../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import TabContainer from '../../../../../../../views/neo/node_modules/neo.mjs/src/tab/Container.mjs';
import {t as coreT, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import ActivityPanel    from './ActivityPanel.mjs';
import CustomerGrid     from './CustomerGrid.mjs';
import EntitlementPanel from './EntitlementPanel.mjs';
import ProductGrid      from './ProductGrid.mjs';
import ReleaseGrid      from './ReleaseGrid.mjs';
import SettingsPanel    from './SettingsPanel.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * The tabs in classic order: reference, class, title
 * @type {Array[]}
 */
const TABS = [
    ['products', ProductGrid, () => t('Products')],
    ['releases', ReleaseGrid, () => t('Releases')],
    ['customers', CustomerGrid, () => t('Customers')],
    ['entitlements', EntitlementPanel, () => t('Entitlements')],
    ['activity', ActivityPanel, () => t('Activity')],
    ['settings', SettingsPanel, () => coreT('Settings')]
];

/**
 * @summary The marketplace server admin (classic MainPanel): text tabs Products, Releases, Customers, Entitlements,
 * Activity and Settings. Only module managers get the view (Index.mjs `mainViewAvailable`; the server refuses the
 * others too). A tab loads the first time it opens; later changes come with core's push reload. No deep links
 * (classic had none): every `#marketplaceserver…` route shows the view.
 * @class GO.marketplaceserver.view.MarketplaceServerMain
 * @extends Neo.container.Base
 */
class MarketplaceServerMain extends Container {
    static config = {
        /**
         * @member {String} className='GO.marketplaceserver.view.MarketplaceServerMain'
         * @protected
         */
        className : 'GO.marketplaceserver.view.MarketplaceServerMain',
        baseCls   : ['go-marketplaceserver', 'neo-container'],
        layout    : {ntype: 'vbox', align: 'stretch'},
        /**
         * Set by the shell
         * @member {String|null} moduleName=null
         */
        moduleName: null
    }

    /**
     * Tabs whose rows were loaded once (reference → true)
     * @member {Object} loaded={}
     */
    loaded = {}

    /**
     * @summary The tab container.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        this.items = [{
            module             : TabContainer,
            reference          : 'tabs',
            flex               : 1,
            removeInactiveCards: false,
            items              : TABS.map(([reference, module, title]) => ({module, reference, header: {text: title()}}))
        }]
    }

    /**
     * @summary Loads the first tab and each other one when it first opens.
     */
    onConstructed() {
        super.onConstructed();

        const me = this;

        me.getReference('tabs').on('activeIndexChange', ({value}) => me.loadTab(value));
        me.loadTab(0)
    }

    /**
     * @summary Loads a tab the first time it opens (classic: each grid loaded on render).
     * @param {Number} index
     */
    loadTab(index) {
        const me        = this,
              reference = TABS[index]?.[0];

        if (reference && !me.loaded[reference]) {
            me.loaded[reference] = true;
            // a failed first load (core shows it) loads again on the next activation
            Promise.resolve(me.getReference(reference).load()).catch(() => {
                me.isDestroyed || (me.loaded[reference] = false)
            })
        }
    }

    /**
     * @summary No deep links: the shell shows the view for any `#marketplaceserver` route.
     * @param {String} path
     */
    route(path) {
    }
}

export default Neo.setupClass(MarketplaceServerMain);
