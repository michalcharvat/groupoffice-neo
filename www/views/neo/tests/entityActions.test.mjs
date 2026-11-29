// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Grid}          = await import('../src/grid/GridPanel.mjs'),
      {default: client}        = await import('../src/jmap/Client.mjs'),
      {default: ConfirmDialog} = await import('../src/view/ConfirmDialog.mjs'),
      {destroyEntities}        = await import('../src/data/destroyEntities.mjs');

const proto = Grid.prototype;

/**
 * A stand-in for a grid over a JmapStore: the entity action methods of GO.grid.GridPanel on it
 */
function fakeGrid(entityActions, selected = [], items = []) {
    const grid = {
        appName      : 'test',
        windowId     : 1,
        entityActions,
        navigateOnRowClick: true,
        reloads      : 0,
        cleared      : 0,
        selectedAfter: null,
        fired        : [],
        // the reload leaves the rows that were not deleted
        store        : {entity: 'Group', items, get: id => grid.store.items.find(r => String(r.id) === String(id))},
        view         : {selectionModel: {clear: () => grid.cleared++}},
        getSelectedRecords: () => selected,
        selectTraitRecords: (records, onSelected) => {
            grid.selectedAfter = records;
            onSelected?.()
        },
        fire              : (name, data) => grid.fired.push([name, data]),
        reloadEntities    : async () => {
            grid.reloads++;
            grid.store.items = grid.store.items.filter(r => !destroyed.some(d => d.destroy.includes(r.id)))
        }
    };

    ['canEdit', 'canDelete', 'deleteRecords', 'deleteSelectedMenuItem', 'recordsWith', 'nextRecordAfter', 'selectNextAfterDelete'].forEach(name => grid[name] = proto[name]);
    return grid
}

// module level: the fake grid's reload drops the destroyed rows
let destroyed = [];

describe('GO.grid.GridPanel entity actions', () => {
    let asked, answer, setError;
    const ask = ConfirmDialog.ask,
          set = client.set;

    beforeEach(() => {
        asked     = [];
        destroyed = [];
        answer    = true;
        setError  = null;

        ConfirmDialog.ask = async config => {
            asked.push(config);
            return answer
        };
        client.set = async (entity, {destroy}) => {
            if (setError) {
                throw setError
            }

            destroyed.push({entity, destroy})
        }
    });

    afterEach(() => {
        ConfirmDialog.ask = ask;
        client.set        = set
    });

    it('gates edit by write and delete by delete permission when the row has a level', () => {
        const grid = fakeGrid({dialog: () => {}});

        assert.equal(grid.canEdit({permissionLevel: 30}), true);
        assert.equal(grid.canEdit({permissionLevel: 20}), false);
        assert.equal(grid.canDelete({permissionLevel: 40}), true);
        assert.equal(grid.canDelete({permissionLevel: 30}), false);
        // no level: the list is one the server already limits (admin-only entities)
        assert.equal(grid.canEdit({}), true);
        assert.equal(grid.canDelete({}), true);
    });

    it('adds the mayEdit / mayDelete hooks and needs a dialog to edit', () => {
        const grid = fakeGrid({dialog: () => {}, mayEdit: r => r.id !== '1', mayDelete: r => Number(r.id) > 3});

        assert.equal(grid.canEdit({id: '1', permissionLevel: 50}), false);
        assert.equal(grid.canDelete({id: '2', permissionLevel: 50}), false);
        assert.equal(grid.canDelete({id: '4', permissionLevel: 50}), true);
        assert.equal(fakeGrid({}).canEdit({}), false);
    });

    it('deletes only the allowed rows after a confirmation, then clears and reloads', async () => {
        const grid = fakeGrid({displayField: 'name'}),
              rows = [{id: 1, name: 'A', permissionLevel: 50}, {id: 2, name: 'B', permissionLevel: 10}];

        assert.equal(await grid.deleteRecords(rows), true);
        assert.deepEqual(destroyed, [{entity: 'Group', destroy: [1]}]);
        // one allowed row: its name in the question
        assert.match(asked[0].message, /'A'/);
        assert.equal(grid.reloads, 1);
        assert.equal(grid.cleared, 1);
    });

    it('selects the row after the deleted selected rows and fires navigate with it', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}, {id: 4}],
              grid = fakeGrid({}, [rows[1], rows[2]], rows);

        assert.equal(await grid.deleteRecords([rows[1], rows[2]]), true);
        assert.deepEqual(grid.selectedAfter, [rows[3]]);
        assert.deepEqual(grid.fired, [['navigate', {record: rows[3], afterDelete: true}]]);
    });

    it('selects the row before when the last rows were deleted, nothing when none was selected', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}],
              grid = fakeGrid({}, [rows[2]], rows);

        await grid.deleteRecords([rows[2]]);
        assert.deepEqual(grid.selectedAfter, [rows[1]]);

        const other = fakeGrid({}, [], [{id: 1}, {id: 2}]);

        await other.deleteRecords([other.store.items[0]]);
        assert.equal(other.selectedAfter, null);
    });

    it('asks nothing when no row may be deleted, and nothing happens on "no"', async () => {
        const grid = fakeGrid({});

        assert.equal(await grid.deleteRecords([{id: 1, permissionLevel: 30}]), false);
        assert.equal(asked.length, 0);

        answer = false;
        assert.equal(await grid.deleteRecords([{id: 1}]), false);
        assert.equal(asked.length, 1);
        assert.equal(destroyed.length, 0);
        assert.equal(grid.reloads, 0);
    });

    it('does not reload when the server refuses', async () => {
        const grid = fakeGrid({});

        setError   = new Error('refused');
        // closed while the request ran: no error toast of a fake owner either
        client.set = async () => {
            grid.isDestroyed = true;
            throw setError
        };

        assert.equal(await grid.deleteRecords([{id: 1}]), false);
        assert.equal(grid.reloads, 0);
    });

    it('counts the rows of a multi delete and acts on the selection of a selected row', async () => {
        const a = {id: 1}, b = {id: 2}, c = {id: 3},
              grid = fakeGrid({}, [a, b]);

        assert.deepEqual(grid.recordsWith(a), [a, b]);
        assert.deepEqual(grid.recordsWith(c), [c]);

        await grid.deleteRecords(grid.recordsWith(a));
        assert.match(asked[0].message, /2/);
        assert.deepEqual(destroyed[0].destroy, [1, 2]);
    });

    it('offers "Delete" in the toolbar menu only when a selected row may be deleted', () => {
        assert.equal(fakeGrid({}, [{id: 1, permissionLevel: 30}]).deleteSelectedMenuItem().disabled, true);
        assert.equal(fakeGrid({}, [{id: 1, permissionLevel: 30}, {id: 2, permissionLevel: 40}]).deleteSelectedMenuItem().disabled, false);
    });

    it('destroyEntities() does nothing without records', async () => {
        assert.equal(await destroyEntities({appName: 'test', windowId: 1}, 'Group', []), false);
        assert.equal(asked.length, 0);
    });
});
