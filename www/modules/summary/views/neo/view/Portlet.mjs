import Container  from '../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import Button     from '../../../../../views/neo/src/button/Button.mjs';
import {escapeHtml} from '../../../../../views/neo/src/Format.mjs';
import {notifyError} from '../../../../../views/neo/src/Notify.mjs';
import {t} from '../../../../../views/neo/src/Translate.mjs';

/**
 * @summary One portlet on the start page (GO.summary.Portlet): header, menu and the view of its registry entry.
 *
 * A header with the portlet's icon and title, refresh / settings buttons and a menu to move or
 * remove it. The body is the view of the registry entry:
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
 * - refresh(): reload (header button "Refresh")
 * - openSettings(): settings the view saves itself (header button "Settings", when the entry has no editSettings)
 * - headerButtons(): more header button configs
 */
class Portlet extends Container {
    static config = {
        className: 'GO.summary.Portlet',
        baseCls  : ['go-portlet', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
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
     * @summary Builds the header with the move / remove menu and the empty body.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this,
            {portlet} = me;

        me.items = [{
            ntype : 'container',
            cls   : ['go-portlet-header'],
            reference: 'header',
            flex  : 'none',
            layout: {ntype: 'hbox', align: 'center'},
            items : [{
                ntype    : 'component',
                reference: 'title',
                flex     : 1,
                cls      : ['go-portlet-title']
            }, {
                module : Button,
                icon   : 'more_vert',
                tooltip: t('More options'),
                menu   : [{
                    text   : t('Move up'),
                    icon   : 'arrow_upward',
                    handler: () => me.startPage.movePortlet(me, 'up')
                }, {
                    text   : t('Move down'),
                    icon   : 'arrow_downward',
                    handler: () => me.startPage.movePortlet(me, 'down')
                }, {
                    text   : t('Move to the other column'),
                    icon   : 'swap_horiz',
                    handler: () => me.startPage.movePortlet(me, 'column')
                }, {
                    text   : t('Remove'),
                    icon   : 'close',
                    handler: () => me.startPage.removePortlet(me)
                }]
            }]
        }, {
            ntype    : 'container',
            reference: 'body',
            cls      : ['go-portlet-body'],
            layout   : 'fit',
            items    : []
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

        me.getReference('title').html = `<i class="go-icon">${escapeHtml(portlet.icon || 'widgets')}</i><span>${escapeHtml(title)}</span>`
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
                ...openSettings ? [{module: Button, icon: 'settings', tooltip: t('Settings'), handler: openSettings}] : [],
                ...me.view.refresh ? [{module: Button, icon: 'refresh', tooltip: t('Refresh'), handler: () => me.view.refresh()}] : []
            ];

            // before the "more" menu
            buttons.length && me.getReference('header').insert(1, buttons)
        } catch (e) {
            notifyError(me, e)
        }
    }
}

export default Neo.setupClass(Portlet);
