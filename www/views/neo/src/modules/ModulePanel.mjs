import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Button    from '../button/Button.mjs';
import Splitter  from '../component/Splitter.mjs';
import {exportMenuItem} from '../export/exportEntities.mjs';
import {replaceRoute} from '../history.mjs';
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
 * A GO.grid.EntityList in the panel that deleted the record its detail (the GO.detail.Panel in the east)
 * shows, with no row left to open, calls leaveDeletedRecords(): the detail empties, the hash goes back
 * to the module root and a phone that shows the detail shows the list.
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
        centerWidth: 500
    }

    /**
     * Marks module panels for up({isModulePanel: true})
     * @member {Boolean} isModulePanel=true
     */
    isModulePanel = true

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
     * CSS turns the icon into classic ExtJS's "arrow_forward")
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

                rect?.width > 1200 && this.setWestHidden(true);
                this.activatePanel('center')
            }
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
                this.setWestHidden(false);
                this.activatePanel('west')
            }
        }
    }

    /**
     * @summary The phone-only back button from the detail to the center.
     *
     * GOUI showCenterButton() outside the west panel: a back button for the east toolbar,
     * on a phone only (classic ExtJS narrow detail: ic-arrow-back). A static config can use
     * `handler: 'up.showCenter'` instead.
     * @returns {Object}
     */
    showCenterButton() {
        return {
            module : Button,
            icon   : 'arrow_back',
            cls    : ['small', 'go-for-small-device'],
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

        name === 'east' && me.eastHidden && me.setEastHidden(false);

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

    showCenter() {
        this.activatePanel('center')
    }

    /**
     * west, center and east component, in item order (subclasses may set their own references)
     * @member {Object} panels
     */
    get panels() {
        const [west, , center, , east] = this.items;
        return {west, center, east}
    }

    /**
     * @param {Boolean} hidden
     */
    setWestHidden(hidden) {
        let me = this;

        me.getReference('west').hidden         = hidden;
        me.getReference('westSplitter').hidden = hidden;
        // shows the showWestButton() (CSS)
        me.toggleCls('go-west-hidden', hidden)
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

        if (hidden === me.eastHidden) {
            return
        }

        // flex-basis 0% wins over the center's width, which stays set for when the east comes back
        hidden && (me.centerFlex = flex);

        me.eastHidden = hidden;
        east.hidden   = hidden;
        me.getReference('centerSplitter').hidden = hidden;
        center.wrapperStyle = {...centerStyle, flex: hidden ? '1 1 0%' : me.centerFlex ?? null};

        // phone: the hidden east can't stay the one card shown
        hidden && east.cls?.includes('go-active') && me.showCenter()
    }

    /**
     * @summary Builds west, splitter, center, splitter and east from the create*() configs.
     * @protected
     */
    createItems() {
        let me = this;

        const panel = (config, cls, width, minWidth) => ({
            ...config,
            cls     : [...(config.cls || []), ...[cls].flat()],
            flex    : width ? 'none' : 1,
            minWidth: typeof minWidth === 'number' ? `${minWidth / 10}rem` : minWidth,
            ...(width ? {width: `${width / 10}rem`} : {})
        });

        const center = panel(me.createCenter(), ['go-center', 'go-active'], me.centerWidth, 300);

        // the flex layout only sets flex on an item that has a wrapperStyle
        if (me.eastHidden) {
            me.centerFlex       = center.wrapperStyle?.flex;
            center.wrapperStyle = {...center.wrapperStyle, flex: '1 1 0%'}
        }

        me._items = [
            {...panel(me.createWest(), 'go-west', 300, 140), reference: 'west'},
            {module: Splitter, reference: 'westSplitter', stateId: me.stateName && `${me.stateName}-west-splitter`},
            center,
            {module: Splitter, reference: 'centerSplitter', hidden: me.eastHidden, stateId: me.stateName && `${me.stateName}-center-splitter`},
            // classic gave the detail its own region width; here the center shrinks for it (ModulePanel.scss)
            {...panel(me.createEast(), 'go-east', 0, 'min(40rem, 45%)'), hidden: me.eastHidden}
        ];


        super.createItems()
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
