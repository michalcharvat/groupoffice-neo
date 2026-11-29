/**
 * @summary The files of a desktop drop, folders included (ExtJS files DnDFileUpload.js): each
 * dropped folder is read recursively through FileSystemDirectoryEntry, and every file gets the
 * path of the folder it is in, relative to the drop, as an array of names (ExtJS blob
 * `subfolder`, [] for a file dropped by itself). Empty folders are left out.
 *
 * Call it in the drop event: the DataTransfer items are gone once the handler returns.
 *
 * @param {DataTransfer} dataTransfer
 * @returns {Promise<{files: File[], subfolders: String[][]}>} subfolders[i] belongs to files[i]
 */
export function droppedFiles(dataTransfer) {
    const items = [...dataTransfer?.items || []].filter(item => item.kind === 'file');

    // no items: the plain files, without folders
    if (!items.length) {
        const files = [...dataTransfer?.files || []];
        return Promise.resolve({files, subfolders: files.map(() => [])})
    }

    // an item without an entry (no entry API) is taken as a plain file
    return readEntries(items.map(item => item.webkitGetAsEntry?.() || item.getAsEntry?.() || item.getAsFile()))
}

/**
 * @summary Reads file and directory entries into files and their subfolder paths. A File
 * among them is added as it is; entries that can't be read are left out.
 * @param {Array<FileSystemEntry|File|null>} entries
 * @returns {Promise<{files: File[], subfolders: String[][]}>}
 */
export async function readEntries(entries) {
    const result = {files: [], subfolders: []};

    for (const entry of entries) {
        if (entry && !entry.isFile && !entry.isDirectory) {
            result.files.push(entry);
            result.subfolders.push([])
        } else if (entry) {
            await addEntry(entry, result)
        }
    }

    return result
}

/**
 * @summary Adds a file entry, or the files under a directory entry.
 * @param {FileSystemEntry} entry
 * @param {{files: File[], subfolders: String[][]}} result
 */
async function addEntry(entry, result) {
    if (entry.isDirectory) {
        const reader = entry.createReader();

        // readEntries() returns at most 100 entries per call (Chrome), [] when done
        for (;;) {
            // a folder that can't be read (any more) ends here; the files read so far still go
            const children = await new Promise(resolve => reader.readEntries(resolve, error => {
                console.warn('Reading the dropped folder ' + entry.fullPath + ' failed', error);
                resolve([])
            }));

            if (!children.length) {
                return
            }

            for (const child of children) {
                await addEntry(child, result)
            }
        }
    }

    const file = await new Promise(resolve => entry.file(resolve, () => resolve(null)));

    if (file) {
        // fullPath "/folder/sub/name.txt": the folders between the drop and the file
        result.files.push(file);
        result.subfolders.push(entry.fullPath.split('/').filter(Boolean).slice(0, -1))
    }
}
