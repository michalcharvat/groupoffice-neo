import client         from '../jmap/Client.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';

/** Image types the "Add from GroupOffice" image picker keeps (ExtJS HtmlEditorImageInsert filesFilter) */
export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'];

/**
 * @returns {Boolean} the files module registered its picker (ModuleRegistry `selectFiles`)
 */
export function canSelectFiles() {
    return !!ModuleRegistry.getConfigs('selectFiles')[0]
}

/**
 * Picks files of the files module and makes blobs of them (ExtJS GO.selectFileBrowser with createBlobs:
 * files/file/createBlob), for "Add from GroupOffice" of GO.form.AttachmentsField and GO.form.HtmlEditor.
 * @param {Object} config appName, windowId, title; `extensions` keeps only files with these extensions
 * @returns {Promise<Object[]|null>} [{blobId, name}], null when cancelled or nothing (fitting) was picked
 */
export async function selectFileBlobs({extensions, ...config}) {
    const pick = ModuleRegistry.getConfigs('selectFiles')[0];
    let files  = pick ? await pick(config) : null;

    // shortcut: the picker has no type filter, other files are dropped after picking; filter in the tree if users mind
    extensions && (files = files?.filter(f => extensions.includes(String(f.extension || f.name.split('.').pop()).toLowerCase())));

    if (!files?.length) {
        return null
    }

    const {blobs} = await client.legacy('files/file/createBlob', {ids: files.map(f => f.id).join(',')});

    return blobs?.length ? blobs : null
}
