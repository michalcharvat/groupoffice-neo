import Button     from './button/Button.mjs';
import CodeField  from './form/CodeField.mjs';
import Toolbar    from '../node_modules/neo.mjs/src/toolbar/Base.mjs';
import WaitDialog from './WaitDialog.mjs';
import Window, {headerTools} from './Window.mjs';
import {escapeHtml}  from './Format.mjs';
import {focusWithoutTooltip} from './tooltip.mjs';
import {notifyError} from './Notify.mjs';
import {t} from './Translate.mjs';

/**
 * @summary Maximizable window that shows server text: preformatted, or in a code editor that can save.
 *
 * Without `mode` the text is an escaped, wrapping `<pre>` (install output, status); with `mode` it is a
 * GO.form.CodeField, read-only unless `save` is given (server log, server configuration). The window opens
 * at once; with `load` it fills when the text arrives. Save runs `save(text)` behind a GO.WaitDialog and
 * closes the window on success; on an error the window stays open (the wait dialog shows the message).
 *
 *     TextWindow.show({appName, windowId, title: t('Server log'), mode: 'txt', load: () => readLog()})
 *     TextWindow.show({appName, windowId, title: t('Server config'), mode: 'txt', load, save: text => client.call(...)})
 * @class GO.TextWindow
 * @extends GO.Window
 */
class TextWindow extends Window {
    static config = {
        /**
         * @member {String} className='GO.TextWindow'
         * @protected
         */
        className: 'GO.TextWindow',
        cls      : ['go-text-window'],
        modal    : true,
        // Tab must not reach the page behind the mask
        trapFocus: true,
        headerConfig: headerTools('maximize', 'close'),
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * The text, when the caller has it already (see load)
         * @member {String|null} content=null
         */
        content: null,
        /**
         * Fetches the text: () => Promise<String>; the window shows it when it answers
         * @member {Function|null} load=null
         */
        load: null,
        /**
         * CodeMirror mode of a GO.form.CodeField ('txt', 'json', …); null shows a `<pre>`
         * @member {String|null} mode=null
         */
        mode: null,
        /**
         * Saves the edited text: async text => {}; without it the text is read-only. Needs a mode: a `<pre>`
         * cannot be edited, so without one save is ignored
         * @member {Function|null} save=null
         */
        save: null
    }

    /**
     * True while Save runs: a second click does nothing
     * @member {Boolean} saving=false
     */
    saving = false

    /**
     * @summary Takes the focus to the first tool: a CodeField has no editor yet when the window mounts, so neo's
     * focus on the first field finds nothing and the focus stays behind the mask, where Tab walks the page.
     * @protected
     */
    focusOnArrival() {
        focusWithoutTooltip(this, {id: this.id, children: true})
    }

    /**
     * @summary Builds the text view and, with save, the Cancel / Save buttons.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.mode || (me.save = null);

        me.items = [me.mode ? {
            module      : CodeField,
            reference   : 'text',
            cls         : ['go-text-window-code'],
            flex        : 1,
            mode        : me.mode,
            readOnly    : !me.save || !!me.load,
            editorHeight: '100%',
            value       : me.content
        } : {
            ntype    : 'component',
            reference: 'text',
            tag      : 'pre',
            cls      : ['go-text-window-pre'],
            flex     : 1,
            html     : escapeHtml(me.content ?? '')
        },
        ...me.save ? [{
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : ['->', {
                module : Button,
                text   : t('Cancel'),
                handler: () => me.close()
            }, {
                module   : Button,
                reference: 'saveButton',
                ui       : 'primary',
                text     : t('Save'),
                disabled : !!me.load,
                handler  : () => me.onSave()
            }]
        }] : []]
    }

    /**
     * @summary Starts loading the text once the window is built.
     */
    onConstructed() {
        super.onConstructed();
        this.load && this.loadText()
    }

    /**
     * @summary Shows the text.
     * @param {String|null} text
     */
    setText(text) {
        const view = this.getReference('text');

        if (this.mode) {
            view.value = text ?? ''
        } else {
            view.html = escapeHtml(text ?? '')
        }
    }

    /**
     * @summary Fetches the text with load and shows it; an error is notified, the window stays empty.
     * @returns {Promise<void>}
     * @protected
     */
    async loadText() {
        const me = this;

        try {
            const text = await me.load();
            me.isDestroyed || me.setText(text)
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
            return
        }

        // editable only once the loaded text is in: the answer would overwrite earlier typing
        if (me.save) {
            me.getReference('text').readOnly       = false;
            me.getReference('saveButton').disabled = false
        }
    }

    /**
     * @summary Saves the edited text behind a wait dialog; closes the window on success.
     * @returns {Promise<void>}
     * @protected
     */
    async onSave() {
        const me = this;

        // a second click while the text is flushed or saved
        if (me.saving) {
            return
        }

        me.saving = true;
        let waiting = false;

        try {
            const text = await me.getReference('text').flush();

            if (me.isDestroyed) {
                return
            }

            waiting = true;
            await WaitDialog.run({appName: me.appName, windowId: me.windowId, title: me.title, text: t('Saving...'), icon: 'save'},
                () => me.save(text ?? ''))
        } catch (e) {
            // the wait dialog shows its own error; the window stays open for another try
            waiting || me.isDestroyed || notifyError(me, e);
            return
        } finally {
            me.saving = false
        }

        me.isDestroyed || me.close()
    }

    /**
     * @summary Opens a text window.
     * @param {Object} config appName, windowId, title, width (px, default 600), height (px, default 400),
     *     text or load, mode, save
     * @returns {GO.TextWindow}
     */
    static show({text = null, width = 600, height = 400, ...config}) {
        return Neo.create(TextWindow, {
            ...config,
            content     : text,
            wrapperStyle: {
                left  : `max(0px, calc(50vw - ${width / 2}px))`,
                top   : `max(0px, calc(50vh - ${height / 2}px))`,
                width : `min(${width}px, 100vw)`,
                height: `min(${height}px, 100vh)`
            }
        })
    }
}

export default Neo.setupClass(TextWindow);
