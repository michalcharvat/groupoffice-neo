// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {formatNumber, parseNumber, userFormat} = await import('../src/Format.mjs'),
      {default: NumberField}                  = await import('../src/form/NumberField.mjs'),
      {default: DateField}                    = await import('../src/form/DateField.mjs'),
      {default: TimeField}                    = await import('../src/form/TimeField.mjs'),
      {default: RadioGroup}                   = await import('../src/form/RadioGroup.mjs'),
      {default: CheckboxGroup}                = await import('../src/form/CheckboxGroup.mjs'),
      {default: FormContainer}                = await import('../node_modules/neo.mjs/src/form/Container.mjs'),
      {ValueField: MultiselectValue}          = await import('../src/form/multiselect/Field.mjs'),
      {SyncBooksValueField}                   = await import('../../../modules/sync/views/neo/view/SyncBooksField.mjs'),
      {default: Switch}                       = await import('../src/form/Switch.mjs');
await import('../src/form/nestedFields.mjs');

const withSeparators = (decimalSeparator, thousandsSeparator, fn) => {
    const saved = {...userFormat};
    Object.assign(userFormat, {decimalSeparator, thousandsSeparator});
    try { return fn() } finally { Object.assign(userFormat, saved) }
};

describe('formatNumber() / parseNumber()', () => {
    it('refuses a malformed thousands group', () => {
        const saved = {...userFormat};
        Object.assign(userFormat, {decimalSeparator: '.', thousandsSeparator: ','});
        try {
            assert.equal(parseNumber('12,34'), null);
            assert.equal(parseNumber('1,234,567.5'), 1234567.5);
            assert.equal(parseNumber('1234.5'), 1234.5)
        } finally { Object.assign(userFormat, saved) }
    });

    it('formats in the user separators with fixed decimals', () => {
        withSeparators(',', '.', () => {
            assert.equal(formatNumber(1234567.891), '1.234.567,89');
            assert.equal(formatNumber(-0.001), '0,00');
            assert.equal(formatNumber(-12.5, 0), '-13');
            assert.equal(formatNumber(null), '');
            assert.equal(formatNumber('x'), '')
        })
    });

    it('parses the user separators, and a dot as decimal point when it cannot be a thousand separator', () => {
        withSeparators(',', '.', () => {
            assert.equal(parseNumber('1.234,5'), 1234.5);
            assert.equal(parseNumber('1,5'), 1.5);
            assert.equal(parseNumber('1.5'), 1.5);
            assert.equal(parseNumber('1.500'), 1500);
            assert.equal(parseNumber(''), null);
            assert.equal(parseNumber('abc'), null)
        });
        withSeparators('.', ',', () => {
            assert.equal(parseNumber('1,234.5'), 1234.5);
            assert.equal(parseNumber('-3'), -3)
        });
        withSeparators('.', '', () => assert.equal(parseNumber('1 234.5'), 1234.5))
    });
});

describe('GO.form.NumberField', () => {
    it('a reset with a numeric string is not dirty', () => {
        const field = Neo.create(NumberField, {name: 'n'});
        field.reset('12.5');
        assert.equal(field.value, 12.5);
        assert.equal(field.isDirty, false);
        field.destroy()
    });

    it('shows the value in the user format, submits the number', () => {
        withSeparators(',', '.', () => {
            const field = Neo.create(NumberField, {name: 'price', multiplier: 100, decimals: 1, value: 0.125});

            assert.equal(field.inputValue, '12,5');
            assert.equal(field.getSubmitValue(), 0.125);

            field.inputValue = '1.250,04';
            assert.equal(field.value, 12.5);
            assert.equal(field.getSubmitValue(), 12.5);

            field.inputValue = '';
            assert.equal(field.value, null);
            field.destroy()
        })
    });

    it('thousandsSeparator: false shows a year without separators and reads it back', () => {
        withSeparators(',', '.', () => {
            const year  = Neo.create(NumberField, {name: 'year', decimals: 0, thousandsSeparator: false, value: 2026}),
                  price = Neo.create(NumberField, {name: 'price', decimals: 0, value: 2026});

            assert.equal(year.inputValue, '2026');
            assert.equal(price.inputValue, '2.026');
            year.inputValue = '2027';
            assert.equal(year.value, 2027);
            year.destroy();
            price.destroy()
        })
    });

    it('keeps a loaded value with more decimals, takes a server string', () => {
        const field = Neo.create(NumberField, {name: 'n', value: '1.2345'});

        assert.equal(field.value, 1.2345);
        assert.equal(field.inputValue, '1.23');
        field.destroy()
    });

    it('validates min, max and text that is not a number', () => {
        const field = Neo.create(NumberField, {name: 'n', minValue: 1, maxValue: 10});

        field.value = 0;
        assert.equal(field.validate(), false);
        field.value = 11;
        assert.equal(field.validate(), false);
        field.value = 5;
        assert.equal(field.validate(), true);
        field.containsFocus = true; // typing
        field.inputValue = 'abc';
        assert.equal(field.value, null);
        assert.equal(field.inputValue, 'abc');
        assert.equal(field.validate(), false);
        field.containsFocus = false;
        field.reset(null);
        assert.equal(field.inputValue, null);
        field.destroy()
    });
});

describe('GO.form.DateField', () => {
    // no keyboard navigation in node: the picker's selection model needs a mounted view
    const model = Neo.selection.DateSelectorModel.prototype, register = model.register;

    before(() => { model.register = function() {} });
    after(() => { model.register = register });

    const withFormat = (dateFormat, firstWeekday, fn) => {
        const saved = {...userFormat};
        Object.assign(userFormat, {dateFormat, firstWeekday});
        try { return fn() } finally { Object.assign(userFormat, saved) }
    };

    it('parses the user format, Y-m-d and a two digit year', () => {
        withFormat('d-m-Y', 1, () => {
            assert.equal(DateField.parse('3-2-2026'), '2026-02-03');
            assert.equal(DateField.parse('3-2-26'), '2026-02-03');
            assert.equal(DateField.parse('2026-02-03'), '2026-02-03');
            assert.equal(DateField.parse('31-2-2026'), null);
            assert.equal(DateField.parse('3-2'), null)
        });
        withFormat('m/d/Y', 0, () => assert.equal(DateField.parse('2/3/2026'), '2026-02-03'))
    });

    it('takes no partial year while typing and no trailing text', () => {
        withFormat('d-m-Y', 1, () => {
            assert.equal(DateField.parse('01-02-19', false), null);
            assert.equal(DateField.parse('01-02-199', false), null);
            assert.equal(DateField.parse('01-02-1990', false), '1990-02-01');
            assert.equal(DateField.parse('1x2x2026 or 2027'), null)
        })
    });

    it('shows the value in the user format, the picker starts on the first weekday', () => {
        withFormat('d.m.Y', 1, () => {
            const field = Neo.create(DateField, {name: 'due', value: '2026-02-03T10:00:00Z'});

            assert.equal(field.value, '2026-02-03');
            assert.equal(field.inputValue, '03.02.2026');
            assert.equal(field.dateSelector.weekStartDay, 1);
            assert.equal(Neo.create(DateField, {dateSelectorConfig: {weekStartDay: 3}}).dateSelector.weekStartDay, 3);

            field.inputValue = '4.2.2026';
            assert.equal(field.getSubmitValue(), '2026-02-04');
            field.destroy()
        })
    });

    it('marks text that is no date and a value out of range', () => {
        const field = Neo.create(DateField, {name: 'due', minValue: '2026-01-01'});

        field.containsFocus = true;
        field.inputValue = '99-99-9999';
        assert.equal(field.value, null);
        assert.equal(field.validate(), false);
        field.containsFocus = false;
        field.reset('2025-12-31');
        assert.equal(field.validate(), false);
        field.reset(null);
        assert.equal(field.inputValue, null);
        assert.equal(field.validate(), true);
        field.destroy()
    });
});

describe('GO.form.TimeField', () => {
    it('takes numeric strings in the field unit', () => {
        const seconds = Neo.create(TimeField, {name: 't', value: '3600'}),
              short   = Neo.create(TimeField, {name: 't', value: '900'});
        assert.equal(seconds.value, 3600);
        assert.equal(short.getMinutes(), 15);
        seconds.destroy(); short.destroy()
    });

    it('parses 24 hour and am/pm spellings', () => {
        const p = TimeField.parse;

        assert.deepEqual(['13:05', '1305', '905', '9', '1:05 pm', '12am', '12:30 PM', '24:00', '13pm', 'x'].map(p),
            [785, 785, 545, 540, 785, 0, 750, null, null, null])
    });

    it('takes and gives seconds, minutes or H:i:s, shown in the user format', () => {
        const saved = userFormat.timeFormat;
        userFormat.timeFormat = 'g:i a';

        try {
            const seconds = Neo.create(TimeField, {name: 't', value: 3900}),
                  minutes = Neo.create(TimeField, {name: 't', inMinutes: true, value: 65}),
                  string  = Neo.create(TimeField, {name: 't', asInteger: false, value: '13:05:00'});

            assert.equal(seconds.inputValue, '1:05 am');
            assert.equal(minutes.getSubmitValue(), 65);
            assert.equal(string.inputValue, '1:05 pm');

            string.inputValue = '14:30';
            assert.equal(string.getSubmitValue(), '14:30:00');
            seconds.inputValue = '';
            assert.equal(seconds.getSubmitValue(), null);

            // "H:i" (withSeconds false) takes "H:i" and "H:i:s" from the server
            const short = Neo.create(TimeField, {name: 't', asInteger: false, withSeconds: false, value: '07:30'});
            assert.equal(short.inputValue, '7:30 am');
            assert.equal(short.getSubmitValue(), '07:30');
            short.value = '13:05:00';
            assert.equal(short.getSubmitValue(), '13:05');
            short.inputValue = '9p';
            assert.equal(short.getSubmitValue(), '21:00');

            [seconds, minutes, string, short].forEach(f => f.destroy())
        } finally {
            userFormat.timeFormat = saved
        }
    });
});

describe('GO.form.RadioGroup', () => {
    const options = [{label: 'Unknown', value: null}, {label: 'One', value: 1}, {label: 'Two', value: 2}];

    it('checks the option of a loaded value, keeps the option type, tracks dirty', () => {
        const group = Neo.create(RadioGroup, {name: 'n', options, value: '2'});

        assert.equal(group.getSubmitValue(), 2);
        group.reset(1);
        assert.equal(group.getSubmitValue(), 1);
        assert.equal(group.isDirty, false);
        group.value = null;
        assert.equal(group.getSubmitValue(), null);
        assert.equal(group.getRadios()[0].checked, true);
        assert.equal(group.isDirty, true);
        group.destroy()
    });

    it('a required group without a checked option is invalid', () => {
        const group = Neo.create(RadioGroup, {name: 'n', required: true, options: options.slice(1)});

        assert.equal(group.validate(false), false);
        assert.equal(group.getReference('radioError').text, 'Required field');
        group.value = 1;
        assert.equal(group.validate(), true);
        assert.equal(group.getReference('radioError').text, '');
        group.destroy()
    });

    it('is one field of the form', async () => {
        const form = Neo.create(FormContainer, {items: [{module: RadioGroup, name: 'n', options}]}),
              [field] = await form.getFields();

        assert.equal(field.name, 'n');
        assert.equal((await form.getFields()).length, 1);
        form.destroy()
    });

    it('a change event carries the newly checked option', () => {
        const group = Neo.create(RadioGroup, {name: 'n', options, value: 1}),
              seen  = [];

        group.on('change', ({value}) => seen.push(value));
        group.getRadios()[2].checked = true;
        assert.deepEqual(seen, [2]);
        group.destroy()
    });
});

describe('GO.form.CheckboxGroup', () => {
    it('with a name: one field with the array of checked values', async () => {
        const form  = Neo.create(FormContainer, {items: [{module: CheckboxGroup, label: 'Groups', name: 'groups', value: ['2'], options: [
                  {value: 1, label: 'Admins'}, {value: 2, label: 'Everyone'}, {value: 3, label: 'Internal'}
              ]}]}),
              [group] = await form.getFields();

        assert.equal((await form.getFields()).length, 1);
        assert.deepEqual(group.getSubmitValue(), [2]);
        group.reset([3, 1]);
        assert.deepEqual(group.getSubmitValue(), [1, 3]);
        assert.equal(group.isDirty, false);
        group.getCheckBoxes()[1].checked = true;
        assert.deepEqual(group.getSubmitValue(), [1, 2, 3]);
        assert.equal(group.isDirty, true);
        form.destroy()
    });

    it('a required group with nothing checked fails validate()', async () => {
        const form = Neo.create(FormContainer, {items: [{module: CheckboxGroup, label: 'Groups', name: 'groups', required: true, options: [
                  {value: 1, label: 'Admins'}, {value: 2, label: 'Everyone'}
              ]}]}),
              [group] = await form.getFields();

        assert.equal(await form.validate(), false);
        group.reset([2]);
        assert.equal(await form.validate(), true);
        form.destroy()
    });

    it('without a name: every option is a field', async () => {
        const form = Neo.create(FormContainer, {items: [{module: CheckboxGroup, label: 'Days', options: [{name: 'mo', label: 'Mon'}, {name: 'tu', label: 'Tue'}]}]});

        assert.deepEqual((await form.getFields()).map(f => f.name), ['mo', 'tu']);
        form.destroy()
    });
});

describe('GO.form.multiselect.Field values', () => {
    // the value field of the list; `rows` stand in for the grid's loaded records
    const create = (config, rows = []) => {
        const field = Neo.create(MultiselectValue, {name: 'groups', ...config});

        field.owner = {grid: {store: {items: rows}}, syncRows() {}};
        return field
    };

    it('keeps the id type; a checked row gives the record id', () => {
        const field = create({value: [2, '5']}, [{id: 7, name: 'Seven'}]);

        field.value = [...field.value, '7'];
        assert.deepEqual(field.getSubmitValue(), [2, '5', 7]);
        field.reset([2]);
        assert.equal(field.isDirty, false);
        field.destroy()
    });

    it('keeps the type when the rows change and drops it on reset', () => {
        const field = create({value: ['2']}, [{id: 2, name: 'Two'}]);

        field.value = ['2', '3'];
        field.owner.grid.store.items = [];
        assert.deepEqual(field.getSubmitValue(), ['2', '3']);
        field.reset([2]);
        field.reset(['2']);
        assert.deepEqual(field.getSubmitValue(), ['2']);
        field.destroy()
    });

    it('with idField: record-shaped values that keep their other properties', () => {
        const field = create({idField: 'groupId', value: [{groupId: 2, extra: 'x'}]}, [{id: 3, name: 'Three'}]);

        field.value = ['2', '3'];
        assert.deepEqual(field.getSubmitValue(), [{groupId: 2, extra: 'x'}, {groupId: 3}]);
        field.reset([{groupId: 3}, {groupId: 2}]);
        assert.equal(field.isDirty, false);
        field.destroy()
    });
});

describe('GO.legacy.sync.view.SyncBooksField value', () => {
    it('keeps the default apart, moves it to a checked book, a new default is a change', () => {
        const field = Neo.create(SyncBooksValueField, {name: 'books', idField: 'noteBookId',
            value: [{noteBookId: 1, isDefault: false}, {noteBookId: 2, isDefault: true}]});

        field.owner = {grid: {store: {items: []}}, syncRows() {}};
        assert.deepEqual(field.getSubmitValue(), [{noteBookId: 1, isDefault: false}, {noteBookId: 2, isDefault: true}]);
        assert.equal(field.isDirty, false);
        field.setDefault('1');
        assert.equal(field.isDirty, true);
        assert.deepEqual(field.getSubmitValue(), [{noteBookId: 1, isDefault: true}, {noteBookId: 2, isDefault: false}]);
        field.value = ['2'];
        assert.deepEqual(field.getSubmitValue(), [{noteBookId: 2, isDefault: true}]);
        field.destroy()
    });
});

describe('GO.form.Switch', () => {
    it('is on for a loaded true, submits the checked state, tracks dirty', () => {
        const sw = Neo.create(Switch, {name: 'enabled'});

        sw.reset(1);
        assert.equal(sw.checked, true);
        assert.equal(sw.isDirty, false);
        sw.checked = false;
        assert.equal(sw.getSubmitValue(), false);
        assert.equal(sw.isDirty, true);
        sw.destroy()
    });
});
