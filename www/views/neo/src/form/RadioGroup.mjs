import FormContainer from './FormContainer.mjs';
import Radio         from '../../node_modules/neo.mjs/src/form/field/Radio.mjs';
import {t}           from '../Translate.mjs';

/**
 * @summary A choice of one option as radio buttons with one form value: the value of the checked
 * option, null when none is (ExtJS go.form.RadioGroup `radiogroup`).
 *
 * The value keeps the option's own type (a number id stays a number, null is an option too);
 * a loaded value matches an option as a string, so "1" from the server checks option 1.
 *
 *     {module: RadioGroup, name: 'gender', label: t('Gender'), options: [
 *         {label: t('Unknown'), value: null}, {label: t('Male'), value: 'M'}, {label: t('Female'), value: 'F'}
 *     ]}
 *
 * ExtJS items {boxLabel, inputValue} are options {label, value}; ExtJS `columns: 1` is `vertical: true`,
 * `columns: 3` lines the options up in three equal columns (ExtJS RadioGroup columns).
 *
 * `type: 'button'` shows the options as segmented toggle buttons (GOUI RadioField type "button"):
 *
 *     {module: RadioGroup, name: 'freeBusyStatus', type: 'button', options: [
 *         {label: t('Busy'), value: 'busy'}, {label: t('Free'), value: 'free'}
 *     ]}
 * @class GO.form.RadioGroup
 * @extends GO.form.FormContainer
 */
class RadioGroup extends FormContainer {
    static config = {
        /**
         * @member {String} className='GO.form.RadioGroup'
         * @protected
         */
        className: 'GO.form.RadioGroup',
        /**
         * @member {String} ntype='go-radiogroup'
         * @protected
         */
        ntype    : 'go-radiogroup',
        baseCls  : ['go-radiogroup', 'go-containerfield', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * Legend above the options
         * @member {String} label=''
         */
        label: '',
        /**
         * The options {label, value}, value of any type
         * @member {Object[]} options=[]
         */
        options: [],
        /**
         * One option per line, otherwise side by side
         * @member {Boolean} vertical=false
         */
        vertical: false,
        /**
         * Options in this many equal columns, row by row (ExtJS columns); null: side by side, wrapping
         * @member {Number|null} columns=null
         */
        columns: null,
        /**
         * 'box': radio buttons, 'button': segmented toggle buttons (GOUI RadioField type)
         * @member {String} type='box'
         */
        type: 'box'
    }

    /** The value of the last reset(): isDirty compares with it */
    originalValue = null

    /**
     * @summary Builds the legend, one radio per option and the error line. The radios share a
     * name of their own: native radio exclusivity works per name, the form value is this field's.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me        = this,
            radioName = me.id + '-radio';

        me.items = [{
            ntype : 'component',
            tag   : 'label',
            cls   : ['go-radiogroup-label'],
            flex  : 'none',
            hidden: !me.label,
            text  : me.label || ''
        }, {
            ntype : 'container',
            cls   : ['go-radiogroup-options', ...(me.columns > 0 ? ['go-columns'] : []), ...(me.type === 'button' ? ['go-segments'] : [])],
            style : me.columns > 0 ? {gridTemplateColumns: `repeat(${parseInt(me.columns, 10)}, minmax(0, 1fr))`} : null,
            flex  : 'none',
            layout: me.vertical ? {ntype: 'vbox', align: 'start'} : {ntype: 'hbox', align: 'center', wrap: 'wrap'},
            items : me.options.map((option, index) => ({
                module        : Radio,
                name          : radioName,
                value         : String(index),
                valueLabel    : option.label,
                hideLabel     : true,
                uncheckedValue: null,
                flex          : 'none',
                disabled      : !!(me.disabled || option.disabled)
            }))
        }, {
            ntype    : 'component',
            reference: 'radioError',
            cls      : ['go-radiogroup-error'],
            flex     : 'none'
        }]
    }

    /**
     * @summary The radios of the options, in the order of `options`.
     * @returns {Neo.form.field.Radio[]}
     */
    getRadios() {
        return this.getChildFields().filter(field => field instanceof Radio)
    }

    /**
     * @summary The index of the option a value checks.
     * @param {*} value
     * @returns {Number} -1 for none
     * @protected
     */
    indexOf(value) {
        const key = value === undefined || value === '' ? null : value;
        return this.options.findIndex(o => (o.value ?? null) === null ? key === null : key !== null && String(o.value) === String(key))
    }

    /**
     * @summary The value of the checked option, null when none is checked.
     * @returns {*}
     */
    getSubmitValue() {
        const checked = this.getRadios().find(radio => radio.checked);
        return checked ? this.options[Number(checked.value)]?.value ?? null : null
    }

    /**
     * @summary Checks the option of the value, unchecks the others.
     * @param {*} value
     * @param {Boolean} [reset=false] also as the original value
     * @protected
     */
    applyValue(value, reset = false) {
        let me    = this,
            index = me.indexOf(value);

        me.suspendChange = true;
        me.getRadios().forEach((radio, i) => {
            radio.checked = i === index;
            reset && (radio.clean = true)
        });
        me.suspendChange = false;

        if (reset) {
            me.originalValue = me.getSubmitValue();
            me.showError(null)
        }
    }

    /**
     * @summary Another option is checked than at the last reset().
     */
    get isDirty() {
        return this.getSubmitValue() !== this.originalValue
    }

    /**
     * @summary Shows or hides the error line below the options.
     * @param {String|null} text
     * @protected
     */
    showError(text) {
        const error = this.getReference('radioError');

        // empty: hidden by the theme (:empty)
        error && (error.text = text || '');

        this.toggleCls('go-invalid', !!text)
    }

    /**
     * @summary A required group needs a checked option (ExtJS allowBlank false).
     * @returns {Boolean}
     */
    isEmptyAndRequired() {
        return !!this.required && this.getSubmitValue() === null
    }

    /**
     * @summary Valid unless required and nothing is checked.
     */
    isValid() {
        return !this.isEmptyAndRequired()
    }

    /**
     * @summary Validates the required choice; shows the error unless silent, clears a shown one when valid.
     * @param {Boolean} [silent=true]
     * @returns {Boolean}
     */
    validate(silent = true) {
        const valid = this.isValid();

        (!silent || valid) && this.showError(valid ? null : t('Required field'));

        return valid
    }

    /**
     * @summary Clears a shown error once an option is checked.
     * @param {Object} data
     * @protected
     */
    onChildChange(data) {
        let me    = this,
            radio = data.component;

        if (radio === me || me.suspendChange) {
            return
        }

        // neo fires the newly checked radio before it unchecks the old one: take the value
        // from the checked one, skip the uncheck
        if (radio instanceof Radio) {
            if (!radio.checked) {
                return
            }

            me.fire('change', {component: me, value: me.options[Number(radio.value)]?.value ?? null})
        } else {
            super.onChildChange(data)
        }

        me.getReference('radioError')?.text && me.validate()
    }
}

export default Neo.setupClass(RadioGroup);
