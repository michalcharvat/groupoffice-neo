import Button      from '../button/Button.mjs';
import {openInput} from './FileInput.mjs';
import uploader from '../jmap/Uploader.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary A button that opens the browser's file chooser, or its folder chooser.
 *
 * A GO.button.Button with a hidden <input type="file"> inside: a click (or Enter, Space) asks the
 * main-thread addon WS/FileChooser to click the input, within the user's gesture. neo's DOM events
 * carry the chosen File objects into the App worker; the component fires `files` with them. With `autoUpload` it uploads them
 * through GO.jmap.Uploader (progress panel, abort) and fires `upload` with the blobs.
 *
 *     {module: UploadButton, buttonText: 'Upload', accept: '.json', listeners: {files: ({files}) => ...}}
 *     {module: UploadButton, autoUpload: true, listeners: {upload: ({blobs}) => ...}}
 *     {module: UploadButton, ui: 'ghost', icon: 'upload_file', buttonText: '', tooltip: 'Upload'} // a toolbar button
 *     {module: UploadButton, icon: 'upload'} // the glyph of the classic button, none by default (classic core is text only)
 *     {module: UploadButton, directory: true, buttonText: 'Upload folder'} // a folder with all its files
 *
 * After each choice the input is emptied, so choosing the same file again fires `files` again.
 * A `<label for>` of getInputId() elsewhere opens it too (GO.menu.List upload items).
 *
 * In `directory` mode (ExtJS go.util.openFileDialog `directory`) the chooser picks a folder;
 * every file has its path in `webkitRelativePath`, and GO.jmap.Uploader gives its blob the
 * `subfolder` (the chosen folder and the folders below it, as an array of names).
 */
class UploadButton extends Button {
    static config = {
        className: 'GO.component.UploadButton',
        baseCls  : ['go-upload-button', 'neo-button'],
        /**
         * The chooser opens through the handler
         * @member {Function} handler='openChooser'
         */
        handler: 'openChooser',
        /**
         * The look, as GO.button.Button's ui: 'secondary' = outlined (forms, dialogs, cards),
         * 'ghost' = flat (a toolbar: icon only, named by its tooltip), 'primary' = filled
         * @member {String} ui='secondary'
         */
        ui: 'secondary',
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
         * Upload the chosen files and fire `upload` with their blobs (failures are notified)
         * @member {Boolean} autoUpload=false
         */
        autoUpload: false,
        /**
         * File types the chooser offers, e.g. '.json' or '.csv,.xlsx'
         * @member {String|null} accept=null
         */
        accept: null,
        /**
         * The button's text (the button's `text`; kept as the name of this config)
         * @member {String} buttonText_='Upload'
         */
        buttonText_: t('Upload')
    }

    /**
     * The tooltip text, the accessible name while the button has no text
     * @member {String|null} label=null
     */
    label = null

    /**
     * @summary The hidden file input, after the button's own nodes
     * @returns {Object}
     */
    get inputNode() {
        return this.vdom.cn.at(-1)
    }

    /**
     * @summary Adds the file input with its multiple, accept and webkitdirectory attributes, listens to its change.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        // a false boolean attribute would still be set (multiple="false")
        me.vdom.cn.push({
            tag     : 'input',
            type    : 'file',
            cls     : ['go-upload-input'],
            tabIndex: -1,
            id      : me.getInputId(),
            multiple: me.multiple || null,
            disabled: me.disabled || null,
            ...me.accept    && {accept: me.accept},
            ...me.directory && {webkitdirectory: true},
            'aria-hidden': 'true'
        });
        typeof config.tooltip === 'string' && (me.label = config.tooltip);
        me.afterSetButtonText(me.buttonText);

        me.addDomListeners([{change: me.onInputChange, scope: me}])
    }

    /**
     * @summary The id of the file input, for a `<label for>` elsewhere (GO.menu.List upload items).
     * @returns {String}
     */
    getInputId() {
        return this.id + '__input'
    }

    /**
     * @summary A disabled button keeps its input closed too (a `<label for>` elsewhere could open it)
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetDisabled(value, oldValue) {
        super.afterSetDisabled(value, oldValue);

        if (this.isConstructed) {
            this.inputNode.disabled = value || null;
            this.update()
        }
    }

    /**
     * @summary Loads the addon WS/FileChooser in the window the button mounts in: it empties the input on the
     * main thread right after a choice.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        value && !this.isDestroyed && Neo.Main.importAddon({name: 'WS/FileChooser', windowId: this.windowId}).catch(() => {})
    }

    /**
     * @summary Shows the text as the button's `text`; without one the button is icon only, named by its tooltip.
     * @param {String} value
     */
    afterSetButtonText(value) {
        this.text = value || null;
        this.vdom['aria-label'] = (!value && this.label) || null;
        this.update()
    }

    /**
     * @summary Opens the chooser (the handler). The input's own click, which the addon or a `<label for>` makes,
     * bubbles up to the button as well: it opens nothing.
     * @param {Object} data click data
     */
    openChooser(data) {
        data?.target?.id !== this.getInputId() && openInput(this, this.getInputId())
    }

    /**
     * @summary Fires `files` with the chosen files; with `autoUpload` uploads them.
     * The main-thread addon WS/FileChooser has already emptied the input, so the same file fires again.
     * @param {Object} data change data
     * @returns {Promise<void>}
     */
    async onInputChange({files}) {
        let me = this;

        if (!files?.length) {
            return
        }

        files = [...files];
        me.fire('files', {files});

        if (me.autoUpload) {
            const blobs = await uploader.uploadMany(files, {component: me});
            blobs.length && !me.isDestroyed && me.fire('upload', {blobs})
        }
    }
}

export default Neo.setupClass(UploadButton);
