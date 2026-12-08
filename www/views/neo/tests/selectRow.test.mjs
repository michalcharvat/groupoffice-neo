// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {selectRow} from '../src/grid/selectRow.mjs';

function fakeGrid(rows) {
    const selected = [],
          grid     = {
              store  : {get: id => rows.find(row => String(row.id) === String(id))},
              view   : {
                  getRecordId   : record => record.id,
                  bodies        : [],
                  selectionModel: {
                      selectedRows: selected,
                      selectedCls : 'selected',
                      isSelectedRow: id => selected.includes(id),
                      selectRow    : id => selected.push(id),
                      deselectRow  : id => selected.splice(selected.indexOf(id), 1)
                  }
              },
              timeout: async () => grid.beforeSelect?.()
          };

    return grid
}

describe('GO.grid selectRow()', () => {
    it('selects a row of a store whose keyProperty is not id', async () => {
        const rows = [{code: 'a'}, {code: 'b'}],
              grid = fakeGrid(rows);
        let called = 0;

        grid.store.get        = key => rows.find(row => row.code === key);
        grid.store.getKey     = row => row.code;
        grid.view.getRecordId = row => row.code;
        let waits = 0;
        // the first wait selects, the next ends the repaint watch
        grid.timeout          = async () => ++waits > 1 && (grid.isDestroyed = true);

        await selectRow(grid, 'b', () => called++);
        assert.equal(called, 1);
        assert.deepEqual(grid.view.selectionModel.selectedRows, ['b']);
    });

    it('does not select again in a store the grid switched to during a repaint retry', async () => {
        const grid  = fakeGrid([{id: 2}]),
              other = {get: id => String(id) === '2' ? {id: 2} : null};
        let waits = 0;

        // the DOM row is never found: the loop deselects, waits 20 ms (the third wait) and selects again
        grid.timeout = async () => ++waits === 3 && (grid.store = other);

        await selectRow(grid, 2);
        assert.deepEqual(grid.view.selectionModel.selectedRows, []);
    });

    it('selects the row by its new row id when a load replaced the rows during the first wait', async () => {
        const rows = [{id: 2, rid: 'r1'}],
              grid = fakeGrid(rows);
        let waits = 0;

        grid.store.get       = id => rows.find(row => String(row.id) === String(id) || row.rid === id);
        grid.view.getRecordId = record => record.rid;
        grid.timeout          = async () => ++waits === 1 ? (rows[0] = {id: 2, rid: 'r2'}) : (grid.isDestroyed = true);

        await selectRow(grid, 'r1');
        assert.deepEqual(grid.view.selectionModel.selectedRows, ['r2']);
    });

    it('selects the row by its new row id when the user clicked it before a load replaced the rows', async () => {
        const rows = [{id: 1, rid: 'r1'}, {id: 2, rid: 'r2'}],
              grid = fakeGrid(rows);
        let waits = 0, called = 0;

        grid.store.items      = rows;
        grid.store.get        = id => rows.find(row => String(row.id) === String(id) || row.rid === id);
        grid.view.getRecordId = record => record.rid;
        // the user clicks the row, then a push load gives every row a new row id; the old one stays selected
        grid.timeout          = async () => {
            if (++waits === 1) {
                grid.view.selectionModel.selectedRows.push('r2');
                grid.view.selectionModel.anchorId = 'r2';
                rows.splice(0, 2, {id: 1, rid: 'r3'}, {id: 2, rid: 'r4'})
            } else {
                grid.isDestroyed = true
            }
        };

        await selectRow(grid, 2, () => called++);
        assert.equal(called, 1);
        assert.deepEqual(grid.view.selectionModel.selectedRows, ['r4']);
        assert.equal(grid.view.selectionModel.anchorId, 'r4');
    });

    it('keeps a click on the row selected before when a load replaced the rows during the wait', async () => {
        const rows = [{id: 1, rid: 'r1'}, {id: 2, rid: 'r2'}],
              grid = fakeGrid(rows);
        let called = 0;

        grid.view.selectionModel.selectedRows.push('r1');
        grid.store.items      = rows;
        grid.store.get        = id => rows.find(row => String(row.id) === String(id) || row.rid === id);
        grid.view.getRecordId = record => record.rid;
        // a push load gives new row ids, then the user clicks row 1 (its new row id) again
        grid.timeout          = async () => {
            rows.splice(0, 2, {id: 1, rid: 'r3'}, {id: 2, rid: 'r4'});
            grid.view.selectionModel.selectedRows.splice(0, 1, 'r3')
        };

        await selectRow(grid, 2, () => called++);
        assert.equal(called, 0);
        assert.deepEqual(grid.view.selectionModel.selectedRows, ['r3']);
    });

    it('selects nothing when the user clicked another row during the wait', async () => {
        const rows = [{id: 1}, {id: 2}],
              grid = fakeGrid(rows);
        let called = 0;

        grid.store.items  = rows;
        grid.beforeSelect = () => grid.view.selectionModel.selectedRows.push(1);

        await selectRow(grid, 2, () => called++);
        assert.equal(called, 0);
        assert.deepEqual(grid.view.selectionModel.selectedRows, [1]);
    });

    it('selects the row and calls onSelected', async () => {
        const grid = fakeGrid([{id: 2}]);
        let called = 0;

        // destroyed once selected: ends the watch loop
        await selectRow(grid, '2', () => {called++; grid.isDestroyed = true});
        assert.equal(called, 1);
        assert.deepEqual(grid.view.selectionModel.selectedRows, [2]);
    });

    it('stops without an error when the grid lost its store during a repaint wait', async () => {
        const grid = fakeGrid([{id: 2}]);
        let waits = 0;

        grid.timeout = async () => ++waits === 2 && (grid.store = null);

        await selectRow(grid, 2);
        assert.deepEqual(grid.view.selectionModel.selectedRows, [2]);
    });

    it('selects nothing when the grid got another store with a row of that id meanwhile', async () => {
        const grid = fakeGrid([{id: 2}]);
        let called = 0;

        grid.beforeSelect = () => grid.store = {get: id => String(id) === '2' ? {id: 2} : null};

        await selectRow(grid, 2, () => called++);
        assert.equal(called, 0);
        assert.deepEqual(grid.view.selectionModel.selectedRows, []);
    });
});
