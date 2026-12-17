/**
 * Local date helpers for GO's "Y-m-d" date values. new Date('2026-10-16') is UTC
 * midnight (the day before west of UTC): parse the parts instead.
 *
 * Time zone: neo shows dates in the user's GO time zone (User.timezone), not the
 * browser's, like GOUI (Format.timezone / DateTime.defaultTimezone). A date the UI works
 * with is a "wall time" Date: its local fields (getHours() …) are the time the user sees
 * in their zone. toUserTime() turns an instant from the server into one,
 * fromUserTime() a wall time back into the instant, userNow() is the current wall time.
 * Like GOUI's DateTime this is a JS Date in the browser's zone: a wall time inside the
 * browser's own DST gap moves an hour, and a repeated DST hour of the user's (or a given)
 * zone maps to its first occurrence. Code that must keep such a wall time (a form value)
 * works on text instead: toIsoAt() for an instant, wallTextToIso() for a wall time.
 */

const pad = n => String(n).padStart(2, '0');

/** The user's IANA time zone; null: the browser's (the wall time is the local time) */
let userTimeZone = null;

/**
 * Sets the user's time zone (the JMAP client after login)
 * @param {String|null} timeZone e.g. "Europe/Amsterdam"; null, empty or unknown: the browser's
 */
export function setUserTimeZone(timeZone) {
    const resolved = resolveTimeZone(timeZone);

    // the browser's own zone needs no conversion
    userTimeZone = resolved !== Intl.DateTimeFormat().resolvedOptions().timeZone ? resolved : null
}

const resolvedZones = new Map();

/**
 * Checks an IANA time zone name
 * @param {String|null} timeZone e.g. "Asia/Singapore"
 * @returns {String|null} the canonical name; null for null, empty or unknown (with a console warning)
 */
export function resolveTimeZone(timeZone) {
    if (!timeZone) {
        return null
    }

    if (!resolvedZones.has(timeZone)) {
        try {
            resolvedZones.set(timeZone, new Intl.DateTimeFormat('en-US', {timeZone}).resolvedOptions().timeZone)
        } catch (e) {
            console.warn('Unknown time zone ' + timeZone);
            resolvedZones.set(timeZone, null)
        }
    }

    return resolvedZones.get(timeZone)
}

/** A zone argument of the helpers below: a valid name, else the user's zone */
const zoneOf = timeZone => (timeZone && resolveTimeZone(timeZone)) || userTimeZone;

/**
 * The zone a wall time is in
 * @param {String|null} [timeZone] IANA name; null or unknown: the user's
 * @returns {String|null} the canonical name; null: the browser's own zone
 */
export const effectiveTimeZone = timeZone => zoneOf(timeZone);

const offsetFormats = {};

/**
 * Offset of a time zone at an instant, in ms (wall time = utc + offset)
 * @param {Number} utcMs
 * @param {String} timeZone IANA name
 * @returns {Number}
 */
export function tzOffset(utcMs, timeZone) {
    const parts = {};

    offsetFormats[timeZone] ??= new Intl.DateTimeFormat('en-US', {
        timeZone, hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    });

    offsetFormats[timeZone].formatToParts(new Date(utcMs)).forEach(p => parts[p.type] = p.value);

    return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second) - Math.floor(utcMs / 1000) * 1000
}

/**
 * An instant → the user's wall time
 * @param {Date|Number|String} instant a Date, ms since the epoch or a string with an offset or Z
 * @param {String|null} [timeZone] IANA name: the wall time in that zone instead of the user's
 * @returns {Date|null} a new Date
 */
export function toUserTime(instant, timeZone=null) {
    const ms = instant instanceof Date ? instant.getTime() : (typeof instant === 'number' ? instant : Date.parse(instant));

    if (instant === null || instant === undefined || instant === '' || isNaN(ms)) {
        return null
    }

    const zone = zoneOf(timeZone);

    if (!zone) {
        return new Date(ms)
    }

    const wall = new Date(ms + tzOffset(ms, zone));

    return new Date(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate(), wall.getUTCHours(), wall.getUTCMinutes(), wall.getUTCSeconds(), wall.getUTCMilliseconds())
}

/**
 * The user's wall time → the instant (inverse of toUserTime())
 * @param {Date} date wall time
 * @param {String|null} [timeZone] IANA name: a wall time in that zone instead of the user's
 * @returns {Date} a new Date
 */
export function fromUserTime(date, timeZone=null) {
    const zone = zoneOf(timeZone);

    if (!zone) {
        return new Date(date)
    }

    return fromWallMs(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds()), zone)
}

/**
 * A wall time in a zone → the instant
 * @param {Number} wall the wall time's fields as UTC ms (Date.UTC(y, m, d, h, i, s))
 * @param {String} zone IANA name
 * @returns {Date}
 */
function fromWallMs(wall, zone) {
    const day    = 86400000,
          // with the offsets of the day before and after: a repeated hour has two matches (the first wins), a skipped one none
          first  = wall - tzOffset(wall - day, zone),
          second = wall - tzOffset(wall + day, zone);

    return new Date([first, second].find(instant => instant + tzOffset(instant, zone) === wall) ?? first)
}

/**
 * @returns {Date} the current wall time of the user (for "today" and "now")
 */
export function userNow() {
    return toUserTime(Date.now())
}

/**
 * @param {String|Date|null} value "Y-m-d" (a time part is ignored) or a Date
 * @returns {Date|null} local midnight
 */
export function parseYmd(value) {
    if (value instanceof Date) {
        return isNaN(value) ? null : new Date(value.getFullYear(), value.getMonth(), value.getDate())
    }

    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));

    if (!m) {
        return null
    }

    const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));

    // 2026-02-31 rolls over: not a date
    return date.getMonth() === Number(m[2]) - 1 ? date : null
}

/**
 * A JMAP date or date-time without an offset (GOUI DateTime.createFromFormat() of "Y-m-d" / "Y-m-dTH:i:s").
 * Dates in the user's format are read by userDateToYmd() / userTimeToHi().
 * @param {String|Date|null} value "Y-m-d" or "Y-m-dTH:i(:s)" (also with a space; a trailing offset or Z is ignored)
 * @returns {Date|null} a new local Date with those wall clock fields; null when it is no date
 */
export function parseDate(value) {
    if (value instanceof Date) {
        return new Date(value)
    }

    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(value ?? ''));

    if (!m) {
        return null
    }

    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0))
}

/**
 * @param {Date} date
 * @returns {String} "Y-m-d"
 */
export function toYmd(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * @param {Date} date
 * @returns {String} "H:i"
 */
export function toHi(date) {
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * @param {Date} date
 * @param {Number} days
 * @returns {Date} a new date
 */
export function addDays(date, days) {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d
}

/**
 * @param {Date} date
 * @param {Number} months
 * @returns {Date} a new date
 */
export function addMonths(date, months) {
    const d = new Date(date);
    d.setMonth(d.getMonth() + months);
    return d
}

// "+02:00" of an offset in minutes
const offsetText = offset => `${offset >= 0 ? '+' : '-'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;

const iso = (wall, offset) => `${toYmd(wall)}T${toHi(wall)}:${pad(wall.getSeconds())}${offsetText(offset)}`;

// "Y-m-dTH:i:s" of wall ms (a wall time as UTC fields): no local Date, so no DST gap of the browser
const isoWall = wallMs => new Date(wallMs).toISOString().substring(0, 19);

/**
 * ISO 8601 of an instant in a zone, with that zone's offset at the instant
 * @param {Date|Number} instant
 * @param {String|null} [timeZone] IANA name; null: the user's
 * @returns {String}
 */
export function toIsoAt(instant, timeZone=null) {
    const zone = zoneOf(timeZone),
          ms   = +instant;

    if (!zone) {
        return toIsoLocal(new Date(ms))
    }

    const offset = tzOffset(ms, zone);

    return isoWall(ms + offset) + offsetText(Math.round(offset / 60000))
}

/**
 * Checks a wall time text and rolls it over like Date does ("24:00" is the next day), without a local Date
 * @param {String} text "Y-m-d H:i[:s]" or "Y-m-dTH:i[:s]"
 * @returns {String|null} "Y-m-dTH:i:s"; null: not a date and time
 */
export function normalizeWallText(text) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(text ?? ''));

    if (!m) {
        return null
    }

    const [y, mo, d, h, i, s] = m.slice(1).map(v => Number(v ?? 0));

    return isoWall(Date.UTC(y, mo - 1, d, h, i, s))
}

/**
 * ISO 8601 of a wall time given as text, with the offset of the zone at that wall time. Unlike toIsoLocal() it
 * takes no Date, so a wall time in the browser's own DST gap stays as it is.
 * @param {String} text "Y-m-d H:i[:s]" or "Y-m-dTH:i[:s]"
 * @param {String|null} [timeZone] IANA name; null: the user's
 * @returns {String|null} null: not a date and time
 */
export function wallTextToIso(text, timeZone=null) {
    const wall = normalizeWallText(text),
          zone = zoneOf(timeZone);

    if (!wall) {
        return null
    }

    // the user's zone is the browser's: a skipped wall time moves forward, as in toIsoLocal()
    return zone ? toIsoAt(fromWallMs(Date.parse(wall + 'Z'), zone), zone) : toIsoLocal(new Date(wall))
}

/**
 * ISO 8601 with the user's offset, PHP's "c" ("2026-10-16T10:30:00+02:00")
 * @param {Date} date wall time; a skipped hour is moved forward, a repeated one is its first occurrence
 * @param {String|null} [timeZone] IANA name: a wall time in that zone, with its offset at that instant
 * @returns {String}
 */
export function toIsoLocal(date, timeZone=null) {
    const zone = zoneOf(timeZone);

    return zone ? toIsoAt(fromUserTime(date, zone), zone) : iso(date, -date.getTimezoneOffset())
}

/**
 * Monday of the week (GO weeks start on Monday)
 * @param {Date} date
 * @returns {Date}
 */
export function weekStart(date) {
    const d = parseYmd(date);
    return addDays(d, -((d.getDay() + 6) % 7))
}

/**
 * ISO 8601 week number (PHP date "W"): weeks start on Monday, week 1 holds January 4th
 * @param {Date} date
 * @returns {Number}
 */
export function weekOfYear(date) {
    const d   = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())),
          day = d.getUTCDay() || 7;

    // the Thursday of the week decides its year
    d.setUTCDate(d.getUTCDate() + 4 - day);

    return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7)
}

/** JMAP / iCalendar weekdays, index = Date#getDay() */
export const DAY_KEYS = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];

/**
 * A date in the user's date format (as the legacy controllers send and expect it) to
 * "Y-m-d"; only the day, month and year letters of PHP date() are read
 * @param {String} value e.g. "19-11-2026"
 * @param {String} format e.g. "d-m-Y"
 * @returns {String|null}
 */
export function userDateToYmd(value, format) {
    const parts   = String(value || '').match(/\d+/g) || [],
          letters = String(format || '').replace(/[^djmnYy]/g, '').split(''),
          date    = {};

    if (parts.length < 3 || letters.length < 3) {
        return null
    }

    letters.forEach((letter, i) => {
        const n = parseInt(parts[i], 10);
        if (letter === 'd' || letter === 'j') date.d = n;
        if (letter === 'm' || letter === 'n') date.m = n;
        if (letter === 'Y') date.y = n;
        if (letter === 'y') date.y = 2000 + n;
    });

    if (!date.d || !date.m || !date.y) {
        return null
    }

    const pad = n => String(n).padStart(2, '0');
    return `${date.y}-${pad(date.m)}-${pad(date.d)}`
}

/**
 * @summary A time in the user's time format (as the legacy controllers send it: "9:15", "09:15", "9:15 pm") to "H:i"
 * @param {String} value
 * @returns {String|null} null when it is no time
 */
export function userTimeToHi(value) {
    const match = String(value || '').trim().match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?\s*(?:([ap])\.?m\.?)?$/i);

    if (!match) {
        return null
    }

    let hours = parseInt(match[1], 10);

    if (match[3]) {
        if (hours < 1 || hours > 12) {
            return null
        }
        hours = hours % 12 + (match[3].toLowerCase() === 'p' ? 12 : 0)
    }

    return hours > 23 ? null : String(hours).padStart(2, '0') + ':' + match[2]
}

/**
 * Whole days from a to b, by calendar day (DST safe)
 * @param {Date} a
 * @param {Date} b
 * @returns {Number}
 */
export function diffDays(a, b) {
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000)
}

/**
 * ISO 8601 duration (GOUI DateInterval): {invert, years, months, days, hours, minutes, seconds}. Weeks count as 7 days.
 * @param {String} iso e.g. "P1D", "PT1H30M", "-PT15M", "P1W"
 * @returns {Object|null} null when it is no duration
 */
export function parseDuration(iso) {
    const m = /^([+-])?P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(String(iso ?? ''));

    if (!m) {
        return null
    }

    return {
        invert : m[1] === '-',
        years  : +(m[2] || 0),
        months : +(m[3] || 0),
        days   : +(m[4] || 0) * 7 + +(m[5] || 0),
        hours  : +(m[6] || 0),
        minutes: +(m[7] || 0),
        seconds: Math.floor(+(m[8] || 0))
    }
}

/**
 * Adds an ISO duration to a date by its wall clock fields (GOUI DateTime.add(DateInterval))
 * @param {Date} date
 * @param {String|Object} duration ISO string or parseDuration() result
 * @returns {Date} a new date; the same time when the duration is invalid
 */
export function addDuration(date, duration) {
    const d = typeof duration === 'string' ? parseDuration(duration) : duration,
          r = new Date(date);

    if (!d) {
        return r
    }

    const sign = d.invert ? -1 : 1;

    d.years   && r.setFullYear(r.getFullYear() + sign * d.years);
    d.months  && r.setMonth(r.getMonth() + sign * d.months);
    d.days    && r.setDate(r.getDate() + sign * d.days);
    d.hours   && r.setHours(r.getHours() + sign * d.hours);
    d.minutes && r.setMinutes(r.getMinutes() + sign * d.minutes);
    d.seconds && r.setSeconds(r.getSeconds() + sign * d.seconds);

    return r
}

/**
 * ISO duration from a to b (GOUI a.diff(b).toIso8601()): whole calendar days plus the
 * remaining time, e.g. "P1D", "PT1H30M", "P2DT2H"; "-…" when b is before a
 * @param {Date} a
 * @param {Date} b
 * @returns {String}
 */
export function diffDuration(a, b) {
    const invert = b < a;

    invert && ([a, b] = [b, a]);

    let days = diffDays(a, b),
        rest = (b.getHours() * 3600 + b.getMinutes() * 60 + b.getSeconds()) - (a.getHours() * 3600 + a.getMinutes() * 60 + a.getSeconds());

    if (rest < 0) {
        days--;
        rest += 86400
    }

    const h = Math.floor(rest / 3600),
          m = Math.floor(rest % 3600 / 60),
          s = rest % 60;

    let iso = (invert ? '-' : '') + 'P' + (days ? days + 'D' : '');

    if (h || m || s) {
        iso += 'T' + (h ? h + 'H' : '') + (m ? m + 'M' : '') + (s ? s + 'S' : '')
    }

    return iso === 'P' || iso === '-P' ? 'PT0S' : iso
}
