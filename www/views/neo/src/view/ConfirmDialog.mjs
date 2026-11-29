import Button  from '../button/Button.mjs';
import Window, {headerTools} from '../Window.mjs';
import Toolbar from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary Yes/no question, or a message with OK (alert()).
 *
 * const ok = await ConfirmDialog.ask({appName, windowId, message: 'Delete?'})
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
        // no animateTarget: position explicitly, .neo-floating parks it off-screen
        wrapperStyle: {left: 'calc(50vw - 200px)', top: '30vh', width: '400px'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * Plain text, shown escaped (don't escapeHtml() it); \n breaks the line
         * @member {String} message=''
         */
        message: '',
        /**
         * Only an OK button (alert())
         * @member {Boolean} okOnly=false
         */
        okOnly: false
    }

    answer = false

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
            text : me.message
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            items : ['->', ...me.okOnly ? [] : [{
                module : Button,
                text   : t('No'),
                handler: () => me.close()
            }], {
                module : Button,
                ui     : 'primary',
                text   : me.okOnly ? t('Ok') : t('Yes'),
                handler: () => {
                    me.answer = true;
                    me.close()
                }
            }]
        }]
    }

    /**
     * @summary Asks a yes/no question.
     * @param {Object} config appName, windowId, title, message
     * @returns {Promise<Boolean>} true on Yes
     */
    static ask(config) {
        return new Promise(resolve => {
            const dialog = Neo.create(ConfirmDialog, config);
            dialog.on('close', () => resolve(dialog.answer))
        })
    }

    /**
     * @summary Shows a message with an OK button.
     *
     * A message with an OK button (ExtJS Ext.MessageBox.alert)
     * @param {Object} config appName, windowId, title, message
     * @returns {Promise<void>} resolves when it closes
     */
    static alert(config) {
        return ConfirmDialog.ask({title: t('Information'), ...config, okOnly: true}).then(() => {})
    }
}

export default Neo.setupClass(ConfirmDialog);
