import NeoTimeAxis from '../../node_modules/neo.mjs/src/timeline/TimeAxis.mjs';

/**
 * @summary neo's TimeAxis over instants, with its calendar (ticks, labels, days) in `timeZone`, that takes start,
 * end and now as wall-time Dates of that zone like the rest of the UI.
 * @description The axis is linear in real time, so the browser's own DST nights neither drop nor double an hour
 * (a UTC vessel in an Amsterdam browser keeps its 02:00 hour on 2026-03-29); the shown zone's own nights have 23
 * and 25 hours. Read back, start, end and every other axis date (offsetToDate(), xToDate(), the event store) are
 * instants: DateUtil.toUserTime(date, timeZone) gives the wall time. setInstants() sets instants as they are.
 * Changing timeZone keeps the wall time of start, end and now. See docs/neo-core-components.md.
 * @class GO.scheduler.TimeAxis
 * @extends Neo.timeline.TimeAxis
 */
class TimeAxis extends NeoTimeAxis {
    static config = {
        className: 'GO.scheduler.TimeAxis',
        /**
         * Worked days ('YYYY-MM-DD' in the axis zone) although nonWorkingDays or nonWorkingDates has them
         * @member {String[]} workingDates=[]
         */
        workingDates: []
    }

    /** True while setInstants() runs: start, end and now are instants already */
    #raw = false

    /**
     * @summary A wall time of the axis zone → the instant: a Date or timestamp by its local fields; a text as neo
     * reads it (a day key is midnight in the axis zone, an ISO text its instant).
     * @param {Date|Number|String} value
     * @returns {Date|*}
     */
    #toInstant(value) {
        if (this.#raw || typeof value === 'string') {
            return value
        }

        return NeoTimeAxis.fromWallTimeInZone(NeoTimeAxis.wallTime(NeoTimeAxis.toDate(value)), this.timeZone)
    }

    /**
     * @summary Sets axis configs whose start, end and now are instants already (a grown range).
     * @param {Object} values
     */
    setInstants(values) {
        this.#raw = true;

        try {
            this.set(values)
        } finally {
            this.#raw = false
        }
    }

    /**
     * @summary A wall time → the instant of the start.
     * @param {Date|Number|String} value
     * @returns {Date}
     */
    beforeSetStart(value) {
        return super.beforeSetStart(this.#toInstant(value))
    }

    /**
     * @summary A wall time → the instant of the end.
     * @param {Date|Number|String} value
     * @returns {Date}
     */
    beforeSetEnd(value) {
        return super.beforeSetEnd(this.#toInstant(value))
    }

    /**
     * @summary A wall time → the instant of the now line; null keeps reading the clock.
     * @param {Date|Number|String|null} value
     * @returns {Date|null}
     */
    beforeSetNow(value) {
        return super.beforeSetNow(value == null ? null : this.#toInstant(value))
    }

    /**
     * @summary A date of workingDates is worked, whatever its weekday.
     * @param {Date|Number|String} date
     * @returns {Boolean}
     */
    isNonWorkingDate(date) {
        return super.isNonWorkingDate(date) && !this.workingDates.includes(this.dayKey(this.toDate(date)))
    }

    /**
     * @summary Keeps the wall time of start, end and now in the new zone (the day of a vessel stays that day).
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetTimeZone(value, oldValue) {
        super.afterSetTimeZone(value, oldValue);

        if (this.configsApplied) {
            // through UTC fields, not a local Date: no DST gap of the browser on the way
            const move  = date => date && NeoTimeAxis.fromWallTimeInZone(NeoTimeAxis.wallTimeInZone(date, oldValue ?? null), value ?? null),
                  {now} = this;

            this.setInstants({start: move(this.start), end: move(this.end), now: now && move(now)})
        }
    }
}

export default Neo.setupClass(TimeAxis);
