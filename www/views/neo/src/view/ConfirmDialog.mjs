import Button  from '../button/Button.mjs';
import Window, {headerTools} from '../Window.mjs';
import Toolbar from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary Yes/no question, a question with named choices (choose()), or a message with OK (alert()).
 *
 * const ok = await ConfirmDialog.ask({appName, windowId, message: 'Delete?'})
 * const id = await ConfirmDialog.choose({appName, windowId, message, buttons: [{id: 'all', text: t('All')}, ...]})
 * await ConfirmDialog.alert({appName, windowId, title, message})
 */
class ConfirmDialog extends Window {
    static config = {
        className: 'GO.view.ConfirmDialog',
        cls      : ['go-confirm-dialog'],
        modal    : true,
        headerConfig: headerTools('close'),
        resizable: false,
        title    : t('Please confirm'),
        wrapperStyle: { width: '400px'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * Plain text, shown escaped (don't escapeHtml() it); \n breaks the line
         * @member {String} message=''
         */
        message: '',
        /**
         * HTML instead of the message; the caller escapes or sanitises it (Format sanitizeHtml())
         * @member {String|null} messageHtml=null
         */
        messageHtml: null,
        /**
         * Only an OK button (alert())
         * @member {Boolean} okOnly=false
         */
        okOnly: false,
        /**
         * Named choices, left to right: [{id, text, cls, ui}] (choose()), e.g. ui: 'primary' on the main one; a Cancel button gets id: null
         * @member {Object[]|null} buttons=null
         */
        buttons: null
    }

    /**
     * id of the clicked button, null when closed without one
     * @member {*} answer=null
     */
    answer = null

    /**
     * @summary Builds the message and the buttons.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            ntype: 'component',
            cls  : ['go-confirm-message', 'go-confirm-text'],
            ...me.messageHtml ? {html: me.messageHtml} : {text: me.message}
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            items : ['->', ...me.getButtons().map(({id, ...button}) => ({
                module : Button,
                // the primary button is the default one: focused on open, pressed by Enter (classic Ext.Msg: OK / Yes)
                ...button.ui === 'primary' ? {reference: 'default-button'} : {},
                ...button,
                handler: () => {
                    me.answer = id;
                    me.close()
                }
            }))]
        }]
    }

    /**
     * @returns {GO.button.Button|null} the primary button, null when no button is primary
     */
    getDefaultButton() {
        return this.down({reference: 'default-button'})
    }

    /**
     * Focuses the default button, as classic Ext.Msg focused OK / Yes: Enter presses it.
     * Without one the close tool takes the focus (GO.Window).
     */
    focusOnArrival() {
        const button = this.getDefaultButton();

        button ? button.focus() : super.focusOnArrival()
    }

    /**
     * Enter after a click on the message (focus on body) presses the default button
     * @param {Object} data keydown data
     */
    onBodyKeyDown(data) {
        const button = data.key === 'Enter' && this.getDefaultButton();

        // a disabled button cannot be clicked either
        button && !button.disabled && button.handler.call(button)
    }

    /**
     * @summary The buttons to show: the buttons config, or No/Yes, or OK alone.
     * @returns {Object[]} [{id, text, cls, ui}]
     */
    getButtons() {
        const me = this;

        return me.buttons || [
            ...me.okOnly ? [] : [{id: false, text: t('No')}],
            {id: true, text: me.okOnly ? t('Ok') : t('Yes'), ui: 'primary'}
        ]
    }

    /**
     * @summary Asks a question with named choices.
     * @param {Object} config appName, windowId, title, message, buttons [{id, text, cls, ui}]
     * @returns {Promise<*>} id of the chosen button, null on Cancel or close
     */
    static choose(config) {
        return new Promise(resolve => {
            const dialog = Neo.create(ConfirmDialog, config);
            dialog.on('close', () => resolve(dialog.answer))
        })
    }

    /**
     * @summary Asks a yes/no question.
     * @param {Object} config appName, windowId, title, message
     * @returns {Promise<Boolean>} true on Yes
     */
    static ask(config) {
        return ConfirmDialog.choose({...config, buttons: null}).then(answer => answer === true)
    }

    /**
     * @summary Shows a message with an OK button.
     *
     * A message with an OK button (ExtJS Ext.MessageBox.alert)
     * @param {Object} config appName, windowId, title, message or messageHtml
     * @returns {Promise<void>} resolves when it closes
     */
    static alert(config) {
        return ConfirmDialog.ask({title: t('Information'), ...config, okOnly: true}).then(() => {})
    }
}

export default Neo.setupClass(ConfirmDialog);
