// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapComboBox} = await import('../src/form/ComboBox.mjs'),
      {default: LocalCombo}   = await import('../src/form/LocalCombo.mjs'),
      {default: client}       = await import('../src/jmap/Client.mjs');

describe('JmapComboBox erased text', () => {
    const queryGet = client.queryGet,
          companyA = {id: 1, name: 'Company A'};

    beforeEach(() => { client.queryGet = () => Promise.resolve({list: [], total: 0}) });
    afterEach(() => { client.queryGet = queryGet });

    // a field holding company A, recording its change and userChange events
    const create = () => {
        const field  = Neo.create(JmapComboBox, {appName: 'test', name: 'companyId', entity: 'Company', forceSelection: true, value: companyA}),
              events = [];

        field.on('change',     ({value, oldValue}) => events.push(['change', value, oldValue]));
        field.on('userChange', ({value, oldValue}) => events.push(['userChange', value, oldValue]));
        return {field, events}
    };

    it('fires change from the record when the text is erased and the field left', () => {
        const {field, events} = create();

        field.updateValueFromInputValue('');
        assert.equal(field.value, null);
        field.onFocusLeave({oldPath: []});

        assert.equal(field.value, null);
        assert.deepEqual(events, [['change', null, companyA]], 'userChange came from the typing, not again on leave');
        field.destroy()
    });

    it('fires no null change when unmatched text returns to the record', () => {
        const {field, events} = create();

        field.updateValueFromInputValue('xyz');
        field.onFocusLeave({oldPath: []});

        assert.deepEqual(field.value, companyA);
        assert.ok(!events.some(([, value]) => value === null));
        field.destroy()
    });

    it('fires nothing when the field is left without typing', () => {
        const {field, events} = create();

        field.onFocusLeave({oldPath: []});

        assert.deepEqual(field.value, companyA);
        assert.deepEqual(events, []);
        field.destroy()
    });
    it('stays empty after the clear trigger when the cleared record was picked by typing', () => {
        const {field, events} = create();

        // typing "comp" over the record, the typeahead focusing company A, Enter picking it
        field.updateValueFromInputValue('comp');
        field.listStore.get = id => id === companyA.id ? companyA : null;
        field.activeRecordId = companyA.id;
        field.value = companyA;
        events.length = 0;

        field.clear();
        field.onFocusLeave({oldPath: []});

        assert.equal(field.value, null);
        assert.deepEqual(events, [['change', null, companyA]], 'only the clear changes the value');
        field.destroy()
    });
    it('empties the input and fires change from the record when cleared while typing over it', () => {
        const {field, events} = create();

        field.updateValueFromInputValue('Comp');
        field.clear();

        assert.equal(field.value, null);
        assert.equal(field.inputValue, null, 'the typed text goes with the clear');
        assert.deepEqual(events, [['change', null, companyA]]);

        field.onFocusLeave({oldPath: []});
        assert.equal(field.value, null);
        assert.equal(events.length, 1, 'leaving fires no second change');
        field.destroy()
    });
});

describe('LocalCombo clear trigger', () => {
    it('stays empty after a record picked by typing is cleared and the field left', () => {
        const field  = Neo.create(LocalCombo, {appName: 'test', store: {data: [{id: 1, name: 'Normal'}]}, displayField: 'name', valueField: 'id'}),
              record = field.store.get(1),
              events = [];

        field.on('change', ({value}) => events.push(value));
        field.updateValueFromInputValue('Nor');
        field.activeRecordId = 1;
        field.value = record;

        field.clear();
        field.onFocusLeave({oldPath: []});

        assert.equal(field.value, null);
        assert.deepEqual(events, [record, null]);
        field.destroy()
    });
});
