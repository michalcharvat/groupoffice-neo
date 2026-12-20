import DateField from './DateField.mjs';
import NeoArray  from '../../node_modules/neo.mjs/src/util/Array.mjs';
import TextField from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import TimeField from './TimeField.mjs';
import VDomUtil  from '../../node_modules/neo.mjs/src/util/VDom.mjs';
import VNodeUtil from '../../node_modules/neo.mjs/src/util/VNode.mjs';
import {formatDate, formatUserDateTime, userFormat} from '../Format.mjs';
import {fmt, t} from '../Translate.mjs';
import {normalizeWallText, parseYmd, resolveTimeZone, toHi, toIsoAt, toIsoLocal, toUserTime, toYmd, wallTextToIso} from '../DateUtil.mjs';

const LOCAL = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2})?)?$/;

const pad = n => String(n).padStart(2, '0');

/**
 * @summary GOUI DateTimeField: a date and a time in one GO.form.DateField outline.
 *
 * The date part is GO.form.DateField (the user's date format, the date picker, the clear trigger); a second
 * text input in the same outline takes the time in the user's time format (GO.form.TimeField parsing: "13:05",
 * "1305", "1:05 pm"). Unlike DateField, labelPosition defaults to 'inline'.
 *
 * Value (GOUI outputFormat()):
 * - withTime, withTimeZone (default): ISO 8601 with the user's offset, "2026-10-16T10:30:00+02:00"
 * - withTime, no time zone: "2026-10-16T10:30:00" (local, e.g. a calendar event in its own zone)
 * - without time: "2026-10-16"
 *
 * A value with another offset ("…Z") is shown in the user's GO time zone, or in timeZone
 * when set (the inputs then edit the wall time there and the value has that zone's
 * offset at that instant). Switching withTime on adds defaultTime (or the current time).
 *
 *     {module: DateTimeField, name: 'start', labelText: t('Start'), withTime: true, minValue: '2026-01-01'}
 * @class GO.form.DateTimeField
 * @extends GO.form.DateField
 */
class DateTimeField extends DateField {
    static config = {
        /**
         * @member {String} className='GO.form.DateTimeField'
         * @protected
         */
        className: 'GO.form.DateTimeField',
        /**
         * @member {String} ntype='go-datetimefield'
         * @protected
         */
        ntype    : 'go-datetimefield',
        baseCls  : ['go-datetimefield', 'neo-datefield', 'neo-pickerfield', 'neo-textfield'],
        /**
         * The label in the outline, like the GOUI field this replaces
         * @member {String} labelPosition='inline'
         */
        labelPosition: 'inline',
        /**
         * "H:i" used when the value has no time
         * @member {String|null} defaultTime=null
         */
        defaultTime: null,
        /**
         * @member {Boolean} withTime_=true
         */
        withTime_: true,
        /**
         * @member {Boolean} withTimeZone_=true
         */
        withTimeZone_: true,
        /**
         * IANA zone the inputs show and edit, e.g. a vessel's "Asia/Singapore"; null: the
         * user's. Changing it keeps the instant of the value. An unknown name: the user's.
         * @member {String|null} timeZone_=null
         */
        timeZone_: null
    }

    /** "Y-m-d" and "H:i" of the value, also while only one of the inputs is filled */
    dateText = ''
    timeText = ''
    /** Text of the time input */
    timeInput = ''
    /** The time input holds text that is no time */
    invalidTime = false
    /** The user typed into the time input since the field got the focus: it keeps the text as typed */
    timeTyped = false

    construct(config) {
        super.construct(config);

        let me = this;

        // the date and the time input by class, as before (specs, onInputChange())
        NeoArray.add(me.getInputEl().cls, 'go-datetime-date');
        // neo's Date field gave its picker the raw value and limits; the picker works on the date in this field's zone
        me.value && (me.dateSelector.value = me.dateText);
        me.syncLimits();
        me.syncTimeInput()
    }

    beforeSetMaxValue(value) {
        return value
    }

    beforeSetMinValue(value) {
        return value
    }

    afterSetMaxValue(value, oldValue) {
        this.syncLimits();
        oldValue !== undefined && this.validate()
    }

    afterSetMinValue(value, oldValue) {
        this.syncLimits();
        oldValue !== undefined && this.validate()
    }

    afterSetDisabled(value, oldValue) {
        super.afterSetDisabled(value, oldValue);
        this.syncTimeInput()
    }

    afterSetReadOnly(value, oldValue) {
        super.afterSetReadOnly(value, oldValue);
        this.syncTimeInput()
    }

    /**
     * @summary Puts the time input back beside the date input when the triggers rebuild the outline.
     */
    afterSetTriggers(value, oldValue) {
        super.afterSetTriggers(value, oldValue);
        this.syncTimeInput()
    }

    /**
     * @summary Takes the date and time of the value text for the inputs and the picker.
     */
    afterSetValue(value, oldValue) {
        let me = this;

        if (value) {
            me.dateText = value.substring(0, 10);
            // from the text: a local Date cannot hold a wall time in the browser's own DST gap
            me.timeText = me.withTime ? value.substring(11, 16) : me.timeText
        } else {
            me.dateText = ''
        }

        // not neo's Date field: it hands the picker the whole value, which the picker reads in the browser's zone
        // and can answer with another day (onDatePickerChange())
        TextField.prototype.afterSetValue.call(me, value, oldValue);
        oldValue !== undefined && me.dateText && (me.dateSelector.value = me.dateText)
    }

    /**
     * @summary Adds or drops the time part of the value.
     */
    afterSetWithTime(value, oldValue) {
        let me = this;

        if (oldValue !== undefined) {
            // a typed time that is no time goes with the input
            me.invalidTime = me.timeTyped = false;
            !me.timeText && (me.timeText = me.defaultTime || me.nowHi());
            me.value = me.compose();
            me.validate()
        }

        me.refreshTime()
    }

    beforeSetTimeZone(value) {
        return resolveTimeZone(value)
    }

    afterSetTimeZone(value, oldValue) {
        if (oldValue !== undefined) {
            // an instant: the same one in the new zone; a value without an offset keeps its wall time
            this.value && (this.value = this.normalize(this.value));
            // min and max of the picker move with the zone, also when the value text stays the same
            this.syncLimits()
        }
    }

    /**
     * @returns {Date} the current wall time in this field's zone
     * @protected
     */
    now() {
        return toUserTime(Date.now(), this.timeZone)
    }

    /**
     * @summary The current time as text, without a local Date.
     * @returns {String} "H:i" of now in this field's zone
     * @protected
     */
    nowHi() {
        return toIsoAt(Date.now(), this.timeZone).substring(11, 16)
    }

    afterSetWithTimeZone(value, oldValue) {
        oldValue !== undefined && (this.value = this.compose())
    }

    beforeSetValue(value) {
        return this.normalize(value)
    }

    /**
     * @summary Turns a Date, an instant or a wall time text into the output format of this field.
     * @param {String|Date|null} value
     * @returns {String|null} the value in the output format
     * @protected
     */
    normalize(value) {
        let me = this;

        if (value === null || value === undefined || value === '') {
            return null
        }

        if (value instanceof Date) {
            return isNaN(value) ? null : me.format(value)
        }

        const local = LOCAL.exec(String(value));

        // text, not a local Date: a wall time in the browser's own DST gap stays as it is
        if (local) {
            if (!parseYmd(local[1])) {
                return null
            }

            if (!me.withTime) {
                return local[1]
            }

            // "9:30" and "09:30:00" (defaultTime) become "09:30"
            const hi   = (local[2] || me.timeText || me.defaultTime || me.nowHi()).split(':').slice(0, 2).map(n => n.padStart(2, '0')).join(':'),
                  text = `${local[1]}T${hi}`;

            return me.withTimeZone ? wallTextToIso(text, me.timeZone) : normalizeWallText(text)
        }

        // an offset or Z: the wall time in this field's zone; formatted from the instant, which keeps a repeated hour
        const ms = Date.parse(String(value));

        if (isNaN(ms)) {
            return null
        }

        const iso = toIsoAt(ms, me.timeZone);

        return me.withTime ? (me.withTimeZone ? iso : iso.substring(0, 19)) : iso.substring(0, 10)
    }

    /**
     * @param {Date} date
     * @returns {String}
     * @protected
     */
    format(date) {
        if (!this.withTime) {
            return toYmd(date)
        }

        // without an offset the wall time stays as it is, also in a DST gap of another zone
        return this.withTimeZone ? toIsoLocal(date, this.timeZone) : `${toYmd(date)}T${toHi(date)}:${String(date.getSeconds()).padStart(2, '0')}`
    }

    /**
     * @param {String|null} value a value of this field
     * @returns {Date|null}
     * @protected
     */
    toDate(value) {
        if (!value) {
            return null
        }

        if (!this.withTime) {
            return parseYmd(value)
        }

        const date = LOCAL.exec(value) ? null : toUserTime(value, this.timeZone);

        if (date) {
            return date
        }

        // no offset: local
        const [, ymd, hi = '00:00'] = LOCAL.exec(value) || [],
              local = parseYmd(ymd);

        local?.setHours(...hi.split(':').map(Number));

        return local
    }

    /**
     * @summary The value from the date and time inputs.
     * @returns {String|null} value from the inputs
     * @protected
     */
    compose() {
        let me = this;

        if (!me.dateText) {
            return null
        }

        // the same wall time keeps the value: in a repeated hour its offset tells the two occurrences apart
        if (me.withTime && me.value && `${me.dateText}T${me.timeText}` === me.value.substring(0, 16)) {
            return me.value
        }

        return me.normalize(me.withTime ? `${me.dateText}T${me.timeText || me.defaultTime || me.nowHi()}` : me.dateText)
    }

    /**
     * @summary Clears the time with the date.
     */
    clear() {
        let me = this;

        const oldValue = me.value;

        // also a time the user typed just now
        me.timeText    = '';
        me.invalidTime = me.timeTyped = false;
        super.clear();
        // a value that was null already leaves the time text
        me.refreshTime();
        // the × is a user edit (neo's clear() fires change only)
        me.value !== oldValue && me.fireUserChangeEvent(me.value, oldValue)
    }

    /**
     * @returns {String} DOM id of the time input
     */
    getTimeInputId() {
        return this.id + '__time'
    }

    /**
     * @summary The minValue and maxValue of the date picker: the day of each limit in this field's zone.
     * @protected
     */
    syncLimits() {
        let me       = this,
            selector = me.dateSelector;

        if (selector) {
            selector.minValue = me.normalize(me.minValue)?.substring(0, 10) || null;
            selector.maxValue = me.normalize(me.maxValue)?.substring(0, 10) || null
        }
    }

    /**
     * @summary Shows the value and timeText in the inputs again (amd diary and iot empty timeText and call it).
     */
    renderControl() {
        this.refreshTime()
    }

    /**
     * @summary Puts the time input right after the date input, inside the outline, before the triggers.
     * @protected
     */
    syncTimeInput() {
        let me      = this,
            id      = me.getTimeInputId(),
            wrapper = VDomUtil.find(me.vdom, {cls: 'neo-input-wrapper'})?.vdom,
            node;

        // before the triggers are there (the Date field always has one)
        if (!wrapper) {
            return
        }

        node = wrapper.cn.find(item => item.id === id);

        if (!node) {
            node = {tag: 'input', id, cls: ['neo-textfield-input', 'go-datetime-time'], autocomplete: 'off', 'aria-label': t('Time')};
            wrapper.cn.splice(wrapper.cn.indexOf(me.getInputEl()) + 1, 0, node)
        }

        Object.assign(node, {
            removeDom: !me.withTime,
            value    : me.timeInput,
            // as wide as the longest time in the user's format ("12:45 pm"), the date input takes the rest
            size     : TimeField.show(12 * 60 + 45).length,
            // neo renders a false boolean as the attribute "false", which still disables
            disabled : me.disabled || null,
            readOnly : me.readOnly || null
        });

        me.update()
    }

    /**
     * @summary Shows the value's date in the user's format and its time in the user's time format, leaving
     * text the user is typing.
     */
    updateInputValueFromValue(value) {
        this.refreshTime();
        // DateField compares and shows a Y-m-d
        super.updateInputValueFromValue(value ? value.substring(0, 10) : value)
    }

    /**
     * @summary Shows timeText in the user's time format in the time input, unless the user is typing there.
     * @protected
     */
    refreshTime() {
        let me = this;

        if (!(me.containsFocus && me.timeTyped)) {
            me.invalidTime = false;
            me.timeInput   = me.timeText ? TimeField.show(me.minutesOf(me.timeText)) : ''
        }

        me.syncTimeInput()
    }

    /**
     * @summary Takes typed date text: the value keeps its time; text that is no date gives null.
     */
    updateValueFromInputValue(text) {
        let me = this;

        if ((text || '') === DateField.show(me.value)) {
            return
        }

        // while typing, a short year waits for the focus to leave (DateField onFocusLeave())
        const ymd = DateField.parse(text, !me.containsFocus);

        me.invalidInput = !!text && !ymd;
        me.dateText     = ymd || '';
        me.value        = me.compose()
    }

    /**
     * @param {String} hi "H:i"
     * @returns {Number} minutes since midnight
     * @protected
     */
    minutesOf(hi) {
        const [h, i] = hi.split(':').map(Number);
        return h * 60 + i
    }

    /**
     * @summary A day picked in the date picker; the picker following the value is no pick.
     */
    onDatePickerChange(opts) {
        // afterSetValue() hands the picker the value and then its date
        if (/^\d{4}-\d{2}-\d{2}$/.test(opts.value || '') && opts.value !== this.dateText) {
            super.onDatePickerChange(opts)
        }
    }

    /**
     * @summary Writes the typed date and time in the user's formats once the field loses focus.
     */
    onFocusLeave(data) {
        super.onFocusLeave(data);

        let me = this;

        if (!me.isDestroyed) {
            me.timeTyped = false;
            // text that is no time stays and shows the error; the date input is DateField's
            !me.invalidTime && me.refreshTime()
        }
    }

    /**
     * @summary Text typed into the time input goes to onInputChange(); the date input is DateField's.
     */
    onInputValueChange(data) {
        let me = this;

        if (!data.target?.cls?.includes('go-datetime-time')) {
            return super.onInputValueChange(data)
        }

        // the vnode gets the DOM's text, so the next render sends no value back while the user types (Text field)
        const {vnode} = VNodeUtil.find(me.vnode, me.getTimeInputId()) || {};

        vnode?.attributes && (vnode.attributes.value = data.value);
        me.timeTyped = true;
        me.timeInput = data.value || '';
        // the vdom too, also when the value stays (a time that is no time)
        me.syncTimeInput();
        me.onInputChange(data)
    }

    /**
     * @summary Takes the text of the date or time input ({target: {cls}, value}) and fires userChange when the
     * value changed.
     * @param {Object} data
     */
    onInputChange(data) {
        let me       = this,
            oldValue = me.value,
            text     = data.value || '';

        me.clean = false;

        if (data.target?.cls?.includes('go-datetime-time')) {
            const minutes = TimeField.parse(text);

            me.invalidTime = !!text && minutes === null;
            // an empty time: defaultTime or now (compose())
            !me.invalidTime && (me.timeText = minutes === null ? '' : `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`);
            me.value = me.compose();
            // an emptied time is defaultTime or now: shown once the focus leaves, also when the value stays
            me.withTime && me.value && (me.timeText = me.value.substring(11, 16))
        } else {
            me.updateValueFromInputValue(text)
        }

        // also when only the invalid time text changed
        me.validate();

        !Neo.isEqual(me.value, oldValue) && me.fireUserChangeEvent(me.value, oldValue)
    }

    /**
     * @summary Resets the value with its time (DateField's reset() keeps only the date).
     */
    reset(value = null) {
        let me = this;

        me.invalidTime = me.timeTyped = false;
        TextField.prototype.reset.call(me, value);
        // also when the value stayed the same (no afterSetValue())
        me.timeText = me.value && me.withTime ? me.value.substring(11, 16) : '';
        // a value that was null already leaves typed text in the inputs
        me.invalidInput = false;
        me.inputValue   = DateField.show(me.value) || null;
        me.updateInputValueFromValue(me.value)
    }

    /**
     * @summary Validates like a text field (required, validator), then the typed texts, minValue and maxValue.
     */
    validate(silent = true) {
        let me = this;

        // neo's Date field reads the value as Y-m-d: a value with a time would always be invalid
        if (!TextField.prototype.validate.call(me, silent)) {
            return false
        }

        const error = me.getError();

        if (error) {
            me._error = error;
            !me.clean && me.updateError(error, silent);
            return false
        }

        return true
    }

    /**
     * @returns {Date|null} GOUI getValueAsDateTime(): the wall time in this field's zone
     */
    getValueAsDate() {
        return this.toDate(this.value)
    }

    /**
     * @summary Checks the typed texts, then min and max on the normalized values.
     * @returns {String|null} the error, null when there is none
     */
    getError() {
        let me    = this,
            value = me.value,
            min   = me.normalize(me.minValue),
            max   = me.normalize(me.maxValue),
            // normalized texts sort by time; with an offset the instants are compared
            order = v => me.withTime && me.withTimeZone ? Date.parse(v) : v,
            show  = v => me.withTime ? formatUserDateTime(v, me.timeZone) : formatDate(me.toDate(v), userFormat.dateFormat);

        if (me.invalidInput || me.invalidTime) {
            return t('Invalid input')
        }

        if (!value) {
            return null
        }

        if (max && order(value) > order(max)) {
            return fmt(t('Please select a value that is no later than {max}'), {max: show(max)})
        }

        if (min && order(value) < order(min)) {
            return fmt(t('Please select a value that is not earlier than {min}'), {min: show(min)})
        }

        return null
    }
}

export default Neo.setupClass(DateTimeField);
