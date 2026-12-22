// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "calendar split view"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const base = '../../../go/modules/community/calendar/views/neo/view/',
      {default: SplitView}        = await import(base + 'SplitView.mjs'),
      {default: CalendarIdsField} = await import(base + 'field/CalendarIdsField.mjs');

describe('calendar split view', () => {
    it('shows six lines of a day, with more events five and the number of the others', () => {
        const slots  = (...lines) => Object.fromEntries(lines.map(line => [line, true])),
              count  = n => slots(...Array(n).keys()),
              hidden = day => SplitView.prototype.hiddenLines.call({fit: 5}, day);

        assert.deepEqual([0, 5, 6, 7, 12].map(n => hidden(count(n))), [0, 0, 0, 2, 7]);
        // the second day of an event that is the seventh of its first day
        assert.equal(hidden(slots(6)), 1)
    });

    it('sorts its rows by name, all of the same height', () => {
        const me = Object.assign(Object.create(SplitView.prototype), {
            fit: 5, wdays: 5, day: new Date(2027, 1, 1), viewModel: [],
            calendars: {1: {id: '1', name: 'Zoo'}, 2: {id: '2', name: 'alpha'}, 3: {id: '3', name: 'Beta'}}
        });
        // instance members of the component that the class does not need here
        Object.defineProperties(me, {
            calendarIds: {value: ['1', '2', '3', '404']},
            id         : {value: 'split'},
            rowHeight  : {value: 2.6},
            renderWeek : {value: () => ({tag: 'ol'})},
            vdom       : {value: {}},
            update     : {value: () => {}}
        });
        me.render();

        const rows = me.vdom.cn.filter(n => n.tag === 'ol');

        assert.deepEqual(rows.map(r => r['data-calid']), ['2', '3', '1']);
        assert.deepEqual([...new Set(rows.map(r => r.style.height))], ['calc(16.0rem + 2px)'])
    })
});

describe('calendar split view: the calendars of a view (CalendarIdsField)', () => {
    const field = value => Object.defineProperties({calendars: [{id: 1, name: 'A'}, {id: 2, name: 'B'}], value}, {
              allChecked: Object.getOwnPropertyDescriptor(CalendarIdsField.prototype, 'allChecked'),
              userChange: {value(v) { this.value = v }}
          }),
          click = (me, node) => CalendarIdsField.prototype.onRowClick.call(me, {path: [{cls: []}, node]}),
          all   = {cls: ['go-cal-ids-row', 'go-cal-ids-all'], data: {}};

    it('"Select all" checks every calendar, then none', () => {
        const me = field(['2']);

        click(me, all);
        assert.deepEqual(me.value, ['1', '2']);
        click(me, all);
        assert.deepEqual(me.value, [])
    });

    it('"Select all" keeps the stored choice while the calendars are not loaded', () => {
        const me = field(['2']);

        me.calendars = [];
        click(me, all);
        assert.deepEqual(me.value, ['2'])
    });

    it('a row toggles its own calendar only', () => {
        const me = field(['2']);

        click(me, {cls: ['go-cal-ids-row'], data: {cid: '1'}});
        assert.deepEqual(me.value, ['2', '1']);
        click(me, {cls: ['go-cal-ids-row'], data: {cid: '2'}});
        assert.deepEqual(me.value, ['1'])
    })
});
