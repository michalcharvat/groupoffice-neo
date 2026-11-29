import Base from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';

/**
 * @summary Opens the chooser of a file input from the App worker.
 *
 * A pointer click opens it through a `<label>`; a key press (GO.menu.List upload item, Enter) has no label
 * to click, so the worker asks this addon to click the input. The key press still counts as the user's
 * gesture (transient activation), the round trip takes milliseconds. Loaded per window:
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
            app: ['open']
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
}

export default Neo.setupClass(FileChooser);
