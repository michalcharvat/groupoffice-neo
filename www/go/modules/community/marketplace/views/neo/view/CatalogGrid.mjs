import Container     from '../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import {setDataAndFireLoad} from '../../../../../../../views/neo/src/data/setData.mjs';
import {escapeHtml}  from '../../../../../../../views/neo/src/Format.mjs';
import GridPanel     from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import {openTab}     from '../../../../../../../views/neo/src/history.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import MenuList      from '../../../../../../../views/neo/src/menu/List.mjs';
import {notify, notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import TextWindow    from '../../../../../../../views/neo/src/TextWindow.mjs';
import {fmt, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import ConfirmDialog from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import {buildRows, filterRows, installedModules, isHttpsUrl, updatable} from '../catalog.mjs';
import {availabilityHtml, installedHtml, licenseHtml, priceHtml, typeLabel, versionHtml} from '../render.mjs';
import CatalogCards  from './CatalogCards.mjs';

const t = translator('community', 'marketplace');

/**
 * @summary Menu items of the row actions (catalog.mjs moduleActions()): [Material icon, text]
 * @param {Object} row
 * @returns {Object} action key → [icon, text]
 */
const ACTIONS = row => ({
    buy               : ['shopping_cart', t('Buy')],
    download          : ['get_app', row.state === 'update' ? t('Update') : t('Download')],
    downloadCollection: ['get_app', t('Download all')],
    install           : ['extension', t('Install')],
    changelog         : ['description', t('Changelog')]
});

/**
 * @summary One repository's catalogue (classic CatalogGrid.js): a table (core grid over the rows) or cards
 * (CatalogCards), switched by `viewMode`, filtered by setFilter(). A row's ⋮ offers Buy, Download / Update, Download
 * all (a collection), Install and Changelog; downloads and installs only with manage permission on the repository
 * (`canManage`). The owner (RepositorySection) loads the catalogue and hands it in with setData(); after a download
 * or install this fires `reload` so the owner reads it again.
 *
 *     {module: CatalogGrid, repositoryId: 3, canManage: true, viewMode: 'table'}
 *
 * @class GO.community.marketplace.view.CatalogGrid
 * @extends Neo.container.Base
 */
class CatalogGrid extends Container {
    static config = {
        className: 'GO.community.marketplace.view.CatalogGrid',
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * @member {String|null} repositoryId=null
         */
        repositoryId: null,
        /**
         * Manage permission on the repository: download and install show
         * @member {Boolean} canManage=false
         */
        canManage: false,
        /**
         * 'table' or 'cards'
         * @member {String} viewMode_='table'
         * @reactive
         */
        viewMode_: 'table'
    }

    /**
     * Every row of the last catalogue
     * @member {Object[]} rows=[]
     */
    rows = []

    /**
     * Branches the repository publishes for
     * @member {String[]} branches=[]
     */
    branches = []

    /**
     * This instance's GO branch, from the catalogue answer
     * @member {String|null} goVersion=null
     */
    goVersion = null

    /**
     * Package the repository's modules are downloaded to
     * @member {String|null} package=null
     */
    package = null

    /**
     * Toolbar filters: {ownedOnly, type}
     * @member {Object} filter={}
     */
    filter = {}

    /**
     * @summary The table and the cards.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.items = [{
            module          : GridPanel,
            reference       : 'grid',
            flex            : 'none',
            multiSelect     : false,
            autoExpandColumn: 'title',
            emptyRow        : true,
            emptyText       : t('No items to display'),
            store           : {
                keyProperty: 'id',
                model      : {
                    keyProperty: 'id',
                    fields     : ['id', 'productId', 'moduleName', 'title', 'type', 'description', 'logoUrl', 'latestVersion',
                        'installedVersion', 'owned', 'free', 'price', 'currency', 'state', 'release', 'availability', 'modules',
                        'licenseExpiresAt', 'licenseExpired', 'actions'].map(name => ({name}))
                }
            },
            columns: [{
                dataField: 'title', text: t('Name'), width: 160,
                renderer : ({record}) => `<span title="${escapeHtml(record.description)}">${escapeHtml(record.title)}</span>`
            }, {
                dataField: 'type', text: t('Type'), width: 110,
                renderer : ({record}) => escapeHtml(typeLabel(record))
            }, {
                dataField: 'latestVersion', text: t('Latest version'), width: 120,
                renderer : ({value}) => versionHtml(value)
            }, {
                dataField: 'availability', text: t('Availability'), width: 160, sortable: false,
                renderer : ({record}) => availabilityHtml(record, me.branches, me.goVersion)
            }, {
                dataField: 'installedVersion', text: t('Installed version'), width: 140,
                renderer : ({record}) => installedHtml(record)
            }, {
                dataField: 'price', text: t('Price'), width: 120,
                renderer : ({record}) => priceHtml(record)
            }, {
                dataField: 'licenseExpiresAt', text: t('License'), width: 150,
                renderer : ({record}) => licenseHtml(record)
            }, GridPanel.actionColumn({
                icon   : 'more_vert',
                title  : t('Actions'),
                locked : 'end',
                hidden : record => !record.actions?.length,
                handler: (record, grid, target) => me.showMenu(record, target)
            })]
        }, {
            module   : CatalogCards,
            reference: 'cards',
            flex     : 'none',
            hidden   : true,
            listeners: {menu: ({record, target}) => me.showMenu(record, target)}
        }]
    }

    /**
     * @summary Shows the view of the configured mode.
     */
    onConstructed() {
        super.onConstructed();
        this.afterSetViewMode(this.viewMode)
    }

    /**
     * @summary Shows the table or the cards.
     * @param {String} value
     * @param {String} oldValue
     */
    afterSetViewMode(value, oldValue) {
        const grid  = this.getReference('grid'),
              cards = this.getReference('cards');

        if (grid && cards) {
            grid.hidden  = value === 'cards';
            cards.hidden = value !== 'cards'
        }
    }

    /**
     * @summary Shows a `MarketplaceRepository/catalog` answer, with the current filters.
     * @param {Object} response {package, products, downloaded, installed, goVersion, branches}
     */
    setData(response) {
        const me = this;

        me.goVersion = response.goVersion || null;
        me.branches  = response.branches || [];
        me.package   = response.package || null;
        me.rows      = buildRows(response, me.canManage);
        me.applyFilter()
    }

    /**
     * @summary Filters the rows (toolbar "My modules" and type).
     * @param {Object} filter {ownedOnly, type}
     */
    setFilter(filter) {
        this.filter = filter;
        this.applyFilter()
    }

    /**
     * @summary Puts the filtered rows into the table and the cards; the table is sized to its rows.
     * @protected
     */
    applyFilter() {
        const me    = this,
              rows  = filterRows(me.rows, me.filter),
              grid  = me.getReference('grid'),
              cards = me.getReference('cards');

        cards.set({branches: me.branches, goVersion: me.goVersion});
        cards.records = rows;
        setDataAndFireLoad(grid.store, rows);
        grid.fitToRows(Math.max(rows.length, 1))
    }

    /**
     * @summary Rows with an update (state 'update').
     * @returns {Number}
     */
    getUpdateCount() {
        return updatable(this.rows).length
    }

    /**
     * @summary The modules with an update, for "Update all".
     * @returns {Object[]} [{module, version}]
     */
    getUpdatable() {
        return updatable(this.rows)
    }

    /**
     * @summary The downloaded modules, for the upgrade readiness.
     * @returns {Object[]}
     */
    getInstalledModules() {
        return installedModules(this.rows)
    }

    /**
     * @summary The row's actions as a menu at the ⋮.
     * @param {Object} record a row (a store record or a plain row of the cards)
     * @param {String} target DOM id the menu aligns to
     * @protected
     */
    showMenu(record, target) {
        const me   = this,
              row  = me.rows.find(r => r.id === String(record.id)),
              acts = row ? ACTIONS(row) : {};

        row?.actions.length && MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target,
            items   : row.actions.map(key => ({icon: acts[key][0], text: acts[key][1], handler: () => me.runAction(key, row)}))
        })
    }

    /**
     * @summary Runs a row action.
     * @param {String} key buy, download, downloadCollection, install, changelog
     * @param {Object} row
     * @protected
     */
    runAction(key, row) {
        const me = this;

        ({
            buy               : () => me.buy(row),
            download          : () => me.download(row),
            downloadCollection: () => me.downloadCollection(row),
            install           : () => me.install(row),
            changelog         : () => TextWindow.show({
                appName : me.appName,
                windowId: me.windowId,
                title   : t('Changelog') + ' — ' + (row.title || row.moduleName || ''),
                text    : row.release?.changelog || ''
            })
        })[key]?.()
    }

    /**
     * @summary Runs a request under a mask; an error shows its message.
     * @param {String} text mask text
     * @param {Function} fn async
     * @returns {Promise<*>} the answer, undefined on error
     * @protected
     */
    async busy(text, fn) {
        const me = this;

        me.isLoading = text;

        try {
            return await fn()
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        } finally {
            me.isDestroyed || (me.isLoading = false)
        }
    }

    /**
     * @summary Downloads (or updates) a module, then the catalogue is read again.
     * @param {Object} row
     * @protected
     */
    async download(row) {
        const me       = this,
              isUpdate = row.state === 'update',
              name     = row.title || row.moduleName,
              response = await me.busy(fmt(isUpdate ? t('Updating {name}…') : t('Downloading {name}…'), {name}), () =>
                  client.call('MarketplaceRepository/download', {repositoryId: me.repositoryId, module: row.moduleName, version: row.release?.version || ''}));

        if (!response || me.isDestroyed) {
            return
        }

        notify(me, fmt(isUpdate
            ? t('The module {name} was updated. Run the upgrade to apply it.')
            : t('The module {name} was downloaded. Install it in System Settings → Modules.'), {name: response.module || row.moduleName}));
        response.warning && notifyError(me, new Error(response.warning));
        me.fire('reload')
    }

    /**
     * @summary Downloads every module of a free or owned collection one after another; the failures are listed with
     * the server's reason.
     * @param {Object} row
     * @protected
     */
    async downloadCollection(row) {
        const me       = this,
              title    = row.title || t('Collection'),
              failed   = [],
              warnings = [];

        if (!row.modules.length) {
            return
        }

        me.isLoading = fmt(t('Downloading {name}…'), {name: title});

        // confirmed by the click: the downloads go on when the settings close meanwhile, as in classic
        for (const module of row.modules) {
            try {
                const response = await client.call('MarketplaceRepository/download', {repositoryId: me.repositoryId, module, version: ''});
                response?.warning && warnings.push(response.warning)
            } catch (e) {
                failed.push(`${module} — ${e.message || t('Error')}`)
            }
        }

        if (me.isDestroyed) {
            return
        }

        me.isLoading = false;
        warnings.forEach(warning => notifyError(me, new Error(warning)));

        if (failed.length) {
            ConfirmDialog.alert({
                appName    : me.appName,
                windowId   : me.windowId,
                title      : t('Download all'),
                messageHtml: escapeHtml(fmt(t('Some modules from the collection {name} could not be downloaded:'), {name: title})) +
                    '<br><br>' + failed.map(escapeHtml).join('<br>')
            })
        } else {
            notify(me, fmt(t('The collection {name} was downloaded. Install its modules in System Settings → Modules.'), {name: title}))
        }

        me.fire('reload')
    }

    /**
     * @summary Installs a downloaded module (as System settings → Modules does), shows its group permissions and has
     * the catalogue read again.
     * @param {Object} row
     * @protected
     */
    async install(row) {
        const me    = this,
              title = row.title || row.moduleName;

        if (!me.package) {
            notifyError(me, new Error(t('Error')));
            return
        }

        const response = await me.busy(fmt(t('Installing {name}…'), {name: title}), () =>
            client.call('Module/install', {name: row.moduleName, package: me.package}));

        if (!response || me.isDestroyed) {
            return
        }

        notify(me, fmt(t('The module {name} was installed. Reload the page to use it.'), {name: title}));

        const moduleId = response.list?.[0]?.id;
        moduleId != null && me.showModulePermissions(moduleId, row.moduleName);
        me.fire('reload')
    }

    /**
     * @summary The group permissions dialog of a just installed module, with the rights it declares.
     * @param {String|Number} moduleId
     * @param {String} moduleName
     * @protected
     */
    async showModulePermissions(moduleId, moduleName) {
        const me = this;

        try {
            const [{rights = []}, {default: GroupRights}] = await Promise.all([
                client.call('MarketplaceRepository/moduleRights', {name: moduleName, package: me.package}),
                import('../../../../../../../views/neo/src/modules/GroupRights.mjs')
            ]);

            me.isDestroyed || Neo.create(GroupRights, {appName: me.appName, windowId: me.windowId, moduleId, rights})
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Opens the server's hosted checkout in a new tab; the payment's webhook grants the license, then Refresh
     * shows the download.
     * @param {Object} row
     * @protected
     */
    async buy(row) {
        const me = this;

        if (!row.productId) {
            notifyError(me, new Error(t('Error')));
            return
        }

        let response;

        try {
            response = await client.call('MarketplaceRepository/checkout', {repositoryId: me.repositoryId, productId: row.productId})
        } catch (e) {
            response = {message: e.message}
        }

        if (me.isDestroyed) {
            return
        }

        if (!isHttpsUrl(response?.url)) {
            notifyError(me, new Error(response?.message || t("Purchasing isn't available. Please contact the vendor to buy this module.")));
            return
        }

        openTab(me.windowId, response.url);
        // the tab opens after the answer, past the click: a popup blocker may stop it, so the link stays at hand
        ConfirmDialog.alert({
            appName    : me.appName,
            windowId   : me.windowId,
            title      : t('Buy'),
            messageHtml: escapeHtml(fmt(t('Complete your purchase of {name} in the opened tab, then press Refresh to download it.'), {name: row.title || row.moduleName || ''})) +
                `<br><br><a href="${escapeHtml(response.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('Open the checkout'))}</a>`
        })
    }
}

export default Neo.setupClass(CatalogGrid);
