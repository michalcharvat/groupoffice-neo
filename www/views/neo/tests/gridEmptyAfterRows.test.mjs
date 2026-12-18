// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: GridPanel}  = await import('../src/grid/GridPanel.mjs'),
      {default: Store}      = await import('../node_modules/neo.mjs/src/data/Store.mjs'),
      {setDataAndFireLoad}  = await import('../src/data/setData.mjs');

// templates.spec: a search without a match left 'mail copy' text in the grid's DOM. Those were the pool rows,
// hidden (display none) with their old text, and the empty text is CSS (data-empty-text), not DOM text
describe('GO.grid.GridPanel emptied after it showed rows', () => {
    let getComponent, domEvents, domAccess, panel;

    beforeEach(async () => {
        getComponent     = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        Neo.main ??= {};
        domEvents = Neo.main.DomEvents;
        domAccess = Neo.main.DomAccess;
        Neo.main.DomEvents ??= {registerPreventDefaultTargets: async () => {}};
        Neo.main.DomAccess = {...domAccess, scrollTo: async () => {}};

        panel = Neo.create(GridPanel, {
            appName: 'test',
            columns: [{dataField: 'name', text: 'Name'}],
            store  : {module: Store, keyProperty: 'id', model: {fields: [{name: 'id'}, {name: 'name'}]}}
        });
        await settle();

        // as mounted: a viewport with room for rows and a body with a measured column
        panel.view.availableHeight  = 300;
        panel.body._containerWidth  = 500;
        panel.body.columnPositions.add({dataField: 'name', width: 100, x: 0});
        panel.body.mountedColumns   = [0, 0]
    });

    afterEach(() => {
        try {
            panel?.destroy()
        } finally {
            panel              = null;
            Neo.getComponent   = getComponent;
            Neo.main.DomEvents = domEvents;
            Neo.main.DomAccess = domAccess
        }
    });

    const settle = () => new Promise(resolve => setTimeout(resolve, 0)),
          // a row with a record or without display none would show something
          shown  = () => panel.body.items.filter(row => row.record || row.vdom.style?.display !== 'none'),
          // a row that shows its record
          bound  = () => panel.body.items.filter(row => row.record && row.vdom.style?.display !== 'none');

    it('hides every pool row and shows the empty text once a load brings no records', async () => {
        setDataAndFireLoad(panel.store, [1, 2, 3].map(id => ({id, name: 'row ' + id})));
        await settle();

        assert.equal(bound().length, 3, 'the rows rendered');
        assert.equal(panel.vdom['data-empty-text'] ?? null, null);

        setDataAndFireLoad(panel.store, []);
        await settle();

        assert.deepEqual(shown(), [], 'no row shows a record');
        assert.equal(panel.vdom['data-empty-text'], 'No items found');
        assert.ok(panel.cls.includes('go-grid-empty'));

        // and back: a match renders its row, the empty text goes
        setDataAndFireLoad(panel.store, [{id: 2, name: 'row 2'}]);
        await settle();

        assert.deepEqual(bound().map(row => row.record.name), ['row 2']);
        assert.deepEqual(shown(), bound(), 'the other rows stay hidden');
        assert.equal(panel.cls.includes('go-grid-empty'), false)
    })
});

// Codex on card 20261218-015404: a body exactly one row high made neo's View count 0 availableRows
// (ceil(height / rowHeight) - 1); createViewData() returns at 0, so an empty load left the old row shown
describe('GO.grid.GridPanel one row high', () => {
    let getComponent, domEvents, domAccess, panel;

    beforeEach(async () => {
        getComponent     = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        Neo.main ??= {};
        domEvents = Neo.main.DomEvents;
        domAccess = Neo.main.DomAccess;
        Neo.main.DomEvents ??= {registerPreventDefaultTargets: async () => {}};
        Neo.main.DomAccess = {...domAccess, scrollTo: async () => {}};

        panel = Neo.create(GridPanel, {
            appName: 'test',
            columns: [{dataField: 'name', text: 'Name'}],
            store  : {module: Store, keyProperty: 'id', model: {fields: [{name: 'id'}, {name: 'name'}]}}
        });
        await settle();

        panel.view.availableHeight  = panel.view.rowHeight;
        panel.body._containerWidth  = 500;
        panel.body.columnPositions.add({dataField: 'name', width: 100, x: 0});
        panel.body.mountedColumns   = [0, 0]
    });

    afterEach(() => {
        try {
            panel?.destroy()
        } finally {
            panel              = null;
            Neo.getComponent   = getComponent;
            Neo.main.DomEvents = domEvents;
            Neo.main.DomAccess = domAccess
        }
    });

    const settle = () => new Promise(resolve => setTimeout(resolve, 0)),
          shown  = () => panel.body.items.filter(row => row.record || row.vdom.style?.display !== 'none'),
          bound  = () => panel.body.items.filter(row => row.record && row.vdom.style?.display !== 'none');

    it('renders its row and hides it once a load brings no records', async () => {
        assert.ok(panel.view.availableRows >= 1, 'the one row counts');

        setDataAndFireLoad(panel.store, [{id: 1, name: 'row 1'}]);
        await settle();

        assert.deepEqual(bound().map(row => row.record.name), ['row 1']);

        setDataAndFireLoad(panel.store, []);
        await settle();

        assert.deepEqual(shown(), [], 'no stale row');
        assert.equal(panel.vdom['data-empty-text'], 'No items found')
    })
});
