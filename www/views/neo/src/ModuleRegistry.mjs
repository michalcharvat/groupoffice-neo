import client     from './jmap/Client.mjs';
import {LEVEL_MANAGE, LEVEL_READ} from './Acl.mjs';
import {language} from './Translate.mjs';

/**
 * Modules register their neo UI here from their views/neo/Index.mjs.
 *
 * ModuleRegistry.register({
 *     package   : 'community',
 *     name      : 'notes',
 *     // optional: the module's folder when `name` differs from it (amd/tasks registers as 'amdtasks', community/tasks
 *     // owns 'tasks'); sf/rtm messages [package, folder, …], the entry point order and the classic apps match the
 *     // folder (folderOf())
 *     module    : 'notes',
 *     // optional: 'package/folder' of modules whose main view this one takes over (classic amd/tasks hid community/tasks'
 *     // tab and start menu entry): while the user has access to this module they have no tab, main menu / launcher
 *     // entry, "+" entry or badge (getShown()); their routes (#tasks, a portlet or link opens them), portlets,
 *     // settings cards, hooks, link types and detail views stay
 *     replaces  : ['community/tasks'],
 *     title     : 'Notes',
 *     iconCls   : 'fa fa-sticky-note',
 *     capability: 'go:community:notes',
 *     available : () => client.isAdmin,                   // optional extra check after login, whole module
 *     // optional: like available, for the main view only (header menu, app launcher, #notes route);
 *     // settings cards and hooks stay (classic sf/mcp: initModule() set mainPanel only for admins)
 *     mainViewAvailable: () => client.isAdmin,
 *     icon      : 'sticky_note_2',                        // Material icon, header main menu
 *     iconUrl   : null,                                   // optional picture instead of icon in the main menu
 *     quickAdd  : {text: 'Note', icon: 'sticky_note_2'},  // header "+" menu → mainView.onQuickAdd()
 *                                                         // (may return the dialog it opened: "Success" on its save / send)
 *     routes    : {Note: id => 'note/' + id},             // header search result → "#notes/note/5"
 *     mainView  : () => import('./view/Main.mjs'),  // lazy, default export = neo class
 *     // optional: the module's main view exists once per window (a standalone tab or one workspace panel,
 *     // claimModuleView()); without it a workspace may hold several views of it, one per panel. For modules
 *     // whose views share module-wide state (calendar, email, summary), docs/neo-workspace.md Phase 3 part 3.
 *     singleInstance: true,
 *     // optional card in My account (src/usersettings/UserSettingsDialog.mjs)
 *     userSettings: {title: 'Notes', iconCls: 'fa fa-sticky-note', panel: () => import('./view/SettingsPanel.mjs')},
 *     // optional card(s) in System settings (src/systemsettings/Dialog.mjs)
 *     systemSettings: {title: 'Notes', iconCls: 'fa fa-sticky-note', panel: () => import('./view/SystemSettingsPanel.mjs')},
 *     // or tabs of lookup lists (core LookupSettingsPanel) instead of a panel: async () => lookup definitions
 *     // systemSettings: {title: 'Ports', lookups: () => import('./view/settingsLookups.mjs').then(m => m.lookups())},
 *     // optional login step per authenticator id (2FA, GO go.AuthenticationManager.register()),
 *     // see apps/go/view/LoginView.mjs; available before login (no capability check)
 *     loginPanels: {otpauthenticator: () => import('./view/OtpLoginPanel.mjs')},
 *     // optional: custom field types and field set extensions for the custom fields admin
 *     // (registerFieldType() / registerFieldSetExtension(), src/customfields/admin/), loaded when it opens
 *     customFieldsAdmin: () => import('./customfields/admin.mjs'),
 *     // optional: custom field types shown in forms, details, grids and filters (registerType(),
 *     // src/customfields/types.mjs), loaded with the field definitions (customFields.load())
 *     customFieldTypes: () => import('./customfields/types.mjs'),
 *     // optional: filter definitions the module adds to another module's entity, offered in its filter panel,
 *     // filter dialog and "name:value" search (src/filter/filterTypes.mjs moduleFilters(); classic: pushing to
 *     // go.Modules.getConfig(...).entities[].filters). The server must know the filter (defineFilters()).
 *     entityFilters: {Contact: () => [{name: 'isCustomer', type: 'select', multiple: false, title: 'Customer', options: []}]},
 *     // optional: title (translated in the module's language file) and Material icon of the module's
 *     // linkable entities (src/links/linkTypes.mjs, ExtJS Module.js `links`); "Entity,filter" for a
 *     // Search filter of it. They are offered in the "Has links to..." filter and the link type checks.
 *     linkTypes: {Note: {title: 'Note', icon: 'sticky_note_2'}},
 *     // optional: more entities of the module than the keys of its routes, detailViews and linkTypes
 *     // (entityModules(), classic go.Entities): a search row of them is shown only with access to the module
 *     entities: ['NoteBook'],
 *     // optional: changes the notification of the module's core alerts (src/alerts/Alerts.mjs)
 *     alerts: async ({alert, entity, message}) => message,  // false: not shown
 *     // optional: start page portlets (modules/summary/views/neo), id as in the ExtJS GO.summary.portlets
 *     portlets: [{id: 'portlet-notes', title: 'Notes', icon: 'sticky_note_2', view: () => import('./view/NotesPortlet.mjs')}],
 *     // optional: count on the module tab and main menu item (src/Badges.mjs), counted
 *     // again when one of the entities changes; badges.set(name, count) sets it directly; color: optional CSS
 *     // colour of the count (classic GO.mainLayout.setNotification(name, count, color)), default the danger colour
 *     badge: {entities: ['Note'], count: () => client.call('Note/countMine'), color: 'orange'},
 *     // optional: called every checker_interval seconds after login (ExtJS GO.checker.registerRequest()),
 *     // by src/alerts/Reminders.mjs; a failure is logged and tried again next time
 *     poll: () => client.legacy('files/notification/unsent'),
 *     // optional: "new item" entries of the detail panels' "Add link" menu (links/AddLinkButton.mjs,
 *     // ExtJS linkWindow): open() shows the module's dialog for a new item and links it to the
 *     // entity on save (Dialog.addLinkOnSave()). record is the entity's data (name, addressBookId…).
 *     linkWindows: [{title: 'Note', icon: 'sticky_note_2', open: async ({appName, windowId, entity, entityId, record}) => {}}],
 *     // optional: cards of the detail panels for links to the module's entities (links/LinkCards.mjs,
 *     // ExtJS/GOUI linkDetailCards), e.g. GO.links.DetailPanel configs; the generic "Links" card
 *     // leaves out links to `entities`. cards() resolves to the card configs (module, title…).
 *     linkDetailCards: {entities: ['Task'], cards: () => import('./linkDetailCards.mjs').then(m => m.default())},
 *     // optional: the detail view (a GO.detail.Panel subclass, default export) per entity, shown outside the
 *     // module by GO.links.LinkDetailWindow (src/links/LinkDetailWindow.mjs, ExtJS links[].linkDetail)
 *     detailViews: {Note: () => import('./view/NoteDetail.mjs')},
 *     // optional: cards the module adds to other modules' details per entity, below the custom fields
 *     // (src/detail/ModuleCards.mjs in GO.detail.Panel and the contact detail; classic Ext.override of a detail's
 *     // addCustomFields()). The default export is the card class: setEntity(entity, entityId, record), and it hides
 *     // itself when it has nothing to show.
 *     detailCards: {Contact: () => import('./view/ContactCard.mjs')},
 *     // optional: the fields of an entity's detail, declared once per entity (default export: an array of
 *     // {key, label(), value(record, panel), type, show(record, panel), cell, cellLabel, cls, keepEmpty,
 *     // action(record, node, panel)}); field
 *     // cards (GO.detail.PropertyList `fields`) and the layout (GO.ViewLayout `cards`) place them. Another module may
 *     // add fields to an entity it extends. Loaded on first use (loadDetailFields()); docs/neo-core-components.md
 *     detailFields: {Contact: () => import('./view/contactFields.mjs')},
 *     // optional: extends every window's main view (apps/go/view/MainView.mjs): extra cards in its
 *     // main card layout, items in its top bar, routes, module views it takes over from their
 *     // standalone tab (claimModuleView()). Resolves to a class, created as new Extension({mainView})
 *     // per window. Only loaded for users with access to the module (sf/workspaces: workspace tabs).
 *     // The hooks are documented in docs/neo-small-modules.md, "Main view extensions".
 *     mainViewExtension: () => import('./Extension.mjs'),
 *     // optional: panels of the OAuth consent dialog per scope (src/view/OAuthConsentDialog.mjs)
 *     oauthConsentPanels: {mcp: async details => ({component: {module: Panel}, getData: () => ({}), validate: () => true})},
 *     // optional: handlers of sf/rtm real-time messages [package, module, method, args] that PHP sends
 *     // with \go\modules\sf\rtm\Module::sendMessage() (src/Rtm.mjs), called with args
 *     rtm: {onRescanComplete: args => {}},
 *     // optional: items of the phone number menu (src/phoneMenu.mjs, ExtJS modules replacing go.util.callto):
 *     // with any, a click on a contact's phone number shows Call, Copy to clipboard and these items instead
 *     // of calling it. number has everything but digits and "+" stripped; owner is the component of the
 *     // click (notify(owner, ...) toasts in its window).
 *     phoneActions: [{text: 'Send to my phone', icon: 'notifications', handler: ({entity, id, number, name}, owner) => {}}],
 *     // optional: decorations of the calendar's days (community/calendar views/neo CalendarAdapter, e.g. sf/openweather):
 *     // load() gets the shown range (wall-time Dates of the user's zone, end exclusive) on every navigation and when
 *     // one of `entities` changes, resolves to 'YYYY-MM-DD' → {icon (Material) or iconUrl (a file in this module's
 *     // views/), text, tooltip}; shown in the week / day view head and the month view day cell. A failing load shows
 *     // nothing; an older answer is dropped. docs/neo-small-modules.md "Calendar day decorators"
 *     calendarDayDecorators: [{id: 'weather', entities: ['Forecast'], load: async ({start, end}) => ({'2026-12-09': {icon: 'cloud', text: '3°', tooltip: 'Clouds'}})}],
 *     // optional: an editor for any JMAP blob of these extensions (src/blobEditors.mjs; classic/GOUI the module's
 *     // openBlob()): "Open with <title>" in GO.form.AttachmentsField, GO.form.BlobField, the e-mail composer's
 *     // attachments and GO.preview.FilePreviewWindow. open() resolves to a window firing `save` {blobId, fileName}
 *     // and `close`; the caller decides what a save does and opens it readOnly without one. Also a list of them.
 *     blobEditors: {extensions: ['docx', 'xlsx'], title: 'Syncfusion', icon: 'edit_document',
 *         open: async ({appName, windowId, blobId, fileName, readOnly}) => editorWindow},
 *     // optional, called with each window's main view after login (e.g. a dialog to show then)
 *     onMainView: mainView => {},
 *     // optional, called with each new src/users/CreateUserDialog (e.g. an extra card)
 *     onCreateUserDialog: dialog => {},
 *     // optional, called with each new src/view/FormWindow: {load, save} to add fields and save data,
 *     // or null to leave it alone (src/form/formExtensions.mjs, docs/neo-core-components.md)
 *     onFormWindow: win => win.entityName === 'Voyage' ? {load: async data => {}, save: async event => {}} : null,
 *     // optional, called with every text field (Neo.form.field.Text and subclasses) once constructed, except those
 *     // configured decorate: false (src/form/textFieldHook.mjs; classic Ext.override of TextField.initComponent)
 *     onTextField: field => {},
 *     // optional, awaited after login before the main view is built: may register more modules
 *     onLogin     : async () => {}
 * });
 *
 * A module without a mainView only adds settings cards: it is not an app in the header.
 */
/**
 * 'package/name' of a module from the URL of a file in its views/neo, null for another URL (GO may
 * itself live below a "go/" path)
 * ('go/modules/community/notes/…' → 'community/notes', 'modules/email/…' → 'legacy/email')
 * @param {String} url
 * @returns {String|null}
 */
export function moduleKey(url) {
    const path = String(url).split('?')[0],
          go   = path.match(/(?:^|\/)go\/modules\/([^/]+)\/([^/]+)\/views\/neo\//);

    if (go) {
        return go[1] + '/' + go[2]
    }

    const legacy = path.match(/(?:^|\/)modules\/([^/]+)\/views\/neo\//);

    return legacy ? 'legacy/' + legacy[1] : null
}

/**
 * @summary The folder of a registered module: its `module` config, else its name
 * @param {Object} module a registered module
 * @returns {String} e.g. 'tasks' for amd/tasks registered as 'amdtasks'
 */
export function folderOf(module) {
    return module.module || module.name
}

class ModuleRegistry {
    #modules = new Map()

    // loadDetailFields(): entity => Promise<Map>
    #detailFields = new Map()

    register(module) {
        this.#modules.set(module.name, module);
        this.#detailFields.clear()
    }

    /**
     * Puts the registered modules in the order of their entry points (Neo.config.goModules, which
     * Neo.php lists in GO's module sort order, like the classic client's tabs). The entry points
     * load in parallel and register when they finish loading, so the registration order changes
     * with every page load. A module registered under another name than its folder without a `module`
     * config follows the others, by name.
     * @param {String[]} urls the entry points' URLs, e.g. 'go/modules/community/notes/views/neo/Index.mjs?v=1'
     */
    sortByEntryPoints(urls) {
        const rank = new Map(urls.map((url, i) => [moduleKey(url), i])),
              key  = m => rank.get(m.package + '/' + folderOf(m)) ?? urls.length;

        this.#modules = new Map([...this.#modules.entries()].sort(([nameA, a], [nameB, b]) =>
            key(a) - key(b) || (key(a) === urls.length ? nameA.localeCompare(nameB) : 0)))
    }

    /**
     * Login step of a secondary authenticator, from any registered module
     * @param {String} id authenticator id, e.g. 'otpauthenticator'
     * @returns {Function|null} () => import(...)
     */
    getLoginPanel(id) {
        return [...this.#modules.values()].find(m => m.loginPanels?.[id])?.loginPanels[id] || null
    }

    /**
     * Configs that modules the user has access to register under `key`,
     * e.g. 'onlineMeeting' (jitsimeet: online meeting services of the calendar's event dialog)
     * @param {String} key
     * @returns {Object[]}
     */
    getConfigs(key) {
        return this.#accessible().filter(m => m[key]).map(m => m[key])
    }

    /**
     * Calls a function config (e.g. onMainView) of every module the user has access to
     * @param {String} name
     * @param {...*} args
     */
    callHook(name, ...args) {
        // only the modules with the hook; the access check inside the try: a failing available() of one module
        // does not stop the others or the caller (onTextField runs on every field creation)
        [...this.#modules.values()].filter(m => m[name]).forEach(m => {
            try {
                this.#isAccessible(m) && m[name](...args)
            } catch (e) {
                console.error(`${name} of ${m.name}`, e)
            }
        })
    }

    /**
     * @summary Registered modules with a config under `key`
     * @param {String} key e.g. 'linkTypes'
     * @param {Boolean} [accessible=true] only those the user has access to
     * @returns {Object[]}
     */
    getModules(key, accessible = true) {
        return (accessible ? this.#accessible() : [...this.#modules.values()]).filter(m => m[key])
    }

    /**
     * @summary The user's rights in a module (go.Modules.get(package, name).userRights), from the session
     * @param {String} pkg e.g. 'community', 'legacy' for modules without a package
     * @param {String} name
     * @returns {Object|null} {mayRead, mayManage, …}, null when the user has no access
     */
    userRights(pkg, name) {
        return client.session?.capabilities?.[`go:${pkg}:${name}`] || null
    }

    /**
     * @summary Whether the module is installed and the user has a right in it (go.Modules.isAvailable())
     * @param {String} pkg
     * @param {String} name
     * @param {String} [right='mayRead'] e.g. 'mayManage'
     * @returns {Boolean}
     */
    isAvailable(pkg, name, right = 'mayRead') {
        return !!this.userRights(pkg, name)?.[right]
    }

    /**
     * @summary Whether the user manages the module: an administrator, or the module's "mayManage" right
     * @description The one rule for module management in neo modules (settings, lookups, archive, add top-level
     * items). Administrators always manage, like classic go.Modules.isAvailable(…, manage) and the server's
     * Module::adminRights(), also for a module without a mayManage right of its own; a module the session has no
     * capability for (not installed or not available) is managed by nobody. The server checks it again.
     * @param {String} pkg e.g. 'amd', 'legacy' for modules without a package
     * @param {String} name
     * @returns {Boolean}
     */
    mayManage(pkg, name) {
        const rights = this.userRights(pkg, name);

        return !!rights && (client.isAdmin || !!rights.mayManage)
    }

    /**
     * @summary The user's level on the module for neo views: 0 without access, LEVEL_MANAGE (50) for a manager
     * (see mayManage()), else LEVEL_READ (10)
     * @description A UI rule like classic go.Modules.get().permissionLevel, not the server's
     * Module::internalGetPermissionLevel(): that gives an admin 10 for a module without a mayManage right (address
     * book) and 45 for projects2 mayFinance. The server checks every action itself.
     * @param {String} pkg
     * @param {String} name
     * @returns {Number}
     */
    permissionLevel(pkg, name) {
        if (this.mayManage(pkg, name)) {
            return LEVEL_MANAGE
        }

        return this.isAvailable(pkg, name) ? LEVEL_READ : 0
    }

    /**
     * @summary Whether the module is installed, also without a right in it (go.Modules.isInstalled())
     * @param {String} pkg
     * @param {String} name
     * @returns {Boolean}
     */
    isInstalled(pkg, name) {
        return !!client.session?.installedModules?.includes(`go:${pkg}:${name}`)
    }

    /**
     * @summary The settings of a module (go.Modules.get(package, name).settings), loaded from the server
     * @param {String} pkg
     * @param {String} name
     * @returns {Promise<Object>} {} when the module has none or the user can't read it
     */
    async getSettings(pkg, name) {
        // modules without a package ('legacy' in capabilities) have package NULL
        const {list} = await client.queryGet('Module', {filter: {package: pkg === 'legacy' ? null : pkg, name}, properties: ['id', 'package', 'name', 'settings']});

        return list[0]?.settings || {}
    }

    /**
     * @summary The entities a registered module owns (classic Module.js `entities`): its `entities` and the entity keys
     * of its `routes`, `detailViews` and `linkTypes`; not a link type with a filter ("Contact,isOrganization") nor badge
     * entities, which may name another module's entity
     * @param {Object} module a registered module
     * @returns {String[]}
     */
    entitiesOf(module) {
        return [...new Set([
            ...module.entities || [],
            ...Object.keys({...module.routes, ...module.detailViews}),
            ...Object.keys(module.linkTypes || {}).filter(key => !key.includes(','))
        ])]
    }

    /**
     * @summary The registered modules that declare an entity (classic go.Entities.get(entity).module); the name is
     * compared case-insensitively, as classic
     * @param {String} entity e.g. 'Note'
     * @returns {Object[]}
     */
    entityModules(entity) {
        const lower = String(entity || '').toLowerCase();

        return [...this.#modules.values()].filter(m => this.entitiesOf(m).some(e => e.toLowerCase() === lower))
    }

    /**
     * @summary Whether the user may see rows of an entity (classic go.Entities.get() of a search row): false when
     * only modules the user has no access to declare it.
     * @param {String} entity
     * @returns {Boolean} true also when no registered module declares it (core entities, modules without neo views)
     */
    isEntityAvailable(entity) {
        const modules = this.entityModules(entity);

        // shortcut: an entity of a module without neo views is kept (the server's ACL alone decides), as long as such
        // modules exist; give them a neo Index.mjs with `entities` to filter them as well
        if (!modules.length) {
            return true
        }

        const accessible = this.#accessible();

        return modules.some(m => accessible.includes(m))
    }

    unregister(name) {
        this.#modules.delete(name);
        this.#detailFields.clear()
    }

    /**
     * @summary The fields the modules the user has access to declare for the detail of an entity (`detailFields`),
     * loaded on first use: key => field. Several modules may add fields to one entity; a key declared twice keeps
     * the first. A module whose file fails to load adds none.
     * @param {String} entity e.g. 'Contact'
     * @returns {Promise<Map<String, Object>>}
     */
    loadDetailFields(entity) {
        const modules = this.getModules('detailFields').filter(m => m.detailFields[entity]),
              // the accessible modules decide: another session's catalogue is not reused
              cacheKey = entity + '|' + modules.map(m => m.name).join(',');
        let fields = this.#detailFields.get(cacheKey);

        if (!fields) {
            const loaders = modules.map(m => m.detailFields[entity]);

            fields = Promise.all(loaders.map(load => Promise.resolve().then(load).then(m => m.default || m, e => {
                console.error('detailFields', entity, e);
                return []
            }))).then(lists => {
                const map = new Map();

                lists.flat().forEach(field => field?.key && (map.has(field.key)
                    ? console.warn('detailFields: the key is declared twice', entity, field.key)
                    : map.set(field.key, field)));
                return map
            });
            this.#detailFields.set(cacheKey, fields)
        }

        return fields
    }

    /**
     * Runs the modules' onLogin() (e.g. bookmarks shown as modules). A failing module
     * does not keep the others from loading.
     * @returns {Promise<void>}
     */
    async init() {
        await Promise.all([...this.#modules.values()].filter(m => m.onLogin).map(m =>
            Promise.resolve().then(() => m.onLogin()).catch(e => console.error(`Module ${m.name} onLogin`, e))))
    }

    get(name) {
        return this.#modules.get(name)
    }

    /**
     * @summary The module registered for a package and folder (go/modules/<package>/<folder>), whatever its name
     * (amd/tasks registers as 'amdtasks').
     * @param {String} pkg
     * @param {String} folder
     * @returns {Object|undefined}
     */
    getByFolder(pkg, folder) {
        return [...this.#modules.values()].find(m => m.package === pkg && folderOf(m) === folder)
    }

    /**
     * @summary Modules (apps) the logged-in user has access to; their routes work, also of those another `replaces`
     * @returns {Object[]}
     */
    getAvailable() {
        return this.#accessible().filter(m => m.mainView && (!m.mainViewAvailable || m.mainViewAvailable()))
    }

    /**
     * @summary The available modules with a tab, main menu / app launcher entry, "+" entry and badge: without those
     * another of them `replaces` (classic amd/tasks hid community/tasks' tab and start menu entry only)
     * @returns {Object[]}
     */
    getShown() {
        // an accessible module replaces also while its own main view is not available to the user (mainViewAvailable)
        const replaced = new Set(this.#accessible().flatMap(m => m.replaces || []));

        return this.getAvailable().filter(m => !replaced.has(m.package + '/' + folderOf(m)))
    }

    /**
     * The main view extension classes of the modules the user has access to (`mainViewExtension`).
     * A module whose extension fails to load is left out.
     * @returns {Promise<Function[]>}
     */
    async loadMainViewExtensions() {
        const classes = await Promise.all(this.#accessible().filter(m => m.mainViewExtension).map(m =>
            m.mainViewExtension().then(mod => mod.default).catch(e => {
                console.error(`mainViewExtension of ${m.name}`, e);
                return null
            })));

        return classes.filter(Boolean)
    }

    /**
     * @summary Is there a module the user has access to that registers settings cards under `key`?
     * @param {String} key 'userSettings' or 'systemSettings'
     * @param {Function} [filter] (module) => Boolean, e.g. the user's rights
     * @returns {Boolean}
     */
    hasSettingsPanels(key, filter = () => true) {
        // an empty array registers no card
        return this.#accessible().some(m => [].concat(m[key] || []).length && filter(m))
    }

    /**
     * @summary The settings cards the modules register under `key`, without loading their panels.
     *
     * The settings cards modules register under `key` ('userSettings' or 'systemSettings'),
     * one config or an array of them: {title, icon or iconCls, itemId, panel: () => import(...)}.
     * Sorted A-Z by title in the user's language (Czech "Č", "Ch" in their place), whatever order the modules
     * registered in. `load()` imports the panel: {default: neo class, config?}.
     * @param {String} key
     * @param {Function} [filter] (module) => Boolean, e.g. the user's rights
     * @returns {Object[]} {module, title, icon, iconCls, itemId, load}
     */
    getSettingsPanels(key, filter = () => true) {
        const entries = this.#accessible().filter(m => m[key] && filter(m)).flatMap(m =>
            [].concat(m[key]).map((settings, i) => ({
                module : m,
                title  : settings.title || m.title,
                // tab buttons: Material Symbols name or Font Awesome; the module's iconCls only when the entry has no icon of its own
                icon   : settings.icon || null,
                iconCls: settings.iconCls || (settings.icon ? null : m.iconCls) || null,
                itemId : settings.itemId || `${m.package}-${m.name}` + (i ? '-' + i : ''),
                load   : settings.lookups
                    ? () => Promise.all([import('./systemsettings/LookupSettingsPanel.mjs'), settings.lookups()])
                        .then(([mod, lookups]) => ({default: mod.default, config: {lookups}}))
                    : settings.panel
            }))
        );

        // GO's "pt_br" is no BCP 47 tag (RangeError); equal titles by itemId, so the order never depends on registration
        const collator = new Intl.Collator(language().replace(/_/g, '-')),
              title    = entry => String(entry.title ?? '');

        return entries.sort((a, b) => collator.compare(title(a), title(b)) || collator.compare(a.itemId, b.itemId))
    }

    /**
     * @summary Loads the settings cards the modules register under `key` (getSettingsPanels()).
     *
     * The panels' code is loaded; a module whose panel fails to load is left out.
     * @param {String} key
     * @param {Function} [filter] (module) => Boolean, e.g. the user's rights
     * @returns {Promise<Object[]>} {module, title, icon, iconCls, itemId, panel: neo class, config}
     */
    async loadSettingsPanels(key, filter = () => true) {
        const entries = this.getSettingsPanels(key, filter);

        const loaded = await Promise.all(entries.map(entry => entry.load().then(({default: panel, config}) => ({panel, config})).catch(e => {
            console.error(`${key} of ${entry.module.name}`, e);
            return null
        })));

        return entries.map(({load, ...entry}, i) => ({...entry, ...loaded[i]})).filter(entry => entry.panel)
    }

    /**
     * @returns {Object[]} registered modules the user has the capability of
     */
    #accessible() {
        return [...this.#modules.values()].filter(m => this.#isAccessible(m))
    }

    /**
     * @param {Object} module a registered module
     * @returns {Boolean} the user has its capability and its available() check passes; a throwing check counts as
     * not available, so one broken module does not empty getConfigs() for the others
     */
    #isAccessible(module) {
        try {
            return (!module.capability || client.hasCapability(module.capability)) && (!module.available || module.available())
        } catch (e) {
            console.error(`available() of ${module.name}`, e);
            return false
        }
    }
}

export default new ModuleRegistry();
