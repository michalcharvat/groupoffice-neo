// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep WritableCalendarCombo
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: calendarData}          = await import('../../../go/modules/community/calendar/views/neo/data.mjs');
const {default: WritableCalendarCombo} = await import('../../../go/modules/community/calendar/views/neo/form/WritableCalendarCombo.mjs');

describe('GO.community.calendar.form.WritableCalendarCombo.options', () => {
    before(() => {
        calendarData.calendars = [
            {id: '1', name: 'Work',    sortOrder: 1, myRights: {mayWriteOwn: true}},
            {id: '2', name: 'Holiday', sortOrder: 0, myRights: {mayWriteOwn: true}},
            {id: '3', name: 'Webcal',  sortOrder: 0, myRights: {mayWriteOwn: false, mayAdmin: true}}
        ]
    });

    after(() => {
        calendarData.calendars = []
    });

    it('lists the calendars the user may add to, in sort order', () => {
        assert.deepEqual(WritableCalendarCombo.options(), [{id: '2', name: 'Holiday'}, {id: '1', name: 'Work'}]);
    });

    it('adds the event\'s own calendar when the user may not add to it', () => {
        assert.deepEqual(WritableCalendarCombo.options(3).map(o => o.id), ['2', '1', '3']);
        assert.equal(WritableCalendarCombo.options('3').at(-1).name, 'Webcal');
    });

    it('does not add a writable calendar twice', () => {
        assert.equal(WritableCalendarCombo.options(1).length, 2);
    });
});
