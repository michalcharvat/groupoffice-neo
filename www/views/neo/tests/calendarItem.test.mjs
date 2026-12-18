// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "calendar CalendarItem"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: CalendarItem} = await import('../../../go/modules/community/calendar/views/neo/CalendarItem.mjs');
const {default: calendarData} = await import('../../../go/modules/community/calendar/views/neo/data.mjs');
const {default: client}       = await import('../src/jmap/Client.mjs');
const {ymd, ymdhi}            = await import('../../../go/modules/community/calendar/views/neo/util/date.mjs');

const ME = 'me@example.com',
      // a calendar of the user with all rights, unless overridden
      cal = (rights = {}, extra = {}) => ({id: '1', name: 'Mine', color: 'ff0000', ownerId: 1,
          myRights: {mayReadItems: true, mayWriteOwn: true, mayWriteAll: true, ...rights}, ...extra}),
      event = (extra = {}) => ({id: 7, calendarId: '1', title: 'Meeting', start: '2026-03-02T10:00:00', duration: 'PT1H',
          showWithoutTime: false, ...extra}),
      item = (data, config = {}) => new CalendarItem({key: String(data.id ?? ''), data, cal: cal(), ...config}),
      organizer = {email: 'boss@example.com', name: 'Boss', roles: {owner: true}, participationStatus: 'accepted'},
      me = (status = 'needs-action') => ({email: ME, name: 'Me', roles: {attendee: true}, participationStatus: status});

describe('calendar CalendarItem', () => {

let saved;

// the logged-in user (id 1, ME) for these suites only
before(() => {
    saved = {clientUser: client.user, dataUser: calendarData.user};
    client.user = {id: 1};
    calendarData.user = {email: ME, emailAliases: [ME], calendarPreferences: {}}
});

after(() => {
    client.user = saved.clientUser;
    calendarData.user = saved.dataUser
});

describe('calendar CalendarItem rights', () => {
    it('the owner of an event in a writable calendar may change and move it', () => {
        const i = item(event());

        assert.equal(i.isOwner, true);
        assert.equal(i.mayChange, true);
        assert.equal(i.mayMove, true)
    });

    it('an invitation (someone else organizes) is not the user\'s to change; the user is its calendar principal', () => {
        const i = item(event({participants: {a: organizer, b: me()}}));

        assert.equal(i.isOwner, false);
        assert.equal(i.mayChange, false);
        assert.equal(i.calendarPrincipal.email, ME);
        assert.equal(i.needsAction, true)
    });

    it('a calendar the user may only add own events to: change but not move', () => {
        const i = item(event(), {cal: cal({mayWriteAll: false})});

        assert.equal(i.mayChange, true);
        assert.equal(i.mayMove, false)
    });

    it('a private event of someone else in a shared calendar is read only and hides its details', () => {
        const i = item(event({privacy: 'private', createdBy: 2}), {cal: cal({}, {ownerId: 2})});

        assert.equal(i.showsAsPrivate, true);
        assert.equal(i.detailsHidden, true);
        assert.equal(i.mayChange, false);
        assert.equal(i.mayMove, false);

        // the creator sees it
        assert.equal(item(event({privacy: 'private', createdBy: 1}), {cal: cal({}, {ownerId: 2})}).showsAsPrivate, false)
    });

    it('a free / busy only calendar hides the details', () => {
        assert.equal(item(event(), {cal: cal({mayReadItems: false})}).detailsHidden, true)
    });

    it('a resource calendar\'s principal is the resource participant', () => {
        const i = item(event({participants: {a: organizer, 'Calendar:5': {kind: 'resource', name: 'Room', participationStatus: 'accepted'}}}),
            {cal: cal({}, {id: '5', groupId: 3})});

        assert.equal(i.calendarPrincipal.name, 'Room')
    });

    it('an event from a linked calendar (key "L…") is read only and marked', () => {
        const i = new CalendarItem({key: 'L1', data: event(), cal: cal()});

        assert.equal(i.mayChange, false);
        assert.ok(i.icons.includes('logout'))
    });
});

describe('calendar CalendarItem icons and texts', () => {
    it('shows icons for a series, attachments, reminders, participants and privacy', () => {
        const i = item(event({recurrenceRule: {frequency: 'daily'}, links: {a: {}}, alerts: {a: {}}, privacy: 'private', createdBy: 1,
            participants: {a: {...organizer, email: ME}}}));

        assert.deepEqual(i.icons, ['refresh', 'attachment', 'notifications', 'group', 'lock'])
    });

    it('humanReadableDate() gives one day with its times, several days with their ends, all day without times', () => {
        calendarData.user.timeFormat = 'G:i';

        assert.deepEqual(item(event()).humanReadableDate()[1].replace(/\s/g, ''), '10:00-11:00');

        const multi = item(event({duration: 'P2DT1H'})).humanReadableDate();
        assert.match(multi[0], /until$/);
        assert.match(multi[1], /4 March 2026, 11:00$/);

        assert.equal(item(event({start: '2026-03-02', duration: 'P1D', showWithoutTime: true})).humanReadableDate()[1], 'All day');

        // three all day days end on the third, not the morning after
        assert.match(item(event({start: '2026-03-02', duration: 'P3D', showWithoutTime: true})).humanReadableDate()[1], /4 March 2026$/)
    });

    it('a cancelled event and the user\'s own status are read from the event', () => {
        assert.equal(item(event({status: 'cancelled'})).isCancelled, true);
        assert.equal(item(event({participants: {a: organizer, b: me('tentative')}})).isTentative, true);
        assert.equal(item(event({participants: {a: organizer, b: me('declined')}})).isDeclined, true)
    });
});

describe('calendar CalendarItem shouldSchedule', () => {
    const invited = () => item(event({participants: {a: {...organizer, email: ME}, b: {email: 'guest@example.com', roles: {attendee: true}}}}));

    it('asks to invite when a new event gets participants', () => {
        const i = new CalendarItem({key: '', data: event({id: undefined}), cal: cal()});

        assert.equal(i.shouldSchedule({participants: {b: {email: 'guest@example.com'}}}), 'new')
    });

    it('asks to send an update for a change the participants see, not for others', () => {
        assert.equal(invited().shouldSchedule({start: '2026-03-03T10:00:00'}), 'update');
        assert.equal(invited().shouldSchedule({title: 'Other'}), 'update');
        assert.equal(invited().shouldSchedule({alerts: {}}), undefined);
        assert.equal(item(event()).shouldSchedule({title: 'Other'}), undefined)
    });

    it('a delete cancels for the organizer, notifies the organizer for an attendee, asks nothing without participants', () => {
        assert.equal(invited().shouldSchedule(false), 'cancel');
        assert.equal(item(event({participants: {a: organizer, b: me()}})).shouldSchedule(false), 'delete');
        assert.equal(item(event()).shouldSchedule(false), undefined);
        assert.equal(item(event({status: 'cancelled', participants: {a: organizer, b: me()}})).shouldSchedule(false), undefined)
    });

    it('an attendee changing the own status notifies the organizer', () => {
        assert.equal(item(event({participants: {a: organizer, b: me()}})).shouldSchedule({participants: {}}), 'status')
    });
});

describe('calendar CalendarItem expand', () => {
    it('gives each occurrence in the range, a moved occurrence at its new time, none for an excluded one', () => {
        const e = event({start: '2026-03-02T10:00:00', recurrenceRule: {frequency: 'daily', count: 5}, recurrenceOverrides: {
                  '2026-03-03T10:00:00': {excluded: true},
                  '2026-03-04T10:00:00': {start: '2026-03-04T15:00:00', title: 'Moved'}
              }}),
              items = [...CalendarItem.expand(e, new Date('2026-03-01T00:00:00'), new Date('2026-03-10T00:00:00'))]
                  .sort((a, b) => a.start - b.start);

        assert.deepEqual(items.map(i => ymdhi(i.start)), ['2026-03-02T10:00', '2026-03-04T15:00', '2026-03-05T10:00', '2026-03-06T10:00']);
        assert.equal(items[1].title, 'Moved');
        assert.equal(items[1].isOverride, true);
        assert.equal(items[0].key, '7/2026-03-02T10:00:00')
    });

    it('a single event outside the range gives nothing', () => {
        assert.equal([...CalendarItem.expand(event(), new Date('2026-04-01T00:00:00'), new Date('2026-04-02T00:00:00'))].length, 0)
    });
});

describe('calendar CalendarItem paste', () => {
    it('a day keeps the copied time, a time slot sets it', () => {
        CalendarItem.clipboard = item(event());

        assert.equal(ymdhi(CalendarItem.pasteGetStart('2026-03-10')), '2026-03-10T10:00');
        assert.equal(ymdhi(CalendarItem.pasteGetStart('2026-03-10T14:30:00')), '2026-03-10T14:30');
        CalendarItem.clipboard = null
    });

    it('copy() keeps what makes the event, not its id, and paste() opens it at the new place', async () => {
        const source = item(event({uid: 'x', participants: {a: {...organizer, email: ME}}}));
        source.copy();

        const clip = CalendarItem.clipboard;
        assert.equal(clip.isNew(), true);
        assert.equal(clip.data.id, undefined);
        assert.equal(clip.data.uid, undefined);
        assert.equal(clip.data.title, 'Meeting');

        let opened = 0;
        clip.open = async () => opened++;

        // a timed event pasted on a day of the week view's all day row becomes all day
        await CalendarItem.paste('2', '2026-03-10', true);
        assert.equal(opened, 1);
        assert.equal(clip.pasteValues.showWithoutTime, true);
        assert.equal(clip.pasteValues.calendarId, '2');
        assert.equal(ymd(clip.pasteValues.end), '2026-03-11');

        CalendarItem.clipboard = null
    });
});

describe('calendar CalendarItem changes of a series', () => {
    let calls, saved;

    beforeEach(() => {
        calls = [];
        saved = {call: client.call, get: client.get, ui: CalendarItem.ui};
        client.call = async (method, args) => {
            calls.push([method, args]);
            return {}
        };
        CalendarItem.ui = {mask() {}, unmask() {}, error(e) {throw e}, confirm: async () => true, choose: async () => null}
    });

    afterEach(() => {
        client.call = saved.call;
        client.get = saved.get;
        CalendarItem.ui = saved.ui
    });

    const series = (extra = {}) => event({start: '2026-03-02T10:00:00', recurrenceRule: {frequency: 'daily', count: 10}, ...extra}),
          occurrence = (e, recurrenceId) => new CalendarItem({key: e.id + '/' + recurrenceId, recurrenceId, data: e, cal: cal(),
              override: e.recurrenceOverrides?.[recurrenceId]});

    it('"This and future events" ends the series the day before and starts a new one with the rest of the count', async () => {
        const e = series({uid: 'u', recurrenceOverrides: {'2026-03-03T10:00:00': {title: 'early'}, '2026-03-08T10:00:00': {title: 'late'}}});

        CalendarItem.ui.choose = async ({buttons}) => {
            // the first occurrence offers no "future", a later one does
            assert.ok(buttons.some(b => b.value === 'future' && !b.hidden));
            return 'future'
        };

        await occurrence(e, '2026-03-05T10:00:00').patch({title: 'Renamed'});

        const [[method, {update, create}]] = calls;

        assert.equal(method, 'CalendarEvent/set');
        assert.deepEqual(update[7].recurrenceRule, {frequency: 'daily', until: '2026-03-04'});
        // the overrides after the split go
        assert.deepEqual(Object.keys(update[7].recurrenceOverrides), ['2026-03-03T10:00:00']);
        assert.equal(create.next.start, '2026-03-05T10:00:00');
        assert.equal(create.next.title, 'Renamed');
        assert.deepEqual(create.next.recurrenceRule, {frequency: 'daily', count: 7});
        assert.equal(create.next.id, undefined);
        assert.equal(create.next.uid, undefined)
    });

    it('"This event" saves only what differs from the series as an override', async () => {
        const e = series();

        // the server's copy, not the item's own data (which the save changes)
        client.get = async () => [structuredClone(e)];
        CalendarItem.ui.choose = async () => 'this';

        await occurrence(e, '2026-03-04T10:00:00').patch({title: 'Meeting', location: 'Room 1', start: '2026-03-04T11:00:00'});

        assert.deepEqual(calls[0][1].update[7], {recurrenceOverrides: {'2026-03-04T10:00:00': {location: 'Room 1', start: '2026-03-04T11:00:00'}}})
    });

    it('a changed rule is never offered for one occurrence; closing the question saves nothing', async () => {
        let offered;

        CalendarItem.ui.choose = async ({buttons}) => {
            offered = buttons.filter(b => b !== '->' && !b.hidden).map(b => b.value);
            return null
        };

        let cancelled = false;
        await occurrence(series(), '2026-03-04T10:00:00').patch({recurrenceRule: {frequency: 'weekly'}}, null, () => cancelled = true);

        assert.deepEqual(offered, ['future']);
        assert.equal(cancelled, true);
        assert.equal(calls.length, 0)
    });

    it('deleting one occurrence excludes it, "This and future" ends the series, "All events" destroys it', async () => {
        const e = series();

        let server = {...e};
        client.get = async () => [structuredClone(server)];

        CalendarItem.ui.choose = async () => 'this';
        // without exceptions on the server the map is sent whole (a JSON pointer into a missing map fails there)
        await occurrence(e, '2026-03-04T10:00:00').remove();
        assert.deepEqual(calls.pop()[1], {update: {7: {recurrenceOverrides: {'2026-03-04T10:00:00': {excluded: true}}}}});
        // another client added an exception meanwhile: only this one is patched, the other one stays
        server = {...e, recurrenceOverrides: {'2026-03-02T10:00:00': {title: 'x'}}};
        await occurrence(e, '2026-03-04T10:00:00').remove();
        assert.deepEqual(calls.pop()[1], {update: {7: {'recurrenceOverrides/2026-03-04T10:00:00': {excluded: true}}}});
        server = {...e};

        CalendarItem.ui.choose = async () => 'future';
        await occurrence(e, '2026-03-04T10:00:00').remove();
        assert.deepEqual(calls.pop()[1], {update: {7: {recurrenceRule: {frequency: 'daily', until: '2026-03-03'}}}});

        CalendarItem.ui.choose = async () => 'all';
        await occurrence(e, '2026-03-04T10:00:00').remove();
        assert.deepEqual(calls.pop()[1], {destroy: [7]})
    });

    it('removing an invitation declines it and keeps the event', async () => {
        const e = event({participants: {a: organizer, b: me()}});

        // "Save only": the organizer is not notified
        CalendarItem.ui.choose = async ({title}) => {
            assert.equal(title, 'statusScheduleTitle');
            return 'save'
        };
        await item(e, {cal: cal({mayWriteOwn: true, mayWriteAll: true})}).remove();

        const [[, {update, sendSchedulingMessages}]] = calls;
        assert.equal(update[7].participants.b.participationStatus, 'declined');
        assert.equal(sendSchedulingMessages, undefined)
    });

    it('a deleted event with participants asks to notify them; "Send" sends scheduling messages', async () => {
        const e = event({participants: {a: {...organizer, email: ME}, b: {email: 'guest@example.com', roles: {attendee: true}}}});
        let asked;

        CalendarItem.ui.choose = async config => {
            asked = config.title;
            return 'send'
        };

        await item(e).remove();

        // the translation key of "Do you want to delete the event and notify the participants?"
        assert.equal(asked, 'cancelScheduleTitle');
        assert.deepEqual(calls[0][1], {destroy: [7], sendSchedulingMessages: true})
    });
});

});
