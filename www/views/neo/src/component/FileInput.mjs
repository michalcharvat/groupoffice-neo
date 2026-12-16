import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';

/**
 * @summary A hidden `<input type="file">` that fires `files` with the chosen files.
 *
 * GO.menu.List mounts one in the body per `upload` item and opens it with a `<label for>` or the
 * main-thread addon WS/FileChooser (which also empties it after each choice, cls `go-upload-input`).
 * GO.component.UploadButton has its own input inside the button.
 *
 *     {module: FileInput, accept: '.csv', multiple: false, listeners: {files: ({files}) => ...}}
 */
class FileInput extends Component {
    static config = {
        className: 'GO.component.FileInput',
        baseCls  : ['go-upload-input'],
        /**
         * @member {Boolean} multiple=true
         */
        multiple: true,
        /**
         * Choose a folder instead of files: all files in it and its subfolders
         * @member {Boolean} directory=false
         */
        directory: false,
        /**
         * File types the chooser offers, e.g. '.json' or '.csv,.xlsx'
         * @member {String|null} accept=null
         */
        accept: null,
        _vdom: {tag: 'input', type: 'file', tabIndex: -1, 'aria-hidden': 'true'}
    }

    /**
     * @summary Sets the multiple, accept and webkitdirectory attributes, listens to the change.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me     = this,
            {vdom} = me;

        // a false boolean attribute would still be set (multiple="false")
        vdom.multiple = me.multiple || null;
        me.accept && (vdom.accept = me.accept);
        me.directory && (vdom.webkitdirectory = true);
        me.addDomListeners([{change: me.onInputChange, scope: me}])
    }

    /**
     * @summary The id of the input, for a `<label for>` (as GO.component.UploadButton's).
     * @returns {String}
     */
    getInputId() {
        return this.id
    }

    /**
     * @summary Loads WS/FileChooser in the window the input mounts in: it empties the input after a choice.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        value && !this.isDestroyed && Neo.Main.importAddon({name: 'WS/FileChooser', windowId: this.windowId}).catch(() => {})
    }

    /**
     * @summary Fires `files` with the chosen files.
     * @param {Object} data change data
     */
    onInputChange({files}) {
        files?.length && this.fire('files', {files: [...files]})
    }
}

/**
 * @summary Opens the chooser of a file (or colour) input in the window of `owner`, through the main-thread
 * addon WS/FileChooser: call it in a click or key handler, it counts as the user's gesture.
 * @param {Object} owner a component: its windowId
 * @param {String} id the input's id
 * @returns {Promise<void>}
 */
export function openInput(owner, id) {
    const {windowId} = owner;

    return Neo.Main.importAddon({name: 'WS/FileChooser', windowId})
        .then(() => Neo.ns('GO.main.addon.FileChooser').open({id, windowId}))
        .catch(e => console.error('GO.component.FileInput chooser', e))
}

export default Neo.setupClass(FileInput);
