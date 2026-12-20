import NeoDateField from '../../node_modules/neo.mjs/src/form/field/Date.mjs';
import {formatDate, userFormat} from '../Format.mjs';
import {fmt, t} from '../Translate.mjs';
import {parseYmd, toYmd, userDateToYmd} from '../DateUtil.mjs';

/**
 * @summary A date field in the user's date format with a picker that starts on the user's first weekday.
 *
 * GO.form.DateField (ExtJS go.form.DateField): a text input in the user's date format
 * (User.dateFormat) with neo's date picker, whose weeks start on the user's first weekday.
 * Value "Y-m-d". Typing also takes "Y-m-d" and a two digit year (ExtJS altFormats). A value
 * with a time part ("2026-10-16T10:00:00Z", a Date) keeps only the date.
 *
 *     {module: DateField, name: 'dueAt', labelText: t('Due'), labelPosition: 'inline', minValue: '2026-01-01'}
 * @class GO.form.DateField
 * @extends Neo.form.field.Date
 */
class DateField extends NeoDateField {
    static config = {
        /**
         * @member {String} className='GO.form.DateField'
         * @protected
         */
        className: 'GO.form.DateField',
        /**
         * @member {String} ntype='go-datefield'
         * @protected
         */
        ntype    : 'go-datefield',
        inputType: 'text'
    }

    /**
     * @summary Starts the date picker's weeks on the user's first weekday unless dateSelectorConfig says otherwise.
     */
    construct(config) {
        super.construct({
            ...config,
            dateSelectorConfig: {weekStartDay: Number(userFormat.firstWeekday) || 0, ...config?.dateSelectorConfig}
        })
    }

    /**
     * @summary Parses typed text in the user's date format or as Y-m-d.
     *
     * Typed text → "Y-m-d"
     * @param {String|null} text
     * @param {Boolean} [lenient=true] false: a four letter year must have 4 digits (typing)
     * @returns {String|null} null when empty or not a date
     */
    static parse(text, lenient = true) {
        text = String(text ?? '').trim();

        const iso    = /^\d{4}-\d{1,2}-\d{1,2}$/.test(text),
              format = iso ? 'Y-m-d' : userFormat.dateFormat,
              parts  = text.split(/\D+/),
              year   = format.replace(/[^djmnYy]/g, '').search(/[Yy]/);

        // three numbers and nothing else; a "Y" year of fewer than 4 digits only when lenient:
        // while typing "1990" the field must not take 2001 and 2019 on the way
        if (!/^\d+\D+\d+\D+\d+$/.test(text) || (!lenient && format.includes('Y') && parts[year]?.length !== 4)) {
            return null
        }

        // "1-2-26" in d-m-Y: year 2026
        const ymd = userDateToYmd(text, format)?.replace(/^(\d{1,2})-/, (m, y) => (2000 + Number(y)) + '-');

        const date = parseYmd(ymd);

        return date && toYmd(date) === ymd ? ymd : null
    }

    /**
     * @summary Formats a Y-m-d value in the user's date format.
     * @param {String|null} value "Y-m-d"
     * @returns {String} the text shown for a value
     */
    static show(value) {
        const date = parseYmd(value);
        return date ? formatDate(date, userFormat.dateFormat) : ''
    }

    /**
     * @summary Keeps only the date of a Date or a value with a time part.
     */
    beforeSetValue(value, oldValue) {
        if (value instanceof Date) {
            value = isNaN(value) ? null : toYmd(value)
        } else if (typeof value === 'string' && value.length > 10) {
            value = value.substring(0, 10)
        }

        return super.beforeSetValue(value || null, oldValue)
    }

    beforeSetMinValue(value) {
        return value instanceof Date ? toYmd(value) : value
    }

    beforeSetMaxValue(value) {
        return value instanceof Date ? toYmd(value) : value
    }

    /**
     * @summary Shows the value in the user's format, leaving the text being typed while it means the same date.
     */
    updateInputValueFromValue(value) {
        let me = this;

        // while typing, "1-2" stays as typed until it is a date
        if (me.containsFocus && me.inputValue && DateField.parse(me.inputValue, false) === value) {
            return
        }

        me.invalidInput = false;
        me.inputValue   = DateField.show(value) || null
    }

    /**
     * @summary Takes typed text as the value; text that is no date gives null and marks the input invalid.
     */
    updateValueFromInputValue(text) {
        let me = this;

        if ((text || '') === DateField.show(me.value)) {
            return
        }

        // while typing, a short year waits for the focus to leave (onFocusLeave())
        const ymd = DateField.parse(text, !me.containsFocus);

        me.invalidInput = !!text && !ymd;
        me.value        = ymd
    }

    /**
     * @summary Writes the typed date in the user's format once the field loses focus.
     */
    onFocusLeave(data) {
        super.onFocusLeave(data);

        let me = this;

        if (me.isDestroyed) {
            return
        }

        // typed "1-2-26" is taken now; text that is no date stays and shows the error
        if (!me.value && me.inputValue) {
            const ymd = DateField.parse(me.inputValue);

            if (ymd) {
                const oldValue = me.value;

                me.invalidInput = false;
                me.value        = ymd;
                // the value, not ymd: a subclass (DateTimeField) adds its time
                me.fireUserChangeEvent(me.value, oldValue)
            }
        }

        // "01-02-2026"
        me.value && (me.inputValue = DateField.show(me.value))
    }

    /**
     * @summary Resets the value and the shown text.
     */
    reset(value = null) {
        super.reset(value instanceof Date ? toYmd(value) : (typeof value === 'string' ? value.substring(0, 10) : value));
        // a value that was null already leaves typed text in the input
        this.invalidInput = false;
        this.inputValue   = DateField.show(this.value) || null
    }

    /**
     * @summary Checks the typed text, then minValue and maxValue.
     */
    validate(silent = true) {
        let me = this;

        me.errorTextInvalidDate = t('Invalid input');

        if (!super.validate(silent)) {
            return false
        }

        const {maxValue, minValue, value} = me,
              error = !value ? null
                  : minValue && value < minValue ? fmt(t('Please select a value that is not earlier than {min}'), {min: DateField.show(minValue)})
                  : maxValue && value > maxValue ? fmt(t('Please select a value that is no later than {max}'), {max: DateField.show(maxValue)})
                  : null;

        if (error) {
            me._error = error;
            !me.clean && me.updateError(error, silent);
            return false
        }

        return true
    }

    /**
     * @returns {String|null} "Y-m-d"
     */
    getSubmitValue() {
        return this.value || null
    }

    /**
     * @returns {Date|null} local midnight
     */
    getValueAsDate() {
        return parseYmd(this.value)
    }
}

export default Neo.setupClass(DateField);
