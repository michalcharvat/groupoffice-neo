import TextField from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import {formatNumber, parseNumber} from '../Format.mjs';
import {fmt, t} from '../Translate.mjs';

/**
 * @summary A number field in the user's decimal and thousand separators with fixed decimals.
 *
 * GO.form.NumberField (ExtJS go.form.NumberField / legacy GO.form.NumberField): a text input
 * that shows the number in the user's decimal and thousand separators with fixed decimals,
 * right aligned. The value is a Number or null; typing "1.5" works for a user with decimal ",".
 *
 *     {module: NumberField, name: 'price', labelText: t('Price'), labelPosition: 'inline', decimals: 2, minValue: 0}
 *
 * `multiplier` shows value × multiplier (ExtJS multiplier), e.g. 100 for a fraction shown as percent.
 * neo.mjs Number (native number input) stays the field for plain integers like a port or a limit.
 * @class GO.form.NumberField
 * @extends Neo.form.field.Text
 */
class NumberField extends TextField {
    static config = {
        /**
         * @member {String} className='GO.form.NumberField'
         * @protected
         */
        className: 'GO.form.NumberField',
        /**
         * @member {String} ntype='go-numberfield'
         * @protected
         */
        ntype    : 'go-numberfield',
        baseCls  : ['go-numberfield', 'neo-textfield'],
        /**
         * Decimals shown and kept (ExtJS decimalPrecision)
         * @member {Number} decimals_=2
         * @reactive
         */
        decimals_: 2,
        /**
         * @member {Number|null} maxValue=null
         */
        maxValue: null,
        /**
         * @member {Number|null} minValue=null
         */
        minValue: null,
        /**
         * The input shows value × multiplier
         * @member {Number} multiplier=1
         */
        multiplier: 1,
        /**
         * false: no thousand separators, e.g. a year (2026, not 2.026) with `decimals: 0`
         * @member {Boolean} thousandsSeparator=true
         */
        thousandsSeparator: true
    }

    /**
     * @summary Asks for a decimal keyboard on touch devices.
     */
    construct(config) {
        super.construct(config);

        const input = this.getInputEl();

        input.inputmode = 'decimal';
        this.update()
    }

    /**
     * @summary Shows the value again with the new decimals.
     */
    afterSetDecimals(value, oldValue) {
        oldValue !== undefined && this.updateInputValueFromValue(this.value)
    }

    /**
     * @summary Takes a number or a numeric string as the value, anything else as null.
     *
     * A string from code or the server is a JS number ("12.5"); typed text comes through
     * updateValueFromInputValue()
     * @param {Number|String|null} value
     * @param {Number|null} oldValue
     * @returns {Number|null}
     */
    beforeSetValue(value, oldValue) {
        if (value === null || value === undefined || value === '') {
            return null
        }

        const number = typeof value === 'number' ? value : (/^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/.test(value) ? Number(value) : parseNumber(value));

        return number !== null && isFinite(number) ? number : null
    }

    /**
     * @summary Formats a value for the input.
     * @param {Number|null} value
     * @returns {String} the text shown for a value
     */
    textFor(value) {
        return value === null || value === undefined ? '' : formatNumber(value * this.multiplier, this.decimals, this.thousandsSeparator)
    }

    /**
     * @summary Parses typed text into a value.
     * @param {String|null} text as typed
     * @returns {Number|null} rounded to decimals, divided by multiplier
     */
    valueFromText(text) {
        const number = parseNumber(text);
        return number === null ? null : Number(number.toFixed(this.decimals)) / this.multiplier
    }

    /**
     * @summary Shows the value in the user's format, leaving the text being typed while it means the same number.
     */
    updateInputValueFromValue(value) {
        let me = this;

        // while typing, "1,5" stays as typed instead of turning into "1,50"
        if (me.containsFocus && me.inputValue && me.valueFromText(me.inputValue) === value) {
            return
        }

        me.inputValue = me.textFor(value) || null
    }

    /**
     * @summary Takes typed text as the value unless it is the text of the current value.
     */
    updateValueFromInputValue(text) {
        let me = this;

        // the text of the current value: a loaded 1.2345 with 2 decimals keeps its value
        if ((text || '') !== me.textFor(me.value)) {
            me.value = me.valueFromText(text)
        }
    }

    /**
     * @summary Resets the value and the shown text.
     */
    reset(value = null) {
        super.reset(value);
        // the normalised value as the original: reset("12.5") is not dirty
        this.originalConfig.value = this.value;
        // a value that was null already leaves typed text in the input
        this.inputValue = this.textFor(this.value) || null
    }

    /**
     * @summary Writes the typed number in the user's format once the field loses focus.
     */
    onFocusLeave(data) {
        super.onFocusLeave(data);

        let me = this;

        // typed "1,5" → "1,50"; "abc" stays so the error shows what is wrong
        !me.isDestroyed && me.value !== null && (me.inputValue = me.textFor(me.value))
    }

    /**
     * @summary The error for text that is no number or a value out of minValue / maxValue.
     * @returns {String|null} the error a valid text field can still have
     * @protected
     */
    getNumberError() {
        let me                         = this,
            {inputValue, maxValue, minValue, value} = me;

        if (value === null) {
            return inputValue ? t('Invalid input') : null
        }

        if (minValue !== null && value < minValue) {
            return fmt(t('The minimum value for this field is {0}'), {0: me.textFor(minValue)})
        }

        if (maxValue !== null && value > maxValue) {
            return fmt(t('The maximum value for this field is {0}'), {0: me.textFor(maxValue)})
        }

        return null
    }

    /**
     * @summary Validates like a text field, then the number itself.
     */
    validate(silent = true) {
        let me = this;

        if (!super.validate(silent)) {
            return false
        }

        const error = me.getNumberError();

        if (error) {
            me._error = error;
            !me.clean && me.updateError(error, silent);
            return false
        }

        return true
    }

    /**
     * @summary The number, null when empty.
     * @returns {Number|null}
     */
    getSubmitValue() {
        return this.value
    }
}

export default Neo.setupClass(NumberField);
