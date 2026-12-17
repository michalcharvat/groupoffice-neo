// Run from www/views/neo: ../../node_modules/.bin/mocha tests/periodPicker.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: MonthPicker} = await import('../src/component/MonthPicker.mjs'),
      {default: WeekPicker}  = await import('../src/component/WeekPicker.mjs');

const head  = picker => picker.vdom.cn[0].cn,
      cells = picker => picker.vdom.cn[1].cn,
      click = node => ({path: [{cls: ['go-icon']}, node]}),
      ymd   = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

function create(cls, config) {
    const picker = Neo.create(cls, {appName: 'test', ...config});

    picker.update = () => {};
    return picker
}

describe('GO.component.MonthPicker', () => {
    it('shows the twelve months of the value\'s year, the value selected, a click picks the first day', () => {
        const picker = create(MonthPicker, {value: '2025-03-17'}),
              picked = [];

        try {
            picker.on('select', ({date}) => picked.push(ymd(date)));

            assert.equal(head(picker)[1].text, '2025');
            assert.equal(cells(picker).length, 12);
            assert.equal(cells(picker)[0].html, 'January');
            assert.deepEqual(cells(picker).filter(c => c.cls.includes('go-periodpicker-selected')).map(c => c.html), ['March'],
                'a "Y-m-d" value is a local day: March, the first of the month');

            picker.onPickerClick(click(cells(picker)[10]));
            assert.deepEqual(picked, ['2025-11-01']);
            assert.equal(ymd(picker.value), '2025-11-01');
            assert.deepEqual(cells(picker).filter(c => c.cls.includes('go-periodpicker-selected')).map(c => c.html), ['November'])
        } finally {
            picker.destroy()
        }
    });

    it('‹ and › show the previous and next year without picking; a new value shows its year', () => {
        const picker = create(MonthPicker, {value: new Date(2025, 5, 9)}),
              picked = [];

        try {
            picker.on('select', ({date}) => picked.push(date));

            picker.onPickerClick(click(head(picker)[2]));
            assert.equal(head(picker)[1].text, '2026');
            assert.equal(cells(picker).filter(c => c.cls.includes('go-periodpicker-selected')).length, 0, 'June 2025 is not in 2026');

            picker.onPickerClick(click(head(picker)[0]));
            picker.onPickerClick(click(head(picker)[0]));
            assert.equal(head(picker)[1].text, '2024');
            assert.deepEqual(picked, [], 'navigating picks nothing');

            picker.value = new Date(2030, 0, 31);
            assert.equal(head(picker)[1].text, '2030');
            assert.equal(ymd(picker.value), '2030-01-01');

            picker.value = 'not a date';
            assert.equal(picker.value, null, 'an invalid value clears the selection');
            assert.equal(cells(picker).filter(c => c.cls.includes('go-periodpicker-selected')).length, 0)
        } finally {
            picker.destroy()
        }
    });

    it('outlines the current month', () => {
        const picker = create(MonthPicker),
              now    = new Date();

        try {
            assert.equal(head(picker)[1].text, String(now.getFullYear()), 'no value: this year');
            assert.deepEqual(cells(picker).map((c, i) => c.cls.includes('go-periodpicker-current') ? i : -1).filter(i => i >= 0), [now.getMonth()])
        } finally {
            picker.destroy()
        }
    });
});

describe('GO.component.WeekPicker', () => {
    it('lists the ISO weeks of a year: 53 in 2026, 52 in 2025, each starting on Monday', () => {
        const picker = create(WeekPicker, {year: 2026});

        try {
            assert.equal(cells(picker).length, 53);
            assert.equal(cells(picker)[0].title, 'Week 1');
            assert.equal(ymd(new Date(Number(cells(picker)[0].data.date))), '2025-12-29', 'week 1 of 2026 starts in 2025');
            assert.match(cells(picker)[52].html, /^53 <small>/);

            picker.year = 2025;
            assert.equal(cells(picker).length, 52);
            assert.equal(ymd(new Date(Number(cells(picker)[0].data.date))), '2024-12-30')
        } finally {
            picker.destroy()
        }
    });

    it('a day picks its Monday; a day in week 1 of the next year shows that year', () => {
        const picker = create(WeekPicker, {value: '2026-12-31'}),
              picked = [];

        try {
            picker.on('select', ({date}) => picked.push(ymd(date)));

            assert.equal(ymd(picker.value), '2026-12-28', 'Thursday Dec 31 2026 is in week 53, from Monday Dec 28');
            assert.equal(head(picker)[1].text, '2026');

            picker.value = '2027-01-01';
            assert.equal(ymd(picker.value), '2026-12-28', 'Friday Jan 1 2027 is still week 53 of 2026');
            assert.equal(head(picker)[1].text, '2026');

            picker.value = '2024-12-31';
            assert.equal(ymd(picker.value), '2024-12-30');
            assert.equal(head(picker)[1].text, '2025', 'Tuesday Dec 31 2024 is week 1 of 2025');
            assert.ok(cells(picker)[0].cls.includes('go-periodpicker-selected'));

            picker.onPickerClick(click(cells(picker)[9]));
            assert.deepEqual(picked, ['2025-03-03'], 'week 10 of 2025 from Monday March 3rd')
        } finally {
            picker.destroy()
        }
    });
});
