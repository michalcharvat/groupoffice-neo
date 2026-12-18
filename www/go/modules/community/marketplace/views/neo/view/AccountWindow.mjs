import Toolbar       from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button        from '../../../../../../../views/neo/src/button/Button.mjs';
import {setDataAndFireLoad} from '../../../../../../../views/neo/src/data/setData.mjs';
import {escapeHtml, statusHtml} from '../../../../../../../views/neo/src/Format.mjs';
import GridPanel     from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import Window, {headerTools} from '../../../../../../../views/neo/src/Window.mjs';
import {dateText}    from '../render.mjs';

const t = translator('community', 'marketplace');

/**
 * @summary The customer's own account at a repository (classic RepositorySection.onMyAccount() window): the company
 * in the title and one row per entitlement with its expiry ("Never" for a perpetual one); an expired grant shows
 * "License expired" (access may still come from another grant, e.g. a collection, on its own row).
 *
 *     Neo.create(AccountWindow, {appName, windowId, account: await client.call('MarketplaceRepository/account', …)})
 *
 * @class GO.community.marketplace.view.AccountWindow
 * @extends GO.Window
 */
class AccountWindow extends Window {
    static config = {
        className   : 'GO.community.marketplace.view.AccountWindow',
        modal       : true,
        headerConfig: headerTools('close'),
        wrapperStyle: {height: 'min(420px, 90vh)', width: 'min(520px, 100vw)'},
        containerConfig: {layout: {ntype: 'vbox', align: 'stretch'}},
        /**
         * Answer of MarketplaceRepository/account: {companyName, entitlements: [{product, expiresAt, expired}]}
         * @member {Object} account={}
         */
        account: {}
    }

    /**
     * @summary The entitlement list and the Close button.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.title = t('My account') + (me.account.companyName ? ' — ' + me.account.companyName : '');

        me.items = [{
            module          : GridPanel,
            reference       : 'grid',
            flex            : 1,
            multiSelect     : false,
            autoExpandColumn: 'product',
            emptyText       : t('No items to display'),
            store           : {
                keyProperty: 'id',
                model      : {keyProperty: 'id', fields: ['id', 'product', 'expiresAt', 'expired'].map(name => ({name}))}
            },
            columns: [{
                dataField: 'product', text: t('Product'), width: 200,
                renderer : ({record}) => record.expired ? `<s>${escapeHtml(record.product)}</s>` : escapeHtml(record.product)
            }, {
                dataField: 'expiresAt', text: t('Expires'), width: 200,
                renderer : ({record}) => {
                    const date = record.expiresAt ? dateText(record.expiresAt) : t('Never');
                    return record.expired ? statusHtml(`${date} — ${t('License expired')}`, 'danger') : escapeHtml(date)
                }
            }]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : ['->', {module: Button, text: t('Close'), handler: () => me.close()}]
        }]
    }

    /**
     * @summary Fills the list.
     */
    onConstructed() {
        super.onConstructed();

        const rows = (this.account.entitlements || []).map((e, i) => ({
            id: String(i), product: e.product || '', expiresAt: e.expiresAt || null, expired: !!e.expired
        }));

        setDataAndFireLoad(this.getReference('grid').store, rows)
    }
}

export default Neo.setupClass(AccountWindow);
