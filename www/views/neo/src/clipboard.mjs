/**
 * Writes text to and reads text from the clipboard from the App worker, see src/main/addon/ClipboardWriter.mjs. Call it from a click
 * handler: browsers only allow it shortly after a user gesture.
 *
 *     await writeText(me.windowId, url) || notify(me, t('Sorry, the text could not be copied to the clipboard'))
 *
 * After the worker round trip older Safari no longer counts the click as a gesture. What setCopyValue() and
 * copyOnClick() register is copied on the main thread in the click itself; the handler's writeText() of the same
 * text then only reports that copy. `data-go-copy` alone does nothing there: HTML a user wrote may carry it.
 */
import {escapeHtml} from './Format.mjs';
import {notify, notifyError} from './Notify.mjs';
import {t} from './Translate.mjs';

const ADDON = 'WS/ClipboardWriter';

/**
 * @summary Writes the text to the clipboard of the window.
 * @param {String} windowId
 * @param {String} text
 * @returns {Promise<Boolean>} false when the browser refused
 */
export async function writeText(windowId, text) {
    // idempotent; not getAddon(): it caches per windowId, a reloaded tab keeps its id but not its addons
    await Neo.Main.importAddon({name: ADDON, windowId});
    return Neo.ns('GO.main.addon.ClipboardWriter').writeText({text, windowId})
}

/**
 * @summary Writes an img element of the window to the clipboard as PNG; call it from a click handler.
 * @param {String} windowId
 * @param {String} id DOM id of the img
 * @returns {Promise<Boolean>} false when the browser refused
 */
export async function writeImage(windowId, id) {
    await Neo.Main.importAddon({name: ADDON, windowId});
    return Neo.ns('GO.main.addon.ClipboardWriter').writeImage({id, windowId})
}

/**
 * @summary Reads the clipboard text of the window; call it from a click handler.
 * @param {String} windowId
 * @returns {Promise<Object>} {text}, or {error: 'unsupported'} / {error: 'denied'}
 */
export async function readText(windowId) {
    await Neo.Main.importAddon({name: ADDON, windowId});
    return Neo.ns('GO.main.addon.ClipboardWriter').readText({windowId})
}

/**
 * @summary Makes a component (a button) copy `text` in its click on the main thread (registered by its id);
 * its handler still calls writeText(windowId, text) for the answer. Call again when the text changes; null removes it.
 *
 *     setCopyValue(button, command);  handler: async () => await writeText(me.windowId, command) || notify(...)
 * @param {Neo.component.Base} component
 * @param {String|null} text
 * @returns {Promise<void>} once the main thread listens for the click
 */
export async function setCopyValue(component, text) {
    await setCopyValueById(component.windowId, component.id, text)
}

/**
 * @summary setCopyValue() of a DOM element that is no component, by its id (a GO.menu.List item, see its `copyValue`).
 * @param {String} windowId
 * @param {String} id DOM id
 * @param {String|null} text null removes it
 * @returns {Promise<void>} once the main thread listens for the click
 */
export async function setCopyValueById(windowId, id, text) {
    await Neo.Main.importAddon({name: ADDON, windowId});
    await Neo.ns('GO.main.addon.ClipboardWriter').register({id, text: text ?? null, windowId})
}

/**
 * @summary Reports a copy that setCopyValue() made in the click: "Value copied to clipboard", or that the browser refused.
 * @param {Object} owner {appName, windowId}: a component, or the ids of one that may be destroyed meanwhile (a closed menu)
 * @param {String} text
 * @returns {Promise<Boolean>} false when the browser refused
 */
export async function copyAndNotify(owner, text) {
    const copied = await writeText(owner.windowId, text);

    notify(owner, copied ? t('Value copied to clipboard') : t('Sorry, the text could not be copied to the clipboard'));
    return copied
}

/**
 * @summary Click-to-copy inside a component: a click on an element with class `go-copy-value` copies its
 * `data-go-copy` value and says so (copyValueHtml() writes such an element).
 * @param {Neo.component.Base} component the detail card or grid body that renders the elements
 */
export function copyOnClick(component) {
    // the main thread copies in the click itself (see above)
    component.windowId && Neo.Main.importAddon({name: ADDON, windowId: component.windowId})
        .then(() => Neo.ns('GO.main.addon.ClipboardWriter').register({id: component.id, scope: true, windowId: component.windowId}))
        .catch(() => {});

    component.addDomListeners({
        click   : data => copyClickedValue(component, data),
        delegate: '.go-copy-value'
    })
}

/**
 * @summary An element that shows `label` and copies `value` when clicked (with copyOnClick() on its
 * component); the value shows as its title on hover.
 * @param {String} value
 * @param {String} label text, e.g. t('Point to view value')
 * @returns {String} HTML
 */
export function copyValueHtml(value, label) {
    const v = escapeHtml(value);

    return `<span class="go-copy-value" title="${v}" data-go-copy="${v}">${escapeHtml(label)}</span>`
}

/**
 * @summary Writes the value of the clicked copy element to the clipboard.
 * @param {Neo.component.Base} component
 * @param {Object} data neo click event
 * @returns {Promise<void>}
 */
async function copyClickedValue(component, data) {
    const value = data.path?.find(el => el.data?.goCopy !== undefined)?.data.goCopy;

    if (value === undefined) {
        return
    }

    try {
        // the main thread copied it in the click (data-go-copy); this reports that copy
        notify(component, await writeText(component.windowId, value)
            ? t('Value copied to clipboard')
            : t('Sorry, the text could not be copied to the clipboard'))
    } catch (e) {
        notifyError(component, e)
    }
}
