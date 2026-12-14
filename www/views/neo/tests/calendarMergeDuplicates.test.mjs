// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "calendar mergeDuplicates"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: CalendarView} = await import('../../../go/modules/community/calendar/views/neo/view/CalendarView.mjs');
const {default: calendarData} = await import('../../../go/modules/community/calendar/views/neo/data.mjs');

const item = (uid, calendarId, start = '2026-12-09T10:00:00', end = '2026-12-09T11:00:00', color = 'aaaaaa') => ({
    data   : {uid, calendarId},
    patched: {calendarId},
    start  : new Date(start),
    end    : new Date(end),
    cal    : {color}
});

describe('calendar mergeDuplicates', () => {
    it('keeps one item per uid, start and end with the calendars of all copies', () => {
        const a = item('u1', '1'), b = item('u1', '2'), c = item('u2', '2'), d = item('u1', '3', '2026-12-10T10:00:00', '2026-12-10T11:00:00');
        const result = CalendarView.mergeDuplicates([a, b, c, d]);

        assert.deepEqual(result, [a, c, d]);
        assert.deepEqual(a.calendarIds, {1: true, 2: true});
        assert.deepEqual(d.calendarIds, {3: true});
    });

    it('keeps every copy without merging (split view), each in its own calendar', () => {
        const a = item('u1', '1'), b = item('u1', '2');

        CalendarView.mergeDuplicates([a, b]);
        assert.deepEqual(CalendarView.mergeDuplicates([a, b], false), [a, b]);
        assert.deepEqual(a.calendarIds, {1: true});
    });

    it('keeps items without a uid (holidays, birthdays)', () => {
        const a = item(null, '1'), b = item(null, '1');

        assert.equal(CalendarView.mergeDuplicates([a, b]).length, 2);
    });

    it('starts over on every call, so a calendar that is hidden again drops its stripe', () => {
        const a = item('u1', '1'), b = item('u1', '2');

        CalendarView.mergeDuplicates([a, b]);
        CalendarView.mergeDuplicates([a]);
        assert.deepEqual(a.calendarIds, {1: true});
    });
});

describe('calendar calendarStripes', () => {
    after(() => calendarData.calendars = []);

    it('puts the own calendar first and the others after it, only for more calendars unless includeOwn', () => {
        calendarData.calendars = [{id: '2', color: '00ff00'}];

        const a = item('u1', '1', undefined, undefined, 'ff0000');

        a.calendarIds = {2: true, 1: true};
        assert.deepEqual(CalendarView.calendarStripes(a, false).cn.map(s => s.style.color), ['#ff0000', '#00ff00']);

        a.calendarIds = {1: true};
        assert.equal(CalendarView.calendarStripes(a, false), null);
        assert.equal(CalendarView.calendarStripes(a, true).cn.length, 1);
    });
});
