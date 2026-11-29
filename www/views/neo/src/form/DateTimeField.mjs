import Field from './Field.mjs';
import {formatDate, formatUserDateTime, userFormat} from '../Format.mjs';
import {fmt, t} from '../Translate.mjs';
import {normalizeWallText, parseYmd, resolveTimeZone, toHi, toIsoAt, toIsoLocal, toUserTime, toYmd, wallTextToIso} from '../DateUtil.mjs';

const LOCAL = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2})?)?$/;

/**
 * GOUI DateTimeField: a date and a time input in one field.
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
 */
class DateTimeField extends Field {
    static config = {
        className: 'GO.form.DateTimeField',
        ntype    : 'go-datetimefield',
        baseCls  : ['go-field', 'go-datetimefield'],
        /**
         * "H:i" used when the value has no time
         * @member {String|null} defaultTime=null
         */
        defaultTime: null,
        /**
         * Earliest value (same formats as value, or a Date)
         * @member {String|Date|null} minValue_=null
         */
        minValue_: null,
        /**
         * Latest value (same formats as value, or a Date)
         * @member {String|Date|null} maxValue_=null
         */
        maxValue_: null,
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

    /** Shown in the inputs, also while only one of them is filled */
    dateText = ''
    timeText = ''

    construct(config) {
        super.construct(config);

        let me = this;

        me.addDomListeners({change: me.onInputChange, delegate: '.go-field-input', scope: me})
    }

    afterSetMaxValue() {
        this.renderControl()
    }

    afterSetMinValue() {
        this.renderControl()
    }

    /**
     * @summary Fills the date and time inputs from the value text.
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

        super.afterSetValue(value, oldValue);
        // the first value: the inputs were rendered before it was there
        oldValue === undefined && me.renderControl()
    }

    /**
     * @summary Adds or drops the time part of the value.
     */
    afterSetWithTime(value, oldValue) {
        let me = this;

        if (oldValue !== undefined) {
            !me.timeText && (me.timeText = me.defaultTime || me.nowHi());
            me.value = me.compose()
        }
    }

    beforeSetTimeZone(value) {
        return resolveTimeZone(value)
    }

    afterSetTimeZone(value, oldValue) {
        if (oldValue !== undefined) {
            // an instant: the same one in the new zone; a value without an offset keeps its wall time
            this.value && (this.value = this.normalize(this.value));
            // min and max of the date input move with the zone, also when the value text stays the same
            this.renderControl()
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

    createControl() {
        let me       = this,
            flags    = me.inputFlags(),
            min      = me.normalize(me.minValue),
            max      = me.normalize(me.maxValue),
            items    = [{
                tag  : 'input',
                type : 'date',
                cls  : ['go-field-input', 'go-datetime-date'],
                name : 'date',
                value: me.dateText,
                min  : min ? min.substring(0, 10) : null,
                max  : max ? max.substring(0, 10) : null,
                ...flags
            }];

        me.withTime && items.push({
            tag  : 'input',
            type : 'time',
            cls  : ['go-field-input', 'go-datetime-time'],
            name : 'time',
            value: me.timeText || '',
            ...flags
        });

        return items
    }

    onInputChange(data) {
        let me = this;

        if (data.target?.cls?.includes('go-datetime-time')) {
            me.timeText = data.value || ''
        } else {
            me.dateText = data.valid === false ? '' : (data.value || '')
        }

        me.userChange(me.compose())
    }

    /**
     * @returns {Date|null} GOUI getValueAsDateTime(): the wall time in this field's zone
     */
    getValueAsDate() {
        return this.toDate(this.value)
    }

    /**
     * @summary Checks min and max on the normalized values.
     */
    getError() {
        let me    = this,
            error = super.getError(),
            value = me.value,
            min   = me.normalize(me.minValue),
            max   = me.normalize(me.maxValue),
            // normalized texts sort by time; with an offset the instants are compared
            order = v => me.withTime && me.withTimeZone ? Date.parse(v) : v,
            show  = v => me.withTime ? formatUserDateTime(v, me.timeZone) : formatDate(me.toDate(v), userFormat.dateFormat);

        if (error || !value) {
            return error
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
