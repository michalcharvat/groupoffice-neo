import TextField from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Trigger   from '../../node_modules/neo.mjs/src/form/field/trigger/Base.mjs';
import {readText} from '../clipboard.mjs';
import {notify}   from '../Notify.mjs';
import {t}        from '../Translate.mjs';

/**
 * @summary The paste trigger of GO.form.PasteButtonField.
 * @class GO.form.PasteButtonTrigger
 * @extends Neo.form.field.trigger.Base
 */
class PasteTrigger extends Trigger {
    static config = {
        /**
         * @member {String} className='GO.form.PasteButtonTrigger'
         * @protected
         */
        className: 'GO.form.PasteButtonTrigger',
        baseCls  : ['neo-field-trigger', 'go-paste-trigger'],
        iconCls  : 'fa fa-paste',
        type     : 'paste'
    }

    /**
     * @summary Pastes the clipboard text into the field.
     * @protected
     */
    onTriggerClick() {
        this.field.paste()
    }
}

Neo.setupClass(PasteTrigger);

/**
 * @summary A text field with a "paste from the clipboard" trigger (ExtJS go.form.PasteButtonField),
 * e.g. an authenticator secret or a code copied from another app.
 *
 *     {module: PasteButtonField, name: 'code', labelText: t('Code'), labelPosition: 'inline'}
 *
 * The browser asks the user for permission to read the clipboard; a refusal or a browser
 * without the Clipboard API shows a message and leaves the value.
 * @class GO.form.PasteButtonField
 * @extends Neo.form.field.Text
 */
class PasteButtonField extends TextField {
    static config = {
        /**
         * @member {String} className='GO.form.PasteButtonField'
         * @protected
         */
        className: 'GO.form.PasteButtonField',
        /**
         * @member {String} ntype='go-pastebuttonfield'
         * @protected
         */
        ntype    : 'go-pastebuttonfield',
        triggers : [PasteTrigger]
    }

    /**
     * @summary Sets the clipboard text as the user's value.
     * @returns {Promise<Boolean>} false when the clipboard could not be read
     */
    async paste() {
        let me     = this,
            result = await readText(me.windowId);

        if (me.isDestroyed) {
            return false
        }

        if (result?.error || typeof result?.text !== 'string') {
            notify(me, result?.error === 'unsupported' ? t("Reading from your clipboard isn't supported") : t("Reading from your clipboard isn't allowed"), {title: t('Sorry')});
            return false
        }

        const oldValue = me.value;

        me.clean = false;
        me.value = result.text.trim();
        me.fireUserChangeEvent(me.value, oldValue);
        return true
    }

    /**
     * @summary The text, '' when empty like a plain text field (GO.form.EntityPanel sends '' for those, not null).
     * @returns {String}
     */
    getSubmitValue() {
        return super.getSubmitValue() ?? ''
    }
}

export default Neo.setupClass(PasteButtonField);
