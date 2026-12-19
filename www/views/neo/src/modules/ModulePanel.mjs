import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar   from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button    from '../button/Button.mjs';
import Splitter  from '../component/Splitter.mjs';
import TableTitle from '../component/TableTitle.mjs';
import {exportMenuItem} from '../export/exportEntities.mjs';
import {selectRow} from '../grid/selectRow.mjs';
import {replaceRoute} from '../history.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import {getState, setState} from '../State.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary GO module layout: west, center and east panels with splitters.
 *
 * Named after ExtJS go.modules.ModulePanel (a module's main panel); the three columns follow GOUI MainThreeColumnPanel, not ExtJS go.layout.ResponsiveLayout.
 *
 * The neo version of groupoffice-core's MainThreeColumnPanel (GOUI):
 *
 *     west | splitter | center | splitter | east
 *
 * Subclasses implement createWest(), createCenter() and createEast(), returning item configs.
 * Sizes are in dp like GOUI (west 300, center `centerWidth` 500, east flexes); both splitters remember
 * the size under the GOUI state ids "<stateName>-west-splitter" and "<stateName>-center-splitter".
 * The `regions` config leaves out the west or east, or changes a region's width (see there).
 * The east keeps at least 400dp (at most 45% of the module): a wide center, e.g. saved on a larger
 * screen, gives way down to its 300dp minimum, so a detail is not squeezed into two narrow columns.
 *
 * Phone (GOUI "mobile-cards", CSS below $breakpointSmall): one panel at a time, the one
 * activatePanel() marked `go-active` (center at first). Subclasses activate the east panel
 * when they show a record there; showCenterButton() goes back.
 *
 * Medium (CSS up to GOUI's $breakpointMedium, 1200px of the module's width): center and east side
 * by side, the west panel is a drawer over them while it is the active panel.
 *
 * A view whose east panel is empty until a record opens (e.g. a planning board) sets
 * `eastHidden: true`: the center takes the free width, activatePanel('east') shows the east again
 * and setEastHidden(true) hides it once more.
 *
 * A sidebar or details panel the user closed (hideWestButton(), closeEastButton()) stays closed after a reload:
 * the hidden flag is saved under GOUI's state ids "main-3-col-<stateName>-west" / "-east" ({hidden}), see setRegionHidden().
 *
 * A GO.grid.EntityList in the panel that deleted the record its detail (the GO.detail.Panel in the east)
 * shows, with no row left to open, calls leaveDeletedRecords(): the detail empties, the hash goes back
 * to the module root and a phone that shows the detail shows the list.
 *
 * A center GO.grid.EntityList (a config with `tbarStart`) gets the module's title (ModuleRegistry `title`) as its
 * `moduleTitle`: the list shows it when its toolbar has no title of its own, see withModuleTitle(). The west
 * panel's top toolbar gets it too when it has none, see withWestTitle().
 *
 * Routing: the shell calls route(path) for "#<module>/<path>". The base class does it for every module (no route()
 * override): `pathRoutes` first, then the module's ModuleRegistry `routes` (entity → path) show the record with
 * showRecord() (east panel, the row selected in the `grid` reference once loaded, else detail.load(id)), anything
 * else goes to onUnknownRoute(). See docs/neo-core-components.md "Routing".
 */
class ModulePanel extends Container {
    static config = {
        className: 'GO.modules.ModulePanel',
        baseCls  : ['go-module-panel', 'go-mobile-cards', 'neo-container'],
        layout   : {ntype: 'hbox', align: 'stretch'},
        /**
         * GOUI idAndRoute, e.g. 'notes'
         * @member {String|null} stateName=null
         */
        stateName: null,
        /**
         * Start without the east panel and its splitter, the center flexes, see setEastHidden()
         * @member {Boolean} eastHidden=false
         */
        eastHidden: false,
        /**
         * Width of the center in dp until the user drags its splitter (a wide call log, sf/asterisk);
         * the east still keeps its minimum and the center gives way for it
         * @member {Number} centerWidth=500
         */
        centerWidth: 500,
        /**
         * Region options merged over the defaults, per region (west, center, east): `false` leaves out the
         * west or east panel and its splitter; `width` in dp fixes the width (0: the region flexes),
         * `minWidth` in dp or a CSS length. The center splitter resizes the center, or the east when only
         * the east has a width (state id "<stateName>-east-splitter"). Calendar, a flexing center without an east:
         *
         *     regions: {west: {width: 274, minWidth: 274}, center: {width: 0}, east: false}
         *
         * A wide grid (classic: center flexes, east detail 400 wide, e.g. sf/drivelog trips) flexes the center instead:
         *
         *     regions: {center: {width: 0}, east: {width: 400}}
         *
         * @member {Object|null} regions=null
         */
        regions: null,
        /**
         * Paths that are no entity route, as {pattern: handler}, tried before the ModuleRegistry `routes`: the pattern
         * is a RegExp source matched against the whole path, the handler a method name or a function called with the
         * match (handler(match), match[1] the first group)
         *
         *     pathRoutes: {'^notebook/(\\d+)$': 'showNoteBook', '^settings$': 'openSettings'}
         *
         * @member {Object|null} pathRoutes=null
         */
        pathRoutes: null,
        /**
         * Reference of the center grid showRecord() selects the record in
         * @member {String} routeGrid='grid'
         */
        routeGrid: 'grid',
        /**
         * Reference of the east GO.detail.Panel showRecord() shows the record in
         * @member {String} routeDetail='detail'
         */
        routeDetail: 'detail'
    }

    /**
     * Marks module panels for up({isModulePanel: true})
     * @member {Boolean} isModulePanel=true
     */
    isModulePanel = true

    /**
     * Id of a record a route asked for that is not in the grid yet: selected when it shows up (selectPendingRecord())
     * @member {String|null} pendingRecordId=null
     */
    pendingRecordId = null

    /**
     * A promise route() waits for before it handles a path, e.g. the first load of what the routes need
     * (files: the root folder, calendar: the calendars); null: routes run at once
     * @member {Promise|null} routeReady=null
     */
    routeReady = null

    /**
     * Number of route() calls so far: a route that waited for `routeReady` runs only when no later one was asked
     * @member {Number} routeSeq=0
     */
    routeSeq = 0

    /**
     * The path of the last route() that ran ('' for the module root): showCenter() leaves it for the module root
     * @member {String|null} routedPath=null
     */
    routedPath = null

    /**
     * @member {Boolean} regionStateRestored=false
     */
    regionStateRestored = false

    /**
     * @member {Boolean} detailBackButtonsAdded=false
     */
    detailBackButtonsAdded = false

    /**
     * Regions shown or hidden since construction (setRegionHidden(), activatePanel('east')): restoreRegionState() leaves them
     * @member {Set<String>} regionsChanged
     */
    regionsChanged = new Set()

    /**
     * @summary The first mount restores the closed west / east (restoreRegionState()) and gives the east details
     * their back button (addDetailBackButtons()).
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        let me = this;

        if (value && me.stateName && !me.regionStateRestored) {
            me.regionStateRestored = true;
            me.restoreRegionState()
        }

        if (value && !me.detailBackButtonsAdded) {
            me.detailBackButtonsAdded = true;
            me.addDetailBackButtons()
        }
    }

    /**
     * @summary Puts showCenterButton() first in the toolbar of every GO.detail.Panel of the east, unless the module
     * put one anywhere in the east itself (in construct(), before the first mount; also a toolbar of its own above the
     * detail). A detail the module adds later, or another east panel (email's message), gets it from the module.
     */
    addDetailBackButtons() {
        const east = this.panels.east,
              // neo's down() matches configs by equality, not a class in a cls array
              hasOwn = component => !!component && (component.cls?.includes('go-show-center') || (component.items || []).some(hasOwn));

        hasOwn(east) || (east?.down?.({isDetailPanel: true}, false) || []).forEach(detail => {
            detail.getReference?.('toolbar')?.insert(0, this.showCenterButton())
        })
    }

    /**
     * @summary Shows "#<module>/<path>": a `pathRoutes` match, else a record of the module's ModuleRegistry `routes`
     * (showRecord()), else onUnknownRoute(), the module root after leaveRecordRoute(). Waits for `routeReady` first.
     * Don't override it: the phone navigation lives here, the module's part in pathRoutes, showRecord() and
     * onUnknownRoute().
     * @param {String} path the hash after "<module>/", '' for the module root
     * @returns {Promise<void>}
     */
    async route(path) {
        const me  = this,
              seq = ++me.routeSeq;

        path = path || '';

        if (me.routeReady) {
            // a failed first load shows its own error; the route still runs
            await Promise.resolve(me.routeReady).catch(() => {})
        }

        // a later route asked meanwhile wins (both waited for routeReady)
        if (me.isDestroyed || seq !== me.routeSeq) {
            return
        }

        me.routedPath = path;

        for (const [pattern, handler] of Object.entries(me.pathRoutes || {})) {
            const match = path.match(new RegExp(pattern));

            if (match) {
                return (typeof handler === 'function' ? handler : me[handler]).call(me, match)
            }
        }

        const record = me.parseRecordRoute(path);

        if (record) {
            return me.showRecord(record.id, record.entity)
        }

        // here, not in onUnknownRoute(): an override need not call super
        path || me.leaveRecordRoute();

        return me.onUnknownRoute(path)
    }

    /**
     * @summary The entity and id of a record path, read from the module's ModuleRegistry `routes`
     * ({Note: id => 'note/' + id} matches "note/5"); null for any other path.
     * @param {String} path
     * @returns {{entity: String, id: String}|null}
     */
    parseRecordRoute(path) {
        const routes = (this.moduleName && ModuleRegistry.get(this.moduleName)?.routes) || {},
              escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        for (const [entity, toPath] of Object.entries(routes)) {
            const [before, after = null] = String(toPath('\u0000')).split('\u0000');

            // a route that drops the id has no record to show
            if (after === null) {
                continue
            }

            const match = path.match(new RegExp(`^${escape(before)}(\\d+)${escape(after)}$`));

            if (match) {
                return {entity, id: match[1]}
            }
        }

        return null
    }

    /**
     * @summary The route of a record of this module ("notes/note/5"), from its ModuleRegistry `routes`.
     * @param {String|Number} id
     * @param {String} [entity] the first entity of `routes` when left out
     * @returns {String|null} null when the module has no route for it
     */
    recordRoute(id, entity) {
        const routes = (this.moduleName && ModuleRegistry.get(this.moduleName)?.routes) || {},
              toPath = routes[entity ?? Object.keys(routes)[0]];

        return toPath ? `${this.moduleName}/${toPath(id)}` : null
    }

    /**
     * @summary Puts the route of a record in the address (a selection in the grid), see recordRoute().
     * @param {String|Number} id
     * @param {String} [entity]
     */
    setRecordRoute(id, entity) {
        const value = this.recordRoute(id, entity);

        value && Neo.Main.setRoute({value, windowId: this.windowId})
    }

    /**
     * @summary Shows a record a route asked for: the east panel (a phone shows it), the row selected and shown when
     * the grid has it, else selected once a load brings it (selectPendingRecord()) while the detail loads it by id
     * ("Not found" when it is gone).
     *
     * Override it for a record that is no row of `routeGrid` (files: a folder, calendar: an event).
     * @param {String} id
     * @param {String} entity
     */
    showRecord(id, entity) {
        const me   = this,
              grid = me.getReference(me.routeGrid),
              record = grid?.store?.get(id);

        me.activatePanel('east');

        if (record) {
            me.pendingRecordId = null;
            selectRow(grid, id);
            me.showInDetail(record);
            return
        }

        me.pendingRecordId = String(id);
        me.watchRouteGrid(grid);
        me.fetchIntoDetail(id)
    }

    /**
     * @summary Selects the pending record once a load of the grid brings it, see showRecord(); registered on the
     * first pending record, a module's own load handler that calls selectPendingRecord() runs first. A load without
     * the record keeps it pending.
     * @param {Object} grid
     * @protected
     */
    watchRouteGrid(grid) {
        const me = this;

        if (grid?.store && me.routeGridStore !== grid.store) {
            me.routeGridStore = grid.store;
            // a page without it keeps it pending
            grid.store.on('load', () => me.pendingRecordId && grid.store.get(me.pendingRecordId) && me.selectPendingRecord(), me)
        }
    }

    /**
     * @summary After a load of the grid: selects the pending record (a route, a new record) or keeps the shown one
     * selected; a record not (or no longer) in the rows is loaded by id ("Not found" when it is gone).
     *
     * Call it from the grid store's `load` handler of a module that keeps its detail in step with reloads.
     */
    selectPendingRecord() {
        const me     = this,
              grid   = me.getReference(me.routeGrid),
              detail = me.getReference(me.routeDetail);

        // a load can finish after the view (e.g. of a closed window) is gone
        if (me.isDestroyed || !grid) {
            return
        }

        const id = me.pendingRecordId || detail?.record?.id;

        me.pendingRecordId = null;

        if (!id) {
            return
        }

        const record = grid.store.get(id);

        if (record) {
            selectRow(grid, id);
            me.showInDetail(record)
        } else {
            // deleted elsewhere or filtered out
            me.fetchIntoDetail(id)
        }
    }

    /**
     * @summary Shows a record of the grid (null: none) in the detail.
     * @param {Object|null} record
     */
    showInDetail(record) {
        // also cancels a pending fetchIntoDetail()
        this.getReference(this.routeDetail)?.setRecord(record)
    }

    /**
     * @summary Loads a record that is not in the grid's rows into the detail ("Not found" when it is gone); a later
     * selection wins (GO.detail.Panel load()).
     * @param {String|Number} id
     */
    fetchIntoDetail(id) {
        const detail = this.getReference(this.routeDetail);

        detail && detail.requestedId !== String(id) && detail.load(id)
    }

    /**
     * @summary The module's hook for a path no pathRoutes nor ModuleRegistry `routes` match, '' for the module root
     * (e.g. the start view). route() has left the record already (leaveRecordRoute()). Does nothing by default.
     * @param {String} path
     */
    onUnknownRoute(path) {
    }

    /**
     * @summary A route that shows no record (route() for the module root, a `pathRoutes` handler such as a folder
     * without a message): forgets a pending record and, while a phone shows the east panel, shows the center
     * (Back from a record, as classic routeDefault()).
     */
    leaveRecordRoute() {
        const me = this;

        me.pendingRecordId = null;
        // a phone on the west panel stays there (leaveDeletedRecords() replaces the hash with the root)
        me.panels.east?.cls?.includes('go-active') && me.activatePanel('center')
    }

    /**
     * @returns {Object}
     */
    createWest() {
        return {ntype: 'container'}
    }

    /**
     * @returns {Object}
     */
    createCenter() {
        return {ntype: 'container'}
    }

    /**
     * @returns {Object}
     */
    createEast() {
        return {ntype: 'container'}
    }

    /**
     * @summary The button that closes the sidebar.
     *
     * GOUI showCenterButton() in the west toolbar: closes the sidebar (phone: shows the center,
     * CSS turns the icon into "chevron_right", classic ExtJS has "arrow_forward")
     * @returns {Object}
     */
    hideWestButton() {
        return {
            module : Button,
            icon   : 'left_panel_close',
            cls    : ['small', 'go-hide-west'],
            tooltip: t('Close sidebar'),
            handler: async () => {
                // medium and phone (CSS up to $breakpointMedium of the module's width): the west
                // is a drawer or a card, closing it only shows the center; the wide sidebar stays
                // hidden until showWestButton()
                const rect = await this.getDomRect();

                rect?.width > 1200 && this.setRegionHidden('west', true);
                this.activatePanel('center')
            }
        }
    }

    /**
     * @summary The title bar on top of the west panel (classic west panel header, e.g. sf/aiassistant
     * "Conversations"): the title, the module's buttons and hideWestButton().
     *
     * CSS gives it the height of the center toolbar, so their bottom edges line up.
     *
     *     items: [this.westTitleBar(t('Address book')), ...]
     *
     * @param {String} title
     * @param {Object[]} [items=[]] buttons between the title and the close sidebar button
     * @returns {Object} toolbar config
     */
    westTitleBar(title, items = []) {
        return {
            module: Toolbar,
            cls   : ['go-west-title'],
            flex  : 'none',
            items : [{
                ntype: 'component',
                tag  : 'h4',
                cls  : ['go-toolbar-title'],
                text : title
            }, '->', ...items, this.hideWestButton()]
        }
    }

    /**
     * GOUI showWestButton() in the center toolbar: shown while the sidebar is closed and always
     * on a phone (CSS, as "menu"), where it shows the west panel
     * @returns {Object}
     */
    showWestButton() {
        return {
            module : Button,
            icon   : 'left_panel_open',
            cls    : ['small', 'go-show-west'],
            tooltip: t('Show sidebar'),
            handler: () => {
                this.setRegionHidden('west', false);
                this.activatePanel('west')
            }
        }
    }

    /**
     * @summary GOUI closeEastButton() "Close details" for the east toolbar: hides the east, the center
     * takes the free width, and the east stays closed after a reload until a record opens or openEastButton().
     *
     * Not on a phone (CSS), where showCenterButton() goes back instead.
     * @returns {Object}
     */
    closeEastButton() {
        return {
            module : Button,
            icon   : 'right_panel_close',
            cls    : ['small', 'go-close-east'],
            tooltip: t('Close details'),
            handler: () => this.setRegionHidden('east', true)
        }
    }

    /**
     * @summary GOUI openEastButton() "Show details" for the center toolbar: shown while the east is closed (CSS).
     * @returns {Object}
     */
    openEastButton() {
        return {
            module : Button,
            icon   : 'right_panel_open',
            cls    : ['small', 'go-open-east'],
            tooltip: t('Show details'),
            // also the card shown on a phone
            handler: () => this.activatePanel('east')
        }
    }

    /**
     * @summary The phone-only back button from the detail to the center (showCenter()).
     *
     * The east GO.detail.Panel gets it from addDetailBackButtons(): a module adds it only to another east panel.
     * GOUI showCenterButton() outside the west panel: a back button for the east toolbar,
     * on a phone only (a chevron, the classic ExtJS narrow detail has ic-arrow-back). A static config can use
     * `handler: 'up.showCenter'` instead.
     * @returns {Object}
     */
    showCenterButton() {
        return {
            module : Button,
            icon   : 'chevron_left',
            // go-show-center: addDetailBackButtons() adds no second one
            cls    : ['small', 'go-for-small-device', 'go-show-center'],
            tooltip: t('Close'),
            handler: () => this.showCenter()
        }
    }

    /**
     * The "Export" item of the center toolbar's ⋮ menu (GOUI module Main "Export" submenu):
     * exports what the grid shows, see GO.export exportMenuItem()
     *
     *     items: [this.exportMenuItem({entity: 'Note', store: grid.store, formats: ['xlsx', 'csv', 'html', 'json']})]
     *
     * @param {Object} options entity, formats, store or query, ids, disabled, items
     * @returns {Object} menu item config
     */
    exportMenuItem(options) {
        return exportMenuItem(this, options)
    }

    /**
     * @summary GOUI activatePanel(): the panel a phone shows; 'east' shows a hidden east panel.
     * @param {'west'|'center'|'east'} name
     */
    activatePanel(name) {
        let me = this;

        // a region left out (`regions`): the shown card stays
        if (!me.panels[name]) {
            return
        }

        // GOUI activatePanel(): a closed east opens and stays open; a state read still on its way no longer closes it
        name === 'east' && me.regionsChanged.add('east') && me.eastHidden && me.setRegionHidden('east', false);

        ['west', 'center', 'east'].forEach(panel => {
            me.panels[panel]?.toggleCls('go-active', panel === name)
        })
    }

    /**
     * @summary Rows of entity were deleted and no row took their place: when a detail of that entity in
     * the east shows one of them, the hash goes back to the module root, the detail empties and a phone
     * that shows the east shows the center, only while the window still shows that record's hash (the user may have moved on,
     * e.g. opened another detail while the delete ran). A detail without a route acts while visible, one filled
     * by setRecord() (a grid selection) also while visible and the hash is the module root.
     * @param {String} entity
     * @param {Array<String|Number>} ids
     * @returns {Promise<Boolean>} true: the shown record was one of them and was left
     */
    async leaveDeletedRecords(entity, ids) {
        const me      = this,
              // hostRecord: a setRecord() whose relations still load (record is null meanwhile)
              shownId = detail => detail.requestedId ?? detail.record?.id ?? detail.hostRecord?.id,
              // read again after each await: a detail may have opened another record meanwhile
              isGone  = detail => shownId(detail) != null && ids.some(id => String(id) === String(shownId(detail))),
              // an east panel may keep a detail per entity (one shown at a time): try every match
              details = (me.panels.east?.down?.({isDetailPanel: true}, false) || []).filter(detail => detail.entityName === entity);

        // a deep link still waiting for its row: the next grid load would fetch the deleted record again ("Not found")
        ids.some(id => String(id) === String(me.pendingRecordId)) && (me.pendingRecordId = null);

        for (const detail of details) {
            if (!isGone(detail)) {
                continue
            }

            const shown    = shownId(detail),
                  // filled by setRecord() (a grid selection): the hash need not be the record's route
                  byRecord = detail.requestedId == null,
                  hash     = detail.getRoute({id: shown}),
                  root     = hash?.split('/')[0],
                  toRoot   = ifHash => replaceRoute(me.windowId, root, {ifHash}).catch(() => false),
                  // the browser's hash, not the worker's (that lags): another record's hash means the user moved on
                  routed   = hash && await toRoot(hash),
                  // isVisible read again after the await: the user may have switched the east card meanwhile
                  left     = routed || ((!hash || (byRecord && detail.isVisible && await toRoot(root))) && !!detail.isVisible);

            // the detail may have moved on to another record meanwhile
            if (left && !me.isDestroyed && String(shownId(detail)) === String(shown)) {
                // every detail still on a deleted record (a hidden one may share the route of the shown one)
                details.forEach(other => isGone(other) && other.load(null));
                // a phone on the west panel stays there
                me.panels.east?.cls?.includes('go-active') && me.activatePanel('center');
                return true
            }
        }

        return false
    }

    /**
     * @summary The back button from the detail: shows the center and, while the hash is still the route of a record an
     * east detail shows, or the last route() (an east without a GO.detail.Panel), goes back to the module root without a
     * history entry (classic narrow back), so a reload shows the list, not the detail again.
     */
    showCenter() {
        const me      = this,
              details = me.panels.east?.down?.({isDetailPanel: true}, false) || [];

        // an east without a detail that has a route (email's message, a print-only isDetailPanel): the last route; with
        // one, only the detail's record route, since a detail shown by a selection leaves the list's route (files: a
        // folder) in the address
        !details.some(detail => detail.getRoute) && me.moduleName && me.routedPath &&
            replaceRoute(me.windowId, me.moduleName, {ifHash: `${me.moduleName}/${me.routedPath}`}).catch(() => {});

        me.activatePanel('center');

        details.forEach(detail => {
            // hostRecord: a setRecord() whose relations still load (as leaveDeletedRecords())
            const id   = detail.requestedId ?? detail.record?.id ?? detail.hostRecord?.id,
                  hash = id != null && detail.getRoute?.({id});

            // ifHash: a route the window got meanwhile wins
            hash && replaceRoute(me.windowId, hash.split('/')[0], {ifHash: hash}).catch(() => {})
        })
    }

    /**
     * west, center and east component, in item order (subclasses may set their own references)
     * @member {Object} panels
     */
    get panels() {
        // a subclass that builds its own items (not yet on `regions`) keeps the item order
        const [west, , center, , east] = this._panels ? [] : this.items;
        return this._panels || {west, center, east}
    }

    /**
     * @param {Boolean} hidden
     */
    setWestHidden(hidden) {
        let me = this;

        if (!me.panels.west) {
            return
        }

        me.getReference('west').hidden         = hidden;
        me.getReference('westSplitter').hidden = hidden;
        // shows the showWestButton() (CSS)
        me.toggleCls('go-west-hidden', hidden)
    }

    /**
     * @summary Hides or shows the west or east panel by the user's choice and saves it (GOUI west/east saveState()).
     * @param {'west'|'east'} name
     * @param {Boolean} hidden
     */
    setRegionHidden(name, hidden) {
        let me    = this,
            panel = me.panels[name];

        if (!panel || !!panel.hidden === hidden) {
            return
        }

        me.regionsChanged.add(name);
        name === 'west' ? me.setWestHidden(hidden) : me.setEastHidden(hidden);
        me.stateName && setState(`main-3-col-${me.stateName}-${name}`, {hidden}, me.windowId)
    }

    /**
     * @summary Closes the west or east panel the user closed before (state of setRegionHidden()).
     *
     * Only a saved `hidden: true` counts for the east: a view that starts with `eastHidden` keeps it.
     * @returns {Promise<void>}
     * @protected
     */
    async restoreRegionState() {
        let me = this;

        for (const name of ['west', 'east']) {
            if (!me.panels[name]) {
                continue
            }

            const {hidden} = await getState(`main-3-col-${me.stateName}-${name}`, me.windowId);

            // a region the user or a route changed while the state loaded keeps that
            if (!me.isDestroyed && !me.regionsChanged.has(name) && typeof hidden === 'boolean' && (hidden || name === 'west')) {
                name === 'west' ? me.setWestHidden(hidden) : me.setEastHidden(hidden)
            }
        }
    }

    /**
     * @summary Hides or shows the east panel and the center splitter.
     *
     * Hidden, the center takes the free width; shown again, it gets back its fixed (saved) width.
     * @param {Boolean} hidden
     */
    setEastHidden(hidden) {
        let me                     = this,
            {center, east}         = me.panels,
            {flex, ...centerStyle} = center.wrapperStyle || {};

        hidden = !!hidden;

        if (hidden === me.eastHidden || !east) {
            return
        }

        // flex-basis 0% wins over the center's width, which stays set for when the east comes back
        hidden && (me.centerFlex = flex);

        me.eastHidden = hidden;
        east.hidden   = hidden;
        // shows the openEastButton() (CSS)
        me.toggleCls('go-east-hidden', hidden);
        me.getReference('centerSplitter').hidden = hidden;
        center.wrapperStyle = {...centerStyle, flex: hidden ? '1 1 0%' : me.centerFlex ?? null};

        // phone: the hidden east can't stay the one card shown
        hidden && east.cls?.includes('go-active') && me.activatePanel('center')
    }

    /**
     * @summary The region options: the defaults merged with the `regions` config, false for a region left out.
     * @returns {{west: Object|false, center: Object, east: Object|false}}
     * @protected
     */
    getRegions() {
        const me       = this,
              regions  = me.regions || {},
              defaults = {
                  west  : {width: 300, minWidth: 140},
                  center: {width: me.centerWidth, minWidth: 300},
                  // classic gave the detail its own region width; here the center shrinks for it (ModulePanel.scss)
                  east  : {width: 0, minWidth: 'min(40rem, 45%)'}
              };

        return Object.fromEntries(Object.entries(defaults).map(([name, region]) =>
            [name, regions[name] === false && name !== 'center' ? false : {...region, ...regions[name]}]
        ))
    }

    /**
     * @summary Gives a center EntityList the module's title as `moduleTitle`.
     *
     * The list decides whether to show it (GO.grid.EntityList withTitle()), after a subclass added its own heading.
     * @param {Object} config the createCenter() config
     * @returns {Object}
     * @protected
     */
    withModuleTitle(config) {
        const title = this.moduleName && ModuleRegistry.get(this.moduleName)?.title;

        return title && Array.isArray(config.tbarStart) ? {moduleTitle: title, ...config} : config
    }

    /**
     * @summary Gives the west panel the module's title (classic west panel header) when its first item is a
     * toolbar with hideWestButton() and no title (a TableTitle, a heading tag or go-toolbar-title / go-toolbar-heading).
     *
     * A module whose west starts with something else (a menu component, westTitleBar()) keeps it.
     * @param {Object} config the createWest() config
     * @returns {Object}
     * @protected
     */
    withWestTitle(config) {
        const title = this.moduleName && ModuleRegistry.get(this.moduleName)?.title,
              bar   = config?.items?.[0],
              cls   = item => [].concat(item?.cls || []);

        if (!title || bar?.module !== Toolbar || !bar.items?.some(item => cls(item).includes('go-hide-west')) ||
            bar.items.some(item => item?.module === TableTitle || item?.ntype === 'go-table-title' || /^h[1-6]$/.test(item?.tag || '') || cls(item).some(c => c === 'go-toolbar-title' || c === 'go-toolbar-heading'))) {
            return config
        }

        const titled = {
            ...bar,
            cls  : [...cls(bar), 'go-west-title'],
            items: [{ntype: 'component', tag: 'h4', cls: ['go-toolbar-title'], text: title}, ...bar.items]
        };

        return {...config, items: [titled, ...config.items.slice(1)]}
    }

    /**
     * @summary Builds west, splitter, center, splitter and east from the create*() configs and the regions.
     *
     * The region classes (go-west, go-center, go-east) are added to the constructed panels, so the class
     * a panel declares (e.g. NoteDetail's go-notes-detail) stays.
     * @protected
     */
    createItems() {
        let me                   = this,
            {west, center, east} = me.getRegions();

        const panel = (config, {width, minWidth}) => ({
            ...config,
            flex    : width ? 'none' : 1,
            minWidth: typeof minWidth === 'number' ? `${minWidth / 10}rem` : minWidth,
            ...(width ? {width: `${width / 10}rem`} : {})
        });

        const centerItem = panel(me.withModuleTitle(me.createCenter()), center),
              // the splitter resizes the fixed-width side: the center, or a fixed east beside a flexing center
              eastSized  = !center.width && !!east?.width;

        // the flex layout only sets flex on an item that has a wrapperStyle; setEastHidden() gives
        // a flexing center its flex back when the east shows again
        if (me.eastHidden || eastSized) {
            me.centerFlex           = centerItem.wrapperStyle?.flex ?? (center.width ? undefined : '1 1 0%');
            centerItem.wrapperStyle = {...centerItem.wrapperStyle, flex: me.eastHidden ? '1 1 0%' : me.centerFlex}
        }

        const items = [
            west && [{...panel(me.withWestTitle(me.createWest()), west), reference: 'west'}, 'west'],
            west && [{module: Splitter, reference: 'westSplitter', stateId: me.stateName && `${me.stateName}-west-splitter`}],
            [centerItem, 'center'],
            east && [{
                module      : Splitter,
                reference   : 'centerSplitter',
                hidden      : me.eastHidden,
                resizeTarget: eastSized ? 'next' : 'previous',
                stateId     : me.stateName && `${me.stateName}-${eastSized ? 'east' : 'center'}-splitter`
            }],
            east && [{...panel(me.createEast(), east), hidden: me.eastHidden}, 'east']
        ].filter(Boolean);

        me._items = items.map(([item]) => item);

        super.createItems();

        me.eastHidden && me.addCls('go-east-hidden');

        me._panels = {};
        // a plugin may have appended items (a popover) after these
        items.forEach(([, name], i) => {
            const item = me.items[i];

            if (name) {
                me._panels[name] = item;
                // shortcut: a lazy region (module: () => import()) is a placeholder without addCls and gets no
                // region class; give it one when a module needs a lazy region
                item.addCls?.(name === 'center' ? ['go-center', 'go-active'] : `go-${name}`)
            }
        })
    }
}

export default Neo.setupClass(ModulePanel);

/**
 * @summary Fields above the lists of a west panel (classic west tbar combo: the company of crew and
 * fleet, the vessel of iot) as a container config, padded like the west toolbars, the fields stacked.
 *
 *     createWest() {
 *         return {ntype: 'container', layout: {ntype: 'vbox', align: 'stretch'}, items: [
 *             westFields([companyCombo({reference: 'companyCombo', labelPosition: 'inline'})]),
 *             {module: VesselList, flex: 1}
 *         ]}
 *     }
 * @param {Object[]} items field configs
 * @param {Object} [config] extra container config
 * @returns {Object}
 */
export function westFields(items, {cls = [], ...config} = {}) {
    return {
        ntype : 'container',
        flex  : 'none',
        layout: {ntype: 'vbox', align: 'stretch'},
        ...config,
        cls   : ['go-west-fields', ...cls],
        items
    }
}
