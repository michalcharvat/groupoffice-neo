// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "calendar reminders"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const base = '../../../go/modules/community/calendar/views/neo/',
      {default: calendarAlert} = await import(base + 'alerts.mjs'),
      {default: calendarData}  = await import(base + 'data.mjs'),
      {ymdhis}                 = await import(base + 'util/date.mjs'),
      {userNow}                = await import('../src/DateUtil.mjs');

const HOUR = 3600000,
      // wall time and instant, hours from now
      wall    = hours => ymdhis(new Date(userNow().getTime() + hours * HOUR)),
      instant = hours => new Date(Date.now() + hours * HOUR).toISOString();

describe('calendar reminders in the notification area (alerts.mjs)', () => {
    let init;

    before(() => {
        init = calendarData.init;
        calendarData.init = async () => {}
    });

    after(() => calendarData.init = init);

    const text = async (event, alert) => (await calendarAlert({
        alert  : {id: 1, entity: 'CalendarEvent', data: {}, ...alert},
        entity : {id: 7, title: 'Meeting', duration: 'PT8H', ...event},
        message: {}
    })).text;

    it('says "Started" when the event started after the reminder was due', async () => {
        assert.match(await text({start: wall(-1)}, {triggerAt: instant(-1.25)}), /^Started: ./)
    });

    it('not for an event still to start, nor for a reminder set after the start', async () => {
        assert.doesNotMatch(await text({start: wall(1)}, {triggerAt: instant(-.25)}), /Started/);
        assert.doesNotMatch(await text({start: wall(-2)}, {triggerAt: instant(-1)}), /Started/)
    });

    it('looks at the occurrence, also a moved one', async () => {
        const recurrenceId = wall(-1),
              series       = {start: wall(-24 * 7 - 1), recurrenceRule: {frequency: 'weekly'}};

        assert.match(await text(series, {recurrenceId, triggerAt: instant(-1.25)}), /^Started: ./);
        assert.doesNotMatch(await text({...series, recurrenceOverrides: {[recurrenceId]: {start: wall(2)}}},
            {recurrenceId, triggerAt: instant(-1.25)}), /Started/)
    });

    it('leaves the text of an invitation alone', async () => {
        assert.equal(await text({start: wall(-1)}, {tag: 'request', triggerAt: instant(-2), data: {from: {email: 'a@example.com'}}}),
            'New invitation from a@example.com')
    })
});
