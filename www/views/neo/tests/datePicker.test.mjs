// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep GO.component.DatePicker
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: DatePicker} = await import('../src/component/DatePicker.mjs'),
      {userFormat}          = await import('../src/Format.mjs');

const day   = ymd => ({button: 0, path: [{data: {date: ymd}}]}),
      cells = picker => picker.vdom.cn[1].cn.slice(1).flatMap(row => row.cn),
      dates = (picker, cls) => cells(picker).filter(cell => cell.cls.includes(cls)).map(cell => cell['data-date']);

describe('GO.component.DatePicker', () => {
    let picker, fired, firstWeekday;

    beforeEach(() => {
        firstWeekday = userFormat.firstWeekday;
        userFormat.firstWeekday = 1;
        fired  = [];
        picker = Neo.create(DatePicker, {appName: 'test', enableRangeSelect: true});
        picker.update = () => {};
        picker.on('select', ({date}) => fired.push(['select', date.getDate()]));
        picker.on('selectRange', ({start, end}) => fired.push(['range', start.getDate(), end.getDate()]));
        picker.setValue(new Date(2026, 11, 16))
    });

    afterEach(() => {
        userFormat.firstWeekday = firstWeekday;
        picker.destroy()
    });

    it('shows six weeks from the user\'s first weekday, the value selected', () => {
        assert.equal(cells(picker).length, 42);
        assert.equal(cells(picker)[0]['data-date'], '2026-11-30', 'Monday before December 1st');
        assert.deepEqual(dates(picker, 'selected'), ['2026-12-16']);
        assert.equal(picker.vdom.cn[1].cn[0].cn.length, 7)
    });

    it('a drag over days picks a range, backwards too; a click one day', () => {
        picker.onDayDown(day('2026-12-10'));
        picker.onDayEnter(day('2026-12-08'));
        assert.deepEqual(dates(picker, 'selected'), ['2026-12-08', '2026-12-09', '2026-12-10'], 'the drag shows');
        picker.onDayUp(day('2026-12-08'));

        picker.onDayDown(day('2026-12-03'));
        picker.onDayUp(day('2026-12-03'));

        assert.deepEqual(fired, [['range', 8, 10], ['select', 3]])
    });

    it('without enableRangeSelect a drag picks the day it ends on', () => {
        picker.enableRangeSelect = false;
        picker.onDayDown(day('2026-12-10'));
        picker.onDayEnter(day('2026-12-12'));
        assert.deepEqual(dates(picker, 'selected'), ['2026-12-12']);
        picker.onDayUp(day('2026-12-12'));
        assert.deepEqual(fired, [['select', 12]])
    });

    it('setValue shows a range and pages to its month', () => {
        picker.setValue(new Date(2027, 0, 4), new Date(2027, 0, 8));
        assert.deepEqual(dates(picker, 'head'), ['2027-01-04']);
        assert.deepEqual(dates(picker, 'tail'), ['2027-01-08']);
        assert.equal(dates(picker, 'selected').length, 5)
    })
});
