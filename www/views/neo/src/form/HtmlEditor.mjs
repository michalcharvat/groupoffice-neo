import Field                from '../../node_modules/neo.mjs/src/form/field/Base.mjs';
import FocusManager         from '../../node_modules/neo.mjs/src/manager/Focus.mjs';
import Toolbar              from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button               from '../button/Button.mjs';
import {openInput}          from '../component/FileInput.mjs';
import UploadButton         from '../component/UploadButton.mjs';
import client               from '../jmap/Client.mjs';
import uploader, {Uploader} from '../jmap/Uploader.mjs';
import {notifyError}        from '../Notify.mjs';
import {escapeHtml}         from '../Format.mjs';
import {canSelectFiles, IMAGE_EXTENSIONS, selectFileBlobs} from './fileBlobs.mjs';
import MenuList             from '../menu/List.mjs';
import {t}                  from '../Translate.mjs';
import TextPrompt           from '../view/TextPrompt.mjs';

/**
 * Rich text field, port of GOUI HtmlField (contenteditable + toolbar).
 *
 * The editor lives on the main thread: the main thread addon
 * GO.main.addon.HtmlEditor (src/main/addon/HtmlEditor.mjs, loaded per window on
 * mount) runs the toolbar commands and sends the HTML back as "htmlChange".
 * This field only renders the frame: label, toolbar buttons (data-cmd), an empty
 * link bar and an empty editor element whose content the addon owns.
 *
 *     {module: HtmlEditor, name: 'content', labelText: t('Content'), flex: 1}
 *
 * Works in a form.Container like any neo field (name, value, getSubmitValue(),
 * isDirty, change event). Moving to another window (popout dialog) recreates the
 * editor there with the current value.
 *
 * imageUpload (GOUI "insertimage" + client.upload(), e.g. notes): images pasted, dropped
 * or chosen with the toolbar's image button are uploaded as blobs and kept as
 * <img data-blob-id="…" src="…/download.php?blob=…">; the server attaches the blobs it
 * finds in the HTML. flush() waits for running uploads.
 *
 * Chat composer mode (sf/chat):
 *
 *     {module: HtmlEditor, compact: true, submitOnEnter: true, dropFiles: true,
 *      plugins: [{module: HtmlEditorMentionPlugin, provider: HtmlEditorMentionPlugin.userIdProvider}],
 *      listeners: {submit: ..., filesDropped: ..., mentionPick: ...}}
 *
 * compact hides the toolbar, submitOnEnter fires "submit" {value} on Enter (Shift+Enter
 * adds a line, Enter on open mention suggestions picks one), dropFiles uploads dropped
 * files and fires "filesDropped" {blobs} instead of inserting them, the mention plugin
 * fires "mentionPick" {id, name}.
 *
 * Ctrl/Cmd+Enter fires "ctrlenter" {component, value} (6.8 go.form.HtmlEditor) and saves the GO.form.Dialog
 * the editor is in (GOUI Form).
 * focus() before the editor is ready (just inserted, addon loading) focuses it once it is.
 */

/** GOUI HtmlField default toolbar (image only with imageUpload), plus the legacy font size and table buttons */
const DEFAULT_TOOLBAR = [
    'style', '-',
    'bold', 'italic', 'underline', 'strikeThrough', 'code', '-',
    'decreaseFontSize', 'increaseFontSize', '-',
    'foreColor', 'backColor', 'removeFormat', '-',
    'justifyLeft', 'justifyCenter', 'justifyRight', '-',
    'insertOrderedList', 'insertUnorderedList', '-',
    'indent', 'outdent', '-',
    'createLink', 'insertTable', '-',
    'sourceEdit'
];

/** Blocks of the "style" menu (GOUI HtmlField styles): tag, icon, title */
const STYLES = [
    {tag: 'div', icon: 'format_paragraph', title: 'Paragraph'},
    {tag: 'h1',  icon: 'format_h1',        title: 'Heading 1'},
    {tag: 'h2',  icon: 'format_h2',        title: 'Heading 2'},
    {tag: 'h3',  icon: 'format_h3',        title: 'Heading 3'},
    {tag: 'h4',  icon: 'format_h4',        title: 'Heading 4'},
    {tag: 'pre', icon: 'text_snippet',     title: 'Pre'}
];

/** cmd → Material icon + title (titles via t() at render time) */
const COMMANDS = {
    // a menu of STYLES, opened by the worker (cls)
    style              : {icon: 'format_paragraph',       title: 'Style', cls: 'go-htmleditor-style'},
    bold               : {icon: 'format_bold',            title: 'Bold'},
    italic             : {icon: 'format_italic',          title: 'Italic'},
    underline          : {icon: 'format_underlined',      title: 'Underline'},
    strikeThrough      : {icon: 'format_strikethrough',   title: 'Strikethrough'},
    code               : {icon: 'code',                   title: 'Code'},
    justifyLeft        : {icon: 'format_align_left',      title: 'Align left'},
    justifyCenter      : {icon: 'format_align_center',    title: 'Align center'},
    justifyRight       : {icon: 'format_align_right',     title: 'Align right'},
    // attachInputId: a label for a file input outside the editor (GO.comments.CommentEditor's attachments)
    attach             : {icon: 'attach_file',            title: 'Attach files'},
    decreaseFontSize   : {icon: 'text_decrease',          title: 'Decrease font size'},
    increaseFontSize   : {icon: 'text_increase',          title: 'Increase font size'},
    // dark-ok: the colour applied to the text, shown on the button
    foreColor          : {icon: 'format_color_text',      title: 'Text color', color: '#d32f2f'},
    backColor          : {icon: 'format_color_fill',      title: 'Background color', color: '#ffeb3b'},
    insertOrderedList  : {icon: 'format_list_numbered',   title: 'Numbered list'},
    insertUnorderedList: {icon: 'format_list_bulleted',   title: 'Bullet list'},
    indent             : {icon: 'format_indent_increase', title: 'Indent'},
    outdent            : {icon: 'format_indent_decrease', title: 'Outdent'},
    createLink         : {icon: 'link',                   title: 'Create link'},
    // insert a table, or change the one at the caret
    insertTable        : {icon: 'table',                  title: 'Table'},
    // imageUpload: a label around a file input, the addon inserts the chosen images
    image              : {icon: 'image',                  title: 'Image'},
    // imageUpload with the files module: images picked there (ExtJS HtmlEditorImageInsert "Add from GroupOffice")
    imageFromFiles     : {icon: 'photo_library',          title: 'Add from Group-Office'},
    // added by GO.form.HtmlEditorMentionPlugin
    mention            : {icon: 'alternate_email',        title: 'Mention user'},
    // added by GO.form.HtmlEditorEmojiPlugin, which opens its menu on a click (cls)
    emoji              : {icon: 'sentiment_satisfied',    title: 'Emoji', cls: 'go-htmleditor-emoji'},
    removeFormat       : {icon: 'format_clear',           title: 'Remove formatting'},
    // HTML source in a dialog (GOUI SourceEditWindow), opened by the worker
    sourceEdit         : {icon: 'html',                   title: 'Edit source'}
};


/**
 * @summary Rich text field (contenteditable with a toolbar), the neo counterpart of go.form.HtmlEditor.
 */
class HtmlEditor extends Field {
    static config = {
        className: 'GO.form.HtmlEditor',
        ntype    : 'go-htmleditor',
        baseCls  : ['go-htmleditor'],
        /**
         * @member {String|null} labelText_=null
         */
        labelText_: null,
        /**
         * Shown while the editor is empty
         * @member {String|null} placeholder_=null
         */
        placeholder_: null,
        /**
         * Pasted image files (screenshots) are inserted as data: images. Chrome ignores
         * them otherwise. For the e-mail composer: the server embeds data: images on send.
         * @member {Boolean} pasteImages=false
         */
        pasteImages: false,
        /**
         * Pasted, dropped and chosen images (toolbar "image" button, added after "createLink")
         * are uploaded as blobs. Overrides pasteImages.
         * @member {Boolean} imageUpload=false
         */
        imageUpload: false,
        /**
         * No toolbar and no minimum height: a one-line composer
         * @member {Boolean} compact=false
         */
        compact: false,
        /**
         * Enter fires "submit" {component, value}, Shift+Enter adds a line
         * @member {Boolean} submitOnEnter=false
         */
        submitOnEnter: false,
        /**
         * Dropped files are uploaded and fired as "filesDropped" {component, blobs}, not inserted
         * @member {Boolean} dropFiles=false
         */
        dropFiles: false,
        /**
         * @member {Boolean} readOnly_=false
         */
        readOnly_: false,
        /**
         * Commands, '-' = separator. See COMMANDS.
         * @member {String[]} toolbar=DEFAULT_TOOLBAR
         */
        toolbar: DEFAULT_TOOLBAR,
        /**
         * Id of a file input the toolbar's "attach" button opens (a label for it); without one there is no such button
         * @member {String|null} attachInputId=null
         */
        attachInputId: null,
        /**
         * @member {String} value=''
         */
        value: '',
        /**
         * @member {Object} _vdom
         */
        _vdom:
        {cn: [
            {cls: ['go-htmleditor-label'], removeDom: true},
            // the toolbar component (construct())
            {},
            {cls: ['go-htmleditor-linkbar']},
            {cls: ['go-htmleditor-editor'], contenteditable: 'false', role: 'textbox', 'aria-multiline': 'true', spellcheck: 'true'}
        ]}
    }

    /**
     * Set by GO.form.HtmlEditorMentionPlugin: the editor reports "@name" ("mentionQuery")
     * @member {GO.form.HtmlEditorMentionPlugin|null} mentionPlugin=null
     */
    mentionPlugin = null

    /**
     * Window the main thread editor was created in, null while there is none
     * @member {String|null} #editorWindowId=null
     */
    #editorWindowId = null
    /**
     * A focus() that came before the editor was ready: its options and the window's last focus entry then
     * @member {Object|null} #pendingFocus=null
     */
    #pendingFocus = null
    /**
     * Increased on every mount / unmount: a late createInstance reply of an old mount is ignored
     * @member {Number} #generation=0
     */
    #generation = 0
    /** settles once the last createEditor() run opened its editor, gave up, or closed its superseded instance */
    #created = null
    /** window of a createInstance() call not answered yet: it carries the readOnly flag of its start */
    #creatingWindowId = null
    /** destroyInstance() of the last closed editor: true once its HTML is back, false when it never came */
    #closing = null
    /** createInstance() of the editor being created, until the field knows it */
    #opening = null
    /**
     * Window whose editor the value just came from: no echo back to it
     * @member {String|null} #valueSource=null
     */
    #valueSource = null

    /**
     * The source dialog is open (onSourceEditClick())
     * @member {Boolean} #sourceEditing=false
     * @private
     */
    #sourceEditing = false
    /**
     * Uploads running (flush() waits for them)
     * @member {Set} uploads=new Set()
     */
    uploads = new Set()

    /**
     * Upload results, token → blobId (null: failed). Applied again when the editor is
     * recreated (popout): its images still carry their data-upload token.
     * @member {Map} #uploadedImages=new Map()
     */
    #uploadedImages = new Map()

    /**
     * Main thread addon that runs the editor, see Neo.Main.importAddon()
     * @returns {String}
     */
    get addonName() {return 'WS/HtmlEditor'}

    /**
     * Proxy of the main thread addon in this worker
     * @returns {Object}
     */
    get addon() {return Neo.ns('GO.main.addon.HtmlEditor')}

    /**
     * @summary Window of the main thread editor, null while there is none
     * @returns {String|null}
     */
    get editorWindowId() {return this.#editorWindowId}

    /**
     * The formatting toolbar (neo Toolbar of GO.button.Button, arrow keys move between them), a child
     * component of this field. Its buttons carry `data-cmd`: the addon runs the command of a click.
     * @member {Neo.toolbar.Base|null} toolbarComponent=null
     */
    toolbarComponent = null

    get labelNode()   {return this.vdom.cn[0]}
    get linkBarNode() {return this.vdom.cn[2]}
    get editorNode()  {return this.vdom.cn[3]}

    /**
     * @summary Gives the toolbar, link bar and editor nodes their ids and listens to the addon's events.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.toolbarComponent = Neo.create(Toolbar, {
            appName           : me.appName,
            windowId          : me.windowId,
            parentId          : me.id,
            id                : me.id + '__toolbar',
            cls               : ['go-htmleditor-toolbar'],
            keyboardNavigation: true,
            vdom              : {'aria-label': t('Formatting')}
        });
        me.vdom.cn[1] = me.toolbarComponent.createVdomReference();
        // subclasses without a link bar return null
        me.linkBarNode && (me.linkBarNode.id = me.id + '__linkbar');
        me.editorNode.id  = me.id + '__editor';
        me.renderToolbar();
        me.compact && me.addCls('go-compact');

        me.addDomListeners({
            htmlChange   : me.onHtmlChange,
            htmlDropFiles: me.onHtmlDropFiles,
            htmlFiles    : me.onHtmlFiles,
            htmlSubmit   : me.onHtmlSubmit,
            htmlCtrlEnter: me.onHtmlCtrlEnter,
            scope        : me
        });
    }

    /**
     * @summary The toolbar's style button: a menu of the blocks (GOUI HtmlField "style"), the addon formats the caret's block.
     * @protected
     */
    onStyleClick() {
        let me       = this,
            windowId = me.#editorWindowId;

        if (me.readOnly || me.disabled || !windowId) {
            return
        }

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : me.id + '__style',
            items   : STYLES.map(({tag, icon, title}) => ({text: t(title), icon,
                handler: () => me.addon.formatBlock({id: me.id, tag, windowId}).catch(() => {})}))
        })
    }

    /**
     * @summary The toolbar's source button: edits the HTML in a dialog (GOUI SourceEditWindow), Ok replaces the content.
     * @returns {Promise<void>}
     * @protected
     */
    async onSourceEditClick() {
        let me       = this,
            editable = () => !me.isDestroyed && !me.readOnly && !me.disabled;

        // one dialog at a time, also while flush() waits for uploads
        if (!editable() || me.#sourceEditing) {
            return
        }

        me.#sourceEditing = true;

        try {
            const value = await me.flush();

            if (!editable()) {
                return
            }

            // windowId after the flush: the editor may have moved to a popout meanwhile
            const html = await TextPrompt.ask({
                appName     : me.appName,
                windowId    : me.windowId,
                title       : t('Edit source'),
                value,
                multiline   : true,
                textHeight  : 480,
                allowEmpty  : true,
                wrapperStyle: {width: '1000px', maxWidth: '95vw'}
            });

            // null: cancelled; source null: afterSetValue sends the value to the editor
            html !== null && editable() && me.applyEditorValue(html, null)
        } finally {
            me.#sourceEditing = false
        }
    }

    /**
     * Enter in the editor's link bar applies the link: it never submits the form (form/submitOnEnter.mjs)
     * @returns {Boolean}
     */
    ownsEnterKey() {
        return true
    }

    /**
     * @summary Translated texts the addon shows itself.
     * @returns {Object}
     */
    getEditorLabels() {
        return {
            alignment  : t('Alignment'),
            borders    : t('Borders'),
            cancel     : t('Cancel'),
            caption    : t('Caption'),
            cellPadding: t('Cell padding'),
            cellSpacing: t('Cell spacing'),
            center     : t('Center'),
            columns    : t('Columns'),
            deleteTable: t('Delete table'),
            left       : t('Left'),
            mention    : t('Mention user'),
            noResults  : t('No results found'),
            ok         : t('Ok'),
            resize     : t('Resize'),
            right      : t('Right'),
            rows       : t('Rows'),
            table      : t('Table'),
            unlink     : t('Remove link'),
            url        : t('URL')
        }
    }

    /**
     * Toolbar command → {icon, title, color}
     * @returns {Object}
     */
    get commands() {return COMMANDS}

    /**
     * The toolbar commands, with "image" when images are uploaded (imageUpload)
     * @returns {String[]}
     */
    getToolbarCommands() {
        let toolbar = this.toolbar;

        if (this.imageUpload && !toolbar.includes('image')) {
            const index = toolbar.indexOf('createLink');

            toolbar = [...toolbar];
            toolbar.splice(index < 0 ? toolbar.length : index + 1, 0, 'image')
        } else if (!this.imageUpload) {
            toolbar = toolbar.filter(cmd => cmd !== 'image')
        }

        if (this.imageUpload && canSelectFiles() && !toolbar.includes('imageFromFiles')) {
            toolbar = [...toolbar];
            toolbar.splice(toolbar.indexOf('image') + 1, 0, 'imageFromFiles')
        } else if (!this.imageUpload || !canSelectFiles()) {
            toolbar = toolbar.filter(cmd => cmd !== 'imageFromFiles')
        }

        return this.attachInputId ? toolbar : toolbar.filter(cmd => cmd !== 'attach')
    }

    /**
     * @summary Fills the toolbar with a button per editor command.
     */
    renderToolbar() {
        let me       = this,
            toolbar  = me.toolbarComponent,
            commands = me.getToolbarCommands();

        toolbar.removeAll();
        toolbar.add(commands.map(cmd => me.createToolbarItem(cmd)));

        // colour: its input after the button's own nodes
        commands.filter(cmd => me.commands[cmd]?.color).forEach(cmd => {
            const button = Neo.getComponent(me.id + '__' + cmd);

            button.vdom.cn.push({tag: 'input', type: 'color', id: button.id + '__input', value: me.commands[cmd].color,
                tabIndex: -1, 'data-cmd': cmd, 'aria-label': t(me.commands[cmd].title)});
            button.update()
        })
    }

    /**
     * @summary The toolbar item of a command: a separator, or a GO.button.Button with `data-cmd`.
     * @param {String} cmd a command, '-' for a separator
     * @returns {Object} item config
     * @protected
     */
    createToolbarItem(cmd) {
        let me = this;

        if (cmd === '-') {
            return {ntype: 'component', cls: ['go-htmleditor-separator']}
        }

        const {icon, title, color, cls} = me.commands[cmd],
              text   = t(title),
              button = {
                  module : Button,
                  icon,
                  tooltip: text,
                  // a plugin's button gets an id and class to open its menu at
                  ...cls && {id: me.id + '__' + cmd},
                  cls    : ['go-htmleditor-btn', ...cls ? [cls] : []],
                  vdom   : {'aria-label': text, 'data-cmd': cmd}
              };

        // image: an upload button, the addon inserts the chosen images
        if (cmd === 'image') {
            return {...button, module: UploadButton, ui: 'ghost', buttonText: '', accept: 'image/*',
                cls: [...button.cls, 'go-htmleditor-upload']}
        }

        // attach: opens the file input it is for
        if (cmd === 'attach') {
            return {...button, handler: () => openInput(me, me.attachInputId)}
        }

        if (cmd === 'style') {
            return {...button, handler: () => me.onStyleClick()}
        }

        if (cmd === 'sourceEdit') {
            return {...button, handler: () => me.onSourceEditClick()}
        }

        if (cmd === 'imageFromFiles') {
            return {...button, handler: () => me.onImageFromFilesClick()}
        }

        // colour: opens the native colour picker of its input, which shows the colour below the icon
        if (color) {
            const id      = me.id + '__' + cmd,
                  inputId = id + '__input';

            return {
                ...button,
                id,
                cls    : [...button.cls, 'go-htmleditor-color'],
                // the input's own click bubbles up to the button: no second picker
                handler: data => data?.target?.id !== inputId && openInput(me, inputId)
            }
        }

        return button
    }

    afterSetLabelText(value, oldValue) {
        let node = this.labelNode;

        node.text      = value || '';
        node.removeDom = !value;
        this.update()
    }

    afterSetPlaceholder(value, oldValue) {
        this.editorNode['data-placeholder'] = value || null;
        this.update()
    }

    afterSetReadOnly(value, oldValue) {
        let me = this;

        // the toolbar stays in the DOM (hidden by CSS): the addon holds its nodes
        me.syncReadOnly();
        me.toggleCls('go-readonly', value)
    }

    /**
     * @summary Makes the editor node editable only while it holds this field's editor: text typed into a node
     * the addon has not filled yet (a move waits for the old window's editor) would be replaced by the value.
     * The addon sets it too: it unlocks the node when it fills it, before this vdom update lands.
     */
    syncReadOnly() {
        let me       = this,
            windowId = me.#editorWindowId;

        me.editorNode.contenteditable = windowId && !me.readOnly ? 'true' : 'false';
        me.update();
        me.syncAddonReadOnly()
    }

    /**
     * @summary Sends the readOnly flag to the addon, also while its editor is being created: that one got the
     * flag of its start. The addon ignores it without an instance.
     */
    syncAddonReadOnly() {
        let me       = this,
            windowId = me.#editorWindowId || me.#creatingWindowId;

        windowId && me.addon.setReadOnly({id: me.id, value: !!me.readOnly, windowId}).catch(() => {})
    }

    afterSetValue(value, oldValue) {
        super.afterSetValue(value, oldValue);

        let me       = this,
            windowId = me.#editorWindowId;

        // typed in that editor: it has the value already
        if (windowId && windowId !== me.#valueSource) {
            me.addon.setValue({id: me.id, value: value || '', windowId}).catch(() => {})
        }

        me.validateCls()
    }

    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        let me = this;

        me.#generation++;

        if (value) {
            me.createEditor()
        } else if (oldValue) {
            me.destroyEditor()
        }
    }

    /**
     * @summary Moved to another window while mounted (popout)
     */
    afterSetWindowId(value, oldValue) {
        super.afterSetWindowId(value, oldValue);

        let me = this;

        value && me.toolbarComponent && (me.toolbarComponent.windowId = value);

        // also while an editor is still being created in the old window: it is stale now
        if (oldValue) {
            me.#generation++;
            me.destroyEditor();
            me.mounted && me.createEditor()
        }
    }

    /**
     * @summary Creates the main thread editor in the field's window with the field's options and value.
     * @returns {Promise<void>}
     */
    async createEditor() {
        let me         = this,
            generation = me.#generation,
            {windowId} = me,
            previous   = me.#created,
            settle;

        me.#created = new Promise(resolve => settle = resolve);

        try {
            // a run still creating its editor in an old window (move, remount) closes it first: its last HTML
            // comes back before this editor exists, never later over what is typed here
            await previous;

            if (me.isDestroyed || !me.mounted || me.windowId !== windowId || generation !== me.#generation) {
                return
            }

            // not Neo.currentWorker.getAddon(): it caches per windowId, and a reloaded
            // tab keeps its windowId but not its addons. importAddon() is idempotent.
            await Neo.Main.importAddon({name: me.addonName, windowId});

            if (me.isDestroyed || !me.mounted || me.windowId !== windowId || generation !== me.#generation) {
                return
            }

            // a closing editor (popout) hands back its last HTML first: the new one starts with it
            await me.#closing;

            if (me.isDestroyed || !me.mounted || me.windowId !== windowId || generation !== me.#generation) {
                return
            }

            const sent = me.value || '';

            const creating = me.addon.createInstance({
                id      : me.id,
                labels  : me.getEditorLabels(),
                mentions: !!me.mentionPlugin,
                readOnly: !!me.readOnly,
                pasteImages: !!me.pasteImages,
                uploadImages: !!me.imageUpload,
                blobUrl : client.apiUrl + 'download.php?blob=',
                dropFiles: !!me.dropFiles,
                submitOnEnter: !!me.submitOnEnter,
                autoPunctuation: !!client.user?.auto_punctuation,
                token   : generation,
                value   : sent,
                windowId
            });

            // settles after the continuation below has set #editorWindowId
            me.#opening = creating.then(() => {}, () => {});
            me.#creatingWindowId = windowId;
            creating.finally(() => me.#creatingWindowId === windowId && (me.#creatingWindowId = null)).catch(() => {});

            if (await creating === false) {
                // the field's DOM was missing: no editor, the node stays locked
                return
            }

            if (generation === me.#generation && !me.isDestroyed) {
                me.#editorWindowId = windowId;
                // editable now that the addon filled the node (subclasses: the readOnly flag goes to the addon)
                me.syncReadOnly();

                // value set while the editor was being created
                (me.value || '') !== sent && me.addon.setValue({id: me.id, value: me.value || '', windowId}).catch(() => {});

                // uploads that finished while there was no editor
                me.#uploadedImages.forEach((blobId, token) =>
                    me.addon.setImageBlob({id: me.id, token, blobId, windowId}).catch(() => {}));

                // focus() asked before the editor existed, unless the user went into another field since
                // (a button, e.g. the one that swapped the editor, may keep the focus meanwhile)
                if (me.#pendingFocus) {
                    const {entry, restoreFrom} = me.#pendingFocus,
                          top     = FocusManager.history[windowId]?.[0],
                          focused = top !== entry && Neo.getComponent(top?.componentPath?.[0]);

                    me.#pendingFocus = null;
                    (focused instanceof Field && focused !== me) || me.focus({restoreFrom})
                }
            } else {
                // unmounted, moved or destroyed meanwhile: destroyEditor() did not know
                // this instance yet, remove it from its window
                me.#close(windowId, generation)
            }
        } catch (e) {
            e !== Neo.isDestroyed && console.error('HtmlField: editor failed', e)
        } finally {
            settle()
        }
    }

    /**
     * Takes the last HTML of the editor (the debounced sync may not have run)
     */
    destroyEditor() {
        let me       = this,
            windowId = me.#editorWindowId;

        me.#pendingFocus = null;

        if (!windowId) {
            return
        }

        me.#editorWindowId = null;
        me.syncReadOnly();
        me.#close(windowId)
    }

    /**
     * @summary Removes an editor from its window and takes its last HTML; `#closing` settles with true once it
     * is back, false when it never came.
     * @param {String} windowId
     * @param {Number|null} [token=null] only the instance of this createEditor() run (it may already be replaced)
     */
    #close(windowId, token = null) {
        let me = this;

        me.#closing = me.addon.destroyInstance({id: me.id, token, windowId}).then(html => {
            if (typeof html !== 'string') {
                // an instance of a stale run that is gone (never made, replaced) had nothing to hand back
                return token !== null
            }

            !me.isDestroyed && me.applyEditorValue(html, windowId);
            return true
        }).catch(() => false)
    }

    /**
     * @param {String} html
     * @param {String} windowId the editor it came from
     */
    applyEditorValue(html, windowId) {
        let me       = this,
            oldValue = me.value;

        if (html === (oldValue || '')) {
            return
        }

        me.#valueSource = windowId;
        me.value = html;
        me.#valueSource = null;

        me.fireUserChangeEvent(html, oldValue)
    }

    /**
     * @param {Object} data
     * @param {String} data.value
     */
    onHtmlChange(data) {
        let me = this;

        // events of an old window's editor
        if (data.id === me.id && me.#editorWindowId) {
            me.isTouched = true;
            me.applyEditorValue(data.value, me.#editorWindowId)
        }
    }

    /**
     * @summary Enter in the editor (submitOnEnter): fires "submit" with the editor's HTML.
     * @param {Object} data
     * @param {String} data.id
     */
    onHtmlSubmit(data) {
        let me = this;

        if (data.id === me.id && me.submitOnEnter && !me.readOnly) {
            me.fire('submit', {component: me, value: me.value || ''})
        }
    }

    /**
     * @summary Ctrl/Cmd+Enter in the editor: fires "ctrlenter" with the editor's HTML (6.8 go.form.HtmlEditor).
     * @param {Object} data
     * @param {String} data.id
     */
    onHtmlCtrlEnter(data) {
        let me = this;

        // not from an old window's editor that is still closing
        if (data.id === me.id && me.#editorWindowId && !me.readOnly) {
            me.fire('ctrlenter', {component: me, value: me.value || ''});
            // GOUI Form: Ctrl/Cmd+Enter saves the form dialog the editor is in
            me.up({isFormDialog: true})?.submit()
        }
    }

    /**
     * @summary Files dropped on the editor (dropFiles): uploads them and fires "filesDropped" with the blobs that made it.
     * @param {Object} data
     * @param {String} data.id
     * @param {File[]} data.files
     */
    onHtmlDropFiles(data) {
        let me = this;

        if (data.id !== me.id || !me.dropFiles || !data.files?.length) {
            return
        }

        const userId = client.session?.userId,
              upload = Promise.all(data.files.map(file => uploader.upload(file, {component: me}).catch(e => {
            if (!Uploader.isAbort(e)) {
                console.error(e);
                me.isDestroyed || notifyError(me, new Error(t('Failed to upload {name}').replace('{name}', file.name)))
            }
            return null
        }))).then(blobs => {
            // the account switched before the whole drop settled: earlier blobs belong to the previous one
            blobs = userId === client.session?.userId ? blobs.filter(Boolean) : [];
            blobs.length && !me.isDestroyed && me.fire('filesDropped', {component: me, blobs})
        });

        me.uploads.add(upload);
        upload.finally(() => me.uploads.delete(upload))
    }

    /**
     * Images the addon inserted (paste, drop, image button): upload them
     * @param {Object} data
     * @param {File[]} data.files
     * @param {String[]} data.tokens the images' data-upload, see GO.main.addon.HtmlEditor.setImageBlob()
     */
    onHtmlFiles(data) {
        let me = this;

        if (data.id !== me.id || !me.imageUpload || !data.files?.length) {
            return
        }

        const upload = Promise.all(data.files.map((file, i) => me.uploadInsertedImage(file, data.tokens[i])));

        me.uploads.add(upload);
        upload.finally(() => me.uploads.delete(upload))
    }

    /**
     * Uploads one image and tells the editor its blob (null when the upload failed)
     * @param {File} file
     * @param {String} token
     * @returns {Promise<void>}
     */
    async uploadInsertedImage(file, token) {
        let me     = this,
            blobId = null;

        try {
            const blob = await uploader.upload(file, {component: me});

            blobId = blob.blobId || blob.id
        } catch (e) {
            if (!Uploader.isAbort(e)) {
                console.error(e);
                me.isDestroyed || notifyError(me, new Error(t('Failed to upload {name}').replace('{name}', file.name)))
            }
        }

        if (me.isDestroyed) {
            return
        }

        me.#uploadedImages.set(token, blobId);

        // the current editor, also after a popout; the addon sends the new HTML back as htmlChange
        const windowId = me.#editorWindowId;
        windowId && await me.addon.setImageBlob({id: me.id, token, blobId, windowId}).catch(() => {})
    }

    /**
     * @summary Focuses the editor, or does once it is ready (the addon still mounting it)
     * @param {Object|String} [data={}] neo's focus() options: only restoreFrom is used, the id of a departing
     *     component handing the focus back (revertFocusOnDeparture()): focus the editor only if the focus got lost meanwhile
     */
    focus(data={}) {
        let {windowId}    = this,
            {restoreFrom} = Neo.isObject(data) ? data : {};

        if (!this.#editorWindowId) {
            this.#pendingFocus = {entry: FocusManager.history[windowId]?.[0], restoreFrom};
            return
        }

        this.addon.focus({id: this.id, restoreFrom, windowId}).catch(() => {})
    }

    /**
     * @summary The toolbar's "Add from GroupOffice": inserts images picked in the files module as blob images
     * (<img data-blob-id>, like uploaded ones), at the caret.
     * @returns {Promise<void>}
     * @protected
     */
    async onImageFromFilesClick() {
        let me = this;

        if (me.readOnly || me.disabled) {
            return
        }

        // flush() and the composer's send wait for it: a save right after Ok must not miss the images
        const pick = selectFileBlobs({appName: me.appName, windowId: me.windowId,
            title: t('Insert image in the text'), extensions: IMAGE_EXTENSIONS});

        me.uploads.add(pick);

        try {
            const blobs = await pick;

            blobs && !me.isDestroyed && await me.insertHtml(blobs.map(({blobId, name}) => '<img style="max-width: 100%" src="'
                + escapeHtml(client.apiUrl + 'download.php?blob=' + encodeURIComponent(blobId)) + '" data-blob-id="'
                + escapeHtml(blobId) + '" alt="' + escapeHtml(name || '') + '">').join(''))
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        } finally {
            me.uploads.delete(pick)
        }
    }

    /**
     * Inserts HTML at the caret, e.g. an image
     * @param {String} html trusted markup: escape values put in it
     * @returns {Promise<void>}
     */
    async insertHtml(html) {
        let windowId = this.#editorWindowId;

        windowId && await this.addon.insertHtml({id: this.id, html, windowId}).catch(() => {})
    }

    /**
     * Inserts plain text at the caret (ExtJS insertAtCursor), e.g. a template tag
     * @param {String} text
     * @returns {Promise<void>}
     */
    async insertText(text) {
        let windowId = this.#editorWindowId;

        windowId && await this.addon.insertText({id: this.id, text, windowId}).catch(() => {})
    }

    /**
     * HTML is a string: a form's reset() without a value for the field sets null, which non-nullable
     * string properties refuse (a new e-mail template without a body: "body: Invalid value")
     * @returns {String}
     */
    getSubmitValue() {
        return this.value ?? ''
    }

    /**
     * A null baseline ({value: null} config) is '' too, as the submit value
     * @returns {Boolean}
     */
    get isDirty() {
        return this.getSubmitValue() !== (this.originalConfig.value ?? '')
    }

    /**
     * Latest HTML straight from the editor, including typing the debounced sync
     * has not sent yet, after running image uploads. Use before saving.
     * @returns {Promise<String>}
     */
    async flush() {
        await Promise.allSettled([...this.uploads]);

        let me       = this,
            windowId = me.#editorWindowId;

        if (windowId) {
            const html = await me.addon.getValue({id: me.id, windowId}).catch(() => null);

            typeof html === 'string' && me.applyEditorValue(html, windowId)
        }

        return me.value || ''
    }

    /**
     * @summary Replaces the content only when the editor still holds `expected`, checked and changed in one step
     * of the editor, so a keystroke can't get lost in between (e.g. clearing the sent text of a chat message:
     * `flush()`, send, then `replaceIfUnchanged(sentHtml)`; on false compute the rest from the returned value
     * and try again).
     * @param {String} expected HTML from flush()
     * @param {Object} [options]
     * @param {String} [options.value=''] the new HTML
     * @param {String} [options.text=''] plain text typed at its end, the caret stays behind it
     * @returns {Promise<{replaced: Boolean, value: String}>} value: the field's HTML after the call; rejects when
     * the editor did not answer (window gone, an editor without replaceValue such as MarkdownField's)
     */
    async replaceIfUnchanged(expected, {value = '', text = ''} = {}) {
        let me = this;

        let closing, opening, closed;

        // an editor closing (popout, unmount) still hands back its last HTML, one opening may already take
        // keystrokes; either can start while waiting
        while (closing !== me.#closing || opening !== me.#opening) {
            closing = me.#closing;
            opening = me.#opening;
            closed  = await closing;
            await opening
        }

        const windowId = me.#editorWindowId;

        if (!windowId) {
            // the closed editor's last contents never came back: the value may miss what was typed
            if (closed === false) {
                throw new Error('HtmlEditor: the closed editor did not hand back its content')
            }

            const replaced = (me.value || '') === (expected || '');

            // lines like the mounted editor appends them
            replaced && (me.value = value + escapeHtml(text).replace(/\n/g, '<br>'));
            return {replaced, value: me.value || ''}
        }

        const result = await me.addon.replaceValue({id: me.id, expected, value, text, windowId});

        if (!result) {
            throw new Error('HtmlEditor: the editor is gone')
        }

        if (windowId === me.#editorWindowId) {
            me.applyEditorValue(result.value, windowId)
        } else {
            // closed during the call: its last HTML, read after the replace, is the value
            if (await me.#closing === false) {
                throw new Error('HtmlEditor: the closed editor did not hand back its content')
            }
        }

        return {replaced: result.replaced, value: me.value || ''}
    }

    isEmpty() {
        return !this.value
    }

    isValid() {
        return !(this.required && this.isEmpty())
    }

    validate(silent = true) {
        let valid = this.isValid();

        silent || this.validateCls(true);

        return valid
    }

    /**
     * @param {Boolean} [force] mark even when not touched
     */
    validateCls(force = false) {
        let me      = this,
            invalid = !me.isValid() && (force || me.isTouched);

        me.cls.includes('go-invalid') !== invalid && me.toggleCls('go-invalid', invalid)
    }

    afterSetIsTouched(value, oldValue) {
        super.afterSetIsTouched(value, oldValue);
        this.validateCls()
    }

    /**
     * @summary Destroys the child components with the field.
     */
    destroy(...args) {
        this.destroyEditor();
        this.toolbarComponent?.destroy();
        super.destroy(...args)
    }
}

export default Neo.setupClass(HtmlEditor);
