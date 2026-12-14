import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';
import uploader from '../jmap/Uploader.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary A button that opens the browser's file chooser, or its folder chooser.
 *
 * A button that opens the browser's file chooser: a <label> around a hidden
 * <input type="file">. neo's DOM events carry the chosen File objects into the
 * App worker; the component fires `files` with them. With `autoUpload` it uploads them
 * through GO.jmap.Uploader (progress panel, abort) and fires `upload` with the blobs.
 *
 *     {module: UploadButton, buttonText: 'Upload', accept: '.json', listeners: {files: ({files}) => ...}}
 *     {module: UploadButton, autoUpload: true, listeners: {upload: ({blobs}) => ...}}
 *     {module: UploadButton, ui: 'ghost', icon: 'upload_file', buttonText: '', tooltip: 'Upload'} // a toolbar button
 *     {module: UploadButton, icon: 'upload'} // the glyph of the classic button, none by default (classic core is text only)
 *     {module: UploadButton, directory: true, buttonText: 'Upload folder'} // a folder with all its files
 *
 * The label is a focusable button: Enter and Space open the chooser (main-thread addon WS/FileChooser).
 * After each choice the input is emptied, so choosing the same file again fires `files` again.
 *
 * In `directory` mode (ExtJS go.util.openFileDialog `directory`) the chooser picks a folder;
 * every file has its path in `webkitRelativePath`, and GO.jmap.Uploader gives its blob the
 * `subfolder` (the chosen folder and the folders below it, as an array of names).
 */
class UploadButton extends Component {
    static config = {
        className: 'GO.component.UploadButton',
        baseCls  : ['go-upload-button', 'neo-button'],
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
         * (Component's `text` would replace the label's content)
         * @member {String} buttonText_='Upload'
         */
        buttonText_: t('Upload'),
        /**
         * The label is focusable and opens the chooser on Enter and Space
         * @member {String} role='button'
         */
        role: 'button',
        /**
         * Material Symbols ligature before the text, e.g. 'upload'
         * @member {String|null} icon_=null
         */
        icon_: null,
        _vdom: {tag: 'label', tabIndex: 0, cn: [
            {tag: 'input', type: 'file', multiple: true, cls: ['go-upload-input'], tabIndex: -1},
            {tag: 'span', cls: ['neo-button-glyph', 'go-icon'], text: '', removeDom: true, 'aria-hidden': true},
            {tag: 'span', cls: ['neo-button-text'], text: ''}
        ]}
    }

    /**
     * The tooltip text, the accessible name while the button has no text
     * @member {String|null} label=null
     */
    label = null

    /**
     * @summary Sets the input's multiple, accept and webkitdirectory attributes, listens to its change.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        // a false boolean attribute would still be set (multiple="false")
        me.vdom.cn[0].id       = me.getInputId();
        me.vdom.cn[0].multiple = me.multiple || null;
        me.accept && (me.vdom.cn[0].accept = me.accept);
        me.directory && (me.vdom.cn[0].webkitdirectory = true);
        typeof config.tooltip === 'string' && (me.label = config.tooltip);
        me.afterSetButtonText(me.buttonText);

        me.addDomListeners([{
            change : me.onInputChange,
            keydown: me.onKeyDown,
            scope  : me
        }])
    }

    /**
     * @summary The id of the file input, for a `<label for>` elsewhere (GO.menu.List upload items).
     * @returns {String}
     */
    getInputId() {
        return this.id + '__input'
    }

    /**
     * A disabled label still opens the chooser: disable the input too
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetDisabled(value, oldValue) {
        super.afterSetDisabled(value, oldValue);

        this.vdom.cn[0].disabled   = value || null;
        this.vdom.tabIndex         = value ? -1 : 0;
        this.vdom['aria-disabled'] = value || null;
        this.update()
    }

    /**
     * The window the Space registration of the label was made in
     * @member {Number|null} #keysWindowId=null
     */
    #keysWindowId = null

    /**
     * @summary Space on the label opens the chooser and must not scroll its container as well:
     * registered in the window the label mounts in, dropped when it unmounts (also on a move to another window).
     * Loads the addon WS/FileChooser, which empties the input on the main thread right after a choice.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        // a `mounted` listener may have destroyed or unmounted the button
        if (this.isDestroyed || this.mounted !== value) {
            return
        }

        this.unregisterKeys();

        if (value) {
            const {id, windowId} = this;

            this.#keysWindowId = windowId;
            Promise.resolve(Neo.main.DomEvents?.registerPreventDefaultKeys({id, keys: [' '], windowId})).catch(() => {});
            Neo.Main.importAddon({name: 'WS/FileChooser', windowId}).catch(() => {})
        }
    }

    /**
     * @summary Drops the Space registration of the label.
     * @param {...*} args
     */
    destroy(...args) {
        this.unregisterKeys();
        super.destroy(...args)
    }

    /**
     * @summary Drops the Space registration of the label in the window it was made in.
     * @protected
     */
    unregisterKeys() {
        const windowId = this.#keysWindowId;

        if (windowId !== null) {
            this.#keysWindowId = null;
            Promise.resolve(Neo.main.DomEvents?.unregisterPreventDefaultKeys({id: this.id, windowId})).catch(() => {})
        }
    }

    /**
     * @summary Swaps the neo-button-<ui> class (neo's Component would set neo-component-<ui>).
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetUi(value, oldValue) {
        oldValue && this.removeCls('neo-button-' + oldValue);
        value && this.addCls('neo-button-' + value)
    }

    /**
     * @summary Shows the label text; without one the button is icon only.
     * @param {String} value
     */
    afterSetButtonText(value) {
        // icon only: the square padding of an icon-only GO.button.Button
        Object.assign(this.vdom.cn[2], {text: value, removeDom: !value});
        // an icon-only button is named by its tooltip
        this.vdom['aria-label'] = (!value && this.label) || null;
        this.toggleCls('no-text', !value);
        this.update()
    }

    /**
     * @summary Shows the Material icon before the text, or none.
     * @param {String|null} value
     */
    afterSetIcon(value) {
        Object.assign(this.vdom.cn[1], {text: value || '', removeDom: !value});
        this.update()
    }

    /**
     * @summary Calls a method of the main-thread addon WS/FileChooser on the file input.
     * @param {String} method 'open'
     * @returns {Promise<void>}
     * @protected
     */
    callFileChooser(method) {
        const {windowId} = this,
              id         = this.getInputId();

        return Neo.Main.importAddon({name: 'WS/FileChooser', windowId})
            .then(() => Neo.ns('GO.main.addon.FileChooser')[method]({id, windowId}))
            .catch(e => console.error('GO.component.UploadButton file chooser', e))
    }

    /**
     * @summary Enter and Space open the chooser, like a click on the label.
     * @param {Object} data keydown data
     */
    onKeyDown({key}) {
        (key === 'Enter' || key === ' ') && !this.disabled && this.callFileChooser('open')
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
