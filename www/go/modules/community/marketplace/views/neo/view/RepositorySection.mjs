import Toolbar       from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button        from '../../../../../../../views/neo/src/button/Button.mjs';
import Notice        from '../../../../../../../views/neo/src/component/Notice.mjs';
import Card          from '../../../../../../../views/neo/src/detail/Card.mjs';
import {escapeHtml, statusHtml} from '../../../../../../../views/neo/src/Format.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import MenuList      from '../../../../../../../views/neo/src/menu/List.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';
import ConfirmDialog from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import {LEVEL_MANAGE} from '../catalog.mjs';
import CatalogGrid   from './CatalogGrid.mjs';

const t = translator('community', 'marketplace');

/**
 * @summary One configured repository (classic RepositorySection.js): a collapsible core card, its collapsed state
 * saved per repository, holding the repository's catalogue (CatalogGrid) or an error (unreachable server, changed
 * signing key) with Refresh and Edit. The title shows the name and an "n updates" chip; the ⚙ menu offers Refresh,
 * Refresh licenses, My account, Edit and Delete. Edit, Delete and Refresh licenses need manage permission on the
 * repository (`repo.permissionLevel`; the server gives it to admins only).
 *
 * The owner (SystemSettingsPanel) calls loadCatalog() and adds the section once it settled. Fires `updateCount`
 * after each catalogue load.
 *
 *     {module: RepositorySection, repo: {id, name, url, keyMismatch, permissionLevel}, viewMode: 'table', filter}
 *
 * @class GO.community.marketplace.view.RepositorySection
 * @extends GO.detail.Card
 */
class RepositorySection extends Card {
    static config = {
        className: 'GO.community.marketplace.view.RepositorySection',
        /**
         * Repository data: {id, name, url, keyMismatch, lastError, permissionLevel}
         * @member {Object} repo={}
         */
        repo: {},
        /**
         * 'table' or 'cards'
         * @member {String} viewMode='table'
         */
        viewMode: 'table',
        /**
         * Toolbar filters {ownedOnly, type}
         * @member {Object} filter={}
         */
        filter: {}
    }

    /**
     * Counts catalogue loads: only the newest answer is shown
     * @member {Number} loadCounter=0
     */
    loadCounter = 0

    /**
     * @summary Sets the state id per repository before the core card builds itself.
     * @param {Object} config
     */
    construct(config) {
        config.stateId = 'community-marketplace-section-' + config.repo.id;
        super.construct(config)
    }

    /**
     * @summary The error box and the catalogue.
     * @returns {Object[]}
     */
    createBody() {
        const me = this;

        return [{
            ntype    : 'container',
            reference: 'errorBox',
            hidden   : true,
            layout   : {ntype: 'vbox', align: 'stretch'},
            items    : [{
                module   : Notice,
                reference: 'errorText',
                type     : 'warning'
            }, {
                module: Toolbar,
                items : ['->', {
                    module : Button,
                    icon   : 'refresh',
                    text   : t('Refresh'),
                    handler: () => me.loadCatalog()
                }, {
                    module   : Button,
                    reference: 'errorEdit',
                    icon     : 'edit',
                    text     : t('Edit'),
                    hidden   : !me.canManage(),
                    handler  : () => me.onEdit()
                }, '->']
            }]
        }, {
            module      : CatalogGrid,
            reference   : 'catalog',
            hidden      : true,
            repositoryId: me.repo.id,
            canManage   : me.canManage(),
            viewMode    : me.viewMode,
            listeners   : {reload: () => me.loadCatalog()}
        }]
    }

    /**
     * @summary The ⚙ button left of the collapse button.
     * @returns {Object[]}
     */
    createTools() {
        return [{
            module   : Button,
            reference: 'gear',
            icon     : 'settings',
            tooltip  : t('Repository'),
            handler  : () => this.showGearMenu()
        }]
    }

    /**
     * @summary The title with the update chip once constructed.
     */
    onConstructed() {
        const result = super.onConstructed();
        this.updateTitle();
        return result
    }

    /**
     * @summary Whether the user may change this repository (Edit, Delete, Refresh licenses, downloads).
     * @returns {Boolean}
     */
    canManage() {
        return Number(this.repo?.permissionLevel) >= LEVEL_MANAGE
    }

    /**
     * @summary Shows the name and the "n updates" chip in the header.
     * @protected
     */
    updateTitle() {
        const me    = this,
              count = me.getUpdateCount(),
              name  = me.repo.name || me.repo.url || t('Repository');

        me.titleCmp?.set({
            text: null,
            html: `<i class="go-icon" aria-hidden="true">store</i> ${escapeHtml(name)}` + (count > 0
                ? ` <span title="${escapeHtml(t('Updates available'))}">${statusHtml(`${count} ${t('updates')}`, 'warning', {chip: true})}</span>` : '')
        })
    }

    /**
     * @summary Takes a changed repository; a new address or permission level reloads the catalogue, whose rows
     * and actions depend on both.
     * @param {Object} repo
     */
    updateRepo(repo) {
        const me     = this,
              old    = me.repo,
              reload = old.url !== repo.url || old.permissionLevel !== repo.permissionLevel;

        me.repo = repo;
        me.updateTitle();

        if (reload) {
            const catalog = me.getReference('catalog');

            me.getReference('errorEdit').hidden = !me.canManage();
            catalog.canManage = me.canManage();
            catalog.setData({products: []});   // no actions on the old rows meanwhile
            me.loadCatalog()
        }
    }

    /**
     * @summary Reads the catalogue and shows it, or the error.
     * @returns {Promise<void>} resolves when settled, also on an error
     */
    async loadCatalog() {
        const me      = this,
              counter = ++me.loadCounter;

        me.isLoading = t('Loading…');

        try {
            const response = await client.call('MarketplaceRepository/catalog', {repositoryId: me.repo.id});

            if (me.isDestroyed || counter !== me.loadCounter) {
                return
            }

            me.getReference('catalog').setData(response);
            me.catalogLoaded = true;
            me.getReference('errorBox').hidden = true;
            me.getReference('catalog').hidden  = false
        } catch (e) {
            if (me.isDestroyed || counter !== me.loadCounter) {
                return
            }

            me.catalogLoaded = false;
            me.getReference('errorText').text = me.repo.keyMismatch
                ? t("The repository's signing key changed. Re-confirm it to resume syncing.")
                : e.message || t("Could not load this repository's catalog.");
            me.getReference('errorBox').hidden = false;
            me.getReference('catalog').hidden  = true
        } finally {
            if (!me.isDestroyed && counter === me.loadCounter) {
                me.isLoading = false;
                me.updateTitle();
                me.fire('updateCount')
            }
        }
    }

    /**
     * @summary Shows the table or the cards.
     * @param {String} mode
     */
    setViewMode(mode) {
        this.viewMode = mode;
        this.getReference('catalog').viewMode = mode
    }

    /**
     * @summary Filters the catalogue.
     * @param {Object} filter {ownedOnly, type}
     */
    setFilter(filter) {
        this.filter = filter;
        this.getReference('catalog').setFilter(filter)
    }

    /**
     * @summary Rows with an update in the loaded catalogue.
     * @returns {Number} in the loaded catalogue
     */
    getUpdateCount() {
        return this.getReference('catalog')?.getUpdateCount() || 0
    }

    /**
     * @summary The rows with an update, for "Update all".
     * @returns {Object[]} [{module, version}] of the rows with an update
     */
    getUpdatable() {
        return this.getReference('catalog')?.getUpdatable() || []
    }

    /**
     * @summary The downloaded modules.
     * @returns {Object[]} downloaded modules, for the upgrade readiness
     */
    getInstalledModules() {
        return this.getReference('catalog')?.getInstalledModules() || []
    }

    /**
     * @summary The published branches.
     * @returns {String[]} the GO branches the repository publishes for
     */
    getBranches() {
        return this.getReference('catalog')?.branches || []
    }

    /**
     * @summary This instance's GO branch.
     * @returns {String|null} this instance's GO branch from the catalogue
     */
    getGoVersion() {
        return this.getReference('catalog')?.goVersion || null
    }

    /**
     * @summary The repository menu at the ⚙.
     * @protected
     */
    showGearMenu() {
        const me     = this,
              manage = me.canManage();

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : me.getReference('gear').id,
            items   : [
                {icon: 'refresh', text: t('Refresh'), handler: () => me.loadCatalog()},
                ...manage ? [{icon: 'verified_user', text: t('Refresh licenses'), handler: () => me.onRefreshLicenses()}] : [],
                {icon: 'account_circle', text: t('My account'), handler: () => me.onMyAccount()},
                ...manage ? [
                    {icon: 'edit', text: t('Edit'), handler: () => me.onEdit()},
                    {icon: 'delete', text: t('Delete'), handler: () => me.onDelete()}
                ] : []
            ]
        })
    }

    /**
     * @summary Syncs licenses and the signing key with the server, then reads the catalogue again; a failure (usually
     * a changed signing key) offers the Edit dialog to re-enter the token.
     * @protected
     */
    async onRefreshLicenses() {
        const me = this;

        try {
            await client.call('MarketplaceRepository/refresh', {repositoryId: me.repo.id})
        } catch (e) {
            if (me.isDestroyed) {
                return
            }

            const yes = await ConfirmDialog.ask({
                appName : me.appName,
                windowId: me.windowId,
                title   : me.repo.name || t('Repository'),
                message : (e.message || t('Could not refresh this repository.')) + '\n\n' + t('Open it to re-enter the API token and re-confirm?')
            });

            yes && !me.isDestroyed && me.onEdit()
        }

        // the catalogue does not depend on the license sync: read it in any case
        me.isDestroyed || me.loadCatalog()
    }

    /**
     * @summary Opens the repository dialog; a save reads the catalogue again (token or URL may have changed).
     * @protected
     */
    async onEdit() {
        const me = this;

        try {
            const {default: RepositoryDialog} = await import('./RepositoryDialog.mjs');

            me.isDestroyed || Neo.create(RepositoryDialog, {appName: me.appName, windowId: me.windowId, entityId: me.repo.id})
                .on('save', () => me.isDestroyed || me.loadCatalog())
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Shows the customer's account and entitlements at this repository.
     * @protected
     */
    async onMyAccount() {
        const me = this;

        try {
            const [account, {default: AccountWindow}] = await Promise.all([
                client.call('MarketplaceRepository/account', {repositoryId: me.repo.id}),
                import('./AccountWindow.mjs')
            ]);

            me.isDestroyed || Neo.create(AccountWindow, {appName: me.appName, windowId: me.windowId, account})
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Deletes the repository after a confirmation; the owner drops the section on the push.
     * @protected
     */
    async onDelete() {
        const me  = this,
              yes = await ConfirmDialog.ask({
                  appName : me.appName,
                  windowId: me.windowId,
                  title   : t('Confirm delete'),
                  message : t('Are you sure you want to delete this item?')
              });

        if (!yes || me.isDestroyed) {
            return
        }

        try {
            await client.set('MarketplaceRepository', {destroy: [me.repo.id]})
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }
}

export default Neo.setupClass(RepositorySection);
