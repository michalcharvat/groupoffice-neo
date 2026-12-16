import {blobEditors, openBlobWith, openWithText} from '../blobEditors.mjs';
import Button      from '../button/Button.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import FilePreview from './FilePreview.mjs';
import Toolbar     from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {t}         from '../Translate.mjs';
import Window, {headerTools} from '../Window.mjs';

// keys these elements use themselves (seeking in a player, the caret in a field)
const OWN_ARROW_KEYS = ['audio', 'video', 'input', 'textarea', 'select'];

/**
 * @summary Modal preview of an ordered list of files in GO.preview.FilePreview (classic sf/chat AttachmentWindow):
 * previous / next buttons and the ← → keys, "2 / 5", Download, Escape closes.
 *
 * Audio and video don't autoplay (classic chat did): FilePreview's players use controls with preload="metadata",
 * so paging with the arrow keys through a list never starts sound on its own.
 *
 *     FilePreviewWindow.show({appName, windowId, index: 1, files: [
 *         {src: client.apiUrl + 'download.php?blob=' + blobId, name: 'photo.jpg', contentType: 'image/jpeg'}, ...]})
 *
 * A file with a `blobId` that a registered blob editor opens (ModuleRegistry `blobEditors`, src/blobEditors.mjs)
 * gets an "Open with <editor>" button. The editor opens read-only, unless the caller gives `saveBlob`.
 *
 * @class GO.preview.FilePreviewWindow
 * @extends GO.Window
 */
class FilePreviewWindow extends Window {
    static config = {
        className   : 'GO.preview.FilePreviewWindow',
        cls         : ['go-filepreview-window'],
        modal       : true,
        resizable   : true,
        headerConfig: headerTools('maximize', 'close'),
        keys        : {Left: 'onArrowKey', Right: 'onArrowKey'},
        wrapperStyle: {height: 'min(600px, 90vh)', width: 'min(800px, 96vw)'},
        containerConfig: {layout: {ntype: 'vbox', align: 'stretch'}},
        /**
         * The files in order: {src, name, contentType}; set when creating the window
         * @member {Object[]} files=[]
         */
        files: [],
        /**
         * Called after each save in a blob editor, which opens read-only without it:
         * ({file, index, blobId, fileName}) => {} (e.g. replace the attachment)
         * @member {Function|null} saveBlob=null
         */
        saveBlob: null,
        /**
         * Index of the shown file
         * @member {Number} index_=0
         * @reactive
         */
        index_: 0
    }

    /**
     * @summary Opens the window.
     * @param {Object} config {appName, windowId, files, index}
     * @returns {GO.preview.FilePreviewWindow}
     */
    static show(config) {
        return Neo.create(FilePreviewWindow, config)
    }

    construct(config) {
        super.construct(config);

        let me = this;

        /** the registered blob editors, a button each */
        me.editors = ModuleRegistry.getConfigs('blobEditors').flat().filter(Boolean);

        me.items = [{
            module   : FilePreview,
            reference: 'preview',
            flex     : 1
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : [{
                module   : Button,
                reference: 'prevButton',
                icon     : 'chevron_left',
                tooltip  : t('Previous'),
                vdom     : {'aria-label': t('Previous')},
                handler  : () => me.showPrev()
            }, {
                ntype    : 'component',
                reference: 'position',
                cls      : ['go-filepreview-position']
            }, {
                module   : Button,
                reference: 'nextButton',
                icon     : 'chevron_right',
                tooltip  : t('Next'),
                vdom     : {'aria-label': t('Next')},
                handler  : () => me.showNext()
            }, '->',
            // one per registered editor, shown for the files it opens (showFile())
            ...me.editors.map((editor, i) => ({
                module   : Button,
                reference: 'editor' + i,
                icon     : editor.icon || 'edit_document',
                text     : openWithText(editor),
                hidden   : true,
                handler  : () => me.openWith(editor)
            })), {
                module : Button,
                icon   : 'download',
                text   : t('Download'),
                handler: () => me.getReference('preview').onDownload()
            }]
        }]
    }

    /**
     * @summary Shows the file at the start index.
     */
    onConstructed() {
        super.onConstructed();
        this.showFile()
    }

    /**
     * @summary Keeps the index within the files.
     * @param {Number} value
     * @returns {Number}
     */
    beforeSetIndex(value) {
        return Math.max(0, Math.min(Math.trunc(Number(value)) || 0, (this.files?.length || 1) - 1))
    }

    /**
     * @summary Shows the file at the new index.
     * @param {Number} value
     * @param {Number} oldValue
     */
    afterSetIndex(value, oldValue) {
        oldValue !== undefined && this.showFile()
    }

    /**
     * @summary The file at the index in the preview, its name as the title, the buttons and "2 / 5".
     */
    showFile() {
        let me      = this,
            preview = me.getReference('preview');

        // an index set before onConstructed(): that one shows the file
        if (!preview) {
            return
        }

        const {files, index} = me,
              file           = files[index] || null,
              total          = files.length;

        me.title = file?.name || t('Preview');
        preview.setFile(file && {src: file.src, name: file.name, type: file.contentType || file.type || ''});
        me.getReference('prevButton').disabled = index <= 0;
        me.getReference('nextButton').disabled = index >= total - 1;
        me.getReference('position').text      = total > 1 ? `${index + 1} / ${total}` : '';

        const editors = file?.blobId ? blobEditors(file.name) : [];

        me.editors.forEach((editor, i) => {me.getReference('editor' + i).hidden = !editors.includes(editor)})
    }

    /**
     * @summary Opens the shown file in a blob editor; a save goes to `saveBlob`
     * @param {Object} editor
     */
    openWith(editor) {
        let me    = this,
            index = me.index,
            file  = me.files[index];

        file?.blobId && openBlobWith(editor, {blobId: file.blobId, name: file.name}, me, {
            save: me.saveBlob && (({blobId, fileName}) => me.saveBlob({file, index, blobId, fileName}))
        })
    }

    /**
     * @summary Shows the previous file, if any.
     */
    showPrev() {
        this.index > 0 && this.index--
    }

    /**
     * @summary Shows the next file, if any.
     */
    showNext() {
        this.index < this.files.length - 1 && this.index++
    }

    /**
     * @summary ← and → page through the files, except in a player or a field and with a modifier (Alt+← is the browser's back).
     * @param {Object} data keydown data
     */
    onArrowKey(data) {
        if (data.altKey || data.ctrlKey || data.metaKey || data.shiftKey || OWN_ARROW_KEYS.includes(String(data.target?.tagName || '').toLowerCase())) {
            return
        }

        data.key === 'ArrowLeft' ? this.showPrev() : this.showNext()
    }

    /**
     * @summary The arrow keys also work with the focus on body (after a click on the image), see GO.Window.
     * @param {Object} data keydown data
     */
    onBodyKeyDown(data) {
        (data.key === 'ArrowLeft' || data.key === 'ArrowRight') && this.onArrowKey(data)
    }
}

export default Neo.setupClass(FilePreviewWindow);
