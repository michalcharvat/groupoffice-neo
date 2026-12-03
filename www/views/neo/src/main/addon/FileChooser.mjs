import Base from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';

/**
 * @summary Opens the chooser of a file input from the App worker, and empties the input.
 *
 * A pointer click opens it through a `<label>`; a key press (GO.menu.List upload item, Enter) has no label
 * to click, so the worker asks this addon to click the input. The key press still counts as the user's
 * gesture (transient activation), the round trip takes milliseconds. An input keeps its chosen files, so
 * choosing the same file again fires no `change`: this addon empties every GO.component.UploadButton input
 * (`go-upload-input`) right after its `change` reached the App worker, in the same task, with no round trip.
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

    /**
     * @summary Listens for `change` on the document, after Neo.main.DomEvents on the body sent the chosen files.
     * An input that already holds files was chosen in before this addon loaded: its `change` was sent, so empty it.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);
        const listener = this.onChange.bind(this);
        document.addEventListener('change', listener);
        this.removeListener = document.removeEventListener.bind(document, 'change', listener);
        document.querySelectorAll('input.go-upload-input').forEach(target => this.onChange({target}))
    }

    /**
     * @summary Removes the document listener, so a recreated addon does not add a second one.
     * @param {...*} args
     */
    destroy(...args) {
        this.removeListener?.();
        super.destroy(...args)
    }

    /**
     * @summary Empties an upload input once its files were sent (postMessage copies them at once),
     * so the same file can be chosen again.
     * @param {Event} event
     */
    onChange({target}) {
        target.classList?.contains('go-upload-input') && target.files?.length && (target.value = '')
    }
}

export default Neo.setupClass(FileChooser);
