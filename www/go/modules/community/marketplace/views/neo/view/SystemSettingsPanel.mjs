import Container     from '../../../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar       from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button        from '../../../../../../../views/neo/src/button/Button.mjs';
import Notice        from '../../../../../../../views/neo/src/component/Notice.mjs';
import {escapeHtml, statusHtml} from '../../../../../../../views/neo/src/Format.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notify, notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {getState, setState} from '../../../../../../../views/neo/src/State.mjs';
import {fmt, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import ConfirmDialog from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import RepositorySection from './RepositorySection.mjs';

const t = translator('community', 'marketplace');

/** saved table / cards choice (classic stateId) */
const STATE_ID = 'community-marketplace-catalog-panel';

/** repository properties a section needs */
const PROPERTIES = ['id', 'name', 'url', 'lastSyncAt', 'lastError', 'keyMismatch', 'permissionLevel'];

/** type filter buttons: [value, label] */
const TYPES = () => [['all', t('All')], ['module', t('Modules')], ['collection', t('Collections')]];

/**
 * @summary System settings → Marketplace (classic SystemSettingsPanel.js): one collapsible section per repository
 * (RepositorySection), sorted by name, under a toolbar that acts on all of them: Add repository and Update all
 * (admins), Refresh, table / cards (saved), All / Modules / Collections, My modules, Upgrade readiness, the
 * "n updates" chip and the progress text.
 *
 * The repository list follows pushes: reconcile() adds a section for a new repository (shown once its catalogue
 * settled, so a slow repository never blocks the others), drops a deleted one and updates a renamed one in place.
 * Changes apply right away: the card has nothing to save.
 *
 * @class GO.community.marketplace.view.SystemSettingsPanel
 * @extends Neo.container.Base
 */
class SystemSettingsPanel extends Container {
    static config = {
        className: 'GO.community.marketplace.view.SystemSettingsPanel',
        layout   : {ntype: 'vbox', align: 'stretch'}
    }

    /**
     * 'table' or 'cards'
     * @member {String} viewMode='table'
     */
    viewMode = 'table'

    /**
     * Toolbar filters {ownedOnly, type}
     * @member {Object} filter={ownedOnly: false, type: 'all'}
     */
    filter = {ownedOnly: false, type: 'all'}

    /**
     * Sections whose catalogue is still loading, by repository id
     * @member {Map<String, GO.community.marketplace.view.RepositorySection>} pending=new Map()
     */
    pending = new Map()

    /**
     * Repository ids in display order (by name)
     * @member {String[]} order=[]
     */
    order = []

    /**
     * Counts repository reads: only the newest answer is used
     * @member {Number} loadCounter=0
     */
    loadCounter = 0

    /**
     * True while "Update all" runs
     * @member {Boolean} updating=false
     */
    updating = false

    /**
     * @summary The toolbar and the section stack.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me      = this,
              segment = items => ({
                  ntype : 'container',
                  cls   : ['go-segments'],
                  flex  : 'none',
                  layout: {ntype: 'hbox'},
                  items : items.map(item => ({module: Button, cls: ['go-segment'], ...item}))
              });

        me.items = [{
            module: Toolbar,
            cls   : ['go-bg-mid', 'go-border-bottom'], // the header of a list (GO.grid.ListToolbar)
            flex  : 'none',
            layout: {ntype: 'hbox', align: 'center', wrap: 'wrap'},
            items : [{
                // adding a repository and downloading install code from a remote server: admins only on the server
                module : Button,
                icon   : 'add',
                text   : t('Add repository'),
                hidden : !client.isAdmin,
                handler: () => me.onAddRepository()
            }, {
                module : Button,
                icon   : 'refresh',
                text   : t('Refresh'),
                handler: () => me.eachSection(s => s.loadCatalog())
            }, segment([
                {reference: 'view-table', icon: 'view_list', tooltip: t('Table view'), pressed: true, handler: () => me.setViewMode('table')},
                {reference: 'view-cards', icon: 'view_module', tooltip: t('Card view'), handler: () => me.setViewMode('cards')}
            ]), segment(TYPES().map(([value, text]) => ({
                reference: 'type-' + value,
                text,
                pressed  : value === 'all',
                handler  : () => me.setFilter({type: value})
            }))), segment([{
                // a toggle: core draws `pressed` inside go-segments only
                reference: 'ownedButton',
                icon     : 'verified_user',
                text     : t('My modules'),
                tooltip  : t('Show only modules you own or have installed'),
                handler  : () => me.setFilter({ownedOnly: !me.filter.ownedOnly})
            }]), {
                module : Button,
                icon   : 'get_app',
                text   : t('Update all'),
                tooltip: t('Download every available update across all repositories.'),
                hidden : !client.isAdmin,
                handler: () => me.onUpdateAll()
            }, {
                module : Button,
                icon   : 'system_update_alt',
                text   : t('Upgrade readiness'),
                tooltip: t('Check whether the modules you use have a build for a newer Group-Office version before you upgrade.'),
                handler: () => me.showUpgradeReadiness()
            }, '->', {
                ntype    : 'component',
                reference: 'updates',
                flex     : 'none',
                html     : ''
            }, {
                ntype    : 'component',
                reference: 'progress',
                cls      : ['go-hint'],
                flex     : 'none',
                text     : ''
            }]
        }, {
            ntype    : 'container',
            reference: 'sections',
            cls      : ['go-scroll', 'go-pad'],
            flex     : 1,
            layout   : {ntype: 'vbox', align: 'stretch'},
            items    : [{
                module   : Notice,
                reference: 'empty',
                flex     : 'none',
                hidden   : true,
                text     : t('Add a repository to browse its module catalog.')
            }]
        }]
    }

    /**
     * @summary Follows repository changes (add, edit, delete in any window).
     */
    onConstructed() {
        super.onConstructed();

        const me = this;

        client.watch(['MarketplaceRepository']);
        me.removeStateListener = client.on('stateChange', ({changed = []}) => changed.includes('MarketplaceRepository') && me.loadRepositories())
    }

    /**
     * @summary Removes the push listener.
     * @param {...*} args
     */
    destroy(...args) {
        const me = this;

        me.removeStateListener?.();
        // sections still loading are not in the container yet: super.destroy() would miss them
        me.pending.forEach(section => section.destroy());
        me.pending.clear();
        super.destroy(...args)
    }

    /**
     * @summary Whether every repository's catalogue has been read; otherwise tells the user. A catalogue that
     * failed counts as read: its repository is left out and named by failedNote().
     * @param {String} title of the message
     * @returns {Boolean}
     * @protected
     */
    checkLoaded(title) {
        const me = this;

        if (me.pending.size) {
            ConfirmDialog.alert({appName: me.appName, windowId: me.windowId, title, message: t('Some repositories are still loading. Try again in a moment.')});
            return false
        }

        return true
    }

    /**
     * @summary The note naming repositories whose catalogue could not be read, or ''.
     * @returns {String}
     * @protected
     */
    failedNote() {
        const names = this.sections.filter(s => !s.catalogLoaded).map(s => s.repo.name || s.repo.url);

        return names.length ? ' ' + fmt(t('Not included, could not be loaded: {names}.'), {names: names.join(', ')}) : ''
    }

    /**
     * @summary Called by the System settings dialog when it opens: the saved view mode, then the repositories.
     * @returns {Promise<void>}
     */
    async load() {
        const me              = this,
              {viewMode = me.viewMode} = await getState(STATE_ID, me.windowId);

        if (me.isDestroyed) {
            return
        }

        me.setViewMode(viewMode === 'cards' ? 'cards' : 'table', false);
        await me.loadRepositories()
    }

    /**
     * @summary Reads the repositories and reconciles the sections.
     * @returns {Promise<void>}
     */
    async loadRepositories() {
        const me      = this,
              counter = ++me.loadCounter;

        try {
            const {list} = await client.queryGet('MarketplaceRepository', {properties: PROPERTIES});

            me.isDestroyed || counter !== me.loadCounter || me.reconcile(list)
        } catch (e) {
            me.isDestroyed || me.fire('loaderror', {error: e})
        }
    }

    /**
     * @summary The inserted sections.
     * @returns {GO.community.marketplace.view.RepositorySection[]}
     */
    get sections() {
        return this.getReference('sections').items.filter(item => item instanceof RepositorySection)
    }

    /**
     * @summary Runs a function for every inserted section.
     * @param {Function} fn (section)
     */
    eachSection(fn) {
        this.sections.forEach(fn)
    }

    /**
     * @summary Maps the repositories onto sections: adds new ones (inserted when their catalogue settled), drops
     * removed ones, updates the others in place.
     * @param {Object[]} repos
     * @protected
     */
    reconcile(repos) {
        const me        = this,
              container = me.getReference('sections'),
              sorted    = [...repos].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))),
              wanted    = new Map(sorted.map(repo => [String(repo.id), repo]));

        me.order = sorted.map(repo => String(repo.id));

        me.sections.filter(s => !wanted.has(String(s.repo.id))).forEach(s => container.remove(s, true));
        [...me.pending].filter(([id]) => !wanted.has(id)).forEach(([id, section]) => {
            me.pending.delete(id);
            section.destroy()
        });

        me.getReference('empty').hidden = sorted.length > 0;

        sorted.forEach(repo => {
            const id       = String(repo.id),
                  existing = me.sections.find(s => String(s.repo.id) === id) || me.pending.get(id);

            if (existing) {
                existing.updateRepo(repo);
                return
            }

            const section = Neo.create(RepositorySection, {
                appName  : me.appName,
                windowId : me.windowId,
                repo,
                viewMode : me.viewMode,
                filter   : me.filter,
                flex     : 'none',
                listeners: {updateCount: () => me.refreshUpdates()}
            });

            me.pending.set(id, section);
            section.getReference('catalog').setFilter(me.filter);
            section.loadCatalog().then(() => me.insertSection(section))
        });

        me.sortSections();
        me.refreshUpdates();
        me.updateProgress()
    }

    /**
     * @summary Inserts a settled section at its place by name, unless its repository is gone meanwhile.
     * @param {GO.community.marketplace.view.RepositorySection} section
     * @protected
     */
    insertSection(section) {
        const me = this,
              id = String(section.repo.id);

        if (me.isDestroyed || me.pending.get(id) !== section) {
            return
        }

        me.pending.delete(id);

        const pos       = me.order.indexOf(id),
              container = me.getReference('sections');

        if (pos < 0) {
            section.destroy()
        } else {
            // the first item is the empty notice
            const index = 1 + me.sections.filter(s => me.order.indexOf(String(s.repo.id)) < pos).length;
            container.insert(index, section)
        }

        me.refreshUpdates();
        me.updateProgress()
    }

    /**
     * @summary Moves inserted sections into name order (after a rename).
     * @protected
     */
    sortSections() {
        const me        = this,
              container = me.getReference('sections'),
              sections  = me.sections,
              sorted    = [...sections].sort((a, b) => me.order.indexOf(String(a.repo.id)) - me.order.indexOf(String(b.repo.id)));

        // the first item is the empty notice
        sorted.some((s, i) => s !== sections[i]) && sorted.forEach((s, i) => {
            const from = container.items.indexOf(s);
            from !== i + 1 && container.moveTo(from, i + 1)
        })
    }

    /**
     * @summary "Loading n repositories…" while sections are pending.
     * @protected
     */
    updateProgress() {
        const me = this;

        me.updating || (me.getReference('progress').text = me.pending.size ? fmt(t('Loading {n} repositories…'), {n: me.pending.size}) : '')
    }

    /**
     * @summary The "n updates" chip over all sections.
     * @protected
     */
    refreshUpdates() {
        let total = 0;

        this.eachSection(s => total += s.getUpdateCount());
        this.getReference('updates').html = total > 0
            ? `<span title="${escapeHtml(t('Updates available across all repositories'))}">${statusHtml(`${total} ${t('updates')}`, 'warning', {chip: true})}</span>`
            : ''
    }

    /**
     * @summary Shows the table or the cards in every section.
     * @param {String} mode 'table' or 'cards'
     * @param {Boolean} [save=true] remember the choice
     */
    setViewMode(mode, save = true) {
        const me = this;

        me.viewMode = mode;
        me.getReference('view-table').pressed = mode === 'table';
        me.getReference('view-cards').pressed = mode === 'cards';
        me.eachSection(s => s.setViewMode(mode));
        me.pending.forEach(s => s.setViewMode(mode));
        save && setState(STATE_ID, {viewMode: mode}, me.windowId)
    }

    /**
     * @summary Changes the toolbar filters and applies them to every section.
     * @param {Object} change {ownedOnly} and / or {type}
     */
    setFilter(change) {
        const me = this;

        me.filter = {...me.filter, ...change};
        me.getReference('ownedButton').pressed = me.filter.ownedOnly;
        TYPES().forEach(([value]) => me.getReference('type-' + value).pressed = value === me.filter.type);
        me.eachSection(s => s.setFilter(me.filter));
        me.pending.forEach(s => s.setFilter(me.filter))
    }

    /**
     * @summary Opens the dialog for a new repository; the push adds its section.
     * @protected
     */
    async onAddRepository() {
        const me = this;

        try {
            const {default: RepositoryDialog} = await import('./RepositoryDialog.mjs');
            me.isDestroyed || Neo.create(RepositoryDialog, {appName: me.appName, windowId: me.windowId})
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Downloads every available update of all repositories one after another, after a confirmation, then
     * reads the affected catalogues again.
     * @protected
     */
    async onUpdateAll() {
        const me = this;

        if (me.updating || !me.checkLoaded(t('Update all'))) {
            return     // a second run would race on the same module folders
        }

        // a failed catalogue still holds the rows of its last good read: left out, as failedNote() says
        const jobs = me.sections.filter(s => s.catalogLoaded).flatMap(section => section.getUpdatable().map(u => ({section, ...u})));

        if (!jobs.length) {
            ConfirmDialog.alert({appName: me.appName, windowId: me.windowId, title: t('Update all'), message: t('All installed modules are up to date.') + me.failedNote()});
            return
        }

        const yes = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            title   : t('Update all'),
            message : fmt(t('Download {n} available updates now?'), {n: jobs.length}) + me.failedNote()
        });

        if (!yes || me.updating || me.isDestroyed) {
            return
        }

        const progress = me.getReference('progress'),
              affected = new Set(),
              warnings = [];
        let failed = 0;

        me.updating = true;

        // confirmed: the downloads go on when the settings close meanwhile, as in classic
        try {
            for (const [i, job] of jobs.entries()) {
                me.isDestroyed || (progress.text = fmt(t('Updating {n}…'), {n: `${i + 1}/${jobs.length}`}));

                try {
                    const response = await client.call('MarketplaceRepository/download', {repositoryId: job.section.repo.id, module: job.module, version: job.version});
                    response?.warning && warnings.push(response.warning);
                    affected.add(job.section)
                } catch (e) {
                    failed++
                }
            }
        } finally {
            if (!me.isDestroyed) {
                me.updating   = false;
                progress.text = ''
            }
        }

        if (me.isDestroyed) {
            return
        }

        affected.forEach(section => section.isDestroyed || section.loadCatalog());
        warnings.forEach(warning => notifyError(me, new Error(warning)));
        notify(me, failed
            ? fmt(t('Updates finished with {n} error(s).'), {n: failed})
            : t('All updates downloaded. Run the upgrade to apply them.'))
    }

    /**
     * @summary Opens the upgrade readiness over the downloaded modules and branches of all repositories.
     * @protected
     */
    async showUpgradeReadiness() {
        const me = this;

        if (!me.checkLoaded(t('Upgrade readiness'))) {
            return
        }

        const sections = me.sections.filter(s => s.catalogLoaded),
              branches = [...new Set(sections.flatMap(s => s.getBranches()))].sort(),
              note     = me.failedNote();

        note && notify(me, note.trim(), {title: t('Upgrade readiness')});

        if (!branches.length) {
            ConfirmDialog.alert({
                appName : me.appName,
                windowId: me.windowId,
                title   : t('Upgrade readiness'),
                message : t('The marketplace server has not published any Group-Office versions yet.')
            });
            return
        }

        try {
            const {default: UpgradeReadinessWindow} = await import('./UpgradeReadinessWindow.mjs');

            me.isDestroyed || Neo.create(UpgradeReadinessWindow, {
                appName  : me.appName,
                windowId : me.windowId,
                modules  : sections.flatMap(s => s.getInstalledModules()),
                branches,
                goVersion: sections.map(s => s.getGoVersion()).find(Boolean) || null
            })
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }
}

export default Neo.setupClass(SystemSettingsPanel);
