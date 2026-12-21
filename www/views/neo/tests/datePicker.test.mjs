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
      key   = (k, ymd, more = {}) => ({key: k, path: [{data: {date: ymd}}], ...more}),
      cellId = (picker, ymd) => cells(picker).find(cell => cell['data-date'] === ymd).id,
      // the browser focus is on that day (Tab, a click)
      focusCell = (picker, ymd) => picker.onDayFocus({target: {id: cellId(picker, ymd), data: {date: ymd}}}),
      dates = (picker, cls) => cells(picker).filter(cell => cell.cls.includes(cls)).map(cell => cell['data-date']);

describe('GO.component.DatePicker', () => {
    let picker, fired, firstWeekday, focusedIds, domFocus;

    before(() => {
        Neo.main.DomAccess ??= {};
        domFocus = Neo.main.DomAccess.focus;
        // the browser's focusin follows
        Neo.main.DomAccess.focus = async ({id}) => {focusedIds.push(id); picker.onDayFocus({target: {id}})}
    });

    after(() => {
        Neo.main.DomAccess.focus = domFocus
    });

    beforeEach(() => {
        firstWeekday = userFormat.firstWeekday;
        userFormat.firstWeekday = 1;
        fired      = [];
        focusedIds = [];
        picker = Neo.create(DatePicker, {appName: 'test', enableRangeSelect: true});
        picker.update = () => {};
        picker.promiseUpdate = async () => {};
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

    it('Tab reaches one day: the value, else today, else the 1st; the arrows move it and page the month', async () => {
        const focusable = () => cells(picker).filter(cell => cell.tabIndex === 0).map(cell => cell['data-date']);

        assert.deepEqual(focusable(), ['2026-12-16']);
        assert.equal(cells(picker).filter(cell => cell.tabIndex === -1).length, 41);

        focusCell(picker, '2026-12-16');
        await picker.onDayKey(key('ArrowDown', '2026-12-16'));
        assert.deepEqual(focusable(), ['2026-12-23']);
        assert.equal(focusedIds.pop(), cells(picker).find(cell => cell['data-date'] === '2026-12-23').id);

        await picker.onDayKey(key('ArrowRight', '2026-12-31'));
        assert.equal(cells(picker)[0]['data-date'], '2026-12-28', 'January 2027 shows');
        assert.deepEqual(focusable(), ['2027-01-01']);
        assert.equal(focusedIds.pop(), `${picker.id}__day-4`, 'Friday of the first week');

        picker.onNavClick(nav({list: 'years'}));
        picker.onListClick(nav({year: '1990'}));
        assert.deepEqual(focusable(), ['1990-01-01'], 'a month without the value or today: the 1st');
        assert.deepEqual(fired, [], 'moving picks nothing')
    });

    it('a key before the previous focus arrived steps on from there; a later move wins the focus', async () => {
        let release;

        picker.promiseUpdate = () => new Promise(resolve => release = resolve);
        focusCell(picker, '2026-12-16');

        const first = picker.onDayKey(key('ArrowRight', '2026-12-16')),
              hold  = release;

        picker.promiseUpdate = async () => {};
        // the browser focus is still on the 16th
        await picker.onDayKey(key('ArrowRight', '2026-12-16'));
        hold();
        await first;

        assert.equal(cells(picker).find(cell => cell.tabIndex === 0)['data-date'], '2026-12-18');
        assert.deepEqual(focusedIds, [cells(picker).find(cell => cell['data-date'] === '2026-12-18').id], 'the first move\'s focus is dropped')
    });

    it('a value set while the keyboard focus is on its way (an arrow, then Space at once) keeps that focus', async () => {
        const releases = [];

        picker.promiseUpdate = () => new Promise(resolve => releases.push(resolve));
        // the calendar sets the value later, after its route changed
        picker.on('select', ({date}) => setTimeout(() => picker.setValue(date)));
        focusCell(picker, '2026-12-16');

        const move = picker.onDayKey(key('ArrowLeft', '2026-12-16')),
              pick = picker.onDayKey(key(' ', '2026-12-16'));

        await new Promise(resolve => setTimeout(resolve, 5));
        releases.forEach(release => release());
        await Promise.all([move, pick]);

        assert.deepEqual(fired, [['select', 15]], 'Space picks where the arrow went');
        assert.deepEqual(dates(picker, 'selected'), ['2026-12-15']);
        assert.equal(cells(picker).find(cell => cell.tabIndex === 0)['data-date'], '2026-12-15');
        assert.deepEqual(focusedIds, [cells(picker).find(cell => cell['data-date'] === '2026-12-15').id])
    });

    it('Enter and Space pick the focused day and keep the focus; modified keys, other keys and a drag do nothing', async () => {
        focusCell(picker, '2026-12-03');
        await picker.onDayKey(key('Enter', '2026-12-03'));
        await picker.onDayKey(key(' ', '2026-12-04'));
        await picker.onDayKey(key('Enter', '2026-12-05', {ctrlKey: true}));
        await picker.onDayKey(key('a', '2026-12-06'));
        picker.onDayDown(day('2026-12-07'));
        await picker.onDayKey(key(' ', '2026-12-07'));
        picker.onDayUp(day('2026-12-07'));
        assert.deepEqual(fired, [['select', 3], ['select', 4], ['select', 7]], 'the drag picks once, by the mouse');
        await picker.onDayKey(key(' ', '2026-12-04'));
        assert.equal(cells(picker).find(cell => cell.tabIndex === 0)['data-date'], '2026-12-04');
        assert.equal(focusedIds.pop(), cells(picker).find(cell => cell['data-date'] === '2026-12-04').id)
    });

    it('a pick whose listener shows another month (a week view) keeps the focus on the picked date', async () => {
        picker.on('select', ({date}) => picker.setValue(new Date(2027, 2, 29), new Date(2027, 3, 4)));
        picker.setValue(new Date(2027, 3, 1));
        focusCell(picker, '2027-04-01');

        await picker.onDayKey(key('Enter', '2027-04-01'));
        assert.equal(cells(picker)[0]['data-date'], '2027-03-01', 'March 2027 shows, as the listener set');
        assert.equal(cells(picker).find(cell => cell.tabIndex === 0)['data-date'], '2027-04-01');
        assert.equal(focusedIds.pop(), cells(picker).find(cell => cell['data-date'] === '2027-04-01').id)
    });

    it('a value set later (after the route changed) to another month moves the focus to the picked date', async () => {
        picker.setValue(new Date(2027, 3, 1));
        focusCell(picker, '2027-04-01');
        await picker.onDayKey(key('Enter', '2027-04-01'));
        focusedIds.length = 0;

        picker.setValue(new Date(2027, 2, 29), new Date(2027, 3, 4));
        await new Promise(resolve => setTimeout(resolve));
        assert.equal(cells(picker)[0]['data-date'], '2027-03-01');
        assert.deepEqual(focusedIds, [cellId(picker, '2027-04-01')], 'the cell of the 1st of April, not the one it had');

        picker.setValue(new Date(2027, 6, 1));
        assert.equal(cells(picker).find(cell => cell.tabIndex === 0)['data-date'], '2027-07-01', 'a date off the grid: the value is the tab stop')
    });

    it('a pending arrow does not take the focus back after Tab left the days; a click moves the tab stop', async () => {
        let release;

        picker.promiseUpdate = () => new Promise(resolve => release = resolve);
        focusCell(picker, '2026-12-16');

        const move = picker.onDayKey(key('ArrowRight', '2026-12-16'));

        picker.onDayBlur({target: {id: cellId(picker, '2026-12-16')}});
        release();
        await move;
        assert.deepEqual(focusedIds, []);

        picker.onDayDown(day('2026-12-20'));
        picker.onDayUp(day('2026-12-20'));
        assert.equal(cells(picker).find(cell => cell.tabIndex === 0)['data-date'], '2026-12-20');

        // an arrow still on its way when a click lands elsewhere: the click keeps the focus
        picker.promiseUpdate = () => new Promise(resolve => release = resolve);
        focusCell(picker, '2026-12-20');
        const late = picker.onDayKey(key('ArrowRight', '2026-12-20'));
        focusCell(picker, '2026-12-08');
        picker.onDayDown(day('2026-12-08'));
        picker.onDayUp(day('2026-12-08'));
        release();
        await late;
        assert.deepEqual(focusedIds, []);
        assert.equal(cells(picker).find(cell => cell.tabIndex === 0)['data-date'], '2026-12-08')
    });

    it('a day reached by Tab follows its date when a value set later shows another month', async () => {
        picker.setValue(new Date(2027, 3, 1));
        focusCell(picker, '2027-04-01');
        picker.setValue(new Date(2027, 2, 29), new Date(2027, 3, 4));
        await new Promise(resolve => setTimeout(resolve));
        assert.deepEqual(focusedIds, [cellId(picker, '2027-04-01')])
    });

    it('a marked day\'s label, or dayLabel(), is its title and aria-label; others say their date', () => {
        userFormat.dateFormat = 'd-m-Y';
        picker.dayLabel = date => date.getDate() === 1 ? 'first' : null;
        picker.markedDays = ['2026-12-10', {date: '2026-12-24', label: '24-12-2026: 2 appointments'}];

        const cell = ymd => cells(picker).find(c => c['data-date'] === ymd);

        assert.deepEqual(dates(picker, 'marked'), ['2026-12-10', '2026-12-24']);
        assert.equal(cell('2026-12-24').title, '24-12-2026: 2 appointments');
        assert.equal(cell('2026-12-24')['aria-label'], '24-12-2026: 2 appointments');
        assert.equal(cell('2026-12-01').title, 'first');
        assert.equal(cell('2026-12-10').title, null);
        assert.equal(cell('2026-12-10')['aria-label'], '10-12-2026')
    });

    it('setValue shows a range and pages to its month', () => {
        picker.setValue(new Date(2027, 0, 4), new Date(2027, 0, 8));
        assert.deepEqual(dates(picker, 'head'), ['2027-01-04']);
        assert.deepEqual(dates(picker, 'tail'), ['2027-01-08']);
        assert.equal(dates(picker, 'selected').length, 5)
    })
});
