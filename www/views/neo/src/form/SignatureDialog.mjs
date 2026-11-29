import Button         from '../button/Button.mjs';
import SignatureField, {signatureImage} from './SignatureField.mjs';
import Window, {headerTools} from '../Window.mjs';
import Toolbar        from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {fmt, t}       from '../Translate.mjs';

/**
 * @summary Asks for a signature in a window: "Provide Signature for <name>", a pad without the mask and
 * Confirm (amd pms SignatureDialog.js, crew signatures on a job report).
 *
 * As in classic, Confirm also takes an empty pad: the signature is then removed. Closing the window
 * changes nothing.
 *
 *     const value = await SignatureDialog.sign({appName, windowId, name: 'J. Smith', value: {image, data}});
 *     // null: closed; {image: null, data: []}: confirmed empty; else {image, data}
 *     // pms row: signature = value.image, signatureData = JSON.stringify(value.data), signed = value.data.length > 0
 *
 * @class GO.form.SignatureDialog
 * @extends GO.Window
 */
class SignatureDialog extends Window {
    static config = {
        className: 'GO.form.SignatureDialog',
        cls      : ['go-signature-dialog'],
        modal    : true,
        headerConfig: headerTools('close'),
        resizable: false,
        // no animateTarget: position explicitly, .neo-floating parks it off-screen
        wrapperStyle: {left: 'max(0px, calc(50vw - 215px))', top: '20vh', width: 'min(430px, 100vw)'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * Who signs: shown in the title
         * @member {String|null} name=null
         */
        name: null,
        /**
         * The current signature {image, data}, null for none
         * @member {Object|null} value=null
         */
        value: null
    }

    /**
     * The confirmed signature, null when closed without Confirm
     * @member {Object|null} answer=null
     */
    answer = null
    /**
     * Resolver of sign(), null when not opened with it
     * @member {Function|null} resolve=null
     */
    resolve = null

    /**
     * @summary The title with the name, the pad and Confirm.
     * @param {Object} config
     */
    construct(config) {
        // with the config: a title set after construct() needs the header's DOM
        super.construct({title: config.name ? fmt(t('Provide Signature for {name}'), {name: config.name}) : t('Provide Signature'), ...config});

        let me = this;

        me.items = [{
            module   : SignatureField,
            reference: 'signature',
            name     : 'signature',
            masked   : false,
            value    : me.value
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            items : ['->', {
                module : Button,
                ui     : 'primary',
                text   : t('Confirm'),
                handler: () => me.onConfirm()
            }]
        }]
    }

    /**
     * @summary Takes the drawn signature (an empty one as {image: null, data: []}) and closes.
     */
    onConfirm() {
        let me    = this,
            value = me.getReference('signature').value;

        // only a PNG data URL leaves the dialog: another image was never shown on the pad
        me.answer = {image: signatureImage(value), data: Array.isArray(value?.data) ? value.data : []};
        me.close()
    }

    /**
     * @summary Settles sign() also when the dialog is destroyed without being closed.
     * @param {...*} args
     */
    destroy(...args) {
        this.resolve?.(this.answer);
        super.destroy(...args)
    }

    /**
     * @summary Opens the dialog and waits for it.
     * @param {Object} config appName, windowId, name, value
     * @returns {Promise<Object|null>} {image, data} on Confirm, null when closed
     */
    static sign(config) {
        return new Promise(resolve => {
            const dialog = Neo.create(SignatureDialog, config);

            dialog.resolve = resolve;
            dialog.on('close', () => resolve(dialog.answer))
        })
    }
}

export default Neo.setupClass(SignatureDialog);
