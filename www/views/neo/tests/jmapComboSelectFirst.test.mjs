// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapComboBox} = await import('../src/form/ComboBox.mjs'),
      {default: client}       = await import('../src/jmap/Client.mjs');

const active   = {id: 1, name: 'Active', active: true},
      inactive = {id: 2, name: 'Inactive', active: false};

describe('JmapComboBox selectFirst()', () => {
    const queryGet = client.queryGet;
    let queries;

    afterEach(() => { client.queryGet = queryGet });

    const answering = list => {
        queries = 0;
        client.queryGet = () => { queries++; return Promise.resolve({list, total: list.length}) }
    };

    it('loads the store and takes its first record as the value', async () => {
        answering([active, inactive]);
        const field = Neo.create(JmapComboBox, {appName: 'test', name: 'costCodeId', entity: 'CostCode'});

        assert.equal(await field.selectFirst(), field.store.getAt(0));
        assert.equal(field.getSubmitValue(), 1);
        assert.equal(queries, 1);
        field.destroy()
    });

    it('uses the loaded rows without querying again', async () => {
        answering([inactive, active]);
        const field = Neo.create(JmapComboBox, {appName: 'test', name: 'costCodeId', entity: 'CostCode'});

        await field.store.load();
        await field.selectFirst();
        assert.equal(field.getSubmitValue(), 2);
        assert.equal(queries, 1);
        field.destroy()
    });

    it('takes the first record of the current load, not of the rows a running load replaces', async () => {
        const pending = [];
        client.queryGet = () => new Promise(resolve => pending.push(resolve));
        const field = Neo.create(JmapComboBox, {appName: 'test', name: 'costCodeId', entity: 'CostCode'}),
              tick  = () => new Promise(resolve => setTimeout(resolve, 0));

        // the rows of the old filter are loaded, the new filter's load runs
        const first = field.store.load();
        await tick();
        pending[0]({list: [active], total: 1});
        await first;
        field.store.load();
        await tick();

        const picking = field.selectFirst();
        await tick();
        assert.equal(field.value, null, 'not the old filter\'s row');
        pending.at(-1)({list: [inactive], total: 1});

        assert.equal((await picking).id, 2);
        assert.equal(field.getSubmitValue(), 2);
        field.destroy()
    });

    it('resolves to null on a destroyed field', async () => {
        answering([active]);
        const field = Neo.create(JmapComboBox, {appName: 'test', name: 'costCodeId', entity: 'CostCode'});

        field.destroy();
        assert.equal(await field.selectFirst(), null);
    });

    it('returns null and keeps the value when there are no records', async () => {
        answering([]);
        const field = Neo.create(JmapComboBox, {appName: 'test', name: 'costCodeId', entity: 'CostCode'});

        assert.equal(await field.selectFirst(), null);
        assert.equal(field.value, null);
        field.destroy()
    });
});

describe('JmapComboBox beforeSelect veto', () => {
    // a field whose list holds both cost codes, without a DOM picker
    const create = config => {
        const field   = Neo.create(JmapComboBox, {appName: 'test', name: 'costCodeId', entity: 'CostCode', ...config}),
              marked  = [],
              records = {1: active, 2: inactive},
              state   = {hidden: false, selects: 0};

        field.listStore.get     = id => records[id] || null;
        field.listStore.indexOf = record => record ? record.id - 1 : -1;
        field.hidePicker        = () => { state.hidden = true };
        field.on('select', () => state.selects++);
        Object.defineProperty(field, 'list', {value: {
            useInternalId : false,
            getItemRecordId: itemId => Number(itemId.split('__').pop()),
            selectionModel: {select: record => marked.push(record.id), deselectAll: () => marked.push(null)}
        }});
        return {field, marked, state}
    };

    it('keeps the value and the open list when beforeSelect returns false', async () => {
        const {field, marked, state} = create({value: active, beforeSelect: record => record.active});

        await field.onListItemSelectionChange({selection: ['list__2']});

        assert.equal(field.getSubmitValue(), 1);
        assert.equal(state.hidden, false);
        assert.equal(state.selects, 0);
        assert.deepEqual(marked, [1], 'the list marks the value again');
        field.destroy()
    });

    it('picks a record beforeSelect allows', async () => {
        const seen = [],
              {field, state} = create({beforeSelect: (record, combo) => { seen.push([record, combo]); return record.active }});

        await field.onListItemSelectionChange({selection: [active]});

        assert.equal(field.getSubmitValue(), 1);
        assert.equal(state.selects, 1);
        assert.deepEqual(seen, [[active, field]]);
        field.destroy()
    });

    it('does not take a refused focused record when the field is left', () => {
        const {field} = create({forceSelection: true, beforeSelect: record => record.active});

        field.activeRecordId = 2;
        field.onFocusLeave({oldPath: []});

        assert.equal(field.value, null);
        field.destroy()
    });
});
