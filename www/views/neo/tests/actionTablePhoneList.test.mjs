// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ActionTable} = await import('../src/list/ActionTable.mjs');

const proto = ActionTable.prototype;

/**
 * A stand-in for an ActionTable: grid records are {key}, the caller's records come from `records` by key
 * @param {Object} config phoneList, columns, actions, records
 */
function fakeTable(config) {
    const table = {fired: [], grid: {getPhoneList: () => ({getTileId: record => 'tile-' + record.key})}, ...config};

    table.plainRecord = record => record ? table.records[record.key] || null : null;
    table.fire        = (name, data) => table.fired.push([name, data]);
    ['phoneConfig', 'columnsTile'].forEach(name => table[name] = proto[name]);
    return table
}

describe('GO.list.ActionTable phoneList', () => {
    const columns = [
        {text: 'Active', field: 'active', type: 'check'},
        {text: 'Name', field: 'name', flex: true},
        {text: 'Hidden', field: 'secret', hidden: true},
        {text: 'Icon', vdom: () => [{tag: 'i'}]},
        {text: 'Kind', field: 'kind', render: record => record.kind?.toUpperCase()}
    ];

    it('keeps the table without phoneList', () => {
        assert.equal(fakeTable({phoneList: null, columns, actions: []}).phoneConfig(), false);
        assert.equal(fakeTable({phoneList: false, columns, actions: []}).phoneConfig(), false);
    });

    it('phoneList true: title and subtitle are the first two text columns (no check, hidden or vdom column)', () => {
        const table  = fakeTable({phoneList: true, columns, actions: [], records: {a: {active: true, name: 'Alpha', secret: 's', kind: 'x'}}}),
              config = table.phoneConfig();

        assert.deepEqual(config.tile({key: 'a'}), {title: 'Alpha', subtitle: 'X'});
        // an empty column is skipped
        table.records.b = {name: '', kind: 'y'};
        assert.deepEqual(config.tile({key: 'b'}), {title: 'Y', subtitle: ''});
    });

    it('a tile gets the caller\'s record', () => {
        const table = fakeTable({phoneList: {tile: record => ({title: record.name + '!'})}, columns, actions: [], records: {a: {name: 'Alpha'}}});

        assert.deepEqual(table.phoneConfig().tile({key: 'a'}), {title: 'Alpha!'});
    });

    it('the actions (or those named) are swipe actions that fire `action` with the tile as target', () => {
        const actions = [
                  {action: 'edit', icon: 'edit', tooltip: 'Edit', disabled: record => record.readOnly},
                  {action: 'up', icon: 'arrow_upward', tooltip: 'Move up', hidden: record => record.first},
                  {action: 'delete', icon: 'delete', tooltip: 'Delete'}
              ],
              records = {a: {name: 'Alpha', readOnly: true, first: true}, b: {name: 'Beta'}},
              all     = fakeTable({phoneList: true, columns, actions, records}),
              swipes  = all.phoneConfig().trailing;

        assert.deepEqual(swipes.map(swipe => swipe.text), ['Edit', 'Move up', 'Delete']);
        assert.equal(swipes[2].color, 'var(--c-danger)');
        // disabled and hidden both show the button disabled
        assert.equal(swipes[0].disabled({key: 'a'}), true);
        assert.equal(swipes[0].disabled({key: 'b'}), false);
        assert.equal(swipes[1].disabled({key: 'a'}), true);
        assert.equal(swipes[1].disabled({key: 'gone'}), true);

        swipes[2].handler({record: {key: 'b'}});
        assert.deepEqual(all.fired, [['action', {action: 'delete', record: records.b, target: 'tile-b'}]]);

        const named = fakeTable({phoneList: {actions: ['delete']}, columns, actions, records});

        assert.deepEqual(named.phoneConfig().trailing.map(swipe => swipe.text), ['Delete']);
        assert.deepEqual(fakeTable({phoneList: {actions: []}, columns, actions, records}).phoneConfig().trailing, []);

        // `leading` moves actions to the other side, also when `actions` does not name them
        const split = fakeTable({phoneList: {actions: ['delete'], leading: ['edit', 'up']}, columns, actions, records}).phoneConfig();

        assert.deepEqual(split.leading.map(swipe => swipe.text), ['Edit', 'Move up']);
        assert.deepEqual(split.trailing.map(swipe => swipe.text), ['Delete']);
    });
});
