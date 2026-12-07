import TextField from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import {formatDate, userFormat} from '../Format.mjs';
import {t} from '../Translate.mjs';

const pad = n => String(n).padStart(2, '0');

/**
 * @summary A time field in the user's time format whose value is seconds, minutes or "H:i:s".
 *
 * GO.form.TimeField (ExtJS go.form.TimeField `nativetimefield`, legacy GO.form.TimeField): a
 * text input in the user's time format (User.timeFormat, "G:i" or "g:i a"). Typing takes
 * "13:05", "1305", "1:05 pm", "9" or "9a".
 *
 * Value (ExtJS asInteger / inMinutes):
 * - asInteger (default): seconds since midnight (3900 for "1:05")
 * - asInteger, inMinutes: minutes (65)
 * - asInteger false: "H:i:s" ("01:05:00", like a MySQL time)
 * - asInteger false, withSeconds false: "H:i" ("01:05", ExtJS timefield format 'H:i')
 *
 *     {module: TimeField, name: 'reminderTime', labelText: t('Time'), labelPosition: 'inline', asInteger: false}
 * @class GO.form.TimeField
 * @extends Neo.form.field.Text
 */
class TimeField extends TextField {
    static config = {
        /**
         * @member {String} className='GO.form.TimeField'
         * @protected
         */
        className: 'GO.form.TimeField',
        /**
         * @member {String} ntype='go-timefield'
         * @protected
         */
        ntype    : 'go-timefield',
        baseCls  : ['go-timefield', 'neo-textfield'],
        /**
         * Value as a number (seconds, or minutes with inMinutes) instead of "H:i:s"
         * @member {Boolean} asInteger=true
         */
        asInteger: true,
        /**
         * With asInteger: minutes instead of seconds
         * @member {Boolean} inMinutes=false
         */
        inMinutes: false,
        /**
         * Without asInteger: "H:i:s" (true) or "H:i" (false)
         * @member {Boolean} withSeconds=true
         */
        withSeconds: true
    }

    /**
     * @summary Parses typed 24 hour or am/pm text into minutes since midnight.
     *
     * Typed text → minutes since midnight
     * @param {String|null} text
     * @returns {Number|null} null when empty or not a time
     */
    static parse(text) {
        const m = /^(\d{1,2})(?:[:.]?(\d{2}))?(?::\d{2})?\s*([ap])?\.?m?\.?$/i.exec(String(text ?? '').trim());

        if (!m) {
            return null
        }

        let h      = Number(m[1]),
            i      = Number(m[2] || 0),
            suffix = m[3]?.toLowerCase();

        if (suffix) {
            if (h < 1 || h > 12) {
                return null
            }

            h = h % 12 + (suffix === 'p' ? 12 : 0)
        }

        return h < 24 && i < 60 ? h * 60 + i : null
    }

    /**
     * @summary Formats minutes since midnight in the user's time format.
     * @param {Number|null} minutes since midnight
     * @returns {String} in the user's time format
     */
    static show(minutes) {
        return minutes === null ? '' : formatDate(new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60), userFormat.timeFormat)
    }

    /**
     * @summary Converts a value in this field's format to minutes since midnight.
     * @param {Number|String|null} value in this field's value format
     * @returns {Number|null} minutes since midnight
     */
    toMinutes(value) {
        if (value === null || value === undefined || value === '') {
            return null
        }

        // "3600" from code or the server: a number in this field's unit
        if (this.asInteger && typeof value === 'string' && /^\d+$/.test(value)) {
            value = Number(value)
        }

        if (typeof value === 'number') {
            return isNaN(value) ? null : Math.floor((this.inMinutes ? value : value / 60)) % (24 * 60)
        }

        // "H:i:s" from the server; a typed spelling also works
        const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value);
        return m ? (Number(m[1]) * 60 + Number(m[2])) % (24 * 60) : TimeField.parse(value)
    }

    /**
     * @summary Converts minutes since midnight to this field's value format.
     * @param {Number|null} minutes
     * @returns {Number|String|null} in this field's value format
     */
    fromMinutes(minutes) {
        let me = this;

        if (minutes === null) {
            return null
        }

        return me.asInteger ? (me.inMinutes ? minutes : minutes * 60) : `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}${me.withSeconds ? ':00' : ''}`
    }

    /**
     * @summary Normalises the value to this field's value format.
     */
    beforeSetValue(value) {
        return this.fromMinutes(this.toMinutes(value))
    }

    /**
     * @summary Shows the value in the user's format, leaving the text being typed while it means the same time.
     */
    updateInputValueFromValue(value) {
        let me = this;

        // while typing, "13" stays as typed instead of turning into "13:00"
        if (me.containsFocus && me.inputValue && me.fromMinutes(TimeField.parse(me.inputValue)) === value) {
            return
        }

        me.inputValue = TimeField.show(me.toMinutes(value)) || null
    }

    /**
     * @summary Takes typed text as the value unless it is the text of the current value.
     */
    updateValueFromInputValue(text) {
        let me = this;

        if ((text || '') !== TimeField.show(me.toMinutes(me.value))) {
            me.value = me.fromMinutes(TimeField.parse(text))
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
        this.inputValue = TimeField.show(this.toMinutes(this.value)) || null
    }

    /**
     * @summary Writes the typed time in the user's format once the field loses focus.
     */
    onFocusLeave(data) {
        super.onFocusLeave(data);

        let me = this;

        // typed "13" → "13:00"; text that is no time stays and shows the error
        !me.isDestroyed && me.value !== null && (me.inputValue = TimeField.show(me.toMinutes(me.value)))
    }

    /**
     * @summary Validates like a text field, then the typed time.
     */
    validate(silent = true) {
        let me = this;

        if (!super.validate(silent)) {
            return false
        }

        if (me.value === null && me.inputValue) {
            me._error = t('Invalid input');
            !me.clean && me.updateError(me._error, silent);
            return false
        }

        return true
    }

    /**
     * @summary The value in this field's format, null when empty.
     * @returns {Number|String|null}
     */
    getSubmitValue() {
        return this.value
    }

    /**
     * @summary The value as minutes since midnight (ExtJS getMinutes()).
     * @returns {Number|null} minutes since midnight (ExtJS getMinutes())
     */
    getMinutes() {
        return this.toMinutes(this.value)
    }
}

export default Neo.setupClass(TimeField);
