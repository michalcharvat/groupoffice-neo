/**
 * The day list of the schedule view (ListView) and the month agenda: calendar items grouped by day, as rows of a
 * GO.community.calendar.DayList (docs/neo-calendar-phone.md).
 *
 *     const days = groupByDay(items, start, end),
 *           rows = scheduleRows(days, {start, end, today: new Date()});
 */
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import {addDays, dayNumber, formatTime, startOfDay, ymd} from './date.mjs';

const t = translator('community', 'calendar');

/**
 * @summary Whether an item shows on a day: it overlaps the day, an item without a duration at its start.
 * @param {CalendarItem} item
 * @param {Date} day midnight
 * @returns {Boolean}
 */
function onDay(item, day) {
    const next = addDays(day, 1);

    return item.start < next && (item.end > day || +item.start >= +day)
}

/**
 * @summary Whether an item fills a day: all day, or a multi-day item on a day it neither starts nor ends on.
 * @param {CalendarItem} item
 * @param {Date} day midnight
 * @returns {Boolean}
 */
function fillsDay(item, day) {
    return !!item.data?.showWithoutTime || (item.start < day && item.end >= addDays(day, 1))
}

/**
 * @summary The items of every day in [start, end) that has any: a multi-day item is on every day it overlaps;
 * per day the ones that fill the day first, then by start and title.
 * @param {Iterable<CalendarItem>} items
 * @param {Date} start first day
 * @param {Date} end exclusive
 * @returns {Object[]} [{day: Date, items: CalendarItem[]}] in day order
 */
export function groupByDay(items, start, end) {
    const list = [...items],
          days = [];

    for (let day = startOfDay(start); day < end; day = addDays(day, 1)) {
        const found = list.filter(item => onDay(item, day));

        if (found.length) {
            found.sort((a, b) => (fillsDay(b, day) - fillsDay(a, day)) || (a.start - b.start) || String(a.title).localeCompare(String(b.title)));
            days.push({day, items: found})
        }
    }

    return days
}

/**
 * @summary The time of an item on one of its days: "All day" when it fills the day, else the start and end
 * time; on the first day of a longer item only its start, on its last day only its end.
 * @param {CalendarItem} item
 * @param {Date} day midnight
 * @returns {String}
 */
export function timeLabel(item, day) {
    if (fillsDay(item, day)) {
        return t('All day')
    }

    const startsToday = item.start >= day,
          endsToday   = item.end <= addDays(day, 1);

    return (startsToday ? formatTime(item.start) : '') + (endsToday && +item.end !== +item.start ? ' - ' + formatTime(item.end) : startsToday ? ' -' : '')
}

/**
 * @summary Rows of a day list: a header for every month of the range (also one without items), then a row per
 * item of a day, the first of a day with `first`; today without items gets an `empty` row.
 *
 * Row ids stay the same for the same day and position, so a list that reloads keeps its scroll place.
 * @param {Object[]} days groupByDay()
 * @param {Object} options
 * @param {Date} options.start first day the rows cover
 * @param {Date} options.end exclusive
 * @param {Date} [options.today] gets an empty row when it has no items
 * @param {Boolean} [options.months=true] month headers
 * @returns {Object[]} [{id, kind: 'month'|'event'|'empty', day, item, first}]
 */
export function scheduleRows(days, {start, end, today = null, months = true}) {
    const rows   = [],
          todayN = today ? dayNumber(today) : null,
          list   = [...days];

    if (today && today >= startOfDay(start) && today < end && !list.some(d => dayNumber(d.day) === todayN)) {
        list.push({day: startOfDay(today), items: []});
        list.sort((a, b) => a.day - b.day)
    }

    // every month of the range gets its header, also one without items: an endless list keeps growing through it
    let month = new Date(start.getFullYear(), start.getMonth(), 1);

    const headersUntil = day => {
        for (; months && month <= day && month < end; month = new Date(month.getFullYear(), month.getMonth() + 1, 1)) {
            rows.push({id: 'm' + ymd(month).substring(0, 7), kind: 'month', day: month, first: false})
        }
    };

    for (const {day, items} of list) {
        headersUntil(day);

        if (!items.length) {
            rows.push({id: ymd(day) + '#0', kind: 'empty', day, first: true})
        }

        items.forEach((item, i) => rows.push({id: ymd(day) + '#' + i, kind: 'event', day, item, first: i === 0}))
    }

    headersUntil(addDays(end, -1));

    return rows
}
