import Base from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';

/**
 * @summary Opens the chooser of a file input from the App worker, and empties the input.
 *
 * A pointer click opens it through a `<label>`; a key press (GO.menu.List upload item, Enter) has no label
 * to click, so the worker asks this addon to click the input. The key press still counts as the user's
 * gesture (transient activation), the round trip takes milliseconds. An input keeps its chosen files, so
 * choosing the same file again fires no `change`: GO.component.UploadButton resets it after each choice.
 * Loaded per window:
 *     await Neo.Main.importAddon({name: 'WS/FileChooser', windowId})
 * @class GO.main.addon.FileChooser
 * @extends Neo.main.addon.Base
 */
class FileChooser extends Base {
    static config = {
        className: 'GO.main.addon.FileChooser',
        // no library files to load
        preloadFilesDelay: false,
        remote: {
            app: ['open', 'reset']
        }
    }

    /**
     * @summary Clicks the file input with this id.
     * @param {Object} data
     * @param {String} data.id
     */
    open({id}) {
        document.getElementById(id)?.click()
    }

    /**
     * @summary Empties the file input with this id, so the same file can be chosen again.
     * Only while it holds the chosen files: a gone input, or another one under the same id, is left alone.
     * @param {Object} data
     * @param {String} data.id
     * @param {Object[]} data.files name, size, lastModified and webkitRelativePath of each chosen file
     */
    reset({id, files}) {
        const input = document.getElementById(id),
              held  = [...input?.files || []],
              same  = held.length === files.length && held.every((file, i) =>
                  ['name', 'size', 'lastModified', 'webkitRelativePath'].every(key => file[key] === files[i][key]));

        held.length && same && (input.value = '')
    }
}

export default Neo.setupClass(FileChooser);
