import HtmlEditor                       from './HtmlEditor.mjs';
import UploadButton                     from '../component/UploadButton.mjs';
import client                          from '../jmap/Client.mjs';
import uploader, {Uploader}            from '../jmap/Uploader.mjs';
import {addImageSize, markdownToHtml}  from '../Markdown.mjs';
import {notifyError}                   from '../Notify.mjs';
import {t}                             from '../Translate.mjs';

/**
 * Markdown editor field, port of GOUI MarkdownField (EasyMDE): a textarea with a
 * Markdown toolbar, a preview and image upload by pasting, dropping or the image button.
 *
 * Like HtmlEditor, the editor lives on the main thread: the addon
 * GO.main.addon.MarkdownEditor (src/main/addon/MarkdownEditor.mjs) runs the toolbar
 * commands on the textarea and sends the text back. This field renders the frame,
 * the preview (markdownToHtml(), sanitised) and uploads images: they are inserted as
 * a blob download URL, which the server parses to attach the blobs to the entity.
 *
 *     {module: MarkdownField, name: 'content', labelText: t('Content'), flex: 1}
 */

/** GOUI MarkdownField toolbar, '-' = separator */
const DEFAULT_TOOLBAR = [
    'bold', 'italic', 'strikethrough', 'heading', '-',
    'quote', 'unordered-list', 'ordered-list', 'checklist', '-',
    'code', 'link', 'image', 'table', '-',
    'preview'
];

/** cmd → Material icon + title (titles via t() at render time) */
const COMMANDS = {
    bold            : {icon: 'format_bold',          title: 'Bold'},
    italic          : {icon: 'format_italic',        title: 'Italic'},
    strikethrough   : {icon: 'format_strikethrough', title: 'Strikethrough'},
    heading         : {icon: 'title',                title: 'Heading'},
    quote           : {icon: 'format_quote',         title: 'Quote'},
    'unordered-list': {icon: 'format_list_bulleted', title: 'Bullet list'},
    'ordered-list'  : {icon: 'format_list_numbered', title: 'Numbered list'},
    checklist       : {icon: 'checklist',            title: 'Checklist'},
    code            : {icon: 'code',                 title: 'Code'},
    link            : {icon: 'link',                 title: 'Link'},
    image           : {icon: 'image',                title: 'Image'},
    table           : {icon: 'table',                title: 'Table'},
    preview         : {icon: 'visibility',           title: 'Preview'}
};

/**
 * @summary Markdown editor on the HTML editor's toolbar and box.
 */
class MarkdownField extends HtmlEditor {
    static config = {
        className: 'GO.form.MarkdownField',
        ntype    : 'go-markdownfield',
        baseCls  : ['go-htmleditor', 'go-markdownfield'],
        /**
         * Shows the rendered Markdown instead of the editor
         * @member {Boolean} preview_=false
         */
        preview_: false,
        /**
         * Commands, '-' = separator. See COMMANDS.
         * @member {String[]} toolbar=DEFAULT_TOOLBAR
         */
        toolbar: DEFAULT_TOOLBAR,
        /**
         * @member {Object} _vdom
         */
        _vdom:
        {cn: [
            {cls: ['go-htmleditor-label'], removeDom: true},
            // the toolbar component (GO.form.HtmlEditor construct())
            {},
            {tag: 'textarea', cls: ['go-markdownfield-editor'], readonly: true, spellcheck: 'true'},
            {cls: ['go-markdownfield-preview', 'go-markdown'], removeDom: true},
            {cls: ['go-markdownfield-status']}
        ]}
    }

    get addonName() {return 'WS/MarkdownEditor'}
    get addon()     {return Neo.ns('GO.main.addon.MarkdownEditor')}
    get commands()  {return COMMANDS}

    get labelNode()   {return this.vdom.cn[0]}
    get linkBarNode() {return null}
    get editorNode()  {return this.vdom.cn[2]}
    get previewNode() {return this.vdom.cn[3]}
    get statusNode()  {return this.vdom.cn[4]}

    /**
     * @summary Builds the child components and listens to their events.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.setStatus();

        me.addDomListeners([{markdownFiles: me.onMarkdownFiles, scope: me}])
    }

    /**
     * Plain Enter adds a line; Ctrl/Cmd+Enter in the text area submits the form (GOUI Form,
     * form/submitOnEnter.mjs): the editor sends no "ctrlenter" as the HTML editor does
     * @param {Object} [data] keydown event data
     * @returns {Boolean}
     */
    ownsEnterKey(data) {
        return !(data?.ctrlKey || data?.metaKey)
    }

    getEditorLabels() {
        return {}
    }

    /**
     * @summary All commands of `toolbar`: the image button is always there (no imageUpload or attach as in GO.form.HtmlEditor).
     * @returns {String[]}
     */
    getToolbarCommands() {
        return this.toolbar
    }

    /**
     * @summary The toolbar item of a Markdown command: the image button uploads the chosen images, the
     * preview button shows whether the preview is on.
     * @param {String} cmd
     * @returns {Object} item config
     * @protected
     */
    createToolbarItem(cmd) {
        let me = this;

        if (cmd === 'image') {
            const text = t(COMMANDS.image.title);

            return {module: UploadButton, ui: 'ghost', icon: COMMANDS.image.icon, buttonText: '', tooltip: text,
                accept: 'image/*', cls: ['go-htmleditor-btn'], disabled: me.preview, listeners: {files: ({files}) => me.uploadImages(files)}}
        }

        const item = super.createToolbarItem(cmd);

        // the commands wait while the preview shows
        return cmd === 'preview' ? {...item, id: me.id + '__preview', cls: [...item.cls, 'go-markdownfield-previewbtn'],
            pressed: me.preview, handler: () => me.onPreviewClick()} : item.module ? {...item, disabled: me.preview} : item
    }

    afterSetPlaceholder(value, oldValue) {
        this.editorNode.placeholder = value || null;
        this.update()
    }

    afterSetReadOnly(value, oldValue) {
        let me = this;

        me.toggleCls('go-readonly', value);
        me.syncReadOnly()
    }

    /**
     * The textarea is read-only until the addon filled it (typing there would be replaced by the value);
     * the addon sets its readOnly too (the vdom attribute alone does not reach it)
     */
    syncReadOnly() {
        const me = this;

        me.editorNode.readonly = !me.editorWindowId || me.readOnly || null;
        me.update();
        me.syncAddonReadOnly()
    }

    afterSetValue(value, oldValue) {
        super.afterSetValue(value, oldValue);
        this.preview && this.renderPreview()
    }

    /**
     * @summary Toggles the preview: the textarea stays in the DOM (hidden by CSS), the addon holds it
     */
    afterSetPreview(value, oldValue) {
        let me = this;

        if (oldValue === undefined) {
            return
        }

        me.renderPreview();
        me.toggleCls('go-preview', value);
        // the preview button shows its state; the commands wait until the editor is back
        me.toolbarComponent.items.forEach(item => {
            item.id === me.id + '__preview' ? (item.pressed = value) : item instanceof Neo.button.Base && (item.disabled = value)
        });

        value || me.focus()
    }

    renderPreview() {
        let me   = this,
            node = me.previewNode;

        node.html      = me.preview ? markdownToHtml(me.value) : '';
        node.removeDom = !me.preview;
        me.update()
    }

    async onPreviewClick() {
        let me = this;

        // render the last typing, the sync is debounced
        await me.flush();
        me.isDestroyed || (me.preview = !me.preview)
    }

    /**
     * @param {String|null} text null: the drop / paste hint
     */
    setStatus(text = null) {
        let me = this;

        me.statusNode.text = text ?? t('Attach files by dropping or pasting them');
        me.update()
    }

    onMarkdownFiles(data) {
        data.id === this.id && data.files?.length && this.uploadImages([...data.files])
    }

    /**
     * Uploads images and inserts them at the cursor as ![name](download URL)
     * @param {File[]} files
     */
    async uploadImages(files) {
        let me = this;

        if (me.readOnly) {
            return
        }

        // upload and insert: flush() waits for both
        const upload = (async () => {
            const texts = (await Promise.all(files.map(file => me.uploadImage(file)))).filter(Boolean);

            // the addon sends the new text back as htmlChange
            if (texts.length && !me.isDestroyed && me.editorWindowId) {
                await me.addon.insertText({id: me.id, text: texts.join('\n'), windowId: me.editorWindowId})
            }
        })();

        me.uploads.add(upload);
        me.setStatus(t('Uploading...'));

        try {
            await upload
        } catch (e) {
            console.error('MarkdownField: insert failed', e)
        } finally {
            me.uploads.delete(upload);
            me.isDestroyed || me.uploads.size || me.setStatus()
        }
    }

    /**
     * @param {File} file
     * @returns {Promise<String|null>} the Markdown of the image, null when the upload failed
     */
    async uploadImage(file) {
        let me = this;

        try {
            const [blob, size] = await Promise.all([uploader.upload(file, {component: me}), MarkdownField.getImageSize(file)]);
            let url = client.apiUrl + 'download.php?blob=' + encodeURIComponent(blob.blobId || blob.id);

            size && (url = addImageSize(url, size.width, size.height));

            return `![${String(file.name || '').replace(/[[\]\\]/g, '')}](${url})`
        } catch (e) {
            if (Uploader.isAbort(e)) {
                return null
            }

            console.error(e);
            me.isDestroyed || notifyError(me, new Error(t('Failed to upload {name}').replace('{name}', file.name)));
            return null
        }
    }

    /**
     * Image dimensions, so other clients know the aspect ratio before the image loads
     * @param {File} file
     * @returns {Promise<{width: Number, height: Number}|undefined>}
     */
    static async getImageSize(file) {
        try {
            const bitmap = await createImageBitmap(file),
                  size   = {width: bitmap.width, height: bitmap.height};

            bitmap.close();
            return size
        } catch (e) {
            // not supported for this image type, e.g. SVG
            return undefined
        }
    }
}

export default Neo.setupClass(MarkdownField);
