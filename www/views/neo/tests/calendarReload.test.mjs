// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep calendarReload
// A reload of one provider while goto() loads keeps goto()'s other providers; the selection survives a reload
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: CalendarAdapter} = await import('../../../go/modules/community/calendar/views/neo/CalendarAdapter.mjs');
const {default: CalendarView}    = await import('../../../go/modules/community/calendar/views/neo/view/CalendarView.mjs');
const {default: DayList}         = await import('../../../go/modules/community/calendar/views/neo/view/DayList.mjs');

const later = () => {let resolve, reject; const promise = new Promise((s, j) => {resolve = s; reject = j}); return {promise, resolve, reject}},
      from  = new Date(2026, 11, 7),
      until = new Date(2026, 11, 14);

/**
 * An adapter with two providers whose loads the test answers, in the order it likes
 */
function adapter() {
    const a = new CalendarAdapter(),
          provider = () => ({enabled: true, list: [], calls: [], load(start) {const l = later(); this.calls.push({start, ...l}); return l.promise}, *items() {}});

    a.providers  = {event: provider(), holiday: provider()};
    a.decorators = [];
    a.renders    = 0;
    a.errors     = 0;
    a.onLoad     = () => a.renders++;
    a.onError    = () => a.errors++;

    return a
}

describe('calendarReload: CalendarAdapter', () => {
    let a;

    afterEach(() => a?.destroy());

    it('a reload while goto() loads keeps the other providers of goto()', async () => {
        a = adapter();
        const {event, holiday} = a.providers,
              goto = a.goto(from, until),
              reload = a.reload(['event']);

        // goto() answers first, with the event list from before the change
        event.calls[0].resolve(['old']);
        holiday.calls[0].resolve(['holiday']);
        await goto;
        assert.deepEqual(holiday.list, ['holiday'], 'goto()\'s holidays taken');
        assert.deepEqual(event.list, [], 'goto()\'s event list is older than the reload: dropped');
        assert.equal(a.renders, 0, 'the events are not loaded yet: no draw');

        event.calls[1].resolve(['new']);
        await reload;
        assert.deepEqual(event.list, ['new']);
        assert.deepEqual(holiday.list, ['holiday'], 'still there after the reload');
        assert.equal(a.renders, 1)
    });

    it('a reload that answers before goto() draws once goto() answered too', async () => {
        a = adapter();
        const {event, holiday} = a.providers,
              goto = a.goto(from, until),
              reload = a.reload(['event']);

        event.calls[1].resolve(['new']);
        await reload;
        assert.equal(a.renders, 0, 'the holidays of the period are still loading');

        event.calls[0].resolve(['old']);
        holiday.calls[0].resolve(['holiday']);
        await goto;
        assert.deepEqual(event.list, ['new'], 'the older answer does not replace the reload');
        assert.deepEqual(holiday.list, ['holiday']);
        assert.equal(a.renders, 1)
    });

    it('a reload of the previous period is dropped after goto()', async () => {
        a = adapter();
        const {event, holiday} = a.providers;

        const first = a.goto(from, until);
        event.calls[0].resolve([]);
        holiday.calls[0].resolve([]);
        await first;

        const reload = a.reload(['event']),
              goto   = a.goto(new Date(2026, 11, 14), new Date(2026, 11, 21));

        event.calls[1].resolve(['previous week']);
        await reload;
        event.calls[2].resolve(['this week']);
        holiday.calls[1].resolve([]);
        await goto;
        assert.deepEqual(event.list, ['this week']);
        assert.equal(a.renders, 2)
    });

    it('a failed provider shows the error, the others still draw and a later reload draws again', async () => {
        a = adapter();
        const {event, holiday} = a.providers,
              goto = a.goto(from, until);

        event.calls[0].reject(new Error('down'));
        holiday.calls[0].resolve(['holiday']);
        await goto;
        assert.equal(a.errors, 1);
        assert.deepEqual(holiday.list, ['holiday'], 'the holidays are not lost with the failed events');
        assert.equal(a.renders, 1);

        const reload = a.reload(['event']);
        event.calls[1].resolve(['back']);
        await reload;
        assert.deepEqual(event.list, ['back']);
        assert.equal(a.renders, 2)
    });

    it('a provider failing last still draws the others, without its old list', async () => {
        a = adapter();
        const {event, holiday} = a.providers;

        holiday.list = ['of the previous period'];
        const goto = a.goto(from, until);

        event.calls[0].resolve(['event']);
        holiday.calls[0].reject(new Error('down'));
        await goto;
        assert.equal(a.errors, 1);
        assert.deepEqual(event.list, ['event']);
        assert.deepEqual(holiday.list, []);
        assert.equal(a.renders, 1)
    });

    it('an older load that never answers holds nothing up, one that fails later shows no error', async () => {
        a = adapter();
        const {event, holiday} = a.providers;

        a.goto(from, until);
        const reload = a.reload(['event']);

        holiday.calls[0].resolve(['holiday']);
        event.calls[1].resolve(['new']);
        await reload;
        await new Promise(r => setTimeout(r));
        assert.equal(a.renders, 1, 'drawn without goto()\'s event answer');
        assert.deepEqual(holiday.list, ['holiday']);

        event.calls[0].reject(new Error('late'));
        await new Promise(r => setTimeout(r));
        assert.equal(a.errors, 0);
        assert.equal(a.renders, 1)
    });

    it('an older reload answering after a newer one does not draw again', async () => {
        a = adapter();
        const {event, holiday} = a.providers,
              goto = a.goto(from, until);

        event.calls[0].resolve([]);
        holiday.calls[0].resolve([]);
        await goto;

        const older = a.reload(['event']),
              newer = a.reload(['event']);

        event.calls[2].resolve(['newer']);
        await newer;
        event.calls[1].resolve(['older']);
        await older;
        assert.deepEqual(event.list, ['newer']);
        assert.equal(a.renders, 2)
    });

    it('a decorator answer does not draw while a provider still reloads', async () => {
        a = adapter();
        const {event, holiday} = a.providers,
              deco = later();

        a.decorators = [{id: 'd', entities: [], module: {package: 'sf', name: 'x'}, load: () => deco.promise}];
        const goto = a.goto(from, until, {decorate: true});

        event.calls[0].resolve([]);
        holiday.calls[0].resolve([]);
        await goto;
        assert.equal(a.renders, 1);

        const reload = a.reload(['holiday']);
        deco.resolve({});
        await new Promise(r => setTimeout(r));
        assert.equal(a.renders, 1, 'the holidays are still loading');

        holiday.calls[1].resolve(['holiday']);
        await reload;
        assert.equal(a.renders, 2)
    });
});

describe('calendarReload: selection', () => {
    it('the calendar views keep the selected event after a reload: Delete finds its new item', () => {
        const view = {itemsByUid: new Map(), selectedUid: 'ci1', selectedKey: '5'},
              other = {uid: 'ci7', key: '6'},
              fresh = {uid: 'ci8', key: '5'};

        CalendarView.prototype.registerItem.call(view, other);
        CalendarView.prototype.registerItem.call(view, fresh);
        assert.equal(view.selectedUid, 'ci8');
        assert.equal(view.itemsByUid.get(view.selectedUid), fresh)
    });

    it('a new event (no key) is never taken for the selection', () => {
        const view = {itemsByUid: new Map(), selectedUid: null, selectedKey: null};

        CalendarView.prototype.registerItem.call(view, {uid: 'ci9', key: ''});
        assert.equal(view.selectedUid, null)
    });

    it('the list keeps the selected day of an event over several days', () => {
        const old   = {uid: 'ci1', key: '5'},
              fresh = {uid: 'ci2', key: '5'},
              day   = d => new Date(2026, 11, d),
              marks = ['li-b'],
              // the rows of an event over several days share its item; the second day is marked
              list  = {selectedItem: old, store: {}, refreshTiles() {}, getItemId: id => 'li-' + id, getItemRecordId: id => id.slice(3),
                  selectionModel: {items: marks, deselectAll: () => marks.length = 0, select: id => marks.push(id)},
                  rows: new Map([['a', {id: 'a', day: day(9), item: old}], ['b', {id: 'b', day: day(10), item: old}]])};

        DayList.prototype.setRows.call(list, [{id: 'a', day: day(9), item: fresh}, {id: 'b', day: day(10), item: fresh}]);
        assert.equal(list.selectedItem, fresh);
        assert.deepEqual(marks, ['li-b'], 'still the second day')
    });

    it('the list keeps the selected event after a reload, and drops one that is gone', () => {
        const marks = [],
              list = {selectedItem: {uid: 'ci1', key: '5/2026-12-09T10:00:00'}, rows: new Map(), store: {}, refreshTiles() {}, getItemId: id => 'li-' + id,
                  selectionModel: {deselectAll: () => marks.length = 0, select: id => marks.push(id)}},
              fresh = {uid: 'ci2', key: '5/2026-12-09T10:00:00'};

        // another event took the first row of the day: the highlight moves with the selected one
        DayList.prototype.setRows.call(list, [{id: 'd1', kind: 'day'}, {id: 'd1-0', kind: 'item', item: {uid: 'ci3', key: '9'}}, {id: 'd1-1', kind: 'item', item: fresh}]);
        assert.equal(list.selectedItem, fresh);
        assert.deepEqual(marks, ['li-d1-1']);

        DayList.prototype.setRows.call(list, [{id: 'd1', kind: 'day'}]);
        assert.equal(list.selectedItem, null);
        assert.deepEqual(marks, [], 'nothing highlighted')
    });
});
