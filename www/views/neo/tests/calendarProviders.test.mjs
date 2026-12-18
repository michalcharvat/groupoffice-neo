// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep calendarProviders
// FEATURES.md rows 69, 72, 73, 74 (providers), 82 (colour), 85 (compact date), 86 (participant status icon)
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}          = await import('../src/jmap/Client.mjs');
const {default: CalendarAdapter} = await import('../../../go/modules/community/calendar/views/neo/CalendarAdapter.mjs');
const {default: CalendarItem, participantStatusIcon} = await import('../../../go/modules/community/calendar/views/neo/CalendarItem.mjs');
const {default: calendarData}    = await import('../../../go/modules/community/calendar/views/neo/data.mjs');
const {ymd}                      = await import('../../../go/modules/community/calendar/views/neo/util/date.mjs');

const ME = 'me@example.com',
      cal = (id, extra = {}) => ({id, name: 'Cal ' + id, color: 'aa000' + id, ownerId: 1,
          myRights: {mayReadItems: true, mayWriteOwn: true, mayWriteAll: true}, ...extra}),
      from = new Date(2027, 1, 1),
      until = new Date(2027, 1, 8);

describe('calendarProviders', () => {
    let saved, adapter;

    before(() => {
        saved = {session: client.session, user: client.user, dataUser: calendarData.user, calendars: calendarData.calendars,
            categories: calendarData.categories, call: client.call, count: CalendarItem.visibleCalendarCount};
        client.session = {capabilities: {'go:community:tasks': {}, 'go:community:addressbook': {}}};
        client.user = {id: 1};
        calendarData.calendars = [cal('1'), cal('2')]
    });

    beforeEach(() => {
        calendarData.user = {email: ME, emailAliases: [ME], calendarPreferences: {}};
        adapter = new CalendarAdapter()
    });

    afterEach(() => adapter.destroy());

    after(() => {
        client.session = saved.session;
        client.user = saved.user;
        client.call = saved.call;
        calendarData.user = saved.dataUser;
        calendarData.calendars = saved.calendars;
        calendarData.categories = saved.categories;
        CalendarItem.visibleCalendarCount = saved.count
    });

    const event = (id, calendarId, extra = {}) => ({id, calendarId, title: 'E' + id, start: '2027-02-02T10:00:00', duration: 'PT1H',
              showWithoutTime: false, ...extra}),
          items = type => [...adapter.byType(type).items(from, until)];

    it('row 69: events of the personal calendar come first, declined ones only with showDeclined', () => {
        const declined = {a: {email: 'boss@example.com', roles: {owner: true}, participationStatus: 'accepted'},
            b: {email: ME, roles: {attendee: true}, participationStatus: 'declined'}};

        adapter.byType('event').list = [event(1, '1'), event(2, '2'), event(3, '1', {participants: declined})];
        calendarData.prefs.personalCalendarId = 2;

        assert.deepEqual(items('event').map(i => i.data.id), [2, 1, 3], 'personal first, a declined one shown by default');

        calendarData.prefs.showDeclined = false;
        assert.deepEqual(items('event').map(i => i.data.id), [2, 1], 'declined hidden');

        calendarData.prefs.showDeclined = true;
        assert.deepEqual(items('event').map(i => i.data.id), [2, 1, 3])
    });

    it('row 72: holidays of the user\'s set are all-day items with the region in the title', async () => {
        const calls = [];

        client.call = async (method, params) => (calls.push([method, params]), {list: [
            {start: '2027-02-03', title: 'Feast', region: 'BY'},
            {start: '2027-02-05', title: 'Day off', duration: 'P2D'}
        ]});
        calendarData.user.holidayset = 'de_de';

        const provider = adapter.byType('holiday');
        provider.list = await provider.load(from, until);

        assert.deepEqual(calls, [['core/Holiday/fetch', {set: 'DE', lang: 'de-de', from: '2027-02-01', till: '2027-02-08'}]]);

        const list = items('holiday');
        assert.deepEqual(list.map(i => [i.data.title, ymd(i.start), i.data.duration, i.data.showWithoutTime, i.readOnly]), [
            ['Feast (BY)', '2027-02-03', 'P1D', true, true],
            ['Day off', '2027-02-05', 'P2D', true, true]
        ]);
        assert.equal(list[0].color, '025d7b')
    });

    it('row 72: a language without a country asks for that country, uk is gb', async () => {
        const sets = [];
        client.call = async (method, params) => (sets.push(params.set), {list: []});

        calendarData.user.holidayset = 'nl';
        await adapter.byType('holiday').load(from, until);
        calendarData.user.holidayset = 'en_uk';
        await adapter.byType('holiday').load(from, until);

        assert.deepEqual(sets, ['NL', 'GB'])
    });

    it('row 73: tasks show on their due or start day, completed ones on the day of completion, with their icon', () => {
        adapter.byType('task').list = [
            {id: 1, title: 'Due', due: '2027-02-04', start: '2027-02-01'},
            {id: 2, title: 'Start only', start: '2027-02-02'},
            {id: 3, title: 'Done', progress: 'completed', progressUpdated: '2027-02-06T15:00:00', due: '2027-02-01'},
            {id: 4, title: 'Other week', due: '2027-03-01'}
        ];

        const list = items('task');
        assert.deepEqual(list.map(i => [i.data.title, ymd(i.start), i.extraIcons[0], i.readOnly]), [
            ['Due', '2027-02-04', 'radio_button_unchecked', true],
            ['Start only', '2027-02-02', 'radio_button_unchecked', true],
            ['Done', '2027-02-06', 'task_alt', true]
        ]);
        assert.equal(typeof list[0].open, 'function', 'a click opens the task')
    });

    it('row 74: birthdays read "{name}\'s birthday (age)" with a cake, in the shown year', () => {
        adapter.byType('birthday').list = [{id: 5, name: 'Ann', birthday: '1990-02-03'}];

        const [item] = items('birthday');
        assert.equal(item.data.title, "Ann's birthday (37)");
        assert.equal(ymd(item.start), '2027-02-03');
        assert.deepEqual(item.extraIcons, ['cake']);
        assert.equal(typeof item.open, 'function', 'a click opens the contact')
    });

    it('row 74: a January birthday in a range over the new year falls in the later year', () => {
        adapter.byType('birthday').list = [{id: 6, name: 'Bo', birthday: '2000-01-02'}];

        const [item] = [...adapter.byType('birthday').items(new Date(2026, 11, 28), new Date(2027, 0, 4))];
        assert.equal(ymd(item.start), '2027-01-02');
        assert.match(item.data.title, /\(27\)$/)
    });

    it('row 82: an event takes its calendar colour, the category colour only with the preference, one calendar shown and one category', () => {
        calendarData.categories = [{id: '9', name: 'Red', color: 'ff0000'}, {id: '8', name: 'Green', color: '00ff00'}];

        const make = categoryIds => Object.assign(new CalendarItem({key: '1', data: event(1, '1', {categoryIds}), cal: cal('1')}), {provider: 'event'});

        CalendarItem.visibleCalendarCount = 1;
        assert.equal(make(['9']).color, 'aa0001', 'without the preference');

        calendarData.prefs.showCategoryColor = true;
        assert.equal(make(['9']).color, 'ff0000', 'one calendar, one category');
        assert.equal(make(['9', '8']).color, 'aa0001', 'two categories');

        CalendarItem.visibleCalendarCount = 2;
        assert.equal(make(['9']).color, 'aa0001', 'two calendars shown')
    });

    it('row 85: the compact date gives the day with its times, an all-day span without times', () => {
        const make = data => new CalendarItem({key: '1', data: event(1, '1', data), cal: cal('1')});

        // Tue 2 February 2027 in the default user formats (d-m-Y, G:i)
        assert.equal(make({}).compactDate, 'Tue, 02-02-2027, 10:00 - 11:00');
        assert.equal(make({duration: 'P1DT1H'}).compactDate, 'Tue, 02-02-2027, 10:00 - Wed, 03-02-2027, 11:00');
        assert.equal(make({start: '2027-02-02', duration: 'P1D', showWithoutTime: true}).compactDate, 'Tue, 02-02-2027');
        assert.equal(make({start: '2027-02-02', duration: 'P2D', showWithoutTime: true}).compactDate, 'Tue, 02-02-2027 - Wed, 03-02-2027')
    });

    it('row 86: the participant status icon follows the status, "Invite not sent yet" and errors win', () => {
        assert.deepEqual(participantStatusIcon({participationStatus: 'accepted'}).slice(0, 2), ['check_circle', 'Accepted']);
        assert.deepEqual(participantStatusIcon({participationStatus: 'tentative'}).slice(0, 2), ['help', 'Maybe']);
        assert.deepEqual(participantStatusIcon({participationStatus: 'declined'}).slice(0, 2), ['block', 'Declined']);
        assert.deepEqual(participantStatusIcon({}).slice(0, 2), ['schedule', 'Awaiting reply']);
        assert.deepEqual(participantStatusIcon({participationStatus: 'accepted', scheduleStatus: '1.0'}), ['pending', 'Invite not sent yet', 'orange']);
        assert.deepEqual(participantStatusIcon({participationStatus: 'accepted', scheduleStatus: '5.1'}), ['error', '5.1', 'danger']);
        assert.deepEqual(participantStatusIcon({participationStatus: 'accepted', scheduleStatus: '1.2'}).slice(0, 2), ['check_circle', 'Accepted'])
    })
});
