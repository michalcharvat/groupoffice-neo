// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "calendar selectedCalendarId"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {selectedCalendarId} = await import('../../../go/modules/community/calendar/views/neo/data.mjs');

const all  = {mayWriteAll: true},
      read = {mayWriteAll: false};

describe('calendar selectedCalendarId', () => {
    it('keeps the current calendar while it is visible and writable', () => {
        assert.equal(selectedCalendarId('2', [{id: 1, myRights: all}, {id: 2, myRights: all}], 9), '2');
    });

    it('moves to the first visible writable calendar when the current one is hidden', () => {
        assert.equal(selectedCalendarId('3', [{id: 1, myRights: read}, {id: 2, myRights: all}], 9), '2');
    });

    it('falls back to the default calendar without a visible writable one', () => {
        assert.equal(selectedCalendarId('3', [{id: 1, myRights: read}], 9), '9');
        assert.equal(selectedCalendarId('3', [], null), null);
    });
});
