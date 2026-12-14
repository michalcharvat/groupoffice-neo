// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "calendar isInPastWith"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: CalendarItem} = await import('../../../go/modules/community/calendar/views/neo/CalendarItem.mjs');

const year = new Date().getFullYear(),
      item = () => new CalendarItem({key: '1', data: {id: 1, start: `${year - 1}-03-01T10:00:00`, duration: 'PT1H', timeZone: 'UTC', showWithoutTime: false}});

describe('calendar isInPastWith', () => {
    it('uses the saved end without changes', () => {
        assert.equal(item().isInPastWith(), true);
        assert.equal(item().isInPastWith({title: 'x'}), true);
    });

    it('uses the changed end: a longer duration or a later start', () => {
        assert.equal(item().isInPastWith({duration: 'P800D'}), false);
        assert.equal(item().isInPastWith({start: `${year + 1}-03-01T10:00:00`}), false);
    });

    it('a past event that gets a never-ending rule is no longer in the past', () => {
        assert.equal(item().isInPastWith({recurrenceRule: {frequency: 'weekly'}}), false);
    });

    it('a full day event moved into the future', () => {
        const allDay = new CalendarItem({key: '2', data: {id: 2, start: `${year - 1}-03-01`, duration: 'P1D', showWithoutTime: true}});

        assert.equal(allDay.isInPastWith(), true);
        assert.equal(allDay.isInPastWith({start: `${year + 1}-03-01`}), false);
    });
});

describe('calendar locationHtml', () => {
    it('links a URL in the location, a place goes to maps:, both escaped', () => {
        assert.match(CalendarItem.locationHtml('https://meet.example.com/x'), /<a class="normal-link" href="https:\/\/meet.example.com\/x"/);
        assert.equal(CalendarItem.locationHtml('Room <1>'), '<a rel="noopener noreferrer" href="maps:q=Room%20%3C1%3E">Room &lt;1&gt;</a>');
    });
});
