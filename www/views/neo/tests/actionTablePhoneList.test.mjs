// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ActionTable} = await import('../src/list/ActionTable.mjs');
const {default: GridPanel}   = await import('../src/grid/GridPanel.mjs');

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

describe('GO.list.ActionTable cells', () => {
    it('a single vdom node stays a child of the cell: neo would merge a node with a text into the cell and drop its tag', () => {
        const icon = {tag: 'i', cls: ['go-icon'], text: 'check'};

        assert.deepEqual(ActionTable.cellContent({vdom: () => icon}, {}), [icon]);
        assert.deepEqual(ActionTable.cellContent({vdom: () => [icon, icon]}, {}), [icon, icon]);
        assert.equal(ActionTable.cellContent({vdom: () => ''}, {}), '');
        assert.deepEqual(ActionTable.cellContent({field: 'name'}, {name: '<b>'}), {text: '<b>'});
    });
});

describe('GO.list.ActionTable phoneList', () => {
    const columns = [
        {text: 'Active', field: 'active', type: 'check'},
        {text: 'Name', field: 'name', flex: true},
        {text: 'Hidden', field: 'secret', hidden: true},
        {text: 'Icon', vdom: () => [{tag: 'i'}]},
        {text: 'Kind', field: 'kind', render: record => record.kind?.toUpperCase()}
    ];

    it('tiles by default, the table with phoneList false or a check column (an editor)', () => {
        const plain = columns.filter(column => column.type !== 'check');

        assert.equal(typeof fakeTable({phoneList: null, columns: plain, actions: [], records: {}}).phoneConfig().tile, 'function');
        assert.equal(fakeTable({phoneList: null, columns, actions: []}).phoneConfig(), false);
        assert.equal(fakeTable({phoneList: false, columns: plain, actions: []}).phoneConfig(), false);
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

describe('GO.grid.GridPanel default swipe actions', () => {
    /**
     * A stand-in grid: columns, entityActions, the calls of showRowMenu() and fire()
     */
    function fakeGrid(config) {
        const grid = {calls: [], phoneListView: {getTileId: record => 'tile-' + record.id}, ...config};

        grid.showRowMenu = (record, target) => grid.calls.push(['menu', record.id, target]);
        grid.fire        = (name, data) => grid.calls.push([name, data.dataField, data.record.id, data.data.currentTarget]);
        grid.defaultSwipeActions = GridPanel.prototype.defaultSwipeActions;
        return grid
    }

    it('an action column becomes a swipe action whose handler gets the tile as the button', () => {
        const handled = [],
              column  = GridPanel.actionColumn({icon: 'link', title: 'Pair', hidden: r => r.paired, handler: (record, grid, target) => handled.push([record.id, target])}),
              grid    = fakeGrid({allColumns: [{dataField: 'name'}, column]}),
              [swipe] = grid.defaultSwipeActions().trailing;

        assert.equal(swipe.text, 'Pair');
        assert.equal(swipe.icon, 'link');
        assert.equal(swipe.disabled({id: 1, paired: true}), true);
        assert.equal(swipe.disabled({id: 2}), false);
        swipe.handler({record: {id: 2}});
        assert.deepEqual(handled, [[2, 'tile-2']]);
    });

    it('the row ⋮ becomes More: the entity row menu, else the cellClick of the rowMenu column; none without ⋮', () => {
        const menu   = GridPanel.rowMenuColumn(),
              entity = fakeGrid({allColumns: [menu], entityActions: {}}),
              plain  = fakeGrid({allColumns: [menu]});

        entity.defaultSwipeActions().trailing[0].handler({record: {id: 3}});
        plain.defaultSwipeActions().trailing[0].handler({record: {id: 4}});
        assert.deepEqual(entity.calls, [['menu', 3, 'tile-3']]);
        assert.deepEqual(plain.calls, [['cellClick', 'rowMenu', 4, 'tile-4']]);
        assert.deepEqual(fakeGrid({allColumns: [{dataField: 'name'}]}).defaultSwipeActions(), {leading: [], trailing: []});
    });

    it('a column with goSwipe is a leading swipe action that clicks its cell (a task check)', () => {
        const grid      = fakeGrid({allColumns: [{dataField: 'complete', goSwipe: {text: 'Completed', icon: 'check'}}, {dataField: 'hiddenOne', hidden: true, goSwipe: {text: 'x'}}]}),
              {leading} = grid.defaultSwipeActions();

        assert.equal(leading.length, 1);
        assert.equal(leading[0].text, 'Completed');
        leading[0].handler({record: {id: 5}});
        assert.deepEqual(grid.calls, [['cellClick', 'complete', 5, 'tile-5']]);
    });
});

describe('GO.grid.GridPanel phone tap without a phoneTap of the module', () => {
    it('is a desktop double click: rowClick without the selection model, then rowDoubleClick, the model put back first', () => {
        const sm    = {onRowClick() {}},
              calls = [],
              grid  = {
                  view: {selectionModel: sm},
                  un  : (name, fn, scope) => calls.push(['un', name, fn === sm.onRowClick && scope === sm]),
                  on  : config => calls.push(['on', config.rowClick === sm.onRowClick && config.scope === sm, config.order]),
                  fire: (name, {data, record}) => calls.push([name, record.id, data.currentTarget, data.path.length])
              };

        GridPanel.prototype.tapAsDoubleClick.call(grid, {id: 7}, 'tile-7');
        assert.deepEqual(calls, [['un', 'rowClick', true], ['rowClick', 7, 'tile-7', 0], ['on', true, 'before'], ['rowDoubleClick', 7, 'tile-7', 0]]);
    });

    it('hasListener() reads the listeners of a real neo instance (fails when a neo upgrade moves its registry)', () => {
        const store = Neo.create(Neo.data.Store, {}),
              has   = name => GridPanel.prototype.hasListener.call(store, name);

        assert.equal(has('phoneTap'), false);
        store.on('phoneTap', () => {});
        assert.equal(has('phoneTap'), true);
        assert.equal(has('rowClick'), false);
        store.destroy();
    });
});
