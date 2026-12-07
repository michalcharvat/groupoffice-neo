// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "Pick user change"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: DateField} = await import('../src/form/DateField.mjs'),
      {default: LocalCombo} = await import('../src/form/LocalCombo.mjs');
await import('../src/form/pickUserChange.mjs');

describe('Pick user change', () => {
    const listen = field => {
        const events = [];

        field.on('change', ({value}) => events.push(['change', value]));
        field.on('userChange', ({value}) => events.push(['userChange', value]));
        return events
    };

    it('a calendar pick fires userChange, the same day again does not', () => {
        // a stub: a date field instance needs a rendered date selector
        const fired = [],
              field = {value: '2026-12-01', hidePickerOnSelect: false, fireUserChangeEvent: (value, oldValue) => fired.push([oldValue, value])};

        DateField.prototype.onDatePickerChange.call(field, {value: '2026-12-24'});
        DateField.prototype.onDatePickerChange.call(field, {value: '2026-12-24'});

        assert.deepEqual(fired, [['2026-12-01', '2026-12-24']]);
        assert.equal(field.clean, false)
    });

    it('a list pick fires userChange after select, a picked record again does not', async () => {
        const field  = Neo.create(LocalCombo, {appName: 'test', name: 'kind', valueField: 'id', displayField: 'name',
                  store: {keyProperty: 'id', model: {fields: [{name: 'id'}, {name: 'name'}]}, data: [{id: 'a', name: 'Alpha'}, {id: 'b', name: 'Beta'}]}}),
              events = listen(field),
              record = field.store.get('b');

        field.on('select', () => events.push(['select']));
        field.hidePicker = async () => {};
        await field.onListItemSelectionChange({selection: [record]});
        await field.onListItemSelectionChange({selection: [record]});

        assert.deepEqual(events.map(([name]) => name), ['change', 'select', 'userChange', 'select']);

        // an empty selection picks nothing, even when code sets the value meanwhile
        events.length = 0;
        const empty = field.onListItemSelectionChange({selection: []});
        field.value = 'a';
        await empty;
        assert.deepEqual(events.map(([name]) => name), ['change']);
        field.destroy()
    });
});
