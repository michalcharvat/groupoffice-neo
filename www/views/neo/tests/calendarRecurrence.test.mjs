// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "calendar Recurrence"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Recurrence} = await import('../../../go/modules/community/calendar/views/neo/util/Recurrence.mjs');
const {dateSettings, durationText, fromUserTime, toUserTime, weekOfYear, ymd, ymdhi} = await import('../../../go/modules/community/calendar/views/neo/util/date.mjs');

// the occurrences the views draw for a series, as local dates (wall time of the event)
const dates = (dtstart, rule, max = 10) => {
          const result = [];

          for (const date of new Recurrence({dtstart: new Date(dtstart), rule}).all()) {
              result.push(date);

              if (result.length >= max) {
                  break
              }
          }

          return result
      },
      days = (dtstart, rule, max) => dates(dtstart, rule, max).map(ymd);

describe('calendar Recurrence', () => {
    it('a daily rule with an interval and a count keeps the start\'s time of day', () => {
        assert.deepEqual(dates('2026-01-30T10:15:00', {frequency: 'daily', interval: 2, count: 4}).map(ymdhi),
            ['2026-01-30T10:15', '2026-02-01T10:15', '2026-02-03T10:15', '2026-02-05T10:15'])
    });

    it('a date-only until includes that whole day, a date-time until ends at that time', () => {
        assert.deepEqual(days('2026-01-05T09:00:00', {frequency: 'weekly', byDay: [{day: 'mo'}, {day: 'we'}, {day: 'fr'}], until: '2026-01-14'}),
            ['2026-01-05', '2026-01-07', '2026-01-09', '2026-01-12', '2026-01-14']);

        assert.deepEqual(days('2026-01-01T10:00:00', {frequency: 'daily', until: '2026-01-03T10:00:00'}),
            ['2026-01-01', '2026-01-02', '2026-01-03']);
        assert.deepEqual(days('2026-01-01T10:00:00', {frequency: 'daily', until: '2026-01-03T09:59:00'}),
            ['2026-01-01', '2026-01-02'])
    });

    it('a weekly rule every second week repeats on the start\'s weekday without byDay', () => {
        assert.deepEqual(days('2026-01-07T08:00:00', {frequency: 'weekly', interval: 2, count: 3}),
            ['2026-01-07', '2026-01-21', '2026-02-04'])
    });

    it('monthly on the 31st skips the months without one', () => {
        assert.deepEqual(days('2026-01-31T12:00:00', {frequency: 'monthly', count: 4}),
            ['2026-01-31', '2026-03-31', '2026-05-31', '2026-07-31'])
    });

    it('monthly on the last Friday (nthOfPeriod -1)', () => {
        assert.deepEqual(days('2026-01-30T12:00:00', {frequency: 'monthly', byDay: [{day: 'fr', nthOfPeriod: -1}], count: 3}),
            ['2026-01-30', '2026-02-27', '2026-03-27'])
    });

    it('monthly on the last working day (bySetPosition -1 over Monday to Friday)', () => {
        const workdays = ['mo', 'tu', 'we', 'th', 'fr'].map(day => ({day}));

        assert.deepEqual(days('2026-01-30T12:00:00', {frequency: 'monthly', byDay: workdays, bySetPosition: [-1], count: 3}),
            ['2026-01-30', '2026-02-27', '2026-03-31'])
    });

    it('monthly on the last day of the month (byMonthDay -1)', () => {
        assert.deepEqual(days('2026-01-31T12:00:00', {frequency: 'monthly', byMonthDay: [-1], count: 3}),
            ['2026-01-31', '2026-02-28', '2026-03-31'])
    });

    it('yearly from 29 February repeats in leap years only', () => {
        assert.deepEqual(days('2024-02-29T12:00:00', {frequency: 'yearly', count: 2}), ['2024-02-29', '2028-02-29'])
    });

    it('yearly on the first and the last day of the year (byYearDay 1, -1)', () => {
        assert.deepEqual(days('2026-01-01T12:00:00', {frequency: 'yearly', byYearDay: [1, -1], count: 3}),
            ['2026-01-01', '2026-12-31', '2027-01-01'])
    });

    it('yearly on the Monday of ISO week 1, which can lie in the year before', () => {
        assert.deepEqual(days('2025-12-29T12:00:00', {frequency: 'yearly', byWeekNo: [1], byDay: [{day: 'mo'}], count: 2}),
            ['2025-12-29', '2027-01-04'])
    });

    it('yearly in some months on a day of the month (byMonth with byMonthDay)', () => {
        assert.deepEqual(days('2026-03-15T12:00:00', {frequency: 'yearly', byMonth: ['3', '9'], byMonthDay: [15], count: 3}),
            ['2026-03-15', '2026-09-15', '2027-03-15'])
    });

    it('loop() gives the occurrences in [from, to) and stops when the callback returns false', () => {
        const recurrence = new Recurrence({dtstart: new Date('2026-01-01T10:00:00'), rule: {frequency: 'daily'}});

        assert.deepEqual([...recurrence.loop(new Date('2026-01-03T00:00:00'), new Date('2026-01-06T00:00:00'))].map(ymd),
            ['2026-01-03', '2026-01-04', '2026-01-05']);

        assert.deepEqual([...recurrence.loop(new Date('2026-01-01T00:00:00'), new Date('2026-02-01T00:00:00'), (d, i) => i < 2)].map(ymd),
            ['2026-01-01', '2026-01-02'])
    });

    it('an hourly rule is shown as its first occurrence only; a rule that never matches ends', () => {
        assert.deepEqual(days('2026-01-01T10:00:00', {frequency: 'hourly', count: 5}), ['2026-01-01']);
        // 30 February: no month has it
        assert.deepEqual(days('2026-01-30T10:00:00', {frequency: 'yearly', byMonth: ['2'], byMonthDay: [30]}), [])
    });
});

describe('calendar date texts and time zones', () => {
    it('durationText() reads a reminder offset as the dialog and detail show it', () => {
        assert.equal(durationText('-PT15M'), '15 minutes before');
        assert.equal(durationText('-PT1H30M'), '1 hour 30 minutes before');
        assert.equal(durationText('-P1D'), '1 day before');
        assert.equal(durationText('-P14D'), '2 weeks before');
        assert.equal(durationText('PT1H'), '1 hour after');
        assert.equal(durationText('PT0S'), 'At the start');
        assert.equal(durationText('nonsense'), 'nonsense')
    });

    it('weekOfYear() is the ISO week the views head their weeks with', () => {
        assert.equal(weekOfYear(new Date('2025-12-29T12:00:00')), 1);
        assert.equal(weekOfYear(new Date('2026-12-31T12:00:00')), 53);
        assert.equal(weekOfYear(new Date('2027-01-03T12:00:00')), 53)
    });

    it('an event in another zone shows at the user\'s time and is saved back in its own zone', () => {
        const saved = dateSettings.timezone;

        try {
            dateSettings.timezone = 'Europe/Amsterdam';

            // 10:00 in New York is 16:00 in Amsterdam, in winter and (after both DST changes) in summer
            assert.equal(ymdhi(toUserTime(new Date('2026-01-15T10:00:00'), 'America/New_York')), '2026-01-15T16:00');
            assert.equal(ymdhi(toUserTime(new Date('2026-07-15T10:00:00'), 'America/New_York')), '2026-07-15T16:00');
            // between the two DST changes (US on 8 March, EU on 29 March 2026) the difference is 5 hours
            assert.equal(ymdhi(toUserTime(new Date('2026-03-20T10:00:00'), 'America/New_York')), '2026-03-20T15:00');
            assert.equal(ymdhi(fromUserTime(new Date('2026-03-20T15:00:00'), 'America/New_York')), '2026-03-20T10:00');

            // no zone, the user's own or an unknown one: unchanged
            for (const zone of [null, 'Europe/Amsterdam', 'Not/AZone']) {
                assert.equal(ymdhi(toUserTime(new Date('2026-01-15T10:00:00'), zone)), '2026-01-15T10:00')
            }
        } finally {
            dateSettings.timezone = saved
        }
    });
});
