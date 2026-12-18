// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep calendarDialogLogic
// FEATURES.md rows 6, 26, 29 (Main), 146-149, 160 (EventDialog), 175 (EventDetail), 180, 182 (AlertField), 213 (ItipPanel)
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}       = await import('../src/jmap/Client.mjs');
const {default: calendarData} = await import('../../../go/modules/community/calendar/views/neo/data.mjs');
const {default: CalendarItem} = await import('../../../go/modules/community/calendar/views/neo/CalendarItem.mjs');
const {default: Main}         = await import('../../../go/modules/community/calendar/views/neo/view/Main.mjs');
const {default: EventDialog}  = await import('../../../go/modules/community/calendar/views/neo/view/EventDialog.mjs');
const {default: EventDetail}  = await import('../../../go/modules/community/calendar/views/neo/view/EventDetail.mjs');
const {default: AlertField}   = await import('../../../go/modules/community/calendar/views/neo/view/field/AlertField.mjs');
const {default: ItipPanel}    = await import('../../../go/modules/community/calendar/views/neo/view/ItipPanel.mjs');
const {default: AvailabilityDialog} = await import('../../../go/modules/community/calendar/views/neo/view/AvailabilityDialog.mjs');
const {ymd, ymdhis}           = await import('../../../go/modules/community/calendar/views/neo/util/date.mjs');

const ME = 'me@example.com';

describe('calendarDialogLogic', () => {
    let saved;

    before(() => {
        saved = {user: client.user, session: client.session, get: client.get, dataUser: calendarData.user,
            calendars: calendarData.calendars, init: calendarData.init, update: CalendarItem.update};
        client.user = {id: 1};
        client.session = {pageUrl: 'https://go.example/api/page.php'};
        calendarData.calendars = [{id: '1', name: 'Mine', ownerId: 1, myRights: {mayReadItems: true, mayWriteOwn: true, mayWriteAll: true}}]
    });

    beforeEach(() => {
        calendarData.user = {email: ME, emailAliases: [ME], calendarPreferences: {}}
    });

    after(() => {
        client.user = saved.user;
        client.session = saved.session;
        client.get = saved.get;
        calendarData.user = saved.dataUser;
        calendarData.calendars = saved.calendars;
        calendarData.init = saved.init;
        CalendarItem.update = saved.update
    });

    describe('calendarDialogLogic Main', () => {
        it('row 6: an unknown span in a route shows the month', () => {
            const me = {date: new Date(2027, 1, 3), updateView() {this.updated = true}};

            Main.prototype.setSpan.call(me, 'fortnight', 0);
            assert.equal(me.timeSpan, 'month');
            assert.equal(me.updated, true);

            Main.prototype.setSpan.call(me, 'week', 0);
            assert.equal(me.timeSpan, 'week')
        });

        it('row 3: a route amount is capped at 373 days', () => {
            const me = {setSpan(span, amount) {this.args = [span, amount]}};

            Main.prototype.routeSpan.call(me, ['days-999/2027-02-03', 'days', '999', '2027-02-03']);
            assert.deepEqual(me.args, ['days', 373]);
            assert.equal(ymd(me.date), '2027-02-03')
        });

        it('row 26: a picked range of up to 7 days shows those days (split, timeline), more shows weeks', () => {
            const routes = [],
                  me     = span => ({timeSpan: span, routeTo: (view, date) => routes.push([view, ymd(date)])}),
                  pick   = (span, from, to) => Main.prototype.onPickerRange.call(me(span), new Date(2027, 1, from), new Date(2027, 1, to));

            pick('week', 1, 3);
            pick('split', 1, 5);
            pick('timeline', 1, 1);
            pick('timeline', 1, 4);
            pick('month', 1, 7);
            pick('month', 1, 14);

            assert.deepEqual(routes, [
                ['days-3', '2027-02-01'],
                ['split-5', '2027-02-01'],
                ['timeline-1', '2027-02-01'],
                ['timeline-7', '2027-02-01'],
                ['days-7', '2027-02-01'],
                ['weeks-14', '2027-02-01']
            ])
        });

        it('row 29: Print opens the print page of the chosen kind and period', () => {
            const urls = [],
                  // Wednesday 3 February 2027 in a week view that starts on Monday 1 February
                  me   = (timeSpan, spanAmount) => ({timeSpan, spanAmount, date: new Date(2027, 1, 3), viewStart: new Date(2027, 1, 1),
                      openUrl: url => urls.push(url.replace('https://go.example/api/page.php/community/calendar/', ''))}),
                  print = (type, amount, span = 'week', spanAmount) => Main.prototype.openPdf.call(me(span, spanAmount), type, amount);

            print('day');
            print('month');
            print('list');
            print('list', undefined, 'month');
            print('week');
            print('days', 5);
            print('days', undefined, 'days', 3);

            calendarData.prefs.printWeekInGrid = true;
            print('week');
            print('days', 5);

            assert.deepEqual(urls, [
                'print/day/2027-02-03',
                'print/month/2027-02-03',
                'printList/2027-02-01/2027-02-08',
                'printList/2027-02-01/2027-02-28',
                'printRange/week/7/2027-02-01',
                'printRange/days/5/2027-02-01',
                'printRange/days/3/2027-02-01',
                'print/week/2027-02-01',
                'print/days/2027-02-01'
            ])
        })
    });

    describe('calendarDialogLogic EventDialog', () => {
        /** A stand-in for the dialog: its fields as plain objects */
        function dialog({start, end, withTime = true, participants = {}, timeZone = null}) {
            const refs = {
                startField     : {value: start, withTime},
                endField       : {value: end, withTime, validate() {}, getValueAsDate: () => new Date(end)},
                recurrenceField: {setStartDate(date) {this.startDate = date}},
                participantField: {participants},
                freeBusyButton : {hidden: true},
                saveButton     : {text: 'Save'}
            };

            return {refs, item: {data: {timeZone}}, getReference: r => refs[r], checkAvailability() {}}
        }

        it('rows 146, 149: a start moved past the end moves the end with the old duration; the rule follows the start', () => {
            const me = dialog({start: '2027-02-02T10:00:00', end: '2027-02-02T11:30:00'});

            me.refs.startField.value = '2027-02-02T12:00:00';
            EventDialog.prototype.onStartChange.call(me, '2027-02-02T12:00:00', '2027-02-02T10:00:00');
            assert.equal(me.refs.endField.value, '2027-02-02T13:30:00');
            assert.equal(me.refs.recurrenceField.startDate, '2027-02-02');

            // a start before the end leaves the end
            EventDialog.prototype.onStartChange.call(me, '2027-02-02T11:00:00', '2027-02-02T12:00:00');
            assert.equal(me.refs.endField.value, '2027-02-02T13:30:00');

            // the next day: the end moves along, the rule starts there
            EventDialog.prototype.onStartChange.call(me, '2027-02-03T11:00:00', '2027-02-02T11:00:00');
            assert.equal(me.refs.endField.value, '2027-02-03T13:30:00');
            assert.equal(me.refs.recurrenceField.startDate, '2027-02-03')
        });

        it('row 146: without an old start the end gets the default duration, date-only for all day', () => {
            calendarData.prefs.defaultDuration = 'PT45M';

            const me = dialog({start: '2027-02-02T10:00:00', end: '2027-02-02T10:00:00'});
            EventDialog.prototype.onStartChange.call(me, '2027-02-02T10:00:00', null);
            assert.equal(me.refs.endField.value, '2027-02-02T10:45:00');

            const allDay = dialog({start: '2027-02-05', end: '2027-02-04', withTime: false});
            EventDialog.prototype.onStartChange.call(allDay, '2027-02-05', '2027-02-03');
            assert.equal(allDay.refs.endField.value, '2027-02-06')
        });

        it('row 147: an end before the start moves the start back, keeping the duration', () => {
            const me = dialog({start: '2027-02-02T10:00:00', end: '2027-02-02T11:00:00'});

            EventDialog.prototype.onEndChange.call(me, '2027-02-02T09:00:00', '2027-02-02T11:00:00');
            assert.equal(me.refs.startField.value, '2027-02-02T08:00:00');

            // a later end leaves the start
            EventDialog.prototype.onEndChange.call(me, '2027-02-02T12:00:00', '2027-02-02T09:00:00');
            assert.equal(me.refs.startField.value, '2027-02-02T08:00:00');

            // all day: the same day is a valid end
            const allDay = dialog({start: '2027-02-02', end: '2027-02-02', withTime: false});
            EventDialog.prototype.onEndChange.call(allDay, '2027-02-02', '2027-02-03');
            assert.equal(allDay.refs.startField.value, '2027-02-02')
        });

        it('row 148: the end must be a date after the start', () => {
            const me  = dialog({start: '2027-02-02T10:00:00'}),
                  end = value => EventDialog.prototype.validateEnd.call(me, {value, withTime: true});

            assert.equal(end('not a date'), 'Invalid date');
            assert.equal(end('2027-02-02T10:00:00'), 'The end time must be greater than the start date');
            assert.equal(end('2027-02-02T09:00:00'), 'The end time must be greater than the start date');
            assert.equal(end('2027-02-02T10:15:00'), true);
            assert.equal(EventDialog.prototype.validateEnd.call(me, {value: '2027-02-02', withTime: false}), true, 'all day on the start day')
        });

        it('row 160: Save reads Send with participants and an end in the future, and Check availability shows', () => {
            const future = ymdhis(new Date(Date.now() + 86400000)),
                  past   = '2020-01-01T10:00:00',
                  run    = (end, participants) => {
                      const me = dialog({start: end, end, participants});
                      EventDialog.prototype.onParticipantsChange.call(me);
                      return [me.refs.saveButton.text, me.refs.freeBusyButton.hidden]
                  };

            assert.deepEqual(run(future, {a: {email: 'a@example.com'}}), ['Send', false]);
            assert.deepEqual(run(past, {a: {email: 'a@example.com'}}), ['Save', false]);
            assert.deepEqual(run(future, {}), ['Save', true])
        })
    });

    describe('calendarDialogLogic EventDetail', () => {
        it('row 175: Change organizer makes the picked user the owner and the old organizer an attendee', async () => {
            const participants = {
                      1: {email: ME, name: 'Me', roles: {attendee: true, owner: true}, participationStatus: 'accepted'},
                      7: {email: 'new@example.com', name: 'New (as guest)', roles: {attendee: true}, participationStatus: 'needs-action'},
                      8: {email: 'room@example.com', kind: 'resource', roles: {attendee: true}}
                  },
                  item = new CalendarItem({key: '5', data: {id: 5, calendarId: '1', title: 'Meeting', start: '2027-02-02T10:00:00', duration: 'PT1H', participants},
                      cal: calendarData.calendars[0]});

            let sent;
            client.get = async (entity, ids) => (assert.deepEqual([entity, ids], ['Principal', [9]]), [{id: 9, name: 'New', email: 'New@example.com', type: 'individual'}]);
            const me = {item, isDestroyed: false, fire(name) {this.fired = name}, saveChanges: async changes => (sent = changes, true)};

            await EventDetail.prototype.changeOrganizer.call(me, item, {id: 9, name: 'New'});

            assert.deepEqual(sent, {
                'participants/1/roles': {attendee: true, owner: null},
                // the same address under another key gives way to the organizer entry
                'participants/7': null,
                'participants/9': {email: 'New@example.com', name: 'New', roles: {attendee: true, owner: true}, kind: 'individual',
                    participationStatus: 'accepted', expectReply: false}
            });
            assert.deepEqual(Object.keys(item.data.participants).sort(), ['1', '8', '9']);
            assert.equal(item.owner.email, 'New@example.com');
            assert.equal(me.fired, 'changed')
        });

        it('row 175: a failed save leaves the participants', async () => {
            const participants = {1: {email: ME, roles: {owner: true}}},
                  item = new CalendarItem({key: '5', data: {id: 5, calendarId: '1', start: '2027-02-02T10:00:00', duration: 'PT1H', participants}, cal: calendarData.calendars[0]});

            client.get = async () => [{id: 9, name: 'New', email: 'new@example.com'}];
            await EventDetail.prototype.changeOrganizer.call({item, isDestroyed: false, fire() {}, saveChanges: async () => false}, item, {id: 9});
            assert.deepEqual(Object.keys(item.data.participants), ['1'])
        })
    });

    describe('calendarDialogLogic AlertField', () => {
        const values = field => field.options.map(o => o.value);

        it('row 180: None, Default and the offsets; a full day event the day offsets at 9:00', () => {
            const field = Neo.create(AlertField, {appName: 'test'});

            assert.deepEqual(values(field), [null, 'default', 'P0D', '-PT5M', '-PT10M', '-PT15M', '-PT30M', '-PT1H', '-PT2H', '-P1D', '-P2D', '-P7D']);

            field.fullDay = true;
            assert.deepEqual(values(field), [null, 'default', 'P0D', '-P1D', '-P2D', '-P7D']);
            assert.ok(field.options.slice(2).every(o => o.text.endsWith('(9:00)')), 'the day options at 9:00');
            field.destroy()
        });

        it('row 180: a reminder field for a calendar default has no Default option', () => {
            const field = Neo.create(AlertField, {appName: 'test', isForDefault: true});

            assert.deepEqual(values(field).slice(0, 2), [null, 'P0D']);
            field.destroy()
        });

        it('row 181: a stored offset not in the list gets its own option', () => {
            const field = Neo.create(AlertField, {appName: 'test'});

            field.value = {1: {trigger: {offset: '-PT3H'}}};
            assert.equal(field.value, '-PT3H');
            assert.equal(field.options.at(-1).value, '-PT3H');
            assert.match(field.options.at(-1).text, /^3 hours? before$/);
            assert.deepEqual(field.getSubmitValue(), {1: {trigger: {offset: '-PT3H'}}});
            field.destroy()
        });

        it('row 182: "Default" names the calendar\'s default reminder, None without one', () => {
            const field = Neo.create(AlertField, {appName: 'test'});

            field.setDefaultLabel({a: {trigger: {offset: '-PT15M'}}});
            assert.equal(field.options[1].text, 'Default (15 minutes before)');

            field.setDefaultLabel(null);
            assert.equal(field.options[1].text, 'Default (None)');

            field.value = 'default';
            assert.deepEqual(field.getSubmitValue(), {}, 'the calendar default is an empty map');
            field.destroy()
        })
    });

    describe('calendarDialogLogic ItipPanel', () => {
        /** ItipPanel.init() on a stand-in: the text it shows */
        async function line(itip) {
            const refs = {text: {}},
                  me   = {itip, isDestroyed: false, getReference: r => refs[r], updateButtons() {}};

            calendarData.init = async () => {};
            await ItipPanel.prototype.init.call(me, itip);
            return refs.text.text
        }

        const event = {id: 5, calendarId: '1', title: 'Board', start: '2027-02-02T10:00:00', duration: 'PT1H', showWithoutTime: false};

        it('row 213: the line names what the message does, the event and its start, with the feedback', async () => {
            assert.equal(await line({method: 'REQUEST', event}), 'Invitation "Board" at Tue 2 Feb 10:00');
            assert.equal(await line({method: 'CANCEL', event, feedback: 'Event deleted'}), 'Cancellation "Board" at Tue 2 Feb 10:00\nEvent deleted');
            assert.equal(await line({method: 'NONE', event}), 'Event "Board" at Tue 2 Feb 10:00');
            assert.equal(await line({method: 'REPLY', event, feedback: 'Ann accepted'}), 'Reply: Ann accepted')
        });

        it('row 213: without the event "Unexisting event" or the parsed text', async () => {
            assert.equal(await line({method: 'REQUEST'}), 'Invitation, Unexisting event');
            assert.equal(await line({method: 'CANCEL', event: 'Lunch'}), 'Cancellation, Lunch')
        });

        it('row 214: a recurrence id picks the occurrence', async () => {
            const series = {...event, recurrenceRule: {frequency: 'daily', count: 3},
                recurrenceOverrides: {'2027-02-03T10:00:00': {title: 'Board moved', start: '2027-02-03T15:00:00'}}};

            assert.equal(await line({method: 'REQUEST', event: series, recurrenceId: '2027-02-03T10:00:00'}), 'Invitation "Board moved" at Wed 3 Feb 15:00')
        })
    })

    describe('calendarDialogLogic AvailabilityDialog', () => {
        const day = new Date(2027, 1, 2),
              at  = (h, m = 0) => new Date(2027, 1, 2, h, m),
              P   = AvailabilityDialog.prototype;

        it('row 211: the free periods of the day that fit the event, busy periods of all participants merged', () => {
            const me = {start: at(10), end: at(11), busy: {a: [{start: 480, end: 600}], b: [{start: 570, end: 660}, {start: 700, end: 720}]}};

            // busy 8:00-11:00 (a and b overlap) and 11:40-12:00; 11:00-11:40 is too short for an hour
            assert.deepEqual(P.freePeriods.call(me), [{start: 0, end: 480}, {start: 720, end: 1440}]);

            me.end = at(10, 30);
            assert.deepEqual(P.freePeriods.call(me), [{start: 0, end: 480}, {start: 660, end: 700}, {start: 720, end: 1440}])
        });

        it('row 210: the event block covers its part of the shown day', () => {
            assert.deepEqual(P.eventMinutes.call({day, start: at(10), end: at(11, 30)}), {start: 600, end: 690});
            assert.deepEqual(P.eventMinutes.call({day, start: new Date(2027, 1, 1, 22), end: at(2)}), {start: 0, end: 120});
            assert.equal(P.eventMinutes.call({day, start: new Date(2027, 1, 3, 9), end: new Date(2027, 1, 3, 10)}), null)
        });

        it('row 212: dragging moves the event by snapped minutes within the day, keeping its length', () => {
            const me = {day, start: at(10), end: at(11), drag: {left: 0, width: 1440, grab: 0}, eventLength: P.eventLength, render() {this.rendered = true}};

            P.moveTo.call(me, 14 * 60 + 2);
            assert.deepEqual([me.start.getHours(), me.start.getMinutes(), me.end.getHours(), me.end.getMinutes()], [14, 0, 15, 0]);
            assert.equal(me.rendered, true);

            // not past the end of the day
            P.moveTo.call(me, 1440);
            assert.deepEqual([me.start.getHours(), me.end.getDate()], [23, 3])
        })
    })
});
