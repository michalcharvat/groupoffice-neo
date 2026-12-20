// Run from www/views/neo: ../../node_modules/.bin/mocha tests/dateTimeFieldInputs.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {setUserTimeZone}          = await import('../src/DateUtil.mjs'),
      {userFormat}               = await import('../src/Format.mjs'),
      {default: DateTimeField}   = await import('../src/form/DateTimeField.mjs');

const field = config => Neo.create(DateTimeField, {appName: 'test', name: 'start', withTimeZone: false, ...config}),
      time  = value => ({target: {cls: ['go-datetime-time']}, value}),
      date  = value => ({target: {cls: ['go-datetime-date']}, value});

// GO.form.DateTimeField's two inputs (a DateField outline with a time input): the user's date and time formats, a
// time that is no time, the clear trigger and the picker
describe('DateTimeField inputs', () => {
    const format = {...userFormat};

    beforeEach(() => {
        setUserTimeZone('UTC');
        Object.assign(userFormat, {dateFormat: 'd-m-Y', timeFormat: 'g:i a'})
    });

    afterEach(() => {
        setUserTimeZone(null);
        Object.assign(userFormat, format)
    });

    it('shows the value in the user\'s formats and takes typed text in them', () => {
        const f = field({value: '2026-10-16T14:05:00'});

        assert.equal(f.inputValue, '16-10-2026');
        assert.equal(f.timeInput, '2:05 pm');

        f.onInputChange(time('9:30 am'));
        assert.equal(f.value, '2026-10-16T09:30:00');

        f.onInputChange(date('20-10-2026'));
        assert.equal(f.value, '2026-10-20T09:30:00');
        assert.equal(f.isValid(), true)
    });

    it('text that is no time keeps the value and makes the field invalid until it is a time', () => {
        const f       = field({value: '2026-10-16T14:05:00'}),
              changes = [];

        f.on('userChange', e => changes.push(e.value));
        f.onInputChange(time('25:99'));
        assert.equal(f.value, '2026-10-16T14:05:00');
        assert.equal(f.validate(), false);
        assert.equal(changes.length, 0);

        f.onInputChange(time('16:00'));
        assert.equal(f.validate(), true);
        assert.deepEqual(changes, ['2026-10-16T16:00:00'])
    });

    it('the clear trigger empties the date and the time', () => {
        const f = field({value: '2026-10-16T14:05:00'});

        f.clear();
        assert.equal(f.value, null);
        assert.equal(f.timeText, '');
        assert.equal(f.timeInput, '')
    });

    it('a day picked in the date picker keeps the time; the picker following the value is no pick', () => {
        const f       = field({value: '2026-10-16T14:05:00'}),
              changes = [];

        f.on('userChange', e => changes.push(e.value));
        f.onDatePickerChange({value: '2026-10-16'});
        f.onDatePickerChange({value: '2026-10-16T14:05:00'});
        assert.equal(changes.length, 0);

        f.onDatePickerChange({value: '2026-10-22'});
        assert.equal(f.value, '2026-10-22T14:05:00');
        assert.equal(f.dateSelector.value, '2026-10-22')
    });

    it('renderControl() shows an emptied timeText (amd diary and iot clear the time like this)', () => {
        const f = field({value: '2026-10-16T14:05:00'});

        f.value = null;
        assert.equal(f.timeInput, '2:05 pm');
        f.timeText = '';
        f.renderControl();
        assert.equal(f.timeInput, '')
    });

    it('review fixes: reset to the same value, an emptied time, withTime off, clear', () => {
        const f = field({value: '2026-10-16T14:05:00', defaultTime: '14:05'}),
              changes = [];

        // reset to the value it has keeps the time
        f.reset('2026-10-16T14:05:00');
        assert.equal(f.timeText, '14:05');
        assert.equal(f.timeInput, '2:05 pm');

        // an emptied time takes defaultTime, also when the value stays
        f.onInputChange(time(''));
        assert.equal(f.value, '2026-10-16T14:05:00');
        assert.equal(f.timeText, '14:05');

        // a time that is no time goes with the time input
        f.onInputChange(time('25:99'));
        f.withTime = false;
        assert.equal(f.value, '2026-10-16');
        assert.equal(f.validate(), true);

        // the × is a user change
        f.on('userChange', e => changes.push(e.value));
        f.clear();
        assert.deepEqual(changes, [null])
    });

    it('withTime false: the time input goes, the value is a date', () => {
        const f = field({value: '2026-10-16T14:05:00'});

        f.withTime = false;
        assert.equal(f.value, '2026-10-16');
        assert.equal(f.vdom.cn.flatMap(function nodes(n) {return [n, ...(n.cn || []).flatMap(nodes)]})
            .find(n => n.id === f.getTimeInputId()).removeDom, true)
    });
});
