import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar   from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button    from '../button/Button.mjs';
import client    from '../jmap/Client.mjs';
import {t}       from '../Translate.mjs';

/**
 * @summary Module tiles of System settings → Modules (go.modules.SystemSettingsModuleGrid.draw()):
 * per package a collapsible heading and a tile per module with status, icon, name, description and
 * the buttons install / enable / disable, permissions and delete.
 *
 * The package headings and the tile buttons are GO.button.Button. Records are rows of the legacy
 * modules/module/store. Fires `action` {action, record} with action 'toggle', 'rights' or 'delete'.
 */
class ModuleTiles extends Container {
    static config = {
        className: 'GO.systemsettings.ModuleTiles',
        baseCls  : ['go-module-tiles', 'neo-container'],
        layout   : null,
        /**
         * @member {Object[]} records_=[]
         */
        records_: [],
        /**
         * Module names with a running request: their buttons are disabled
         * @member {String[]} busy_=[]
         */
        busy_: []
    }

    /**
     * Names of the collapsed packages (kept across reloads)
     * @member {Set<String>} collapsedPackages
     */
    collapsedPackages = new Set()

    /**
     * The record and button ids of each tile, by ModuleTiles.key(): {record, ids: {toggle, rights, delete}}
     * @member {Map<String, Object>} tileButtons
     */
    tileButtons = new Map()

    /** numbers the ids of the tile buttons */
    #buttonCount = 0

    /**
     * @summary Rebuilds the tiles.
     */
    afterSetRecords() {
        this.isConstructed && this.render_()
    }

    /**
     * @summary Disables the buttons of busy modules.
     */
    afterSetBusy() {
        this.isConstructed && this.syncButtons()
    }

    /**
     * @summary Builds the child components and listens to their events.
     */
    construct(config) {
        super.construct(config);
        this.render_()
    }

    /**
     * @param {Object} record
     * @returns {String}
     */
    static key(record) {
        return `${record.package || 'legacy'}/${record.name}`
    }

    /**
     * Icon of a module (core/moduleIcon blob)
     * @param {Object} record with package (null for legacy modules) and name
     * @returns {String}
     */
    static iconUrl(record) {
        return `${client.apiUrl}download.php?blob=${encodeURIComponent(`core/moduleIcon/${record.package || 'legacy'}/${record.name}`)}`
    }

    /**
     * @summary Rebuilds the tiles (render() is taken by Component)
     * @protected
     */
    render_() {
        let me       = this,
            packages = new Map();

        me.records.forEach(record => {
            const name = record.localizedPackage || '';
            packages.has(name) || packages.set(name, []);
            packages.get(name).push(record)
        });

        me.tileButtons.clear();
        me.removeAll();

        me.add(packages.size ? [...packages].flatMap(([name, records]) => {
            const collapsed = me.collapsedPackages.has(name);

            return [{
                // a heading with one button: the button toggles its package's tiles
                ntype : 'container',
                tag   : 'h3',
                cls   : ['go-module-tiles-package'],
                layout: null,
                items: [{
                    module : Button,
                    icon   : collapsed ? 'chevron_right' : 'expand_more',
                    text   : [{vtype: 'text', text: name}, {tag: 'span', cls: ['go-module-tiles-count'], text: String(records.length)}],
                    vdom   : {'aria-expanded': String(!collapsed)},
                    handler() {me.togglePackage(name, this)}
                }]
            }, {
                ntype : 'container',
                cls   : ['go-module-tiles-grid'],
                layout: null,
                hidden: collapsed,
                items : records.map(record => me.createTile(record))
            }]
        }) : [{
            ntype: 'component',
            cls  : ['go-empty'],
            vdom : {cn: [
                {tag: 'h3', text: t('No modules available')},
                {tag: 'small', text: t('Check your installation folder and try running a database check')}
            ]}
        }]);

        me.syncButtons()
    }

    /**
     * @summary A tile: status, icon, name, description and a toolbar with its buttons.
     * @param {Object} record
     * @returns {Object} container config
     * @protected
     */
    createTile(record) {
        let me        = this,
            key       = ModuleTiles.key(record),
            installed = record.id != null,
            icon      = ModuleTiles.iconUrl(record),
            tooltip   = String(record.description || '') + (record.author ? `\n\n${t('Author')}: ${record.author}` : ''),
            ids       = {},
            button    = (action, config) => ({
                module : Button,
                id     : ids[action] = `${me.id}__${action}__${++me.#buttonCount}`,
                handler: () => me.fire('action', {action, record}),
                ...config
            });

        me.tileButtons.set(key, {record, ids});

        return {
            ntype : 'container',
            cls   : ['go-module-tile', ...record.enabled ? ['go-module-tile-enabled'] : []],
            layout: null,
            vdom  : {title: tooltip},
            items : [{
                ntype: 'component',
                vdom : {cn: [
                    {cls: ['go-module-tile-chips'], cn: [
                        {cls: ['go-module-tile-status', 'go-module-status-' + String(record.status || '').replace(/[^a-z]/gi, '')], text: t(record.status || '')},
                        // shortcut: temporary migration marker, remove when all shipped modules have a neo UI
                        // (the vdom of tagHtml(); 'neo' is a product name, not translated)
                        ...record.neo ? [{tag: 'span', cls: ['go-tag', 'go-module-tile-neo'], text: 'neo'}] : []
                    ]},
                    {cls: ['go-module-tile-icon'], style: {backgroundImage: `url("${icon}")`}},
                    {cls: ['go-module-tile-name'], text: record.localizedName || record.name},
                    {cls: ['go-module-tile-description'], text: record.description || ''}
                ]},
                cls  : ['go-module-tile-body']
            }, {
                module: Toolbar,
                cls   : ['go-module-tile-buttons'],
                items : [
                    button('toggle', {
                        text: record.enabled ? t('Disable') : installed ? t('Enable') : t('Install'),
                        ui  : installed ? 'primary' : 'secondary'
                    }),
                    '->',
                    button('rights', {icon: 'share',  tooltip: t('Permissions'), vdom: {'aria-label': t('Permissions')}}),
                    button('delete', {icon: 'delete', tooltip: t('Delete'),      vdom: {'aria-label': t('Delete')}})
                ]
            }]
        }
    }

    /**
     * @summary Disables the buttons of busy modules, of modules that cannot be installed and of modules
     * not installed (permissions, delete).
     * @protected
     */
    syncButtons() {
        this.tileButtons.forEach(({record, ids}, key) => {
            const busy      = this.busy.includes(key),
                  installed = record.id != null,
                  disable   = (action, value) => {const button = Neo.getComponent(ids[action]); button && (button.disabled = value)};

            disable('toggle', busy || !!record.not_installable);
            disable('rights', busy || !installed);
            disable('delete', busy || !installed)
        })
    }

    /**
     * @summary Shows or hides the tiles of a package, and keeps it collapsed across reloads.
     * @param {String} name
     * @param {GO.button.Button} button
     * @protected
     */
    togglePackage(name, button) {
        let set       = this.collapsedPackages,
            collapsed = !set.has(name),
            grid      = this.items[this.items.indexOf(Neo.getComponent(button.parentId)) + 1];

        collapsed ? set.add(name) : set.delete(name);
        grid.hidden = collapsed;
        button.icon = collapsed ? 'chevron_right' : 'expand_more';
        button.vdom['aria-expanded'] = String(!collapsed);
        button.update()
    }
}

export default Neo.setupClass(ModuleTiles);
