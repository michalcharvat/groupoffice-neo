// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep GO.component.DatePicker
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: DatePicker} = await import('../src/component/DatePicker.mjs'),
      {userFormat}          = await import('../src/Format.mjs');

const day   = ymd => ({button: 0, path: [{data: {date: ymd}}]}),
      nav   = data => ({path: [{data}]}),
      cells = picker => picker.vdom.cn[1].cn.slice(1).flatMap(row => row.cn).filter(cell => cell['data-date']),
      list  = picker => picker.vdom.cn[1].cn,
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
        assert.equal(picker.vdom.cn[1].cn[0].cn.length, 8, 'the week number column and 7 days')
    });

    it('shows the ISO week numbers in front, also with Sunday first; showWeekNbs: false hides them', () => {
        const weekNbs = () => picker.vdom.cn[1].cn.slice(1).map(row => row.cn[0].text);

        assert.deepEqual(weekNbs(), ['49', '50', '51', '52', '53', '1'], 'Monday Nov 30 2026 is week 49; 2026 has 53');
        assert.ok(picker.cls.includes('go-datepicker-weeknbs'));

        userFormat.firstWeekday = 0;
        picker.render();
        assert.deepEqual(weekNbs(), ['49', '50', '51', '52', '53', '1'], 'a row from Sunday Nov 29 is week 49 (the Sunday alone is 48)');

        picker.showWeekNbs = false;
        picker.render();
        assert.equal(picker.vdom.cn[1].cn[0].cn.length, 7);
        assert.equal(picker.vdom.cn[1].cn[1].cn.length, 7);
        assert.ok(!picker.cls.includes('go-datepicker-weeknbs'))
    });

    it('the month name opens the 12 months, a month jumps to it in the shown year', () => {
        picker.onNavClick(nav({list: 'months'}));
        assert.equal(list(picker).length, 12);
        assert.deepEqual(list(picker).filter(li => li.cls.includes('selected')).map(li => li['data-month']), ['12']);

        picker.onListClick(nav({month: '3'}));
        assert.equal(picker.vdom.cn[1].tag, 'table', 'the list closes');
        assert.equal(cells(picker)[0]['data-date'], '2026-02-23', 'March 2026 from the Monday before');
        assert.deepEqual(dates(picker, 'selected'), [], 'the value stays December 16th');
        assert.deepEqual(fired, [], 'jumping picks no day')
    });

    it('the year opens -100..+50 years around this year, a year jumps to the shown month in it', () => {
        const now = new Date().getFullYear();

        picker.onNavClick(nav({list: 'years'}));
        assert.equal(list(picker).length, 150);
        assert.equal(list(picker)[0].text, String(now - 100));
        assert.equal(list(picker)[149].text, String(now + 49));
        assert.deepEqual(list(picker).filter(li => li.cls.includes('selected')).map(li => li.text), ['2026']);
        assert.equal(list(picker).find(li => li.cls.includes('selected')).id, `${picker.id}__year-2026`, 'the id it scrolls to');

        picker.onListClick(nav({year: '1990'}));
        assert.equal(cells(picker)[0]['data-date'], '1990-11-26', 'December 1990');
        assert.equal(picker.vdom.cn[0].cn[2].cn[0].text, '1990')
    });

    it('the open list\'s button, ‹ › and setValue close it', () => {
        picker.onNavClick(nav({list: 'years'}));
        picker.onNavClick(nav({list: 'months'}));
        assert.equal(list(picker).length, 12, 'the other button switches lists');
        picker.onNavClick(nav({list: 'months'}));
        assert.equal(picker.vdom.cn[1].tag, 'table');

        picker.onNavClick(nav({list: 'months'}));
        picker.onNavClick(nav({step: '1'}));
        assert.equal(cells(picker)[0]['data-date'], '2026-12-28', 'January 2027');

        picker.onNavClick(nav({list: 'years'}));
        picker.setValue(new Date(2026, 5, 1));
        assert.equal(picker.vdom.cn[1].tag, 'table')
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
