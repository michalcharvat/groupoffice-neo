import client         from '../../../../views/neo/src/jmap/Client.mjs';
import MenuList       from '../../../../views/neo/src/menu/List.mjs';
import ModuleRegistry from '../../../../views/neo/src/ModuleRegistry.mjs';
import ImageWindow    from '../../../../views/neo/src/view/ImageWindow.mjs';
import {t}            from '../../../../views/neo/src/Translate.mjs';

/**
 * "Open" of a file (ExtJS: the server's handler JavaScript, GO\Files\Filehandler\*). neo
 * does not run that JavaScript: it maps the handler class to an action.
 *
 * Modules add handlers for their classes in the ModuleRegistry:
 *
 *     ModuleRegistry.register({..., fileHandlers: {
 *         'go\\modules\\community\\addressbook\\filehandler\\VCard': ({file, component}) => {...},
 *         // with its own "Open with" icon (classic: the handler's getIconCls()), a Material Symbols name
 *         'go\\modules\\sf\\mediaplayer\\filehandler\\MediaPlayer': {icon: 'play_arrow', handler: options => {...}}
 *     }})
 *
 * Without one, a handler whose JavaScript opens a URL (WOPI: Collabora, Office Online)
 * opens that URL; everything else opens the file inline in a new window.
 */

/** "Open with" icon of a handler that gives none */
export const DEFAULT_ICON = 'open_in_new';

/** handler class (end of the name) → action (classic icons: btn-download, fs-browser, fs-imageviewer) */
const BUILT_IN = {
    'Filehandler\\Download'   : {icon: 'download', handler: ({file, component}) => openUrl(component, downloadUrl(file, false))},
    'Filehandler\\Inline'     : {icon: DEFAULT_ICON, handler: ({file, component}) => openUrl(component, downloadUrl(file, true))},
    'Filehandler\\ImageViewer': {icon: 'image', handler: ({file, component}) => ImageWindow.show({
        appName : component.appName,
        windowId: component.windowId,
        src     : downloadUrl(file, true),
        alt     : file.name || ''
    })}
};

/**
 * The neo action of a handler class: a module's (a function or {icon, handler}) or a built-in one
 * @param {Object} handler {cls}
 * @returns {Object|null} {icon, handler}
 */
function findAction(handler) {
    const cls     = String(handler?.cls || ''),
          modules = Object.assign({}, ...ModuleRegistry.getConfigs('fileHandlers')),
          own     = modules[cls] || Object.entries(BUILT_IN).find(([suffix]) => cls.endsWith(suffix))?.[1];

    return typeof own === 'function' ? {handler: own} : (typeof own?.handler === 'function' ? own : null)
}

/**
 * The "Open with" icon of a handler: the one its module registered, else DEFAULT_ICON
 * @param {Object} handler {cls}
 * @returns {String} Material Symbols name
 */
export function handlerIcon(handler) {
    return findAction(handler)?.icon || DEFAULT_ICON
}

/**
 * @param {Object} file {id, name}
 * @param {Boolean} inline
 * @returns {String}
 */
export function downloadUrl(file, inline) {
    return client.legacyUrl('files/file/download', {id: file.id, inline: inline ? 1 : 0})
}

/**
 * @param {Neo.component.Base} component
 * @param {String} url
 */
export function openUrl(component, url) {
    Neo.Main.windowOpen({url, windowName: '_blank', windowId: component.windowId})
}

/**
 * The handlers of a file (files/file/handlers)
 * @param {Object} file {id}
 * @param {Boolean} [all=false] all handlers, else the user's default one
 * @returns {Promise<Object[]>} [{name, cls, handler, iconCls}]
 */
export async function getHandlers(file, all=false) {
    const {results = []} = await client.legacy('files/file/handlers', {id: file.id, all: all ? 1 : 0});
    return results
}

/**
 * Runs a handler for a file
 * @param {Object} handler {cls, handler}
 * @param {Object} file {id, name}
 * @param {Neo.component.Base} component the view that opens it (window, dialogs)
 */
export function runHandler(handler, file, component) {
    const own = findAction(handler);

    if (own) {
        own.handler({file, component, handler});
        return
    }

    // e.g. WOPI: window.open('/wopi/edit/<service>/<file>')
    const url = /window\.open\(\s*(['"])([^'"]+)\1/.exec(String(handler?.handler || ''))?.[2];

    openUrl(component, url && ((url.startsWith('/') && !url.startsWith('//')) || /^https?:\/\//.test(url)) ? url : downloadUrl(file, true))
}

/**
 * files/file/submit that keeps the user's "Open with" choice for the file type:
 * FileController::beforeSubmit() deletes it when handlerCls is not sent
 * @param {Object} params id and the changed values
 * @returns {Promise<Object>}
 */
export async function submitFile(params) {
    if (!('handlerCls' in params)) {
        const {data} = await client.legacy('files/file/load', {id: params.id});
        params = {...params, handlerCls: data?.handlerCls || ''}
    }

    return client.legacy('files/file/submit', params)
}

/**
 * @summary ExtJS "Open with": a menu of all handlers of the file at the target
 * @param {Object} file {id, name}
 * @param {Neo.component.Base} component the view that opens it (window, dialogs)
 * @param {String} target DOM id the menu aligns to
 * @returns {Promise<void>} rejects when the handlers do not load
 */
export async function openWith(file, component, target) {
    let handlers;

    // ExtJS OpenFileWindow: "Loading..." while the handlers load
    component.isLoading = t('Loading...');

    try {
        handlers = await getHandlers(file, true)
    } finally {
        component.isDestroyed || (component.isLoading = false)
    }

    component.isDestroyed || MenuList.showAt({
        appName : component.appName,
        windowId: component.windowId,
        target,
        items   : handlers.map(handler => ({
            text   : handler.name,
            icon   : handlerIcon(handler),
            handler: () => runHandler(handler, file, component)
        }))
    })
}

/**
 * Opens a file with the user's default handler (ExtJS double click)
 * @param {Object} file {id, name}
 * @param {Neo.component.Base} component
 * @returns {Promise<void>}
 */
export async function openFile(file, component) {
    let handler = null;

    try {
        [handler] = await getHandlers(file)
    } catch (e) {
        // no handler list: open it inline
    }

    runHandler(handler, file, component)
}
