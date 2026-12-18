import NumberField   from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Number.mjs';
import BoolCheckBox  from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import FormContainer from '../../../../../../../views/neo/src/form/FormContainer.mjs';
import {t}           from '../view/util.mjs';

/**
 * @summary A Dovecot auto expunge period (GOUI autoExpungeField): a switch and a number of days, one value for the
 * form, "<days>d" or "0" (off). An empty value is 30 days.
 *
 *     {module: AutoExpungeField, name: 'autoExpunge'}          // MailboxDialog
 *     {module: AutoExpungeField, name: 'defaultAutoExpunge'}   // DomainDialog, what new mailboxes get
 *
 * @class GO.community.maildomains.form.AutoExpungeField
 * @extends GO.form.FormContainer
 */
class AutoExpungeField extends FormContainer {
    static config = {
        /**
         * @member {String} className='GO.community.maildomains.form.AutoExpungeField'
         * @protected
         */
        className: 'GO.community.maildomains.form.AutoExpungeField',
        // the rows of the fieldset these fields used to sit in (core .go-fieldset gap)
        layout   : {ntype: 'vbox', align: 'stretch', gap: '1.6rem'},
        items    : [{
            module    : BoolCheckBox,
            name      : 'enabled',
            valueLabel: t('Auto expunge'),
            listeners : {change: 'up.syncDays'}
        }, {
            ntype: 'component',
            cls  : ['go-field-hint'],
            text : t('Automatically delete mail from the Trash and Spam folder after a period of time.')
        }, {
            module       : NumberField,
            name         : 'days',
            labelText    : t('Expunge after days'),
            labelPosition: 'inline',
            flex         : 'none',
            minValue     : 1,
            // neo's NumberField defaults to maxValue 100
            maxValue     : Number.MAX_SAFE_INTEGER,
            stepSize     : 1
        }]
    }

    /**
     * @summary "<days>d" or "0" → switch and days
     * @param {String|null} value
     * @returns {{enabled: Boolean, days: Number}}
     */
    static toFields(value) {
        const expunge = String(value ?? '30d');
        return {enabled: expunge !== '0', days: parseInt(expunge) || 30}
    }

    /**
     * @summary Switch and days → "<days>d" or "0"
     * @param {{enabled: Boolean, days: Number|String}} fields
     * @returns {String}
     */
    static toValue({enabled, days}) {
        return enabled ? (parseInt(days) || 30) + 'd' : '0'
    }

    /**
     * @summary The days field is off while the switch is.
     */
    syncDays() {
        const fields = this.getChildFields();
        fields[1].disabled = !fields[0].checked
    }

    /**
     * @summary The period string as the switch and days.
     * @param {String|null} value
     * @param {Boolean} [reset=false]
     * @protected
     */
    applyValue(value, reset = false) {
        super.applyValue(AutoExpungeField.toFields(value), reset);
        this.syncDays()
    }

    /**
     * @summary The switch and days as the period string.
     * @returns {String} "<days>d" or "0"
     */
    getSubmitValue() {
        return AutoExpungeField.toValue(super.getSubmitValue())
    }
}

export default Neo.setupClass(AutoExpungeField);
