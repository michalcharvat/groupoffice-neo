import ModuleRegistry from './ModuleRegistry.mjs';
import {notifyError}  from './Notify.mjs';
import {fmt, t}       from './Translate.mjs';

/**
 * @summary Editors that open any JMAP blob (ModuleRegistry `blobEditors`, classic/GOUI the module's own
 * `openBlob()`, e.g. community/syncfusion Api.ts). A module registers
 *
 *     blobEditors: {extensions: ['docx', 'xlsx'], title: 'Syncfusion', icon: 'edit_document',
 *         open: async ({appName, windowId, blobId, fileName, readOnly}) => win}
 *
 * (or a list of them); `open()` resolves to a window that fires `save` {blobId, fileName} after each save and
 * `close`. What a save does is the caller's choice: `openBlobWith()` without `save` opens the blob read-only.
 *
 *     blobEditors(name).map(editor => ({text: openWithText(editor), icon: editor.icon,
 *         handler: () => openBlobWith(editor, {blobId, name}, component, {save: ({blobId, fileName}) => {}})}))
 */

/**
 * @param {String} name
 * @returns {String} lower case, '' without one
 */
function extensionOf(name) {
    name = String(name || '');
    return name.includes('.') ? name.split('.').pop().toLowerCase() : ''
}

/**
 * @summary The registered editors that open a file of this name (by its extension)
 * @param {String} fileName
 * @returns {Object[]} {extensions, title, icon, open}
 */
export function blobEditors(fileName) {
    const ext = extensionOf(fileName);

    return ext ? ModuleRegistry.getConfigs('blobEditors').flat().filter(e => e?.extensions?.includes(ext)) : []
}

/**
 * @param {Object} editor
 * @returns {String} "Open with Syncfusion"
 */
export function openWithText(editor) {
    return fmt(t('Open with {0}'), [editor.title])
}

/**
 * @summary Opens a blob in an editor
 * @param {Object} editor one of blobEditors()
 * @param {Object} blob {blobId, name}
 * @param {Neo.component.Base} component the view it opens from (its window gets the editor)
 * @param {Object} [options]
 * @param {Function} [options.save] ({blobId, fileName}) after each save; without it the blob opens read-only
 * @returns {Promise<Neo.component.Base|null>} the editor window, null when it failed (reported)
 */
export async function openBlobWith(editor, blob, component, {save} = {}) {
    try {
        const win = await editor.open({
            appName : component.appName,
            windowId: component.windowId,
            blobId  : blob.blobId,
            fileName: blob.name || '',
            readOnly: !save
        });

        // a GO.Window closes with the component it opened from (also one destroyed while opening)
        win?.registerOwner?.(component);
        save && win?.on('save', data => component.isDestroyed || save(data));

        return win || null
    } catch (e) {
        component.isDestroyed || notifyError(component, e);
        return null
    }
}

/**
 * @summary Chip buttons "Open with <editor>" for a file of GO.form.AttachmentsField / GO.form.BlobField
 * (clicks: `.go-blobeditor-open` with data-editor and data-index)
 * @param {String} fileName
 * @param {Number} index the file's index in the field
 * @returns {Object[]} vdom
 */
export function editorButtons(fileName, index) {
    return blobEditors(fileName).map((editor, i) => {
        const text = openWithText(editor);

        return {tag: 'button', type: 'button', cls: ['go-blobeditor-open'], title: text, 'aria-label': text,
            'data-index': String(index), 'data-editor': String(i), cn: [{tag: 'span', cls: ['go-icon'], text: editor.icon || 'edit_document'}]}
    })
}

/**
 * @summary The editor of a click on an editorButtons() button
 * @param {Object} data neo DOM event
 * @param {String} fileName of the file at the button's index
 * @returns {Object|null}
 */
export function clickedEditor(data, fileName) {
    const node = data.path?.find(n => n.data?.editor !== undefined);

    return node ? blobEditors(fileName)[Number(node.data.editor)] || null : null
}
