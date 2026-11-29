/**
 * Writes text to and reads text from the clipboard from the App worker, see src/main/addon/ClipboardWriter.mjs. Call it from a click
 * handler: browsers only allow it shortly after a user gesture.
 *
 *     await writeText(me.windowId, url) || notify(me, t('Sorry, the text could not be copied to the clipboard'))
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
 * @summary Reads the clipboard text of the window; call it from a click handler.
 * @param {String} windowId
 * @returns {Promise<Object>} {text}, or {error: 'unsupported'} / {error: 'denied'}
 */
export async function readText(windowId) {
    await Neo.Main.importAddon({name: ADDON, windowId});
    return Neo.ns('GO.main.addon.ClipboardWriter').readText({windowId})
}

/**
 * @summary Click-to-copy inside a component: a click on an element with class `go-copy-value` copies its
 * `data-go-copy` value and says so (copyValueHtml() writes such an element).
 * @param {Neo.component.Base} component the detail card or grid body that renders the elements
 */
export function copyOnClick(component) {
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
        // shortcut: written after a worker round trip, which older Safari refuses (see GO.detail.Panel#onCopyLink())
        notify(component, await writeText(component.windowId, value)
            ? t('Value copied to clipboard')
            : t('Sorry, the text could not be copied to the clipboard'))
    } catch (e) {
        notifyError(component, e)
    }
}
