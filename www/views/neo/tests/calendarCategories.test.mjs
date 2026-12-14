// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "calendar categories"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {categoryFilter, categoryInSidebar} = await import('../../../go/modules/community/calendar/views/neo/data.mjs');

describe('calendar categories', () => {
    it('queries the subscribed calendars\' categories plus the global and own ones', () => {
        assert.deepEqual(categoryFilter(['1', '2']), {operator: 'OR', conditions: [{inCalendars: ['1', '2']}, {mine: true}]});
    });

    it('sends mine with an empty inCalendars without calendars (no key: the server drops calendar-less categories)', () => {
        assert.deepEqual(categoryFilter([]), {inCalendars: [], mine: true});
    });

    it('lists global categories and those of the shown calendars in the sidebar', () => {
        assert.equal(categoryInSidebar({calendarId: null}, []), true);
        assert.equal(categoryInSidebar({calendarId: 5}, ['5']), true);
        assert.equal(categoryInSidebar({calendarId: 6}, ['5']), false);
    });
});
