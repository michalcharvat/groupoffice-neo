import Button          from '../../button/Button.mjs';
import SignatureDialog from '../../form/SignatureDialog.mjs';
import SignatureField, {signatureImage} from '../../form/SignatureField.mjs';
import Container       from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar         from '../../../node_modules/neo.mjs/src/toolbar/Base.mjs';

/**
 * @summary Dev tab: GO.form.SignatureField (signature_pad on the main thread): the "Tap to sign" mask,
 * value, required, read only, and GO.form.SignatureDialog as pms signs a crew member.
 * @class GO.dev.demo.SignatureField
 * @extends Neo.container.Base
 */
class SignatureFieldDemo extends Container {
    static config = {
        className: 'GO.dev.demo.SignatureField',
        layout   : {ntype: 'vbox', align: 'stretch'},
        cls      : ['go-gap-md'],
        style    : {padding: '16px'}
    }

    /**
     * Last signature confirmed in the dialog
     * @member {Object|null} signed=null
     */
    signed = null

    /**
     * @summary The field, the buttons and the output.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module   : SignatureField,
            reference: 'field',
            name     : 'signature',
            labelText: 'Signature',
            required : true,
            flex     : 'none'
        }, {
            module: Toolbar,
            flex  : 'none',
            items : [
                {module: Button, text: 'Get value', handler: () => me.onGetValue()},
                {module: Button, text: 'Validate',  handler: () => me.onValidate()},
                {module: Button, text: 'Read only', handler: () => me.onReadOnly()},
                {module: Button, text: 'Sign in a dialog', handler: () => me.onSign()}
            ]
        }, {
            ntype    : 'component',
            reference: 'output',
            flex     : 'none',
            style    : {minHeight: '3em'},
            html     : ''
        }]
    }

    /**
     * @summary Shows a value as its image and the number of strokes.
     * @param {Object|null} value
     * @returns {String} HTML
     */
    renderSignature(value) {
        if (!value) {
            return '<p>no signature</p>'
        }

        const image = signatureImage(value),
              img   = image ? `<img src="${image}" alt="" style="max-height: 80px; border: 1px dashed var(--fg-line)">` : '';

        return `<p>strokes: ${Array.isArray(value.data) ? value.data.length : 0}</p>${img}`
    }

    /**
     * @summary Shows the field's value.
     */
    onGetValue() {
        this.getReference('output').html = this.renderSignature(this.getReference('field').value)
    }

    /**
     * @summary Shows whether the value is valid.
     */
    onValidate() {
        this.getReference('output').html = this.getReference('field').validate(false) ? '<p>valid</p>' : '<p>invalid: signature required</p>'
    }

    /**
     * @summary Toggles read only.
     */
    onReadOnly() {
        const field = this.getReference('field');
        field.readOnly = !field.readOnly
    }

    /**
     * @summary Opens the dialog with the last confirmed signature, shows what it returns.
     * @returns {Promise<void>}
     */
    async onSign() {
        let me    = this,
            value = await SignatureDialog.sign({appName: me.appName, windowId: me.windowId, name: 'J. Smith', value: me.signed});

        if (value) {
            me.signed = value.data.length ? value : null
        }

        me.getReference('output').html = value ? '<p>confirmed</p>' + me.renderSignature(value) : '<p>closed without Confirm</p>'
    }
}

export default Neo.setupClass(SignatureFieldDemo);
