// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GOUI Table freezeColumns / frozenColumn in GO.grid.GridPanel
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Grid} = await import('../src/grid/GridPanel.mjs');

const proto = Grid.prototype;

describe('GO.grid.GridPanel freeze columns', () => {
    const columns = () => [
        {dataField: 'name', text: 'Name', flex: 1},
        {dataField: 'creator', stateKey: 'creator/name', text: 'Creator', width: 100},
        {dataField: 'date', text: 'Date', width: 120},
        {dataField: 'rowMenu', text: '', width: 48, locked: 'end'}
    ];

    it('visibleColumns() locks the columns up to the frozen one at the start with a fixed width', () => {
        const [name, creator, date, menu] = Grid.visibleColumns(columns(), {frozenColumn: 'creator/name', autoExpandColumn: false});

        assert.equal(name.locked, 'start');
        assert.equal(name.flex, undefined);
        assert.equal(name.width, Grid.FLEX_MIN_WIDTH);
        assert.equal(creator.locked, 'start');
        assert.equal(creator.width, 100);
        assert.equal(date.locked, undefined);
        assert.equal(menu.locked, 'end')
    });

    it('visibleColumns() keeps a center column, ignores an unknown key and forceFit', () => {
        const last = Grid.visibleColumns(columns(), {frozenColumn: 'date'});

        assert.deepEqual(last.map(c => c.locked), ['start', 'start', undefined, 'end']);
        assert.deepEqual(Grid.visibleColumns(columns(), {frozenColumn: 'gone'}).map(c => c.locked), [undefined, undefined, undefined, 'end']);
        assert.deepEqual(Grid.visibleColumns(columns(), {frozenColumn: 'creator/name', forceFit: true}).map(c => c.locked), [undefined, undefined, undefined, 'end']);

        // a hidden frozen column still freezes the columns before it
        const hidden = columns();
        hidden[1].hidden = true;
        assert.deepEqual(Grid.visibleColumns(hidden, {frozenColumn: 'creator/name'}).map(c => c.locked), ['start', undefined, 'end'])
    });

    it('a header group is frozen whole', () => {
        const group = {id: 'g1', text: 'Fuel'},
              all   = [{dataField: 'a', text: 'A', width: 50}, {dataField: 'b', text: 'B', width: 50, headerGroup: group},
                  {dataField: 'c', text: 'C', width: 50, headerGroup: group}, {dataField: 'd', text: 'D', width: 50}];

        assert.deepEqual(Grid.visibleColumns(all, {frozenColumn: 'b'}).map(c => c.locked), ['start', 'start', 'start', undefined]);
        assert.equal(Grid.frozenEnd(all, 0), 0);
        assert.equal(Grid.frozenEnd(all, 1), 2)
    });

    it('the header menu offers freeze and unfreeze, not with forceFit or on a locked column', () => {
        let shown = null;
        const grid = {
            freezeColumns     : true,
            frozenColumn      : null,
            allColumns        : columns(),
            columnMenuItems   : () => [],
            showHeaderMenuList: (target, items) => shown = items.filter(item => item.text),
            freezeUpTo        : key => grid.froze = key
        };
        const menu = dataField => {
            proto.showHeaderMenu.call(grid, {id: 'b', dataField, sortable: false});
            return shown.map(item => item.text + (item.disabled ? ' (disabled)' : ''))
        };

        assert.deepEqual(menu('name'), ['Freeze up to here', 'Unfreeze columns (disabled)']);
        shown[0].handler();
        assert.equal(grid.froze, 'name');

        // the last center column cannot be frozen: nothing would scroll
        grid.frozenColumn = 'name';
        assert.deepEqual(menu('date'), ['Freeze up to here (disabled)', 'Unfreeze columns']);
        shown[1].handler();
        assert.equal(grid.froze, null);

        assert.deepEqual(menu('rowMenu'), []);
        grid.forceFit = true;
        assert.deepEqual(menu('name'), []);
        grid.forceFit      = false;
        grid.freezeColumns = false;
        assert.deepEqual(menu('name'), [])
    });

    describe('state', () => {
        let stored, getAddon, getComputedStyle;

        before(() => {
            const app = Neo.ns('Neo.worker.App', true),
                  dom = Neo.ns('Neo.main.DomAccess', true);

            getAddon             = app.getAddon;
            getComputedStyle     = dom.getComputedStyle;
            app.getAddon         = async () => ({
                readLocalStorageItem  : async ({key}) => ({value: stored[key] ?? null}),
                updateLocalStorageItem: async ({key, value}) => {stored[key] = value}
            });
            dom.getComputedStyle = async () => ({'--density': '10'})
        });

        after(() => {
            Neo.worker.App.getAddon             = getAddon;
            Neo.main.DomAccess.getComputedStyle = getComputedStyle
        });

        beforeEach(() => stored = {});

        const fakeGrid = () => {
            const grid = {
                stateId       : 'test-grid',
                windowId      : 1,
                frozenColumn  : null,
                store         : {sorters: [], getJmapSort: () => []},
                touchedColumns: new Set(),
                allColumns    : columns().map(c => ({hideable: true, hidden: false, ...c})),
                defaultColumns: columns(),
                applied       : 0,
                applyColumns  : async () => grid.applied++,
                syncSortCss   () {},
                updateGroups  () {},
                loadCustomFieldNames() {},
                headerWrapper : {getToolbars: () => [{items: [{id: 'h-name', dataField: 'name'}, {id: 'h-creator', dataField: 'creator'}]}]},
                getDomRect    : async ids => ids.map(id => ({width: id === 'grid' ? 1000 : 300})),
                id            : 'grid',
                appName       : 'test'
            };

            ['saveColumnState', 'restoreColumnState', 'restoreSortState', 'stateSort', 'sortersOfState', 'freezeUpTo'].forEach(name => grid[name] = proto[name]);
            return grid
        };

        it('freezeUpTo() saves the frozen column with the width a flex one had, null unfreezes and sizes it as configured', async () => {
            const grid = fakeGrid(),
                  name = grid.allColumns[0];

            await grid.freezeUpTo('name');
            await new Promise(resolve => setTimeout(resolve, 10));
            assert.equal(grid.frozenColumn, 'name');
            assert.equal(grid.applied, 1);
            assert.deepEqual([name.width, name.resized, name.flex], [300, true, undefined]);
            let state = JSON.parse(stored['state-test-grid']);
            assert.equal(state.frozenColumn, 'name');
            assert.equal(state.columns.name.autoWidth, false);

            await grid.freezeUpTo(null);
            await new Promise(resolve => setTimeout(resolve, 10));
            assert.deepEqual([name.width, name.resized, name.flex], [undefined, undefined, 1]);
            state = JSON.parse(stored['state-test-grid']);
            assert.equal(state.frozenColumn, null);
            // the stored width no longer applies
            assert.equal(state.columns.name.autoWidth, true)
        });

        it('freezeUpTo() ignores its answer when switchState() took over meanwhile', async () => {
            const grid = fakeGrid();

            grid.getDomRect = async ids => {
                grid.stateId = 'other';
                return ids.map(() => ({width: 10}))
            };
            await grid.freezeUpTo('name');
            assert.equal(grid.frozenColumn, null);
            assert.equal(grid.touchedColumns.has('#frozen'), false)
        });

        it('a drag across the boundary keeps the last column shown frozen as the boundary', () => {
            const grid = fakeGrid();

            grid.frozenColumn = 'creator/name';
            grid.saveColumnStateSoon = () => {};
            // creator dragged before name inside the locked region
            grid.columns = {items: [{dataField: 'creator', locked: 'start'}, {dataField: 'name', locked: 'start'}, {dataField: 'date'}, {dataField: 'rowMenu', locked: 'end'}]};
            proto.syncColumnOrder.call(grid);
            assert.deepEqual(grid.allColumns.map(c => c.dataField), ['creator', 'name', 'date', 'rowMenu']);
            assert.equal(grid.frozenColumn, 'name')
        });

        it('freezeUpTo() refuses columns wider than 75% of the grid', async () => {
            const grid = fakeGrid();

            // name + creator: 600px of 1000px is fine, three of them would not be
            grid.headerWrapper.getToolbars = () => [{items: ['name', 'creator', 'date'].map(f => ({id: 'h-' + f, dataField: f}))}];
            grid.getDomRect = async ids => ids.map(id => ({width: id === 'grid' ? 1000 : 300}));
            grid.notified   = 0;

            await grid.freezeUpTo('creator/name');
            assert.equal(grid.frozenColumn, 'creator/name');

            await grid.freezeUpTo('date');
            assert.equal(grid.frozenColumn, 'creator/name');

            // the end-locked row ⋮ stays in view too: name + creator + ⋮ = 900 of 1000
            grid.frozenColumn = null;
            grid.headerWrapper.getToolbars = () => [{items: ['name', 'creator', 'rowMenu'].map(f => ({id: 'h-' + f, dataField: f}))}];
            await grid.freezeUpTo('creator/name');
            assert.equal(grid.frozenColumn, null)
        });

        it('restoreColumnState() takes the stored frozen column, also null over a configured one', async () => {
            let grid = fakeGrid();

            stored['state-test-grid'] = JSON.stringify({frozenColumn: 'creator/name'});
            await grid.restoreColumnState();
            assert.equal(grid.frozenColumn, 'creator/name');
            assert.equal(grid.applied, 1);

            grid = fakeGrid();
            grid.frozenColumn = 'name';
            stored['state-test-grid'] = JSON.stringify({columns: {}, frozenColumn: null});
            await grid.restoreColumnState();
            assert.equal(grid.frozenColumn, null);

            // a freeze made while the state was loading wins
            grid = fakeGrid();
            grid.touchedColumns.add('#frozen');
            stored['state-test-grid'] = JSON.stringify({frozenColumn: 'name'});
            await grid.restoreColumnState();
            assert.equal(grid.frozenColumn, null)
        });
    });
});
