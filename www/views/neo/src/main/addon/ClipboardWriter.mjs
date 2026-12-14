import Base from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';

/**
 * @summary Main thread side of src/clipboard.mjs: writes text to and reads text from the clipboard, which the App
 * worker cannot reach.
 * Not named Clipboard: Neo.Main keys its addons by class name and neo has a Neo.main.addon.Clipboard.
 *
 * Loaded per window: await Neo.Main.importAddon({name: 'WS/ClipboardWriter', windowId})
 * @class GO.main.addon.ClipboardWriter
 * @extends Neo.main.addon.Base
 */
class ClipboardWriter extends Base {
    static config = {
        className: 'GO.main.addon.ClipboardWriter',
        // no library files to load
        preloadFilesDelay: false,
        remote: {
            app: ['readText', 'register', 'writeImage', 'writeText']
        }
    }

    /**
     * The copy a click on a registered element did in its own gesture: {text, time, result}
     * @member {Object|null} lastCopy=null
     */
    lastCopy = null

    /**
     * Element id → {text} (setCopyValue()) or {scope: true} (copyOnClick(): its `.go-copy-value` elements). Only the
     * App worker registers: `data-go-copy` in HTML a user wrote (a note, a mail) copies nothing by itself.
     * @member {Map} copies
     */
    copies = new Map()

    /**
     * @summary Copies a registered element's value in the click itself (capture phase), while the gesture still
     * counts (older Safari refuses a write after the worker round trip).
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);
        document.addEventListener('click', this.onCopyClick.bind(this), true)
    }

    /**
     * @summary Registers what a click on the element copies; text and scope both empty removes it.
     * @param {Object} data
     * @param {String} data.id element (component) id
     * @param {String|null} [data.text] copied on a click in the element
     * @param {Boolean} [data.scope] a click on a `.go-copy-value[data-go-copy]` inside copies that value
     */
    register({id, text = null, scope = false}) {
        text !== null || scope ? this.copies.set(id, {text, scope}) : this.copies.delete(id)
    }

    /**
     * @summary A click in a registered element: writes its value now. Editable content never copies.
     * @param {MouseEvent} event
     * @protected
     */
    onCopyClick(event) {
        const target = event.target;

        if (!target?.closest || target.closest('[contenteditable]:not([contenteditable="false"])')) {
            return
        }

        for (let el = target; el; el = el.parentElement) {
            const entry = el.id && this.copies.get(el.id);

            if (entry) {
                const value = entry.text ?? target.closest('.go-copy-value[data-go-copy]');
                // a scope copies only a copy element inside itself
                const text = typeof value === 'string' ? value : el.contains(value) ? value?.dataset.goCopy : null;

                text != null && (this.lastCopy = {text, time: Date.now(), result: this.write(text)});
                return
            }
        }
    }

    /**
     * @summary Reads the clipboard text with the Clipboard API (needs a secure page and the user's permission).
     * @returns {Promise<Object>} {text}, or {error: 'unsupported'} / {error: 'denied'}
     */
    async readText() {
        if (!navigator.clipboard?.readText) {
            return {error: 'unsupported'}
        }

        try {
            return {text: await navigator.clipboard.readText()}
        } catch (e) {
            console.error(e);
            return {error: 'denied'}
        }
    }

    /**
     * @summary Writes an image of the page as PNG at its natural size (the Clipboard API takes no other image type).
     * The image must be of the page's origin, else the canvas refuses it.
     * @param {Object} data
     * @param {String} data.id DOM id of the img
     * @returns {Promise<Boolean>} false when the browser refused or has no ClipboardItem
     */
    async writeImage({id}) {
        const img = document.getElementById(id);

        if (!img?.naturalWidth || !globalThis.ClipboardItem || !navigator.clipboard?.write) {
            return false
        }

        try {
            const canvas = document.createElement('canvas');

            canvas.width  = img.naturalWidth;
            canvas.height = img.naturalHeight;
            canvas.getContext('2d').drawImage(img, 0, 0);

            // the blob as a promise: the write starts at once, while the gesture still counts (Safari)
            await navigator.clipboard.write([new ClipboardItem({'image/png': new Promise((resolve, reject) =>
                canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('No image')), 'image/png'))})]);
            return true
        } catch (e) {
            console.error(e);
            return false
        }
    }

    /**
     * @summary Writes the text with the Clipboard API, or through a hidden text area and execCommand('copy') where
     * the API is missing (a page over plain http) or refuses. Both need the click that asked for it to be recent.
     * The same text a `data-go-copy` click copied just before is not written again: its result is the answer.
     * @param {Object} data
     * @param {String} data.text
     * @returns {Promise<Boolean>} false when the browser refused
     */
    writeText({text}) {
        const last = this.lastCopy;

        this.lastCopy = null;

        return last && last.text === text && Date.now() - last.time < 5000 ? last.result : this.write(text)
    }

    /**
     * @summary writeText() without the reuse of a click's copy.
     * @param {String} text
     * @returns {Promise<Boolean>}
     * @protected
     */
    async write(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true
        } catch (e) {
            return this.execCopy(text)
        }
    }

    /**
     * @summary Copies the text through a temporary off-screen text area.
     * @param {String} text
     * @returns {Boolean}
     * @protected
     */
    execCopy(text) {
        const area      = document.createElement('textarea'),
              active    = document.activeElement,
              selection = document.getSelection(),
              ranges    = [];

        for (let i = 0; i < selection.rangeCount; i++) {
            ranges.push(selection.getRangeAt(i))
        }

        area.value = text;
        area.setAttribute('readonly', '');
        area.style.cssText = 'position:fixed;left:-10000px;top:0;opacity:0;';
        document.body.appendChild(area);
        area.select();

        try {
            return document.execCommand('copy')
        } catch (e) {
            return false
        } finally {
            area.remove();
            active?.focus?.({preventScroll: true});
            // the user's selected text, which select() replaced
            selection.removeAllRanges();
            ranges.forEach(range => selection.addRange(range))
        }
    }
}

export default Neo.setupClass(ClipboardWriter);
