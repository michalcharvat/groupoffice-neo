// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "calendar schedule"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: CalendarItem} = await import('../../../go/modules/community/calendar/views/neo/CalendarItem.mjs');
const {groupByDay, scheduleRows, timeLabel} = await import('../../../go/modules/community/calendar/views/neo/util/schedule.mjs');
const {formatTime: fmt, ymd} = await import('../../../go/modules/community/calendar/views/neo/util/date.mjs');

const d = s => new Date(s + 'T00:00:00'),
      formatTime = (date, h, m = 0) => fmt(h === undefined ? date : new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m)),
      // a month page as the schedule view loads it: the provider's expansion, grouped on the page's days
      page = (events, start, end) => groupByDay(events.flatMap(e => [...CalendarItem.expand(e, d(start), d(end))]), d(start), d(end)),
      summary = days => days.map(({day, items}) => ymd(day) + ': ' + items.map(i => i.title).join(', '));

describe('calendar schedule groupByDay', () => {
    it('puts a multi-day event on each of its days, items that fill the day first, then by start', () => {
        const days = page([
            {id: 1, title: 'Late', start: '2026-12-09T15:00:00', duration: 'PT1H'},
            {id: 2, title: 'Trip', start: '2026-12-08T18:00:00', duration: 'P1DT20H'},
            {id: 3, title: 'Early', start: '2026-12-09T08:00:00', duration: 'PT1H'},
            {id: 4, title: 'Holiday', start: '2026-12-09', duration: 'P1D', showWithoutTime: true}
        ], '2026-12-01', '2027-01-01');

        assert.deepEqual(summary(days), [
            '2026-12-08: Trip',
            '2026-12-09: Trip, Holiday, Early, Late', // both fill the day: by start
            '2026-12-10: Trip'
        ]);
    });

    it('shows an all day event on its days only (the end is exclusive)', () => {
        const days = page([{id: 1, title: 'Fair', start: '2026-12-14', duration: 'P3D', showWithoutTime: true}], '2026-12-01', '2027-01-01');

        assert.deepEqual(summary(days), ['2026-12-14: Fair', '2026-12-15: Fair', '2026-12-16: Fair']);
        assert.equal(timeLabel(days[1].items[0], days[1].day), 'All day');
    });

    it('labels a timed item with its times, only the start on its first and the end on its last day', () => {
        const [first, , last] = page([{id: 1, title: 'Trip', start: '2026-12-08T18:00:00', duration: 'P1DT20H'}], '2026-12-01', '2027-01-01'),
              [single] = page([{id: 2, title: 'Call', start: '2026-12-01T09:00:00', duration: 'PT30M'}], '2026-12-01', '2027-01-01');

        assert.equal(timeLabel(first.items[0], first.day), formatTime(first.items[0].start) + ' -');
        assert.equal(timeLabel(last.items[0], last.day), ' - ' + formatTime(last.items[0].end));
        assert.equal(timeLabel(single.items[0], single.day), formatTime(d('2026-12-01'), 9) + ' - ' + formatTime(d('2026-12-01'), 9, 30));
    });

    it('keeps the occurrences of a recurring event, without excluded ones, a moved one on its new day', () => {
        const days = page([{
            id: 1, title: 'Standup', start: '2026-12-01T09:00:00', duration: 'PT15M',
            recurrenceRule     : {frequency: 'weekly'},
            recurrenceOverrides: {
                '2026-12-08T09:00:00': {excluded: true},
                '2026-12-15T09:00:00': {start: '2026-12-16T10:00:00', title: 'Standup moved'}
            }
        }], '2026-12-01', '2027-01-01');

        assert.deepEqual(summary(days), [
            '2026-12-01: Standup',
            '2026-12-16: Standup moved',
            '2026-12-22: Standup',
            '2026-12-29: Standup'
        ]);
    });

    it('shows a day once when month pages meet: each page only its own days', () => {
        const trip = {id: 1, title: 'Trip', start: '2026-11-30T18:00:00', duration: 'P1DT20H'},
              endless = {id: 2, title: 'Daily', start: '2026-01-01T07:00:00', duration: 'PT10M', recurrenceRule: {frequency: 'daily'}},
              nov = page([trip, endless], '2026-11-01', '2026-12-01'),
              dec = page([trip, endless], '2026-12-01', '2027-01-01'),
              all = [...nov, ...dec].map(({day}) => ymd(day));

        assert.equal(new Set(all).size, all.length);
        assert.equal(all.length, 30 + 31);
        assert.deepEqual(summary(nov).at(-1), '2026-11-30: Daily, Trip');
        assert.deepEqual(summary(dec).slice(0, 2), ['2026-12-01: Trip, Daily', '2026-12-02: Trip, Daily']);
    });
});

describe('calendar schedule scheduleRows', () => {
    const start = d('2026-12-01'), end = d('2027-01-01');

    it('heads the month, marks the first row of a day and gives today an empty row', () => {
        const days = page([
                  {id: 1, title: 'A', start: '2026-12-09T08:00:00', duration: 'PT1H'},
                  {id: 2, title: 'B', start: '2026-12-09T10:00:00', duration: 'PT1H'},
                  {id: 3, title: 'C', start: '2026-12-20T10:00:00', duration: 'PT1H'}
              ], '2026-12-01', '2027-01-01'),
              rows = scheduleRows(days, {start, end, today: d('2026-12-16')});

        assert.deepEqual(rows.map(r => [r.id, r.kind, r.first]), [
            ['m2026-12', 'month', false],
            ['2026-12-09#0', 'event', true],
            ['2026-12-09#1', 'event', false],
            ['2026-12-16#0', 'empty', true],
            ['2026-12-20#0', 'event', true]
        ]);
        assert.equal(rows[1].item.title, 'A');
    });

    it('heads every month of the range, also without items; none in a list without month headers', () => {
        assert.deepEqual(scheduleRows([], {start: d('2026-11-01'), end: d('2027-01-01')}).map(r => r.id), ['m2026-11', 'm2026-12']);
        assert.deepEqual(scheduleRows([], {start, end, today: d('2026-12-16'), months: false}).map(r => r.id), ['2026-12-16#0']);
        // today outside the range: no empty row
        assert.deepEqual(scheduleRows([], {start, end, today: d('2027-01-02')}).map(r => r.id), ['m2026-12']);
    });
});
