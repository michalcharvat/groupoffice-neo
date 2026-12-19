// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ModuleRegistry}  = await import('../src/ModuleRegistry.mjs'),
      {default: CalendarPortlet} = await import('../../../modules/summary/views/neo/view/CalendarPortlet.mjs');

// classic CalendarPortlet rowclick: a birthday row (contact_id) opens the contact, any other row the event. The GO 26
// controller (summary/calendar/portletGrid) sends no birthday rows, so no e2e test can click one.
describe('GO.legacy.summary.CalendarPortlet: rows open their record', () => {
    let getAvailable, setRoute, routes;

    before(() => {
        getAvailable = ModuleRegistry.getAvailable;
        ModuleRegistry.getAvailable = () => [
            {name: 'addressbook', routes: {Contact: id => 'contact/' + id}},
            {name: 'calendar', routes: {CalendarEvent: id => 'event/' + id}}
        ];
        Neo.Main ??= {};
        setRoute = Neo.Main.setRoute;
        Neo.Main.setRoute = ({value}) => routes.push(value)
    });
    after(() => {
        ModuleRegistry.getAvailable = getAvailable;
        Neo.Main.setRoute = setRoute
    });
    beforeEach(() => routes = []);

    const open = record => CalendarPortlet.prototype.openRecord.call({windowId: 1}, record);

    it('opens the contact of a birthday row', () => {
        open({id: 7, contact_id: 12, title: 'Birthday: Jane'});
        assert.deepEqual(routes, ['addressbook/contact/12'])
    });

    it('opens the event of an event row', () => {
        open({id: 7, title: 'Meeting'});
        assert.deepEqual(routes, ['calendar/event/7'])
    });

    it('does nothing without a record', () => {
        open(null);
        assert.deepEqual(routes, [])
    });
});

describe('GO.legacy.summary.CalendarPortlet: time column and details', () => {
    it('shows "-" for an all-day event and the wall time otherwise', () => {
        const [time] = CalendarPortlet.config.columns;

        assert.equal(time.renderer({record: {showWithoutTime: true, start: '2026-12-19 00:00'}}), '-');
        assert.equal(time.renderer({record: {showWithoutTime: false, start: '2026-12-19 09:30'}}), '09:30')
    });
});

const {default: client}      = await import('../src/jmap/Client.mjs'),
      {default: FeedsDialog} = await import('../../../modules/summary/views/neo/view/FeedsDialog.mjs');

// summary/rssFeed/saveFeeds deletes every feed of the user it is not sent: the dialog must load all of them, not one
// page of the user's max_rows_list
describe('GO.legacy.summary.FeedsDialog: loads every feed of the user', () => {
    let legacy;

    before(() => legacy = client.legacy);
    after(() => client.legacy = legacy);

    it('asks summary/rssFeed/store without a page limit', async () => {
        const calls = [],
              table = {isLoading: false},
              fake  = {feeds: [], getReference: () => table, showFeeds() {}};

        client.legacy = async (route, params) => {
            calls.push([route, params]);
            return {results: [{id: 1, title: 'a', url: 'https://a', summary: '0'}]}
        };

        await FeedsDialog.prototype.load.call(fake);

        assert.deepEqual(calls, [['summary/rssFeed/store', {limit: 0}]]);
        assert.equal(fake.feeds.length, 1)
    });
});
