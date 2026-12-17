// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Values of the form fields that modules save as they are (card C02, docs/neo-test-coverage.md):
// DurationField, ColorField, BoolCheckBox, MapField.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: DurationField} = await import('../src/form/DurationField.mjs'),
      {default: ColorField}    = await import('../src/form/ColorField.mjs'),
      {default: BoolCheckBox}  = await import('../src/form/BoolCheckBox.mjs'),
      {default: MapField}      = await import('../src/form/MapField.mjs'),
      {default: NumberField}   = await import('../src/form/NumberField.mjs'),
      {default: ChipsField}    = await import('../src/form/ChipsField.mjs'),
      {default: SelectCountry} = await import('../src/form/SelectCountry.mjs'),
      {userFormat}             = await import('../src/Format.mjs'),
      {default: FormContainer} = await import('../src/form/FormContainer.mjs'),
      {default: TextField}     = await import('../node_modules/neo.mjs/src/form/field/Text.mjs');

const roots  = [],
      create = (module, config) => {
          const cmp = Neo.create(module, {appName: 'test', windowId: 1, ...config});
          roots.push(cmp);
          return cmp
      };

afterEach(() => roots.splice(0).forEach(cmp => cmp.destroy()));

describe('GO.form.DurationField', () => {
    it('reads "h:mm", ISO 8601 durations and plain minutes', () => {
        const m = DurationField.toMinutes;

        assert.equal(m('1:05'), 65);
        assert.equal(m('-0:30'), -30);
        assert.equal(m('PT1H30M'), 90);
        assert.equal(m('P1DT2H'), 26 * 60);
        assert.equal(m('-PT15M'), -15);
        assert.equal(m('PT45S'), 0);
        assert.equal(m('90'), 90);
        assert.equal(m(12.6), 13);
        for (const empty of [null, undefined, '', 'P', 'PT', 'abc', NaN]) {
            assert.equal(m(empty), null, String(empty))
        }
    });

    it('keeps the value in its outputFormat: Task.estimatedDuration in seconds, calendar durations in ISO', () => {
        const seconds = create(DurationField, {name: 'estimatedDuration', outputFormat: 's', value: 3900});

        assert.equal(seconds.value, 3900);
        assert.equal(seconds.getMinutes(), 65);
        assert.deepEqual(seconds.shownText(), ['1', '05']);
        seconds.value = '2:30';
        assert.equal(seconds.value, 9000);

        const iso = create(DurationField, {name: 'duration', outputFormat: 'iso', value: 90});
        assert.equal(iso.value, 'PT1H30M');
        iso.value = '0:00';
        assert.equal(iso.value, 'PT0M');
        iso.value = 120;
        assert.equal(iso.value, 'PT2H');

        const minutes = create(DurationField, {name: 'm', outputFormat: 'j', value: 'PT1H5M'}),
              text    = create(DurationField, {name: 't', value: -75});

        assert.equal(minutes.value, 65);
        assert.equal(text.value, '-1:15');
        assert.deepEqual(text.shownText(), ['-1', '15']);
        text.value = null;
        assert.equal(text.value, null);
        assert.deepEqual(text.shownText(), ['', ''])
    });

    it('refuses a duration above maxValue or below minValue, in h:mm', () => {
        const field = create(DurationField, {name: 'd', outputFormat: 's', maxValue: 9000 * 60, minValue: 15});

        field.value = 9001 * 3600;
        assert.match(field.getError(), /9000:00/);
        field.value = 600;
        assert.match(field.getError(), /0:15/);
        field.value = 3600;
        assert.equal(field.getError(), null);
        field.value = null;
        assert.equal(field.getError(), null)
    });

    it('keeps Enter, so the form is not saved before the typed time arrives', () => {
        assert.equal(create(DurationField, {name: 'd'}).ownsEnterKey(), true)
    });
});

describe('GO.form.ColorField', () => {
    it('stores six upper case hex digits without "#", null for none', () => {
        const field = create(ColorField, {name: 'color', value: '#1652a1'});

        assert.equal(field.value, '1652A1');
        assert.equal(field.getSubmitValue(), '1652A1');
        assert.equal(field.color, '#1652A1');
        field.value = '  ';
        assert.equal(field.value, null);
        assert.equal(field.getSubmitValue(), null)
    });

    it('shows the placeholder colour while empty and only accepts six hex digits', () => {
        const field = create(ColorField, {name: 'color', placeholderText: '356772'});

        assert.equal(field.color, '#356772');
        field.value = '16a';
        assert.equal(field.color, null, 'an invalid value shows no colour');
        assert.ok(field.getError());
        field.value = 'C62828';
        assert.equal(field.getError(), null)
    });

    it('typing in the hex box sets the value and keeps the text as typed; a palette swatch and the clear button set it too', () => {
        const field = create(ColorField, {name: 'color', showHexValue: true, palette: true});

        field.onInputChange({target: {cls: ['go-field-input', 'go-colorfield-hex']}, value: '#16a2b3'});
        assert.equal(field.value, '16A2B3');
        assert.equal(field.hexText, '#16a2b3');

        field.onSwatchClick({path: [{data: {color: 'C62828'}}]});
        assert.equal(field.value, 'C62828');
        assert.equal(field.hexText, 'C62828');

        field.onInputChange({target: {cls: ['go-field-input', 'go-colorfield-picker']}, value: '#00838f'});
        assert.equal(field.value, '00838F');

        const clearButton = () => field.createControl().find(item => item.cls?.includes('go-colorfield-clear'));

        field.readOnly = true;
        field.onSwatchClick({path: [{data: {color: '2E7D32'}}]});
        assert.equal(field.value, '00838F', 'read only ignores the palette');
        assert.equal(clearButton().removeDom, true, 'read only has no clear button');

        field.readOnly = false;
        assert.equal(clearButton().removeDom, false);
        field.onClearClick();
        assert.equal(field.value, null);
        assert.equal(clearButton().removeDom, true, 'nothing left to clear')
    });

    it('Enter on the colour input opens its chooser, in the hex box it submits', () => {
        const field = create(ColorField, {name: 'color', showHexValue: true});

        assert.equal(field.ownsEnterKey({target: {cls: ['go-colorfield-picker']}}), true);
        assert.equal(field.ownsEnterKey({target: {cls: ['go-colorfield-hex']}}), false)
    });
});

describe('change events a module listens to (ExtJS change)', () => {
    it('DurationField and ColorField fire userChange with the new value, not for the same value', () => {
        const duration = create(DurationField, {name: 'd', outputFormat: 'j'}),
              color    = create(ColorField, {name: 'c'}),
              heard    = [];

        duration.on('userChange', ({value, oldValue}) => heard.push(['d', value, oldValue]));
        color.on('userChange', ({value}) => heard.push(['c', value]));

        duration.userChange(90);
        duration.userChange(90);
        color.onClearClick();
        color.onSwatchClick({path: [{data: {color: 'C62828'}}]});

        assert.deepEqual(heard, [['d', 90, null], ['c', 'C62828']]);
        assert.equal(duration.clean, false, 'a user edit')
    });
});

describe('GO.form.NumberField fixPrecision', () => {
    it('leaving the field shows the typed number with its decimals; text that is no number stays', () => {
        const saved = {...userFormat};
        Object.assign(userFormat, {decimalSeparator: ',', thousandsSeparator: '.'});

        try {
            const field = create(NumberField, {name: 'price', decimals: 2});

            field.containsFocus = true;
            field.inputValue    = '1,5';
            field.containsFocus = false;
            field.onFocusLeave({});
            assert.equal(field.value, 1.5);
            assert.equal(field.inputValue, '1,50');

            field.containsFocus = true;
            field.inputValue    = 'abc';
            field.containsFocus = false;
            field.onFocusLeave({});
            assert.equal(field.inputValue, 'abc', 'the error shows what is wrong')
        } finally { Object.assign(userFormat, saved) }
    });
});

describe('GO.form.SelectCountry', () => {
    it('is labelled Country, keeps an ISO code as value and only takes a country of its list', () => {
        // node has no translations, so no 'countries' lookup: the list the app fills from it
        const field = create(SelectCountry, {name: 'countryCode', value: 'NL',
            store: {keyProperty: 'id', data: [{id: 'CZ', name: 'Czechia'}, {id: 'NL', name: 'Netherlands'}]}});

        assert.equal(field.labelText, 'Country');
        assert.equal(field.forceSelection, true);
        assert.equal(field.getSubmitValue(), 'NL');
        assert.equal(field.inputValue, 'Netherlands');
        field.value = 'XX';
        assert.notEqual(field.getSubmitValue(), 'XX', 'a code that is not a country is not taken')
    });
});

describe('GO.form.BoolCheckBox', () => {
    it('required (ExtJS allowBlank false): unticked is invalid, ticked is valid', () => {
        const box = create(BoolCheckBox, {name: 'terms', required: true});

        box.reset(false);
        assert.equal(box.isValid(), false);
        box.checked = true;
        assert.equal(box.isValid(), true)
    });

    it('a loaded true / 1 / "1" ticks it and submits true; anything else submits false', () => {
        const box = create(BoolCheckBox, {name: 'enabled'});

        for (const [loaded, checked] of [[true, true], [1, true], ['1', true], [false, false], [0, false], [null, false]]) {
            box.reset(loaded);
            assert.equal(box.checked, checked, String(loaded));
            assert.equal(box.getSubmitValue(), checked);
            assert.equal(box.isDirty, false)
        }

        box.checked = true;
        assert.equal(box.isDirty, true);
        assert.equal(box.getSubmitValue(), true)
    });
});

describe('GO.form.ChipsField keys and required', () => {
    it('Backspace in the empty input removes the last chip; with typed text it edits the text', () => {
        const field = create(ChipsField, {name: 'tags', value: ['a', 'b']});

        field.inputText = 'x';
        field.onKeyDown({key: 'Backspace'});
        assert.deepEqual(field.value, ['a', 'b']);

        field.inputText = '';
        field.onKeyDown({key: 'Backspace'});
        assert.deepEqual(field.value, ['a']);

        field.readOnly = true;
        field.onKeyDown({key: 'Backspace'});
        assert.deepEqual(field.value, ['a'], 'read only keeps its chips')
    });

    it('required (ExtJS allowBlank false): no chips is invalid', () => {
        const field = create(ChipsField, {name: 'tags', required: true, value: []});

        assert.equal(field.isValid(), false);
        field.value = ['a'];
        assert.equal(field.isValid(), true)
    });
});

describe('GO.form.MapField', () => {
    const row = () => ({module: FormContainer, items: [{module: TextField, name: 'offset'}]});

    it('keeps the keys of a loaded map and gives new rows a numeric key above them', () => {
        const field = create(MapField, {name: 'alerts', buildField: row});

        field.reset({3: {offset: '-PT15M'}, own: {offset: '-PT1H'}});
        assert.deepEqual(field.getSubmitValue(), {3: {offset: '-PT15M'}, own: {offset: '-PT1H'}});

        let changed = null;
        field.on('change', ({value}) => changed = value);
        field.addValue({offset: '-PT5M'});
        assert.deepEqual(Object.keys(field.getSubmitValue()), ['3', '4', 'own']);
        assert.deepEqual(changed?.[4], {offset: '-PT5M'}, 'the change carries the new entry');

        field.addValue({offset: 'PT0S'}, 'start');
        assert.deepEqual(field.getSubmitValue().start, {offset: 'PT0S'})
    });

    it('a removed row leaves the map, so a save replaces the whole map', () => {
        const field = create(MapField, {name: 'alerts', buildField: row});

        field.reset({1: {offset: 'a'}, 2: {offset: 'b'}});
        field.removeRow(field.getRows()[0]);
        assert.deepEqual(field.getSubmitValue(), {2: {offset: 'b'}});
        field.reset();
        assert.deepEqual(field.getSubmitValue(), {})
    });

    it('keyFieldName / valueFieldName: rows edit the key and a plain value; a key used twice makes it invalid', () => {
        const field = create(MapField, {
            name: 'keywords', keyFieldName: 'key', valueFieldName: 'value',
            buildField: () => ({module: FormContainer, items: [{module: TextField, name: 'key'}, {module: TextField, name: 'value'}]})
        });

        field.reset({$seen: 'yes'});
        assert.deepEqual(field.getRows()[0].getSubmitValue(), {key: '$seen', value: 'yes'});
        assert.deepEqual(field.getSubmitValue(), {$seen: 'yes'});

        field.addValue('no', '$flagged');
        assert.equal(field.isValid(), true);

        const keyField = field.getRows()[1].getChildFields().find(f => f.name === 'key');
        keyField.value = '$seen';
        assert.equal(field.hasDuplicateKeys(), true);
        assert.equal(field.validate(false), false);
        assert.ok(keyField.error, 'the key field of a duplicate shows it')
    });

    it('required: a map without rows is empty', () => {
        const field = create(MapField, {name: 'm', required: true, buildField: row});

        field.reset({});
        assert.equal(field.isEmptyAndRequired(), true);
        field.addValue({offset: 'x'});
        assert.equal(field.isEmptyAndRequired(), false)
    });
});
