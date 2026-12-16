// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Grid} = await import('../src/grid/GridPanel.mjs');

const proto = Grid.prototype;

/**
 * @summary A body stand-in with neo's default getRowClass() and an empty row pool.
 * @returns {Object}
 */
function body() {
    const item = {
        items        : [],
        getRowClass  : () => ['neo-grid-row'],
        isEditorEvent: () => false,
        createRowPool: () => null,
        renderWindow : () => false,
        // neo 14.2: the view renders the rows of its bodies
        view         : {createViewData() {item.repaints = (item.repaints || 0) + 1}}
    };

    return item
}

describe('GO.grid.GridPanel rowCls', () => {
    it('adds the classes of rowCls to every body and reads it on each render', () => {
        const record = {id: 1, conflict: true},
              grid   = {rowCls: (rec, index) => rec.conflict ? ['go-conflict', index === 0 && 'go-first'] : 'go-ok', groupRow() {}},
              bodies = [body(), body(), body()];   // locked start, center, locked end (row ⋮)

        bodies.forEach(item => proto.groupBody.call(grid, item));

        bodies.forEach(item => assert.deepEqual(item.getRowClass(record, 0), ['neo-grid-row', 'go-conflict', 'go-first']));

        // a record change renders the row again: the new value counts
        record.conflict = false;
        assert.deepEqual(bodies[2].getRowClass(record, 3), ['neo-grid-row', 'go-ok'])
    });

    it('keeps neo\'s classes when rowCls returns nothing or is not set', () => {
        const grid = {rowCls: () => null, groupRow() {}},
              item = body();

        proto.groupBody.call(grid, item);
        assert.deepEqual(item.getRowClass({id: 1}, 0), ['neo-grid-row']);

        grid.rowCls = null;
        assert.deepEqual(item.getRowClass({id: 1}, 0), ['neo-grid-row']);
        assert.deepEqual(item.getRowClass(null, 0), ['neo-grid-row'])
    });

    it('wraps a body once', () => {
        const grid = {rowCls: () => 'go-x', groupRow() {}},
              item = body();

        proto.groupBody.call(grid, item);
        proto.groupBody.call(grid, item);
        assert.deepEqual(item.getRowClass({id: 1}, 0), ['neo-grid-row', 'go-x'])
    });

    it('hooks a body that locking a column adds later', () => {
        const grid   = {rowCls: () => 'go-x', groupRow() {}, groupBody: proto.groupBody},
              center = body(),
              end    = body();

        grid.view = {
            bodies: [center],
            updateBodies() {
                this.bodies = [center, end]
            }
        };

        proto.hookBodies.call(grid);
        grid.view.updateBodies();

        assert.deepEqual(end.getRowClass({id: 1}, 0), ['neo-grid-row', 'go-x'])
    });

    it('repaints rows that rendered before the hook', () => {
        const grid  = {rowCls: () => 'go-x', groupRow() {}},
              empty = body(),
              shown = body();

        shown.items = [{record: {id: 1}}];

        proto.groupBody.call(grid, empty);
        proto.groupBody.call(grid, shown);

        assert.equal(empty.repaints, undefined);
        assert.equal(shown.repaints, 1)
    });
});
