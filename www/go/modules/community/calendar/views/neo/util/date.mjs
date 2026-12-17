/**
 * Date helpers of the calendar (GOUI DateTime / DateInterval subset); parsing, durations and names live in neo core.
 *
 * A calendar date is a plain JS Date whose local fields are the wall time the user sees
 * (the user's GO time zone, see toUserTime()). JMAP dates are strings without an offset:
 * "Y-m-d" (all day) or "Y-m-dTH:i:s" in the event's time zone.
 */
import {formatDate} from '../../../../../../../views/neo/src/Format.mjs';
import {t}          from '../../../../../../../views/neo/src/Translate.mjs';
import {parseDuration, tzOffset} from '../../../../../../../views/neo/src/DateUtil.mjs';

// moved to neo core, re-exported for the calendar's views
export {addDuration, diffDays, diffDuration, parseDate, parseDuration} from '../../../../../../../views/neo/src/DateUtil.mjs';
export {monthName} from '../../../../../../../views/neo/src/Format.mjs';

const pad = n => String(n).padStart(2, '0');

export const DAY_MS = 86400000;

/**
 * Settings the calendar dates depend on, set by Main from the User
 */
export const dateSettings = {
    /** 0 = Sunday, 1 = Monday (User.firstWeekday) */
    firstWeekday: 1,
    /** User.timezone, null: the browser's */
    timezone    : null,
    /** User.timeFormat, e.g. "G:i" */
    timeFormat  : 'G:i'
};

/**
 * @param {Date} date
 * @returns {String} "Y-m-d"
 */
export function ymd(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * @param {Date} date
 * @returns {String} "Y-m-dTH:i:s"
 */
export function ymdhis(date) {
    return `${ymd(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/**
 * @param {Date} date
 * @returns {String} "Y-m-dTH:i"
 */
export function ymdhi(date) {
    return `${ymd(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * Number for comparing days, e.g. 20261016
 * @param {Date} date
 * @returns {Number}
 */
export function dayNumber(date) {
    return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()
}

/**
 * @param {Date} a
 * @param {Date} b
 * @returns {Boolean}
 */
export function sameDay(a, b) {
    return dayNumber(a) === dayNumber(b)
}

/**
 * @param {Date} date
 * @returns {Date} a copy at 00:00
 */
export function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function addDays(date, days) {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d
}

export function addMonths(date, months) {
    const d = new Date(date);
    d.setMonth(d.getMonth() + months);
    return d
}

export function addMinutes(date, minutes) {
    const d = new Date(date);
    d.setMinutes(d.getMinutes() + minutes);
    return d
}

/**
 * @param {Date} date
 * @returns {Number} minutes since midnight
 */
export function minuteOfDay(date) {
    return date.getHours() * 60 + date.getMinutes()
}

/**
 * Day index within the user's week, 0 = first weekday
 * @param {Date} date
 * @returns {Number}
 */
export function weekDay(date) {
    return (date.getDay() - dateSettings.firstWeekday + 7) % 7
}

/**
 * First day of the user's week of date, 00:00
 * @param {Date} date
 * @returns {Date}
 */
export function weekStart(date) {
    return addDays(startOfDay(date), -weekDay(date))
}

/**
 * ISO 8601 week number
 * @param {Date} date
 * @returns {Number}
 */
export function weekOfYear(date) {
    const d   = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())),
          day = d.getUTCDay() || 7;

    d.setUTCDate(d.getUTCDate() + 4 - day);

    return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY_MS + 1) / 7)
}

/**
 * PHP date() letters (Format.formatDate) plus W (ISO week)
 * @param {Date} date
 * @param {String} format
 * @returns {String}
 */
export function format(date, format) {
    return format.includes('W') ? format.split('W').map(part => formatDate(date, part)).join(weekOfYear(date)) : formatDate(date, format)
}

/**
 * The time in the user's format
 * @param {Date} date
 * @returns {String}
 */
export function formatTime(date) {
    return formatDate(date, dateSettings.timeFormat)
}

/**
 * Readable duration, e.g. "1 hour 30 minutes before"
 * @param {String} iso
 * @returns {String}
 */
export function durationText(iso) {
    const d = parseDuration(iso);

    if (!d) {
        return iso
    }

    const parts = [];
    let days = d.days;

    if (days && days % 7 === 0) {
        parts.push(days / 7 + ' ' + t(days === 7 ? 'week' : 'weeks'));
        days = 0
    }

    days      && parts.push(days + ' ' + t(days === 1 ? 'day' : 'days'));
    d.hours   && parts.push(d.hours + ' ' + t(d.hours === 1 ? 'hour' : 'hours'));
    d.minutes && parts.push(d.minutes + ' ' + t(d.minutes === 1 ? 'minute' : 'minutes'));

    if (!parts.length) {
        return t('At the start')
    }

    parts.push(t(d.invert ? 'before' : 'after'));

    return parts.join(' ')
}

/**
 * Wall time in a zone → the same instant as the user's wall time (GOUI toTimezone()).
 * Without zones (or the same zone) the date is returned as it is.
 * @param {Date} date wall time in fromZone (local fields)
 * @param {String|null} fromZone
 * @returns {Date}
 */
export function toUserTime(date, fromZone) {
    const userZone = dateSettings.timezone;

    if (!fromZone || fromZone === userZone || !userZone) {
        return new Date(date)
    }

    try {
        const wall    = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds());
        let   instant = wall - tzOffset(wall, fromZone);

        // across a DST change the first guess is an hour off
        instant = wall - tzOffset(instant, fromZone);

        const user = new Date(instant + tzOffset(instant, userZone));

        return new Date(user.getUTCFullYear(), user.getUTCMonth(), user.getUTCDate(), user.getUTCHours(), user.getUTCMinutes(), user.getUTCSeconds())
    } catch (e) {
        // unknown zone
        return new Date(date)
    }
}

/**
 * The user's wall time → wall time in another zone (inverse of toUserTime())
 * @param {Date} date
 * @param {String|null} toZone
 * @returns {Date}
 */
export function fromUserTime(date, toZone) {
    const userZone = dateSettings.timezone;

    if (!toZone || toZone === userZone || !userZone) {
        return new Date(date)
    }

    const saved = dateSettings.timezone;

    try {
        dateSettings.timezone = toZone;
        return toUserTime(date, userZone)
    } finally {
        dateSettings.timezone = saved
    }
}
