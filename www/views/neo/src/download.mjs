/**
 * Downloads a file in a window without leaving the page, see src/main/addon/Download.mjs.
 * Use it instead of Neo.Main.redirectTo() for attachment URLs (download.php, vCards).
 *
 *     await download(this.windowId, client.baseUrl + 'api/download.php?blob=' + encodeURIComponent(blobId))
 *
 * Content built in the App worker (a JSON export) goes through downloadContent():
 *
 *     await downloadContent(this.windowId, JSON.stringify(data, null, 2), name + '.json', 'application/json')
 * @module download
 */
const ADDON = 'WS/Download';

/**
 * @summary Loads the download addon of a window (idempotent) and returns it.
 * @param {String} windowId
 * @returns {Promise<Object>} the addon's remote methods
 */
async function addon(windowId) {
    // idempotent; not getAddon(): it caches per windowId, a reloaded tab keeps its id but not its addons
    await Neo.Main.importAddon({name: ADDON, windowId});
    return Neo.ns('GO.main.addon.Download')
}

/**
 * @summary Downloads the file a same origin URL answers with.
 * @param {String} windowId
 * @param {String} url
 * @returns {Promise<void>}
 */
export async function download(windowId, url) {
    await (await addon(windowId)).download({url, windowId})
}

/** Windows device names, which no file may be called (with any extension) */
const DEVICE_NAME = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i;

/**
 * @summary A file name the browser can save: characters that are invalid in file names on Windows or macOS (path
 * separators, `:*?"<>|`, control characters) become `_`, surrounding spaces and dots go, a Windows device name
 * (`CON.json`) gets a leading `_`; nothing left → the fallback, cleaned the same way.
 * @param {String|null|undefined} name
 * @param {String} [fallback='download']
 * @returns {String}
 */
export function safeFileName(name, fallback = 'download') {
    const clean = String(name ?? '')
        // eslint-disable-next-line no-control-regex
        .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '_')
        .replace(/^[\s.]+|[\s.]+$/g, '');

    if (!clean) {
        return fallback === 'download' ? fallback : safeFileName(fallback)
    }

    return DEVICE_NAME.test(clean) ? '_' + clean : clean
}

/**
 * @summary Downloads text built in the App worker as a named file (no server round trip).
 * @param {String} windowId
 * @param {String} content the file's text
 * @param {String} fileName passed through safeFileName()
 * @param {String} [type='application/octet-stream'] MIME type
 * @returns {Promise<void>}
 */
export async function downloadContent(windowId, content, fileName, type = 'application/octet-stream') {
    await (await addon(windowId)).downloadContent({content: String(content), fileName: safeFileName(fileName), type, windowId})
}
