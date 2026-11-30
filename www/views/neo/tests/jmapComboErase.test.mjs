// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapComboBox} = await import('../src/form/ComboBox.mjs'),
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
});
