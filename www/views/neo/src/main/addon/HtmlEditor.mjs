import Base      from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';
import DomAccess from '../../../node_modules/neo.mjs/src/main/DomAccess.mjs';
import DomEvents from '../../../node_modules/neo.mjs/src/main/DomEvents.mjs';
import {MIN_RESIZE, TABLE_LIMITS, applyTable, readTable, resizeElement} from '../htmlEditorTable.mjs';
import {isSubmitEnter, punctuationKey} from '../htmlEditorKeys.mjs';

/**
 * Main thread side of GO.form.HtmlEditor: the contenteditable editor and
 * its toolbar commands (document.execCommand needs the live selection, so the
 * commands run here, not in the App worker).
 *
 * Loaded lazily per window by the field:
 *     await Neo.Main.importAddon({name: 'WS/HtmlEditor', windowId})
 * neo resolves "WS/" to views/neo/src/main/addon/ (Neo.Main.importAddonModule).
 *
 * The field renders the DOM (toolbar buttons with data-cmd, an empty editor and
 * an empty link bar); this addon owns the editor's content and the link bar's
 * children, which the field's vdom never describes.
 *
 * The App worker gets the HTML as a custom DOM event "htmlChange" (debounced
 * on input, immediately on blur and before a command).
 *
 * With uploadImages, pasted, dropped or chosen (toolbar file input) images are
 * inserted at once with an object URL and a data-upload token, and go to the worker
 * as "htmlFiles" {files, tokens}. The worker uploads them and calls setImageBlob():
 * the image then gets data-blob-id and the blob's download URL (GOUI HtmlField
 * "insertimage"). The server attaches the blobs it finds in the HTML (Blob::parse()).
 *
 * Chat composer: with submitOnEnter, Enter (not Shift+Enter, not while the mention
 * suggestions show; while they are asked it waits for the answer) sends the HTML and then "htmlSubmit"; with dropFiles, files dropped
 * on the editor go to the worker as "htmlDropFiles" {files} instead of into the text.
 * Ctrl/Cmd+Enter sends the HTML and then "htmlCtrlEnter" (always, not only with submitOnEnter).
 * A picked mention is reported as "mentionPick" {value, display}.
 */

/** commands with an on/off state shown on their button */
const STATE_COMMANDS = ['bold', 'italic', 'underline', 'strikeThrough', 'insertOrderedList', 'insertUnorderedList',
    'justifyLeft', 'justifyCenter', 'justifyRight'];

/** blocks of the "style" menu (GOUI HtmlField styles) */
const BLOCKS = ['div', 'h1', 'h2', 'h3', 'h4', 'pre'];

/** elements dropped by setValue(): content comes from the server, but never runs code in the editor; svg and math
 * because their animation elements (<set>, <animate>) change an attribute after the URL check; the raw-text and
 * template elements because their content isn't checked (querySelectorAll() doesn't see it) */
const UNSAFE_TAGS = 'script,style,iframe,object,embed,link,meta,base,form,frame,frameset,svg,math,noscript,noembed,noframes,template,xmp,plaintext';

/** URL schemes a link may use */
const LINK_SCHEME = /^(https?:|mailto:|tel:|\/|#)/i;

const URL_ATTRIBUTES = ['href', 'src', 'action', 'formaction', 'xlink:href', 'background', 'poster', 'srcset'];

/**
 * Allowlist, not a blacklist: browsers ignore control characters and whitespace
 * inside a scheme ("java&#10;script:"), so strip them before looking at it.
 * @param {String} value attribute value
 * @param {Boolean} image src: also inline images and mail parts
 * @returns {Boolean}
 */
function isSafeUrl(value, image) {
    const url = String(value).replace(/[\u0000-\u0020\u007f-\u009f]+/g, '');

    // no scheme: relative URL ("a/b", "?x", "#y")
    if (!/^[^/?#]*:/.test(url)) {
        return true
    }

    return LINK_SCHEME.test(url) || (image && /^(data:image\/(png|gif|jpe?g|webp);|cid:)/i.test(url))
}

/** numbers the images of insertImages() */
let uploadToken = 0;

/** ms after the last input before the value goes to the worker */
const SYNC_DELAY = 300;

/**
 * "@name" right before the caret, after a space or at the start of the text. A search text, not the
 * inserted mention: Unicode words of a display name separated by one space ("@Jiří", "@Jane D", more words
 * only in the chat composer, see checkMention()); the
 * first word must follow the "@" ("@ noon" is none). Words need a separator between them: no
 * catastrophic backtracking.
 */
const MENTION = /(?:^|[\s\u00a0])@((?:[\p{L}\p{N}\p{M}_.'-]+(?:[ \u00a0][\p{L}\p{N}\p{M}_.'-]+)*[ \u00a0]?)?)$/u;

class HtmlEditor extends Base {
    static config = {
        className: 'GO.main.addon.HtmlEditor',
        // no library files to load
        preloadFilesDelay: false,
        remote: {
            app: [
                'createInstance',
                'destroyInstance',
                'focus',
                'formatBlock',
                'getValue',
                'insertHtml',
                'insertText',
                'replaceValue',
                'setImageBlob',
                'setReadOnly',
                'setValue',
                'showMentions'
            ]
        }
    }

    /**
     * field id → {root, editor, linkBar, linkInput, range, timer, labels, listeners,
     * mentions, mention, mentionMenu, mentionItems, mentionActive, mentionSuppress, mentionPending, mentionSubmit,
     * mentionRequest}
     * @member {Object} map={}
     */
    map = {}

    /**
     * Number of the last "mentionQuery" of all editors: an answer to an editor that was
     * removed and created again under its id matches no newer lookup
     * @member {Number} mentionRequests=0
     */
    mentionRequests = 0

    construct(config) {
        super.construct(config);

        document.addEventListener('selectionchange', () => this.onSelectionChange())
    }

    /**
     * @summary Creates the editor in the field's DOM node.
     * @param {Object} data
     * @param {String} data.id      field id; editor = id + '__editor'
     * @param {String} data.value   HTML
     * @param {Object} data.labels  translated texts for the link bar
     * @param {Number} [data.token] identifies this instance for destroyInstance()
     * @param {Boolean} [data.mentions] "@name" asks the worker for suggestions ("mentionQuery"), see showMentions()
     * @param {Boolean} [data.pasteImages] pasted image files become data: images
     * @param {Boolean} [data.uploadImages] pasted, dropped and chosen images go to the worker for upload ("htmlFiles")
     * @param {String} [data.blobUrl] download URL of a blob without its id ("…/download.php?blob=")
     * @param {Boolean} [data.submitOnEnter] Enter sends "htmlSubmit", Shift+Enter adds a line
     * @param {Boolean} [data.dropFiles] dropped files go to the worker ("htmlDropFiles"), not into the text
     * @param {Boolean} [data.autoPunctuation] capital after ". ", "! ", "? " and Enter (user setting auto_punctuation)
     * @returns {Boolean} false when the field's DOM is missing
     */
    createInstance({id, value = '', labels = {}, readOnly = false, token = null, mentions = false, pasteImages = false, uploadImages = false, blobUrl = '', submitOnEnter = false, dropFiles = false, autoPunctuation = false}) {
        let me   = this,
            root = DomAccess.getElement(id);

        if (me.map[id]) {
            me.destroyInstance({id})
        }

        if (!root) {
            console.warn('HtmlEditor: node not found', id);
            return false
        }

        const item = me.map[id] = {
            blobUrl,
            // punctuationKey() state, null when the user setting is off; capNext is set by fill() and clicks
            capitals : autoPunctuation ? {capNext: false, lastKey: null} : null,
            id,
            editor   : DomAccess.getElement(id + '__editor'),
            labels,
            linkBar  : DomAccess.getElement(id + '__linkbar'),
            listeners: [],
            mention  : null,
            mentions,
            objectUrls: new Set(),
            range    : null,
            root,
            submitOnEnter,
            timer    : null,
            token
        };

        me.fill(item.editor, value, blobUrl);
        me.resetCapitals(item);
        // the field renders the node locked until it is filled; unlocked here, in the same step as the
        // toolbar, not later by the field's vdom update: a command or focus in between would miss the editor
        me.setReadOnly({id, value: readOnly});
        me.buildLinkBar(item);
        me.buildTableBar(item);

        const on = (el, type, fn, options) => {
            el.addEventListener(type, fn, options);
            item.listeners.push(() => el.removeEventListener(type, fn, options))
        };

        on(item.editor, 'input', () => me.onInput(id));
        on(item.editor, 'blur', e => {
            me.hideMentions(item);
            // the resize handle took the focus
            e.relatedTarget !== item.resize?.handle && me.hideResize(item);
            me.sync(id)
        });
        // resize handle on a clicked image or table (legacy HtmlEditorImageResize, NEWTablePlugin)
        on(item.editor, 'click', e => me.onEditorClick(item, e));
        // the caret moved: what was typed before it no longer says whether a sentence starts
        on(item.editor, 'mousedown', () => me.resetCapitals(item));
        // the handle follows its image when the editor or the page scrolls
        on(document, 'scroll', () => me.positionResize(item), true);
        on(window, 'resize', () => me.positionResize(item));
        on(item.editor, 'keydown', e => me.onKeyDown(id, e));
        if (dropFiles) {
            on(item.editor, 'dragover', e => {
                if (me.hasImages(e.dataTransfer) && item.editor.contentEditable !== 'false') {
                    e.preventDefault();
                    root.classList.add('go-dragover')
                }
            });
            on(item.editor, 'dragleave', () => root.classList.remove('go-dragover'));
            on(item.editor, 'drop', e => me.onDropFiles(id, e))
        }
        if (uploadImages) {
            on(item.editor, 'paste', e => me.onImageFiles(id, e, e.clipboardData));
            if (!dropFiles) {
                on(item.editor, 'dragover', e => me.hasImages(e.dataTransfer) && e.preventDefault());
                on(item.editor, 'drop', e => me.onImageFiles(id, e, e.dataTransfer))
            }
            // the toolbar's image button: an UploadButton with its file input (GO.form.HtmlEditor)
            on(root, 'change', e => e.target.matches?.('.go-htmleditor-upload input[type="file"]') && me.onFileInput(id, e.target))
        } else if (pasteImages) {
            on(item.editor, 'paste', e => me.onPasteImages(id, e))
        }
        // on the root, which neo keeps while the field lives: toolbar nodes may get re-rendered
        const inToolbar = e => e.target.closest?.('.go-htmleditor-toolbar');

        on(root, 'mousedown', e => {
            // keep the editor's selection: a toolbar click must not focus the button
            if (inToolbar(e) && e.target.closest('[data-cmd]') && e.target.tagName !== 'INPUT') {
                e.preventDefault()
            }
        });
        on(root, 'click', e => inToolbar(e) && me.onToolbarClick(id, e));
        on(root, 'input', e => inToolbar(e) && me.onColorInput(id, e));

        me.updateToolbar(id);

        return true
    }

    /**
     * @summary Removes the editor's listeners and floating parts and returns its last HTML.
     * @param {Object} data
     * @param {String} data.id
     * @param {Number} [data.token] only this instance: a late cleanup must not hit a newer editor
     * @returns {String|null} the last HTML, the worker may not have it yet
     */
    destroyInstance({id, token = null}) {
        const item = this.map[id];

        if (!item || (token !== null && item.token !== token)) {
            return null
        }

        clearTimeout(item.timer);
        item.listeners.forEach(off => off());
        item.mentionMenu?.remove();
        item.resize?.frame.remove();
        delete this.map[id];
        // a keystroke after the HTML is read would be lost: a stale instance may sit on a remounted node
        item.editor.contentEditable = 'false';

        const html = this.readValue(item);

        // images still uploading lose their object URL: the HTML keeps them, a new editor drops them
        item.objectUrls.forEach(url => URL.revokeObjectURL(url));

        return html
    }

    /**
     * @param {Object} data
     * @param {String} data.id
     * @param {String} [data.restoreFrom] id of a departing component that hands the focus back:
     *     focus only if the focus got lost (as neo's DomAccess.focus() does)
     */
    focus({id, restoreFrom}) {
        if (restoreFrom) {
            return DomAccess.settleFocusDeparture(restoreFrom).then(lost => {
                lost() && this.map[id]?.editor.focus()
            })
        }

        this.map[id]?.editor.focus()
    }

    /**
     * @param {Object} data
     * @param {String} data.id
     * @returns {String|null}
     */
    getValue({id}) {
        const item = this.map[id];
        return item ? this.readValue(item) : null
    }

    /**
     * Inserts plain text at the last caret position (ExtJS HtmlEditor insertAtCursor), at the
     * end when the editor never had the caret
     * @param {Object} data
     * @param {String} data.id
     * @param {String} data.text
     * @returns {Boolean} false when the browser did not insert it (e.g. read-only)
     */
    insertText({id, text}) {
        const item = this.map[id];

        if (!item) {
            return false
        }

        this.restoreRange(item);

        if (!item.range) {
            const selection = getSelection();
            selection.selectAllChildren(item.editor);
            selection.collapseToEnd()
        }

        // insertText keeps the browser's undo stack
        const inserted = document.execCommand('insertText', false, String(text ?? ''));
        this.saveRange(item);
        this.sync(id);
        return inserted
    }

    /**
     * Inserts HTML at the last caret position, at the end when the editor never had the caret (insertText())
     * @param {Object} data
     * @param {String} data.id
     * @param {String} data.html built by the worker, values escaped (GO.form.HtmlEditor#insertHtml())
     * @returns {Boolean} false when the browser did not insert it (e.g. read-only)
     */
    insertHtml({id, html}) {
        const item = this.map[id];

        if (!item) {
            return false
        }

        this.restoreRange(item);

        if (!item.range) {
            const selection = getSelection();
            selection.selectAllChildren(item.editor);
            selection.collapseToEnd()
        }

        // insertHTML keeps the browser's undo stack
        const inserted = document.execCommand('insertHTML', false, String(html ?? ''));
        this.saveRange(item);
        this.sync(id);
        return inserted
    }

    /**
     * @param {Object} data
     * @param {String} data.id
     * @param {Boolean} data.value
     */
    setReadOnly({id, value}) {
        const item = this.map[id];

        item && (item.editor.contentEditable = value ? 'false' : 'true')
    }

    /**
     * @param {Object} data
     * @param {String} data.id
     * @param {String} data.value HTML
     */
    setValue({id, value}) {
        const item = this.map[id];

        if (item && this.readValue(item) !== (value || '')) {
            clearTimeout(item.timer);
            // the "@name" and an Enter held for it belong to the replaced text
            this.hideMentions(item);
            this.fill(item.editor, value, item.blobUrl);
            this.resetCapitals(item);
            this.updateToolbar(id)
        }
    }

    /**
     * @summary Replaces the content only when it is still `expected`, in one step of the main thread: no keystroke
     * can land between the check and the change (a getValue() and a setValue() of the App worker leave a gap).
     * The text is typed at the end of the new content, where the caret then stays; into an editor without the focus
     * it is appended as lines, the focus stays where the user is.
     * @param {Object} data
     * @param {String} data.id
     * @param {String} data.expected HTML the editor must hold (getValue())
     * @param {String} [data.value=''] HTML
     * @param {String} [data.text=''] plain text
     * @returns {{replaced: Boolean, value: String}|null} value: the HTML now in the editor; null without the editor
     */
    replaceValue({id, expected, value = '', text = ''}) {
        const item = this.map[id];

        if (!item) {
            return null
        }

        if (this.readValue(item) !== (expected || '')) {
            return {replaced: false, value: this.readValue(item)}
        }

        this.setValue({id, value});

        // the range of the old content is gone
        text && (item.range = null);

        if (!text || !item.editor.contains(document.activeElement) || !this.insertText({id, text})) {
            if (text) {
                // one node: a long paste as separate append() arguments would exceed the argument limit
                const fragment = document.createDocumentFragment();

                String(text).split('\n').forEach((line, i) => {
                    i && fragment.append(document.createElement('br'));
                    fragment.append(line)
                });
                item.editor.append(fragment)
            }
            this.sync(id)
        }

        return {replaced: true, value: this.readValue(item)}
    }

    /**
     * Replaces the editor content. The HTML is parsed into an inert document
     * first; elements and attributes that could run code are removed.
     * @param {HTMLElement} editor
     * @param {String} html
     * @param {String} [blobUrl] images with data-blob-id show that blob (GOUI saves them with
     * the object URL of the upload, which is gone after a reload)
     */
    fill(editor, html, blobUrl = '') {
        const doc = new DOMParser().parseFromString('<body>' + (html || '') + '</body>', 'text/html');

        doc.body.querySelectorAll(UNSAFE_TAGS).forEach(el => el.remove());
        // custom elements (a name with "-"): a registered one runs its own code once connected (neo's element-loader)
        doc.body.querySelectorAll('*').forEach(el => el.localName.includes('-') && el.remove());
        doc.body.querySelectorAll('*').forEach(el => {
            [...el.attributes].forEach(attr => {
                const name = attr.name.toLowerCase();

                if (name.startsWith('on') ||
                    (URL_ATTRIBUTES.includes(name) && !isSafeUrl(attr.value, name === 'src'))) {
                    el.removeAttribute(attr.name)
                }
            })
        });

        blobUrl && doc.body.querySelectorAll('img[data-blob-id]').forEach(img => {
            const src = img.getAttribute('src') || '';

            if (!src || /^blob:/i.test(src.trim())) {
                img.setAttribute('src', blobUrl + encodeURIComponent(img.dataset.blobId))
            }
        });

        // one node: a long text as separate arguments would exceed the argument limit
        const fragment = document.createDocumentFragment();

        doc.body.childNodes.forEach(node => fragment.append(document.importNode(node, true)));
        editor.replaceChildren(fragment)
    }

    /**
     * @param {DataTransfer|null} transfer
     * @returns {Boolean}
     */
    hasImages(transfer) {
        return !!transfer && [...transfer.types || []].includes('Files')
    }

    /**
     * Pasted or dropped image files are uploaded (createInstance() with uploadImages).
     * Other content is pasted / dropped as usual.
     * @param {String} id
     * @param {ClipboardEvent|DragEvent} e
     * @param {DataTransfer|null} transfer
     */
    onImageFiles(id, e, transfer) {
        const item   = this.map[id],
              images = [...transfer?.files || []].filter(file => file.type.startsWith('image/'));

        // pasted HTML with an image rendering (Word, a web page) pastes as usual: its text must not get lost (pasteImages too)
        if (!item || !images.length || item.editor.contentEditable === 'false'
            || (e.type === 'paste' && [...transfer.types || []].includes('text/html'))) {
            return
        }

        e.preventDefault();
        // the files change the draft without an input event: an Enter held for a mention lookup must not send it
        item.mentionSubmit = false;

        if (e.type === 'drop') {
            this.setCaretFromPoint(item, e.clientX, e.clientY)
        } else {
            this.saveRange(item)
        }

        this.insertImages(id, images)
    }

    /**
     * @summary Dropped files go to the worker as attachments ("htmlDropFiles"), not into the text.
     * @param {String} id
     * @param {DragEvent} e
     */
    onDropFiles(id, e) {
        const item  = this.map[id],
              files = [...e.dataTransfer?.files || []];

        item?.root.classList.remove('go-dragover');

        if (!item || !files.length || item.editor.contentEditable === 'false') {
            return
        }

        e.preventDefault();
        // the files go with the draft: an Enter held for a mention lookup must not send it without them
        item.mentionSubmit = false;
        // an upload area around the editor (enableDragDrop) must not upload them again
        e.stopPropagation();
        // ...but its drag state (highlight, hover timer) ends with the drop: DragDrop finishes on dragend
        document.dispatchEvent(new Event('dragend'));

        // File objects survive postMessage (structured clone)
        DomEvents.sendMessageToApp({
            id,
            path : DomEvents.getPathFromElement(item.root).map(el => DomEvents.getTargetData(el)),
            type : 'htmlDropFiles',
            files
        })
    }

    /**
     * Files chosen with the toolbar's image button
     * @param {String} id
     * @param {HTMLInputElement} input
     */
    onFileInput(id, input) {
        const item   = this.map[id],
              images = [...input.files || []].filter(file => file.type.startsWith('image/'));

        // the same file can be chosen again
        input.value = '';

        if (item && images.length && item.editor.contentEditable !== 'false') {
            this.insertImages(id, images)
        }
    }

    /**
     * Puts the caret where something was dropped
     * @param {Object} item
     * @param {Number} x
     * @param {Number} y
     */
    setCaretFromPoint(item, x, y) {
        let range = null;

        if (document.caretPositionFromPoint) {
            const pos = document.caretPositionFromPoint(x, y);

            if (pos) {
                range = document.createRange();
                range.setStart(pos.offsetNode, pos.offset)
            }
        } else if (document.caretRangeFromPoint) {
            range = document.caretRangeFromPoint(x, y)
        }

        if (range && item.editor.contains(range.startContainer)) {
            const selection = getSelection();

            range.collapse(true);
            item.range = range;
            // insertImages() takes the live selection first
            item.editor.focus();
            selection.removeAllRanges();
            selection.addRange(range)
        }
    }

    /**
     * Inserts the images at the caret (at the end when the editor never had it) and
     * sends them to the worker for upload
     * @param {String} id
     * @param {File[]} files
     */
    insertImages(id, files) {
        const me     = this,
              item   = me.map[id],
              tokens = [];

        // the live caret when the editor still has it, the last saved one otherwise
        me.saveRange(item);
        me.restoreRange(item);

        if (!item.range || !item.editor.contains(item.range.startContainer)) {
            const selection = getSelection();
            selection.selectAllChildren(item.editor);
            selection.collapseToEnd()
        }

        files.forEach(file => {
            const url   = URL.createObjectURL(file),
                  token = `${id}-${++uploadToken}`;

            item.objectUrls.add(url);
            tokens.push(token);

            // insertImage keeps the browser's undo stack; insertHTML would copy computed styles onto the image
            document.execCommand('insertImage', false, url);

            const img = [...item.editor.querySelectorAll('img')].find(el => el.getAttribute('src') === url);

            if (img) {
                img.alt            = file.name || '';
                img.dataset.upload = token;
                img.setAttribute('style', 'max-width: 100%; height: auto;')
            }
        });

        me.saveRange(item);

        // File objects survive postMessage (structured clone)
        DomEvents.sendMessageToApp({
            id,
            path : DomEvents.getPathFromElement(item.root).map(e => DomEvents.getTargetData(e)),
            type : 'htmlFiles',
            files,
            tokens
        });

        me.sync(id)
    }

    /**
     * An image of insertImages() was uploaded: it shows the blob from now on. Without a
     * blobId (failed or aborted upload) the image is removed.
     * @param {Object} data
     * @param {String} data.id
     * @param {String} data.token
     * @param {String|null} data.blobId
     */
    setImageBlob({id, token, blobId}) {
        const item = this.map[id];

        if (!item) {
            return
        }

        item.editor.querySelectorAll('img[data-upload]').forEach(img => {
            if (img.dataset.upload !== token) {
                return
            }

            const url = img.getAttribute('src');

            if (blobId) {
                img.src = item.blobUrl + encodeURIComponent(blobId);
                img.dataset.blobId = blobId;
                img.removeAttribute('data-upload')
            } else {
                img.remove();
                // the draft lost the image without an input event: an Enter held for a mention lookup must not send it
                item.mentionSubmit = false
            }

            if (item.objectUrls.has(url)) {
                URL.revokeObjectURL(url);
                item.objectUrls.delete(url)
            }
        });

        this.sync(id)
    }

    /**
     * Pasted image files (no HTML on the clipboard) become data: images at the caret
     * (createInstance() with pasteImages)
     * @param {String} id
     * @param {ClipboardEvent} e
     */
    onPasteImages(id, e) {
        const data  = e.clipboardData,
              files = [...data?.files || []].filter(file => /^image\/(png|gif|jpe?g|webp)$/i.test(file.type));

        if (!files.length || data.types.includes('text/html')) {
            return
        }

        e.preventDefault();
        // the images are inserted later (FileReader): an Enter held for a mention lookup must not send before
        this.map[id] && (this.map[id].mentionSubmit = false);

        files.forEach(file => {
            const reader = new FileReader();

            reader.onload = () => {
                const item = this.map[id];

                if (item && typeof reader.result === 'string') {
                    item.editor.focus();
                    document.execCommand('insertImage', false, reader.result);
                    this.scheduleSync(id)
                }
            };

            reader.readAsDataURL(file)
        })
    }

    /**
     * @param {Object} item
     * @returns {String} '' for an editor without content
     */
    readValue(item) {
        const {editor} = item;

        if (!editor.textContent.trim() && !editor.querySelector('img,hr,table,li')) {
            return ''
        }

        return editor.innerHTML
    }

    scheduleSync(id) {
        const item = this.map[id];

        if (item) {
            clearTimeout(item.timer);
            item.timer = setTimeout(() => this.sync(id), SYNC_DELAY)
        }
    }

    /**
     * Sends the HTML to the field in the App worker
     * @param {String} id
     */
    sync(id) {
        const item = this.map[id];

        if (!item) {
            return
        }

        clearTimeout(item.timer);
        item.timer = null;

        DomEvents.sendMessageToApp({
            id,
            path : DomEvents.getPathFromElement(item.root).map(e => DomEvents.getTargetData(e)),
            type : 'htmlChange',
            value: this.readValue(item)
        })
    }

    /**
     * Restores the editor selection saved before a toolbar control took focus
     * @param {Object} item
     */
    restoreRange(item) {
        item.editor.focus();

        if (item.range) {
            const selection = getSelection();
            selection.removeAllRanges();
            selection.addRange(item.range)
        }
    }

    /**
     * @param {String} id
     * @param {String} cmd
     * @param {*} [value]
     */
    exec(id, cmd, value) {
        const item = this.map[id];

        // insertOrderedList & co. need a block to work on
        if (!item.editor.firstChild) {
            document.execCommand('defaultParagraphSeparator', false, 'p')
        }

        document.execCommand('styleWithCSS', false, cmd === 'foreColor' || cmd === 'backColor');
        document.execCommand(cmd === 'backColor' ? 'hiliteColor' : cmd, false, value);

        this.updateToolbar(id);
        this.sync(id)
    }

    /**
     * @summary Runs the command of a clicked toolbar button; the link bar, mention, colour pickers and the emoji menu keep the caret.
     * @param {String} id
     * @param {MouseEvent} e
     */
    onToolbarClick(id, e) {
        const item   = this.map[id],
              button = e.target.closest('[data-cmd]');

        if (!button || button.tagName === 'INPUT' || button.disabled) {
            return
        }

        const {cmd} = button.dataset;

        if (cmd === 'createLink') {
            this.showLinkBar(id)
        } else if (cmd === 'mention') {
            this.restoreRange(item);
            this.startMention(id)
        } else if (cmd === 'insertTable') {
            this.showTableBar(id)
        } else if (cmd === 'increaseFontSize' || cmd === 'decreaseFontSize') {
            this.restoreRange(item);
            this.adjustFontSize(id, cmd === 'increaseFontSize' ? 1 : -1)
        } else if (cmd === 'code') {
            this.restoreRange(item);
            this.toggleCode(id)
        } else if (['foreColor', 'backColor', 'emoji', 'style', 'image', 'attach', 'sourceEdit'].includes(cmd)) {
            // the worker opens the colour picker, the file choosers, the emoji and style menus and the source dialog
            this.saveRange(item)
        } else {
            this.restoreRange(item);
            this.exec(id, cmd)
        }
    }

    /**
     * @summary Inline code (GOUI HtmlField "code"): wraps the selection in <code>, or unwraps the <code> at the caret.
     * An empty selection gets a <code> with a zero-width space and the caret inside it, as GOUI.
     * @param {String} id
     */
    toggleCode(id) {
        const item      = this.map[id],
              selection = getSelection();

        // the whole range: one that runs out of the editor must not move outside content in
        if (!selection.rangeCount || !item.editor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
            return
        }

        const anchor = selection.anchorNode,
              code   = (anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement)?.closest('code'),
              range  = selection.getRangeAt(0);

        if (code && item.editor.contains(code) && range.collapsed) {
            // leave the code at the caret: typing goes on after it, the code stays (GOUI)
            const blank = document.createTextNode('\u200b');

            code.after(blank);
            range.setStart(blank, 1);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range)
        } else if (code && item.editor.contains(code)) {
            code.replaceWith(...code.childNodes)
        } else {
            const node = document.createElement('code');

            if (range.collapsed) {
                node.textContent = '\u200b';
                range.insertNode(node);
                range.setStart(node.firstChild, 1);
                range.collapse(true)
            } else {
                node.appendChild(range.extractContents());
                range.insertNode(node);
                range.selectNodeContents(node)
            }

            selection.removeAllRanges();
            selection.addRange(range)
        }

        this.saveRange(item);
        this.updateToolbar(id);
        this.sync(id)
    }

    /**
     * @summary A block format from the worker's style menu (GOUI HtmlField "style"): the caret's block becomes the tag.
     * @param {Object} data
     * @param {String} data.id
     * @param {String} data.tag one of BLOCKS
     */
    formatBlock({id, tag}) {
        const item = this.map[id];

        if (!item || !BLOCKS.includes(tag) || item.editor.contentEditable !== 'true') {
            return
        }

        this.restoreRange(item);
        document.execCommand('removeFormat');
        this.exec(id, 'formatBlock', '<' + tag + '>')
    }

    /**
     * @summary One step bigger or smaller, <font size> 1 to 7 like the legacy editor (Ext adjustFont)
     * @param {String} id
     * @param {Number} step 1 or -1
     */
    adjustFontSize(id, step) {
        let size = 3;

        try {
            size = parseInt(document.queryCommandValue('fontSize'), 10) || 3
        } catch (e) {}

        this.exec(id, 'fontSize', Math.min(7, Math.max(1, size + step)))
    }

    onColorInput(id, e) {
        const input = e.target;

        if (input.tagName === 'INPUT' && input.type === 'color') {
            this.restoreRange(this.map[id]);
            this.exec(id, input.dataset.cmd, input.value)
        }
    }

    /**
     * @summary Keys in the editor: mention suggestions, Tab in lists; hides the resize handle.
     * @param {String} id
     * @param {KeyboardEvent} e
     */
    onKeyDown(id, e) {
        const item = this.map[id];

        // Tab on a selected image or in a table: keyboard access to the resize handle
        if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && (!item.mention || item.mention.miss !== undefined)) {
            const target = this.resizeTargetAtCaret(item);

            if (target) {
                e.preventDefault();
                this.showResize(item, target);
                item.resize.handle.focus();
                return
            }
        }

        // typing replaces a selected image, the handle would point at nothing
        this.hideResize(item);

        // an IME confirms its candidate with Enter (Safari: isComposing false, keyCode 229): not a mention pick or submit
        if (e.isComposing || e.keyCode === 229) {
            return
        }

        // held Enter: the first keydown sent the message (or picked a mention), repeats must not add lines to the cleared composer
        if (item.submitOnEnter && e.key === 'Enter' && e.repeat && !e.shiftKey) {
            e.preventDefault();
            return
        }

        if (this.onMentionKey(this.map[id], e)) {
            return
        }

        const capital = item.capitals && punctuationKey(item.capitals, e);

        if (capital) {
            e.preventDefault();
            // insertText keeps the browser's undo stack; its input event syncs the value
            document.execCommand('insertText', false, capital);
            return
        }

        // Ctrl/Cmd+Enter: "htmlCtrlEnter", e.g. a dialog saves (6.8 go.form.HtmlEditor ctrlenter); open mention suggestions take it first
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
            e.preventDefault();
            e.repeat || this.submit(id, 'htmlCtrlEnter');
            return
        }

        if (item.submitOnEnter && isSubmitEnter(e)) {
            e.preventDefault();
            this.submit(id);
            return
        }

        // Tab in a list item: indent / outdent like GOUI
        if (e.key === 'Tab' && getSelection().anchorNode?.parentElement?.closest('li')) {
            e.preventDefault();
            this.exec(id, e.shiftKey ? 'outdent' : 'indent')
        }
    }

    /**
     * @summary Capital after punctuation starts over: a capital first only in an empty editor (legacy capitalized
     * the first letter anywhere, also mid-sentence in loaded text).
     * @param {Object} item
     */
    resetCapitals(item) {
        item.capitals && Object.assign(item.capitals, {capNext: !item.editor.textContent.trim(), lastKey: null})
    }

    /**
     * @summary Sends the HTML, then "htmlSubmit" (chat composer Enter) or "htmlCtrlEnter".
     * @param {String} id
     * @param {String} [type='htmlSubmit']
     */
    submit(id, type = 'htmlSubmit') {
        const item = this.map[id];

        // the worker gets the HTML before the submit
        this.sync(id);
        DomEvents.sendMessageToApp({
            id,
            path: DomEvents.getPathFromElement(item.root).map(el => DomEvents.getTargetData(el)),
            type
        })
    }

    /**
     * @summary Any edit: syncs the value, drops an Enter held for a mention lookup (the text it was
     * pressed on changed, also when the lookup stays) and looks for "@name".
     * @param {String} id
     */
    onInput(id) {
        const item = this.map[id];

        item.mentionSubmit = false;
        this.scheduleSync(id);
        this.checkMention(id);
        this.positionResize(item)
    }

    onSelectionChange() {
        const selection = getSelection(),
              node      = selection.anchorNode;

        Object.entries(this.map).forEach(([id, item]) => {
            if (node && item.editor.contains(node)) {
                item.range = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
                this.updateToolbar(id);
                // caret moved into or out of an "@name"
                this.checkMention(id)
            }
        })
    }

    saveRange(item) {
        const selection = getSelection();

        if (selection.rangeCount && item.editor.contains(selection.anchorNode)) {
            item.range = selection.getRangeAt(0).cloneRange()
        }
    }

    /**
     * @summary Pressed state of the toolbar buttons (aria-pressed, not in the field's vdom)
     * @param {String} id
     */
    updateToolbar(id) {
        const item = this.map[id];

        item?.root.querySelector('.go-htmleditor-toolbar')?.querySelectorAll('[data-cmd]').forEach(button => {
            const {cmd} = button.dataset;

            if (STATE_COMMANDS.includes(cmd)) {
                let pressed = false;

                try {
                    pressed = item.editor.contains(getSelection().anchorNode) && document.queryCommandState(cmd)
                } catch (e) {}

                button.setAttribute('aria-pressed', String(pressed))
            }
        })
    }

    /**
     * @summary URL row below the toolbar for "Create link" (GOUI uses prompt(), which
     * would block the page)
     * @param {Object} item
     */
    buildLinkBar(item) {
        const {labels, linkBar} = item;

        if (!linkBar) {
            return
        }

        const input  = document.createElement('input'),
              ok     = document.createElement('button'),
              unlink = document.createElement('button'),
              cancel = document.createElement('button');

        input.type        = 'url';
        input.placeholder = 'https://';
        input.className   = 'go-htmleditor-linkinput';
        input.setAttribute('aria-label', labels.url || 'URL');

        [[ok, labels.ok || 'OK', 'apply'], [unlink, labels.unlink || 'Remove link', 'unlink'], [cancel, labels.cancel || 'Cancel', 'cancel']]
            .forEach(([button, text, action]) => {
                button.type           = 'button';
                button.textContent    = text;
                button.className      = 'go-htmleditor-linkbutton';
                button.dataset.action = action
            });

        // the link bar also holds the table bar (buildTableBar()), one of them shows
        const group = document.createElement('div');

        group.className = 'go-htmleditor-linkgroup';
        group.append(input, ok, unlink, cancel);
        linkBar.replaceChildren(group);
        linkBar.hidden = true;

        item.linkGroup = group;
        item.linkInput = input;

        linkBar.onmousedown = e => {
            e.target.tagName === 'BUTTON' && e.preventDefault()
        };
        linkBar.onclick = e => {
            const {action, tableAction} = e.target.dataset || {};

            action && this.onLinkAction(item, action);
            tableAction && this.onTableAction(item, tableAction)
        };
        input.onkeydown = e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.onLinkAction(item, 'apply')
            } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                this.onLinkAction(item, 'cancel')
            }
        }
    }

    /**
     * @summary Opens the link bar for the link at the caret, or for a new one.
     * @param {String} id
     */
    showLinkBar(id) {
        const item = this.map[id];

        if (!item.linkBar) {
            return
        }

        this.saveRange(item);

        const anchor = this.selectedAnchor(item);

        item.linkInput.value = anchor ? anchor.getAttribute('href') || '' : 'https://';
        item.linkGroup.hidden = false;
        item.tableBar.hidden  = true;
        item.linkBar.hidden   = false;
        item.linkInput.focus();
        item.linkInput.select()
    }

    /**
     * @summary The link around the saved selection.
     * @param {Object} item
     * @returns {HTMLAnchorElement|null}
     */
    selectedAnchor(item) {
        return this.selectedElement(item, 'a')
    }

    /**
     * @summary Finds the element matching a selector around the saved selection.
     * @param {Object} item
     * @param {String} selector
     * @returns {HTMLElement|null} the element around the saved selection, inside the editor
     */
    selectedElement(item, selector) {
        const node  = item.range?.startContainer,
              el    = node?.nodeType === 1 ? node : node?.parentElement,
              found = el?.closest(selector);

        return found && item.editor.contains(found) ? found : null
    }

    /**
     * @summary Table settings in the link bar's row (legacy "Insert/Modify Table" dialog):
     * rows, columns, cell padding and spacing, alignment, borders and caption.
     * @param {Object} item
     */
    buildTableBar(item) {
        const {labels, linkBar} = item;

        if (!linkBar) {
            return
        }

        const bar    = document.createElement('div'),
              inputs = {},
              field  = (name, text, control) => {
                  const label = document.createElement('label'),
                        span  = document.createElement('span');

                  span.textContent = text;
                  control.name     = name;
                  control.className = 'go-htmleditor-tableinput';
                  label.className  = 'go-htmleditor-tablefield';
                  control.type === 'checkbox' ? label.append(control, span) : label.append(span, control);
                  bar.append(label);
                  inputs[name] = control
              };

        bar.className = 'go-htmleditor-tablebar';
        bar.hidden    = true;

        [['rows', labels.rows || 'Rows'], ['columns', labels.columns || 'Columns'],
            ['padding', labels.cellPadding || 'Cell padding'], ['spacing', labels.cellSpacing || 'Cell spacing']]
            .forEach(([name, text]) => {
                const input = document.createElement('input');

                input.type = 'number';
                [input.min, input.max] = TABLE_LIMITS[name].map(String);
                field(name, text, input)
            });

        const align = document.createElement('select');

        ['left', 'center', 'right'].forEach(value =>
            align.append(new Option(labels[value] || value, value)));
        field('align', labels.alignment || 'Alignment', align);

        const borders = document.createElement('input');

        borders.type = 'checkbox';
        field('borders', labels.borders || 'Borders', borders);

        const caption = document.createElement('input');

        caption.type = 'text';
        field('caption', labels.caption || 'Caption', caption);
        caption.classList.add('go-htmleditor-tablecaption');

        [['apply', labels.ok || 'OK'], ['delete', labels.deleteTable || 'Delete table'], ['cancel', labels.cancel || 'Cancel']]
            .forEach(([action, text]) => {
                const button = document.createElement('button');

                button.type        = 'button';
                button.textContent = text;
                button.className   = 'go-htmleditor-linkbutton';
                button.dataset.tableAction = action;
                bar.append(button)
            });

        bar.setAttribute('role', 'group');
        bar.setAttribute('aria-label', labels.table || 'Table');
        bar.onkeydown = e => {
            if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
                e.preventDefault();
                this.onTableAction(item, 'apply')
            } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                this.onTableAction(item, 'cancel')
            }
        };

        linkBar.append(bar);

        item.tableBar    = bar;
        item.tableInputs = inputs
    }

    /**
     * @summary Opens the table bar for the table at the caret, or for a new one
     * @param {String} id
     */
    showTableBar(id) {
        const item = this.map[id];

        if (!item.tableBar) {
            return
        }

        this.saveRange(item);

        const table  = item.tableTarget = this.selectedElement(item, 'table'),
              config = table ? readTable(table) :
                  {rows: 2, columns: 2, caption: '', padding: 0, spacing: 0, align: 'left', borders: true},
              {tableInputs: inputs} = item;

        Object.entries(config).forEach(([name, value]) => {
            name === 'borders' ? inputs.borders.checked = value : inputs[name].value = String(value)
        });

        item.tableBar.querySelector('[data-table-action="delete"]').hidden = !table;
        item.linkGroup.hidden = true;
        item.tableBar.hidden  = false;
        item.linkBar.hidden   = false;
        inputs.rows.focus();
        inputs.rows.select()
    }

    /**
     * @summary Inserts, changes or deletes the table with the table bar's settings.
     * @param {Object} item
     * @param {String} action apply, delete or cancel
     */
    onTableAction(item, action) {
        const {id, tableInputs: inputs} = item,
              table  = item.tableTarget && item.editor.contains(item.tableTarget) ? item.tableTarget : null,
              config = {
                  rows   : inputs.rows.value,
                  columns: inputs.columns.value,
                  caption: inputs.caption.value,
                  padding: inputs.padding.value,
                  spacing: inputs.spacing.value,
                  align  : inputs.align.value,
                  borders: inputs.borders.checked
              };

        item.tableTarget    = null;
        item.linkBar.hidden = true;
        this.restoreRange(item);

        if (action === 'delete' && table) {
            this.hideResize(item);
            // through the browser's editing, so Ctrl/Cmd+Z brings it back
            const range = document.createRange();

            range.selectNode(table);
            getSelection().removeAllRanges();
            getSelection().addRange(range);
            document.execCommand('delete');
            table.isConnected && table.remove();
            this.sync(id)
        } else if (action === 'apply' && table) {
            applyTable(table, config);
            this.positionResize(item);
            this.sync(id)
        } else if (action === 'apply') {
            const newTable = document.createElement('table');

            newTable.style.width = '100%';
            applyTable(newTable, config);
            // a paragraph after it: the caret can leave the table
            document.execCommand('insertHTML', false, newTable.outerHTML + '<p><br></p>');
            this.sync(id)
        }
    }

    /**
     * @summary Shows the resize handle on a clicked image or table, hides it otherwise.
     * @param {Object} item
     * @param {MouseEvent} e
     */
    onEditorClick(item, e) {
        const target = e.target.closest?.('img, table');

        if (target && item.editor.contains(target) && item.editor.isContentEditable) {
            this.showResize(item, target)
        } else {
            this.hideResize(item)
        }
    }

    /**
     * @summary Frame with a drag handle (bottom right) and the size around an image or table.
     * In the body like the mention list: it must never be part of the editor's HTML.
     * @param {Object} item
     * @param {HTMLElement} target
     */
    showResize(item, target) {
        let resize = item.resize;

        if (!resize) {
            const frame  = document.createElement('div'),
                  size   = document.createElement('span'),
                  handle = document.createElement('div');

            frame.className  = 'go-htmleditor-resize';
            size.className   = 'go-htmleditor-resize-size';
            handle.className = 'go-htmleditor-resize-handle';
            handle.tabIndex  = 0;
            handle.setAttribute('role', 'slider');
            handle.setAttribute('aria-label', item.labels.resize || 'Resize');
            handle.setAttribute('aria-valuemin', String(MIN_RESIZE));
            frame.append(size, handle);

            handle.addEventListener('pointerdown', e => this.onResizeStart(item, e));
            handle.addEventListener('keydown', e => this.onResizeKey(item, e));
            handle.addEventListener('blur', e => e.relatedTarget !== item.editor && this.hideResize(item));

            resize = item.resize = {frame, handle, size, target: null}
        }

        resize.target = target;

        // the theme classes (CSS variables) live on the app's root element, not on body
        const themed = item.root.closest('[class*="neo-theme-"]');
        resize.frame.className = ['go-htmleditor-resize', ...[...(themed?.classList || [])].filter(c => c.startsWith('neo-theme-'))].join(' ');

        resize.frame.isConnected || document.body.append(resize.frame);
        this.positionResize(item)
    }

    /**
     * @summary The image selected in the editor, else the table around the caret (not in a list item, where Tab indents).
     * @param {Object} item
     * @returns {HTMLElement|null}
     */
    resizeTargetAtCaret(item) {
        const selection = getSelection();

        if (!selection.rangeCount || !item.editor.contains(selection.anchorNode)) {
            return null
        }

        const range    = selection.getRangeAt(0),
              selected = range.startContainer.childNodes?.[range.startOffset];

        if (selected?.tagName === 'IMG' && range.endContainer === range.startContainer && range.endOffset === range.startOffset + 1) {
            return selected
        }

        const el = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;

        if (el?.closest('li')) {
            return null
        }

        const table = el?.closest('table');

        return table && item.editor.contains(table) ? table : null
    }

    /**
     * @summary Removes the resize frame.
     * @param {Object} item
     */
    hideResize(item) {
        const resize = item?.resize;

        // removing the focused handle blurs it, which calls this again: target is null by then
        if (resize?.target) {
            resize.target = null;
            resize.endDrag?.();
            resize.frame.remove()
        }
    }

    /**
     * @summary Moves the frame onto its target and shows the size; hides it when the target is gone
     * @param {Object} item
     */
    positionResize(item) {
        const resize = item.resize,
              target = resize?.target;

        if (!target) {
            return
        }

        if (!item.editor.contains(target)) {
            this.hideResize(item);
            return
        }

        const rect   = target.getBoundingClientRect(),
              bounds = item.editor.getBoundingClientRect(),
              {frame, handle, size} = resize,
              text   = Math.round(rect.width) + ' × ' + Math.round(rect.height);

        // the handle (bottom right corner) must stay over the editor, never over the next field
        frame.hidden = rect.bottom < bounds.top || rect.bottom > bounds.bottom ||
            rect.right < bounds.left || rect.right > bounds.right;

        Object.assign(frame.style, {
            left  : rect.left + 'px',
            top   : rect.top + 'px',
            width : rect.width + 'px',
            height: rect.height + 'px'
        });

        size.textContent = text;
        handle.setAttribute('aria-valuenow', String(Math.round(rect.width)));
        handle.setAttribute('aria-valuetext', text)
    }

    /**
     * @summary Drag the handle: the width follows the pointer, an image keeps its proportions
     * @param {Object} item
     * @param {PointerEvent} e
     */
    onResizeStart(item, e) {
        const {handle, target} = item.resize,
              rect   = target.getBoundingClientRect(),
              startX = e.clientX,
              ratio  = rect.width ? rect.height / rect.width : 1;

        e.preventDefault();
        item.resize.endDrag?.();
        handle.focus();
        handle.setPointerCapture?.(e.pointerId);

        const move = ev => {
                  resizeElement(target, rect.width + ev.clientX - startX, ratio);
                  this.positionResize(item)
              },
              end  = () => {
                  handle.removeEventListener('pointermove', move);
                  handle.removeEventListener('pointerup', end);
                  handle.removeEventListener('pointercancel', end);
                  item.resize.endDrag = null;
                  this.sync(item.id)
              };

        // also called by hideResize(): Escape or a blur during the drag
        item.resize.endDrag = end;

        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end)
    }

    /**
     * @summary Arrow keys resize by 10px (1px with Shift), Escape and Enter go back to the editor
     * @param {Object} item
     * @param {KeyboardEvent} e
     */
    onResizeKey(item, e) {
        const target = item.resize.target,
              step   = {ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1}[e.key];

        if (step && target) {
            const rect = target.getBoundingClientRect();

            e.preventDefault();
            resizeElement(target, rect.width + step * (e.shiftKey ? 1 : 10), rect.width ? rect.height / rect.width : 1);
            this.positionResize(item);
            this.sync(item.id)
        } else if (e.key === 'Escape' || e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            this.hideResize(item);
            item.editor.focus()
        }
    }

    /**
     * @summary Applies, removes or cancels the link of the link bar.
     * @param {Object} item
     * @param {String} action apply, unlink or cancel
     */
    onLinkAction(item, action) {
        const {id}   = item,
              url    = item.linkInput.value.trim(),
              anchor = this.selectedAnchor(item);

        item.linkBar.hidden = true;
        this.restoreRange(item);

        if (action === 'unlink' || (action === 'apply' && !url)) {
            if (anchor) {
                // select the whole link so unlink removes it
                const range = document.createRange();
                range.selectNodeContents(anchor);
                getSelection().removeAllRanges();
                getSelection().addRange(range)
            }
            this.exec(id, 'unlink')
        } else if (action === 'apply') {
            if (!LINK_SCHEME.test(url)) {
                // "example.com" → https://example.com; never javascript: & co.
                if (/^[a-z][a-z0-9+.-]*:/i.test(url)) {
                    return
                }
            }

            const href = LINK_SCHEME.test(url) ? url : 'https://' + url;

            if (anchor) {
                anchor.setAttribute('href', href);
                this.sync(id)
            } else if (getSelection().isCollapsed) {
                // no text selected: insert the URL as the link text
                document.execCommand('insertHTML', false, '<a href="' + href.replace(/[&"<>]/g, c => `&#${c.charCodeAt(0)};`) + '">' +
                    href.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`) + '</a>');
                this.sync(id)
            } else {
                this.exec(id, 'createLink', href)
            }
        }
    }

    /**
     * Toolbar "Mention user": types "@" (after a space when needed) and opens the suggestions
     * @param {String} id
     */
    startMention(id) {
        const selection = getSelection(),
              node      = selection.anchorNode,
              before    = node?.nodeType === 3 ? node.textContent.slice(0, selection.anchorOffset) : '';

        document.execCommand('insertText', false, before && !/[\s ]$/.test(before) ? ' @' : '@');
        this.checkMention(id)
    }

    /**
     * @summary Looks for "@name" before the caret and asks the worker for suggestions of a new name.
     * A new name is sent to the worker as the DOM event
     * "mentionQuery" {query}; it answers with showMentions().
     * @param {String} id
     */
    checkMention(id) {
        const item = this.map[id];

        if (!item?.mentions || item.editor.contentEditable === 'false') {
            return
        }

        const selection = getSelection(),
              node      = selection.anchorNode;
        let state       = null;

        if (selection.rangeCount && selection.isCollapsed && node?.nodeType === 3 && item.editor.contains(node)) {
            const match = MENTION.exec(node.textContent.slice(0, selection.anchorOffset));

            if (match) {
                // contentEditable types spaces as NBSP: the server's search splits only ordinary spaces
                state = {node, query: match[1].replace(/\u00a0/g, ' '), start: selection.anchorOffset - match[1].length - 1, length: node.length}
            }
        }

        // closed with Escape: stays closed for this "@"
        const suppress = item.mentionSuppress;

        if (state && suppress?.node === state.node && suppress.start === state.start) {
            state = null
        } else if (!state) {
            item.mentionSuppress = null
        }

        // a space ends the "@" in comments (usernames); in the chat composer (display names) it only continues
        // a live "@" (suggestions open or asked) whose last query the new one extends or shortens by an edit (typing,
        // paste, IME commit: the text changed as much as the query) or keeps it (Delete after the caret): not a caret
        // move over later words (End), not the words after a picked mention or after an answer without matches
        const live = item.mention;

        if (state?.query.includes(' ') && !(item.submitOnEnter && live?.node === state.node && live.start === state.start &&
            (state.query === live.query || state.length - live.length === state.query.length - live.query.length) &&
            (state.query.startsWith(live.query) || live.query.startsWith(state.query)))) {
            state = null
        }

        if (!state) {
            this.hideMentions(item);
            return
        }

        // no matches for the live "@" (miss): longer text finds none either, ask nothing; the "@" follows the
        // text, so that a correction (Backspace) asks again
        if (live?.miss != null && live.node === state.node && live.start === state.start && state.query.startsWith(live.miss)) {
            item.mention = {...state, miss: live.miss};
            return
        }

        const old  = item.mention,
              same = old?.query === state.query && old.node === state.node && old.start === state.start;

        // the same query (Delete after the caret) keeps the state of its answer
        item.mention = same ? {...state, miss: old.miss} : state;

        if (same) {
            return
        }

        // the shown names are for the old text until the worker answers: not pickable; the changed text
        // drops an Enter held for the previous answer. The request number ties the answer to this lookup
        item.mentionPending = true;
        item.mentionSubmit  = false;
        item.mentionRequest = ++this.mentionRequests;
        item.mentionMenu?.isConnected && this.positionMentions(item);

        DomEvents.sendMessageToApp({
            id,
            path   : DomEvents.getPathFromElement(item.root).map(e => DomEvents.getTargetData(e)),
            query  : state.query,
            request: item.mentionRequest,
            type   : 'mentionQuery'
        })
    }

    /**
     * @summary Suggestions from the worker for an "@name"; ignored when the user typed on meanwhile
     * @param {Object} data
     * @param {String} data.id
     * @param {String} data.query the name they are for
     * @param {Number} data.request the "mentionQuery" request they answer: an older one is ignored
     * @param {Object[]} data.items {value, display, sub}: value is typed after the "@"
     * @param {Boolean} [data.failed] the lookup failed: no items, but not a miss
     */
    showMentions({id, query, request, items = [], failed = false}) {
        const item = this.map[id];

        // an answer of an earlier lookup of the same text (typed on, then back) neither sends a held Enter nor shows names
        if (!item?.mention || item.mention.query !== query || request !== item.mentionRequest || document.activeElement !== item.editor) {
            return
        }

        // chat: classic hides the list without matches, Enter then submits; the "@" stays live
        // (with its miss) so that a correction by Backspace asks again, see checkMention(). A miss shorter
        // than 2 characters (a provider may wait for more) or a failed lookup blocks no later query: miss null
        if (!items.length && item.submitOnEnter) {
            const mention = item.mention,
                  submit  = item.mentionSubmit;

            this.hideMentions(item);
            item.mention = {...mention, miss: failed || [...query].length < 2 ? null : query};
            // Enter pressed while asked: no name to resolve, send now
            submit && this.submit(id);
            return
        }

        // Enter pressed while asked: the user picks from the found names
        item.mentionPending = false;
        item.mentionSubmit  = false;
        item.mentionItems   = items;
        item.mentionActive = 0;

        let menu = item.mentionMenu;

        if (!menu) {
            menu = item.mentionMenu = document.createElement('div');
            menu.className = 'go-htmleditor-mentions';
            menu.id        = id + '__mentions';
            menu.setAttribute('role', 'listbox');
            menu.setAttribute('aria-label', item.labels.mention || 'Mention user');
            // keep the focus in the editor
            menu.addEventListener('mousedown', e => {
                e.preventDefault();
                const option = e.target.closest('[data-index]');
                // names of the previous text: wait for the answer instead of picking a wrong one
                option && !item.mentionPending && this.pickMention(item, Number(option.dataset.index))
            })
        }

        menu.replaceChildren(...(items.length ? items.map((entry, index) => {
            const option = document.createElement('div'),
                  text   = document.createElement('span');

            option.className = 'go-htmleditor-mention';
            option.id        = id + '__mention_' + index;
            option.dataset.index = String(index);
            option.setAttribute('role', 'option');
            text.textContent = entry.display ?? entry.value;
            option.append(text);

            if (entry.sub) {
                const sub = document.createElement('small');
                sub.textContent = entry.sub;
                option.append(sub)
            }

            return option
        }) : [Object.assign(document.createElement('div'), {
            className  : 'go-htmleditor-mention go-htmleditor-mention-empty',
            textContent: item.labels.noResults || 'No results found'
        })]));

        // the theme classes (CSS variables) live on the app's root element, not on body
        const themed = item.root.closest('[class*="neo-theme-"]');
        menu.className = ['go-htmleditor-mentions', ...[...(themed?.classList || [])].filter(c => c.startsWith('neo-theme-'))].join(' ');

        menu.isConnected || document.body.append(menu);
        this.positionMentions(item);
        this.markActiveMention(item)
    }

    /**
     * Below the caret, above it when there is no room
     * @param {Object} item
     */
    positionMentions(item) {
        const menu      = item.mentionMenu,
              selection = getSelection();

        if (!menu || !selection.rangeCount) {
            return
        }

        let rect = selection.getRangeAt(0).getBoundingClientRect();

        // an empty line has no caret rect
        if (!rect.height) {
            rect = item.editor.getBoundingClientRect()
        }

        menu.style.left = Math.max(0, Math.min(rect.left, innerWidth - menu.offsetWidth - 8)) + 'px';
        menu.style.top  = (rect.bottom + menu.offsetHeight + 4 > innerHeight ?
            Math.max(0, rect.top - menu.offsetHeight - 4) : rect.bottom + 4) + 'px'
    }

    markActiveMention(item) {
        const editor = item.editor;

        item.mentionMenu?.querySelectorAll('[data-index]').forEach(option => {
            const active = Number(option.dataset.index) === item.mentionActive;

            option.classList.toggle('active', active);
            option.setAttribute('aria-selected', String(active));
            active && option.scrollIntoView({block: 'nearest'})
        });

        if (item.mentionMenu?.isConnected && item.mentionItems?.length) {
            editor.setAttribute('aria-activedescendant', editor.id.replace(/__editor$/, '') + '__mention_' + item.mentionActive)
        } else {
            editor.removeAttribute('aria-activedescendant')
        }
    }

    /**
     * @param {Object} item
     */
    hideMentions(item) {
        item.mention        = null;
        item.mentionItems   = null;
        item.mentionPending = false;
        item.mentionSubmit  = false;
        item.mentionMenu?.remove();
        item.editor.removeAttribute('aria-activedescendant')
    }

    /**
     * @summary Arrow keys, Enter, Tab and Escape while the suggestions show; Shift+Enter picks only in comments.
     * @param {Object} item
     * @param {KeyboardEvent} e
     * @returns {Boolean} true when the key was used
     */
    onMentionKey(item, e) {
        const count = item?.mentionItems?.length;

        // a live "@" without matches shows nothing: keys work as without it
        if (!item?.mention || item.mention.miss !== undefined || e.isComposing) {
            return false
        }

        // Escape also while the suggestions are still loading: they must not open afterwards,
        // and a dialog around the editor must not close
        if (e.key === 'Escape') {
            item.mentionSuppress = {node: item.mention.node, start: item.mention.start};
            this.hideMentions(item);
            e.preventDefault();
            e.stopPropagation();
            return true
        }

        // chat: Enter while the names of the changed text are asked (the list open with old names, hidden
        // by a miss or not shown yet) must not send it without the mention's id: held for showMentions()
        if (item.mentionPending && item.submitOnEnter && isSubmitEnter(e)) {
            item.mentionSubmit = true;
            e.preventDefault();
            e.stopPropagation();
            return true
        }

        if (!item.mentionMenu?.isConnected) {
            return false
        }

        switch (e.key) {
            case 'ArrowDown':
            case 'ArrowUp':
                if (!count) {
                    return false
                }
                item.mentionActive = (item.mentionActive + (e.key === 'ArrowDown' ? 1 : -1) + count) % count;
                this.markActiveMention(item);
                break;
            case 'Enter':
            case 'Tab':
                // chat: Shift+Enter is always a line break, as in classic; comments pick with it
                if (!count || item.submitOnEnter && e.shiftKey && e.key === 'Enter') {
                    return false
                }
                // names of the previous text: wait for the answer instead of picking a wrong one
                item.mentionPending || this.pickMention(item, item.mentionActive);
                break;
            default:
                return false
        }

        e.preventDefault();
        e.stopPropagation();
        return true
    }

    /**
     * @summary Replaces the typed "@name" with "@" + the entry's insert text (default its value) and a space, and reports the pick ("mentionPick").
     * @param {Object} item
     * @param {Number} index
     */
    pickMention(item, index) {
        const entry = item.mentionItems?.[index],
              state = item.mention;

        if (!entry || !state || !state.node.isConnected) {
            return
        }

        const range = document.createRange();

        range.setStart(state.node, state.start);
        range.setEnd(state.node, Math.min(state.start + 1 + state.query.length, state.node.length));
        getSelection().removeAllRanges();
        getSelection().addRange(range);

        this.hideMentions(item);
        // insertText keeps the browser's undo stack
        document.execCommand('insertText', false, '@' + (entry.insert ?? entry.value) + '\u00a0');

        const id = Object.keys(this.map).find(key => this.map[key] === item);

        if (id) {
            this.sync(id);
            DomEvents.sendMessageToApp({
                id,
                path   : DomEvents.getPathFromElement(item.root).map(el => DomEvents.getTargetData(el)),
                type   : 'mentionPick',
                value  : entry.value,
                display: entry.display
            })
        }
    }
}

export default Neo.setupClass(HtmlEditor);
