import Button         from '../button/Button.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import {t}            from '../Translate.mjs';
import Window, {headerTools} from '../Window.mjs';
import {linkType, resolveRoute} from './linkTypes.mjs';

/**
 * @summary The detail view class a module registers for an entity (ModuleRegistry `detailViews`).
 * @param {String} entity e.g. "Note"
 * @returns {Function|null} () => import(...) of the GO.detail.Panel subclass, null when no module the user has registers one
 */
export function detailViewLoader(entity) {
    const lower = String(entity || '').toLowerCase();
    let found = null;

    ModuleRegistry.getConfigs('detailViews').some(views => {
        const key = Object.keys(views).find(k => k.toLowerCase() === lower);
        return found = key ? views[key] : null
    });

    return found
}

/**
 * @summary Wires a module's detail view shown outside its module (LinkDetailWindow, GO.links.LinkBrowser preview):
 * a "home" button first in its toolbar, Edit and a task's "Continue" call `open` (the module's main view owns its
 * dialogs and its data), Delete asks and deletes.
 * @param {GO.detail.Panel} detail
 * @param {String|Number|null} entityId shown item, for the home button (a comment has no module tab to open)
 * @param {Object} callbacks
 * @param {Function} callbacks.open opens the shown item in its module
 * @param {Function} callbacks.deleted after the item was deleted
 */
export function wireLinkDetail(detail, entityId, {open, deleted}) {
    detail.getReference('toolbar').insert(0, {
        module   : Button,
        reference: 'openButton',
        icon     : 'home',
        tooltip  : t('Open'),
        hidden   : !resolveRoute(detail.entityName, entityId),
        handler  : open
    });

    detail.on({
        edit    : open,
        // GO.community.tasks.TaskDetail: "Continue task" needs the tasks main view
        continue: open,
        delete  : () => detail.deleteRecord().catch(() => {}),
        deleted
    })
}

/**
 * @summary An entity's detail outside its module (ExtJS go.links.LinkDetailWindow): the GO.detail.Panel
 * subclass its module registers under ModuleRegistry `detailViews`, loaded by id.
 *
 * The button left in the detail's toolbar opens the item in its module. Edit and a task's "Continue" do the same
 * (the module's main view owns its dialogs and its data); Delete asks, deletes and closes the window. No pop-out
 * tool: the module would open in the popup, which then closes.
 *
 *     const win = await LinkDetailWindow.open({appName, windowId, entity: 'Note', entityId: 5});  // null: no detail view
 *
 * @class GO.links.LinkDetailWindow
 * @extends GO.Window
 */
class LinkDetailWindow extends Window {
    static config = {
        /**
         * @member {String} className='GO.links.LinkDetailWindow'
         * @protected
         */
        className: 'GO.links.LinkDetailWindow',
        cls      : ['go-link-detail-window'],
        resizable: true,
        headerConfig: headerTools('maximize', 'close'),
        wrapperStyle: {height: 'min(700px, 90vh)', width: 'min(1000px, 96vw)'},
        containerConfig: {layout: 'fit'},
        /**
         * The detail class (a GO.detail.Panel subclass)
         * @member {Function|null} detailClass=null
         */
        detailClass: null,
        /**
         * Id of the shown item
         * @member {String|Number|null} entityId=null
         */
        entityId: null
    }

    /**
     * @summary Opens the detail of an item in a window.
     * @param {Object} config {appName, windowId, entity, entityId}
     * @returns {Promise<GO.links.LinkDetailWindow|null>} null when no module the user has registers a detail view for the entity
     */
    static async open({entity, ...config}) {
        const load = detailViewLoader(entity);

        if (!load) {
            return null
        }

        const {default: detailClass} = await load();

        // GOUI: the size the user resized to, per entity
        return Neo.create(LinkDetailWindow, {stateId: 'go-link-detail-' + entity, ...config, detailClass})
    }

    /**
     * @summary Puts the module's detail into the window.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{module: me.detailClass, reference: 'detail'}]
    }

    /**
     * @summary Adds the "open in module" button, wires Edit and Delete and loads the item.
     */
    onConstructed() {
        super.onConstructed();

        let me     = this,
            detail = me.getReference('detail');

        me.title = linkType(detail.entityName).title;

        wireLinkDetail(detail, me.entityId, {open: () => me.openInModule(), deleted: () => me.close()});

        me.entityId !== null && detail.load(me.entityId)
    }

    /**
     * @summary Opens the item in its module and closes the window; nothing happens when no module shows it.
     */
    openInModule() {
        let me    = this,
            route = resolveRoute(me.getReference('detail').entityName, me.entityId);

        if (route) {
            Neo.Main.setRoute({value: route, windowId: me.windowId});
            me.close()
        }
    }
}

export default Neo.setupClass(LinkDetailWindow);
