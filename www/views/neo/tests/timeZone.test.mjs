// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {resolveTimeZone, setUserTimeZone, toIsoAt, toIsoLocal, toUserTime} = await import('../src/DateUtil.mjs'),
      {formatDateTime, formatUserDateTime, smartDateTime, shortDate, userFormat} = await import('../src/Format.mjs'),
      {default: DateTimeField}                  = await import('../src/form/DateTimeField.mjs'),
      {default: Scheduler}                      = await import('../src/scheduler/Scheduler.mjs');

// other test files stub Neo.getComponent, also before this file loads: a Scheduler instance needs neo's own
const getComponent = id => Neo.manager.Component.get(id);

// a read-only Scheduler with one vessel row; release() destroys it (neo's getComponent until then)
const scheduler = config => {
    const stub = Neo.getComponent;

    Neo.getComponent = getComponent;

    const s = Neo.create(Scheduler, {appName: 'test', readOnly: true, resources: [{id: 'v', name: 'Vessel'}], events: [], ...config});

    s.release = () => {
        s.destroy();
        Neo.getComponent = stub
    };

    return s
};

const field = config => Neo.create(DateTimeField, {appName: 'test', name: 'eta', ...config}),
      hi    = date => [date.getHours(), date.getMinutes()];

describe('a given time zone (DateTimeField, Format, Scheduler)', () => {
    let warn, warned;

    beforeEach(() => {
        setUserTimeZone('Europe/Amsterdam');
        warned = [];
        warn = console.warn;
        console.warn = msg => warned.push(msg)
    });

    afterEach(() => {
        setUserTimeZone(null);
        console.warn = warn
    });

    it('shows a value of Europe/Amsterdam in Asia/Singapore', () => {
        const f = field({timeZone: 'Asia/Singapore', value: '2026-06-15T10:00:00+02:00'});

        assert.equal(f.value, '2026-06-15T16:00:00+08:00');
        assert.equal(f.dateText, '2026-06-15');
        assert.equal(f.timeText, '16:00');
        assert.deepEqual(hi(f.getValueAsDate()), [16, 0]);
    });

    it('takes the offset of the zone at that instant across a DST change', () => {
        assert.equal(toIsoLocal(new Date(2026, 2, 28, 12, 0), 'Europe/Amsterdam'), '2026-03-28T12:00:00+01:00');
        assert.equal(toIsoLocal(new Date(2026, 2, 29, 12, 0), 'Europe/Amsterdam'), '2026-03-29T12:00:00+02:00');

        // the user is in Singapore, the field in Amsterdam: summer time starts at 01:00Z
        setUserTimeZone('Asia/Singapore');
        assert.equal(field({timeZone: 'Europe/Amsterdam', value: '2026-03-29T00:30:00Z'}).value, '2026-03-29T01:30:00+01:00');
        assert.equal(field({timeZone: 'Europe/Amsterdam', value: '2026-03-29T01:30:00Z'}).value, '2026-03-29T03:30:00+02:00');
    });

    it('keeps both instants of a repeated hour and moves a skipped one', () => {
        // summer time ends at 01:00Z: 02:30 happens at 00:30Z (+02:00) and at 01:30Z (+01:00)
        assert.equal(field({timeZone: 'Europe/Amsterdam', value: '2026-10-25T00:30:00Z'}).value, '2026-10-25T02:30:00+02:00');
        assert.equal(field({timeZone: 'Europe/Amsterdam', value: '2026-10-25T01:30:00Z'}).value, '2026-10-25T02:30:00+01:00');
        assert.equal(field({value: '2026-10-25T00:30:00Z'}).value, '2026-10-25T02:30:00+02:00');

        // 02:30 on 2026-03-29 does not exist in Amsterdam: value and inputs both say 03:30
        const f = field({timeZone: 'Europe/Amsterdam', value: '2026-03-29T02:30:00'});
        assert.equal(f.value, '2026-03-29T03:30:00+02:00');
        assert.equal(f.timeText, '03:30');
    });

    it('takes "now" from its own zone', () => {
        const f = field({timeZone: 'Asia/Singapore'});

        assert.equal(Math.abs(f.now() - toUserTime(Date.now(), 'Asia/Singapore')) < 1000, true);
        assert.equal(resolveTimeZone('constructor'), null);
        assert.equal(resolveTimeZone('__proto__'), null);
        // no offset: a wall time, not moved by the user's DST gap
        assert.equal(field({timeZone: 'Asia/Singapore', withTimeZone: false, value: '2026-03-29T02:30:00'}).value, '2026-03-29T02:30:00');
    });

    it('reports no change for an untouched value', () => {
        const f       = field({timeZone: 'Asia/Singapore', value: '2026-06-15T16:00:00+08:00'}),
              changes = [];

        f.on('userChange', e => changes.push(e));
        // the inputs as they were rendered
        f.onInputChange({target: {cls: ['go-field-input', 'go-datetime-time']}, value: f.timeText});

        assert.equal(f.value, '2026-06-15T16:00:00+08:00');
        assert.equal(changes.length, 0);
    });

    it('edits the wall time of its zone', () => {
        const f       = field({timeZone: 'Asia/Singapore', value: '2026-06-15T16:00:00+08:00'}),
              changes = [];

        f.on('userChange', e => changes.push(e));
        f.onInputChange({target: {cls: ['go-field-input', 'go-datetime-time']}, value: '09:15'});

        assert.equal(f.value, '2026-06-15T09:15:00+08:00');
        assert.equal(changes.length, 1);
    });

    it('keeps the instant when the zone changes', () => {
        const f = field({timeZone: 'Asia/Singapore', value: '2026-06-15T16:00:00+08:00'});

        f.timeZone = 'America/New_York';
        assert.equal(f.value, '2026-06-15T04:00:00-04:00');
        assert.equal(f.timeText, '04:00');

        f.timeZone = null;
        assert.equal(f.value, '2026-06-15T10:00:00+02:00');
    });

    it('null zone: the user\'s, as before', () => {
        assert.equal(field({value: '2026-06-15T08:00:00Z'}).value, '2026-06-15T10:00:00+02:00');
        assert.equal(field({value: '2026-06-15T10:00:00'}).value, '2026-06-15T10:00:00+02:00');
    });

    it('an unknown zone falls back to the user\'s with a warning', () => {
        const f = field({timeZone: 'Mars/Olympus', value: '2026-06-15T08:00:00Z'});

        assert.equal(f.timeZone, null);
        assert.equal(f.value, '2026-06-15T10:00:00+02:00');
        assert.ok(warned.some(msg => msg.includes('Mars/Olympus')));
    });

    it('formats an instant in a given zone', () => {
        const {dateFormat, timeFormat} = userFormat;

        userFormat.dateFormat = 'd-m-Y';
        userFormat.timeFormat = 'H:i';

        try {
            assert.equal(formatUserDateTime('2026-06-15T08:00:00Z', 'Asia/Singapore'), '15-06-2026 16:00');
            assert.equal(formatUserDateTime('2026-06-15T08:00:00Z'), '15-06-2026 10:00');
            // one part of the same wall time: the date of a late instant is the zone's day
            assert.equal(formatUserDateTime('2026-06-15T20:00:00Z', 'Asia/Singapore', 'date'), '16-06-2026');
            assert.equal(formatUserDateTime('2026-06-15T20:00:00Z', 'Asia/Singapore', 'time'), '04:00');
            assert.equal(formatUserDateTime(null, null, 'date'), '');
        } finally {
            Object.assign(userFormat, {dateFormat, timeFormat})
        }
    });

    it('Scheduler: events and bands are instants, the axis calendar is in the given zone', () => {
        const [event] = Scheduler.normalizeEvents([{id: 1, resourceId: 'v', startDate: '2026-06-15T08:00:00Z', endDate: '2026-06-15T09:00:00Z'}]),
              [band]  = Scheduler.mapBackgrounds([{resourceId: 'v', startDate: '2026-06-15T08:00:00Z', endDate: '2026-06-15T09:00:00Z'}], [{id: 'v'}]).get('v'),
              s       = scheduler({timeZone: 'Asia/Singapore', timeAxis: {start: new Date(2026, 5, 15), end: new Date(2026, 5, 16)}});

        try {
            assert.equal(+event.startDate, Date.parse('2026-06-15T08:00:00Z'));
            assert.equal(+band.endDate, Date.parse('2026-06-15T09:00:00Z'));
            // the range is a wall time in Singapore
            assert.equal(s.timeAxis.timeZone, 'Asia/Singapore');
            assert.equal(+s.timeAxis.start, Date.parse('2026-06-14T16:00:00Z'));
            assert.deepEqual(hi(toUserTime('2026-06-15T08:00:00Z')), [10, 0]);
        } finally {
            s.release()
        }
    });
});

// the browser itself in Amsterdam, the field in UTC: 02:00-03:00 on 2026-03-29 does not exist as a local Date,
// 02:00-03:00 on 2026-10-25 twice
describe('a wall time in the browser\'s own DST gap or fold', () => {
    const tz = process.env.TZ;

    before(function() {
        // Node applies a TZ set at runtime to Date
        process.env.TZ = 'Europe/Amsterdam';
        new Date(2026, 2, 29, 2, 30).getHours() !== 2 || this.skip();
        setUserTimeZone(null)
    });

    after(() => {
        tz === undefined ? delete process.env.TZ : process.env.TZ = tz;
        setUserTimeZone(null)
    });

    it('shows and keeps 02:30 UTC on the spring-forward night', () => {
        const f = field({timeZone: 'UTC', value: '2026-03-29T02:30:00Z'}),
              changes = [];

        assert.equal(f.value, '2026-03-29T02:30:00+00:00');
        assert.equal(f.timeText, '02:30');

        // touching the date input recomposes the value from the inputs
        f.on('userChange', e => changes.push(e));
        f.onInputChange({target: {cls: ['go-field-input', 'go-datetime-date']}, value: '2026-03-29'});
        assert.equal(f.value, '2026-03-29T02:30:00+00:00');
        assert.equal(changes.length, 0);

        f.onInputChange({target: {cls: ['go-field-input', 'go-datetime-time']}, value: '02:45'});
        assert.equal(f.value, '2026-03-29T02:45:00+00:00');
    });

    it('keeps the wall time of a value without an offset', () => {
        assert.equal(field({timeZone: 'UTC', value: '2026-03-29T02:30:00'}).value, '2026-03-29T02:30:00+00:00');
        assert.equal(field({timeZone: 'UTC', withTimeZone: false, value: '2026-03-29T02:30:00'}).value, '2026-03-29T02:30:00');
        assert.equal(field({timeZone: 'UTC', withTimeZone: false, value: '2026-03-29T02:30:00Z'}).value, '2026-03-29T02:30:00');
    });

    it('toIsoAt() and Format show the zone\'s wall time', () => {
        const {dateFormat, timeFormat} = userFormat;

        assert.equal(toIsoAt(Date.parse('2026-03-29T02:30:00Z'), 'UTC'), '2026-03-29T02:30:00+00:00');
        assert.equal(toIsoAt(Date.parse('2026-10-25T02:30:00Z'), 'UTC'), '2026-10-25T02:30:00+00:00');

        userFormat.dateFormat = 'd-m-Y';
        userFormat.timeFormat = 'H:i';

        try {
            assert.equal(formatUserDateTime('2026-03-29T02:30:00Z', 'UTC'), '29-03-2026 02:30');
            assert.equal(formatDateTime('2026-03-29T02:30:00Z', 'UTC'), new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'}).format(Date.UTC(2026, 2, 29, 2, 30)));
            assert.equal(formatUserDateTime('2026-03-29T02:30:00', 'UTC'), '29-03-2026 02:30');
            // list helpers read the wall time too: a user in UTC sees 02:30, not the browser's 03:30
            setUserTimeZone('UTC');
            assert.match(smartDateTime('2001-03-25T02:30:00Z'), /02:30$/);
            assert.equal(shortDate('2001-03-25T02:30:00Z'), '25-03-2001');
            setUserTimeZone(null);
        } finally {
            Object.assign(userFormat, {dateFormat, timeFormat})
        }
    });

    it('compares min and max on the instants and shows the limit in the zone', () => {
        const f = field({timeZone: 'UTC', value: '2026-03-29T02:30:00Z', maxValue: '2026-03-29T02:40:00Z'});

        assert.equal(f.getError(), null);
        f.value = '2026-03-29T02:50:00Z';

        const {timeFormat} = userFormat;
        userFormat.timeFormat = 'H:i';

        try {
            assert.match(f.getError(), /02:40/)
        } finally {
            userFormat.timeFormat = timeFormat
        }
    });

    it('keeps the second 02:30 of the repeated hour when the inputs did not change', () => {
        setUserTimeZone('Europe/Amsterdam');
        const f = field({value: '2026-10-25T01:30:00Z'});

        assert.equal(f.value, '2026-10-25T02:30:00+01:00');
        f.onInputChange({target: {cls: ['go-field-input', 'go-datetime-date']}, value: '2026-10-25'});
        assert.equal(f.value, '2026-10-25T02:30:00+01:00');
    });

    it('Scheduler: the hours of those nights are one hour wide on a UTC vessel\'s axis', () => {
        const s = scheduler({
            timeZone: 'UTC',
            events  : [
                {id: 1, resourceId: 'v', startDate: '2026-03-29T02:00:00Z', endDate: '2026-03-29T03:00:00Z'},
                {id: 2, resourceId: 'v', startDate: '2026-10-25T02:00:00Z', endDate: '2026-10-25T03:00:00Z'}
            ],
            // wall-time Dates, as callers pass them
            timeAxis: {start: new Date(2026, 2, 28), end: new Date(2026, 9, 27), pxPerMinute: 1, tickUnit: 'day'}
        });

        try {
            const axis  = s.timeAxis,
                  width = id => axis.dateToOffset(s.eventStore.get(id).endDate) - axis.dateToOffset(s.eventStore.get(id).startDate);

            assert.equal(+axis.start, Date.UTC(2026, 2, 28));
            assert.equal(width('1'), 60);
            assert.equal(width('2'), 60);

            // a slot click gives a wall-time Date of the zone (in the browser's fold: the first 02:30)
            const x    = axis.dateToX(new Date(Date.UTC(2026, 9, 25, 2, 30))),
                  slot = s.getSlotTarget({clientX: 100 + x, path: [{cls: ['neo-timeline-track'], rect: {left: 100}}, {cls: ['neo-grid-row'], id: 'r', data: {recordId: 'v'}}]});
            assert.deepEqual(hi(slot.date), [2, 30]);

            // a set now is a wall time of the zone
            axis.now = new Date(2026, 5, 1, 12);
            assert.equal(axis.getNowOffset(), (Date.UTC(2026, 5, 1, 12) - Date.UTC(2026, 2, 28)) / 60000);

            // another zone keeps the wall time of the range and of now
            s.timeZone = 'Asia/Singapore';
            assert.equal(+axis.start, Date.parse('2026-03-27T16:00:00Z'));
            assert.equal(+axis.now, Date.parse('2026-06-01T04:00:00Z'));

            // also a wall time in the browser's lost hour
            s.timeZone = 'UTC';
            axis.setInstants({start: new Date(Date.UTC(2026, 2, 29, 2, 30))});
            s.timeZone = 'Asia/Singapore';
            assert.equal(+axis.start, Date.parse('2026-03-28T18:30:00Z'));

            // a day key is midnight in the axis zone, not the browser's
            axis.start = '2026-03-29';
            assert.equal(+axis.start, Date.parse('2026-03-28T16:00:00Z'));
        } finally {
            s.release()
        }
    });

    it('Scheduler: the zone\'s own repeated hour keeps both halves', () => {
        // 02:45 CEST - 02:15 CET: half an hour, though its wall times run backwards
        const s = scheduler({
            timeZone: 'Europe/Amsterdam',
            events  : [{id: 1, resourceId: 'v', startDate: '2026-10-25T00:45:00Z', endDate: '2026-10-25T01:15:00Z'}],
            timeAxis: {start: new Date(2026, 9, 25), end: new Date(2026, 9, 26), pxPerMinute: 1, tickUnit: 'hour'}
        });

        try {
            const event = s.eventStore.get('1');

            assert.equal(s.timeAxis.dateToOffset(event.endDate) - s.timeAxis.dateToOffset(event.startDate), 30);
            // the day has 25 hours
            assert.equal(s.timeAxis.totalSize, 25 * 60);
        } finally {
            s.release()
        }
    });

    it('takes defaultTime with seconds and rolls 24:00 over', () => {
        assert.equal(field({timeZone: 'UTC', defaultTime: '09:30:00', value: '2026-03-29'}).value, '2026-03-29T09:30:00+00:00');
        assert.equal(field({timeZone: 'UTC', withTimeZone: false, value: '2026-03-29T24:00:00'}).value, '2026-03-30T00:00:00');
    });
});
