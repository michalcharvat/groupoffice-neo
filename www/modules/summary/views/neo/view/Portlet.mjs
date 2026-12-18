import Panel      from '../../../../../views/neo/node_modules/neo.mjs/src/container/Panel.mjs';
import Button     from '../../../../../views/neo/src/button/Button.mjs';
import {escapeHtml} from '../../../../../views/neo/src/Format.mjs';
import {notifyError} from '../../../../../views/neo/src/Notify.mjs';
import {t} from '../../../../../views/neo/src/Translate.mjs';

/**
 * @summary One portlet on the start page (`www/modules/summary/Portlet.js`, an Ext.Panel in classic): neo's container/Panel with a
 * top header and the view of its registry entry as the body.
 *
 * The header (the Panel's top toolbar) holds the portlet's title (no icon, as the classic portlet; the icon is for the add menu), collapse / settings / close buttons
 * like the classic tools; the header is the drag handle of the start page's columns. The body is the view of the registry entry:
 * {id, title, icon, view: () => import(...), available?, multiple?, settings?, editSettings?, instanceTitle?}
 * - multiple: the type can be on the page several times, each instance with its own id and settings
 * - settings: the defaults of an instance's settings
 * - editSettings({settings, instanceId, appName, windowId}): the settings dialog, resolves the new
 *   settings or null when cancelled; the start page saves them (header button "Settings")
 * - instanceTitle(settings): the title of an instance, a String or a Promise (e.g. "Due jobs: <vessel>"),
 *   plain text
 *
 * A portlet view is a neo component; it gets `portletId` (registry id), `instanceId` and `settings`
 * (defaults merged with the instance's own; a view that declares `settings_` reacts to a change)
 * and may implement:
 * - refresh(): reload (the start page reloads announcements after a change; no header button, as classic)
 * - openSettings(): settings the view saves itself (header button "Settings", when the entry has no editSettings)
 * - headerButtons(): more header button configs
 *
 * A body that was a grid in GO 26 is a GO.grid.GridPanel with `autoHeight` and `emptyRow` (sized to its rows, the
 * body's max-height lets it scroll).
 * @class GO.legacy.summary.Portlet
 * @extends Neo.container.Panel
 */
class Portlet extends Panel {
    static config = {
        className: 'GO.legacy.summary.Portlet',
        baseCls  : ['go-portlet', 'neo-panel', 'neo-container'],
        /**
         * The body (neo Panel's body container): the view goes in here
         * @member {Object} containerConfig
         */
        containerConfig: {reference: 'body', cls: ['go-portlet-body'], layout: 'fit', flex: 'none'},
        /**
         * The registry entry
         * @member {Object|null} portlet=null
         */
        portlet: null,
        /**
         * Id of this instance in the saved layout: the registry id unless the type is `multiple`
         * @member {String|null} instanceId=null
         */
        instanceId: null,
        /**
         * The instance's own settings as saved, without the defaults
         * @member {Object|null} settings=null
         */
        settings: null,
        /**
         * The start page: moves and removes this portlet
         * @member {Object|null} startPage=null
         */
        startPage: null
    }

    /**
     * The portlet's view, once loaded
     * @member {Neo.component.Base|null} view=null
     */
    view = null

    /**
     * Counts updateTitle() calls, so an older title lookup never overwrites a newer one
     * @member {Number} titleRequest=0
     */
    titleRequest = 0

    /**
     * @summary The Panel's top header: title, collapse and close (classic tools); the body stays empty until loadView().
     * @param {Object} config
     */
    construct(config) {
        let me = this;

        super.construct({
            ...config,
            headers: [{
                dock     : 'top',
                reference: 'header',
                // neo-draggable: the drag handle of the start page's Dashboard columns
                cls      : ['go-portlet-header', 'neo-draggable', 'neo-panel-header-toolbar', 'neo-toolbar'],
                items    : me.headerItems()
            }],
            items: []
        })
    }

    /**
     * @summary Title, collapse and close of the header; loadView() inserts the view's buttons before close.
     * @returns {Object[]}
     */
    headerItems() {
        let me = this;

        return [{
            ntype    : 'component',
            reference: 'title',
            flex     : 1,
            cls      : ['go-portlet-title']
        }, {
            // classic Portlet collapsible: true (not stateful)
            module   : Button,
            reference: 'collapseButton',
            icon     : 'expand_less',
            tooltip  : t('Collapse'),
            handler  : () => me.toggleCollapsed()
        }, {
            // classic tool 'close'
            module : Button,
            icon   : 'close',
            tooltip: t('Close'),
            handler: () => me.startPage.removePortlet(me)
        }]
    }

    /**
     * @summary Shows the title and loads the view.
     */
    onConstructed() {
        super.onConstructed();
        this.updateTitle();
        this.loadView()
    }

    /**
     * @summary Shows or hides the body (classic collapsible portlet).
     */
    toggleCollapsed() {
        let me        = this,
            collapsed = !me.cls.includes('go-portlet-collapsed');

        me.toggleCls('go-portlet-collapsed', collapsed);
        me.getReference('collapseButton').set({
            icon   : collapsed ? 'expand_more' : 'expand_less',
            tooltip: collapsed ? t('Expand') : t('Collapse')
        })
    }

    /**
     * @summary The instance's settings: the entry's defaults with its own on top.
     * @returns {Object}
     */
    get mergedSettings() {
        // a deep copy: a dialog that changes nested defaults in place must not reach other instances
        return structuredClone({...this.portlet.settings, ...this.settings})
    }

    /**
     * @summary Shows the entry's title, or the instance's one from `instanceTitle(settings)`.
     */
    async updateTitle() {
        let me        = this,
            {portlet} = me,
            request   = ++me.titleRequest,
            title     = portlet.title;

        try {
            title = (await portlet.instanceTitle?.(me.mergedSettings)) || title
        } catch (e) {
            // e.g. the vessel is no longer readable: keep the plain title
        }

        // a newer save started meanwhile
        if (me.isDestroyed || request !== me.titleRequest) {
            return
        }

        me.getReference('title').html = `<span>${escapeHtml(title)}</span>`
    }

    /**
     * @summary Opens the entry's settings dialog; saves, retitles and passes the new settings to the view.
     */
    async editSettings() {
        let me = this;

        try {
            const settings = await me.portlet.editSettings({
                settings  : me.mergedSettings,
                instanceId: me.instanceId,
                appName   : me.appName,
                windowId  : me.windowId
            });

            if (!settings || me.isDestroyed) {
                return
            }

            me.settings = settings;
            me.startPage?.saveState();
            me.updateTitle();
            me.view && (me.view.settings = me.mergedSettings)
        } catch (e) {
            notifyError(me, e)
        }
    }

    /**
     * @summary Loads the entry's view into the body and adds its header buttons.
     */
    async loadView() {
        let me = this;

        try {
            const {default: View} = await me.portlet.view();

            if (me.isDestroyed) {
                return
            }

            me.view = me.getReference('body').add({
                module    : View,
                portletId : me.portlet.id,
                instanceId: me.instanceId,
                settings  : me.mergedSettings
            });

            const openSettings = me.portlet.editSettings ? () => me.editSettings() : me.view.openSettings && (() => me.view.openSettings());

            const buttons = [
                ...me.view.headerButtons?.() || [],
                ...openSettings ? [{module: Button, icon: 'settings', tooltip: t('Settings'), handler: openSettings}] : []
            ];

            // classic tools: collapse, gear, close
            buttons.length && me.getReference('header').insert(2, buttons)
        } catch (e) {
            notifyError(me, e)
        }
    }
}

export default Neo.setupClass(Portlet);
