import Button        from '../button/Button.mjs';
import Window, {headerTools} from '../Window.mjs';
import FormContainer from '../../node_modules/neo.mjs/src/form/Container.mjs';
import TextArea      from '../../node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField     from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Toolbar       from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary Asks for one line of text (GOUI prompt(), ExtJS Ext.Msg.prompt), e.g. a new name.
 *
 *     const name = await TextPrompt.ask({appName, windowId, title, label: t('Name'), value: 'New folder',
 *         validator: value => value.includes('/') ? t('Invalid name') : null})   // null: cancelled
 *
 * `multiline: true` asks in a text area (ExtJS Ext.Msg.prompt with multiline), e.g. a reason; Enter adds a line there.
 *
 *     const reason = await TextPrompt.ask({appName, windowId, title, label: t('Reason'), multiline: true})
 */
class TextPrompt extends Window {
    static config = {
        className: 'GO.view.TextPrompt',
        cls      : ['go-confirm-dialog', 'go-text-prompt'],
        modal    : true,
        headerConfig: headerTools('close'),
        resizable: false,
        title    : '',
        wrapperStyle: { width: '400px'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * Text above the field
         * @member {String} message=''
         */
        message: '',
        /**
         * @member {String} label=''
         */
        label: '',
        /**
         * @member {String} value=''
         */
        value: '',
        /**
         * Text to select when the dialog opens: 'all' or the part before the last dot
         * (a file name without its extension)
         * @member {String} select='all'
         */
        select: 'all',
        /**
         * (value) => error text or null
         * @member {Function|null} validator=null
         */
        validator: null,
        /**
         * A text area of several lines instead of one line (ExtJS Ext.Msg.prompt multiline)
         * @member {Boolean} multiline=false
         */
        multiline: false,
        /**
         * Height of the text area in px (multiline), e.g. 480 for the HTML editor's source
         * @member {Number} textHeight=120
         */
        textHeight: 120,
        /**
         * Accept an empty text (e.g. to clear a description)
         * @member {Boolean} allowEmpty=false
         */
        allowEmpty: false
    }

    /**
     * Entered text, null when cancelled
     * @member {String|null} answer=null
     */
    answer = null

    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            ntype : 'component',
            cls   : ['go-confirm-message'],
            text  : me.message,
            hidden: !me.message
        }, {
            module   : FormContainer,
            reference: 'form',
            // a text area takes Enter as a new line
            keys     : me.multiline ? null : {Enter: () => me.onOk()},
            items    : [{
                module       : me.multiline ? TextArea : TextField,
                ...(me.multiline ? {height: me.textHeight} : {}),
                name         : 'text',
                reference    : 'text',
                labelText    : me.label,
                labelPosition: 'inline',
                value        : me.value,
                required     : !me.allowEmpty
            }]
        }, {
            ntype    : 'component',
            reference: 'error',
            cls      : ['go-form-error'],
            text     : ''
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            items : ['->', {
                module : Button,
                text   : t('Cancel'),
                handler: () => me.close()
            }, {
                module : Button,
                ui     : 'primary',
                text   : t('Ok'),
                handler: () => me.onOk()
            }]
        }]
    }

    onConstructed() {
        super.onConstructed();

        let me = this;

        me.timeout(100).then(async () => {
            const field = !me.isDestroyed && me.getReference('text');

            if (!field) {
                return
            }

            const inputId = field.getInputElId(),
                  value   = String(me.value || ''),
                  dot     = value.lastIndexOf('.');

            await field.focus(inputId);

            // the name of a file without its extension, like a file manager
            Neo.main.DomAccess.selectNode({id: inputId, start: 0, end: me.select !== 'all' && dot > 0 ? dot : value.length, windowId: me.windowId})
        })
    }

    onOk() {
        let me    = this,
            value = String(me.getReference('text').value ?? '').trim(),
            error = !value ? (me.allowEmpty ? null : t('This field is required')) : me.validator?.(value) || null;

        me.getReference('error').text = error || '';

        if (error) {
            return
        }

        me.answer = value;
        me.close()
    }

    /**
     * @param {Object} config appName, windowId, title, message, label, value, select, validator, allowEmpty, multiline, textHeight
     * @returns {Promise<String|null>}
     */
    static ask(config) {
        return new Promise(resolve => {
            const dialog = Neo.create(TextPrompt, config);
            dialog.on('close', () => resolve(dialog.answer))
        })
    }
}

export default Neo.setupClass(TextPrompt);
