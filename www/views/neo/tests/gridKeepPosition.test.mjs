// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: GridPanel}  = await import('../src/grid/GridPanel.mjs'),
      {default: Store}      = await import('../node_modules/neo.mjs/src/data/Store.mjs'),
      {default: JmapStore}  = await import('../src/data/JmapStore.mjs'),
      {default: client}     = await import('../src/jmap/Client.mjs'),
      {setDataAndFireLoad}  = await import('../src/data/setData.mjs');

describe('GO.grid.View refresh load', () => {
    const model   = {fields: [{name: 'id'}, {name: 'name'}]},
          columns = [{dataField: 'name', text: 'Name'}],
          rows    = () => [1, 2, 3].map(id => ({id, name: 'row ' + id}));
    let getComponent, domEvents, domAccess, panel, scrolls;

    beforeEach(async () => {
        getComponent     = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        Neo.main ??= {};
        domEvents = Neo.main.DomEvents;
        domAccess = Neo.main.DomAccess;
        Neo.main.DomEvents ??= {registerPreventDefaultTargets: async () => {}};
        scrolls = 0;
        // neo's scroll to the top after a load
        Neo.main.DomAccess = {...domAccess, scrollTo: async () => {scrolls++}};

        panel = Neo.create(GridPanel, {appName: 'test', columns, store: {module: Store, keyProperty: 'id', model}});
        await new Promise(resolve => setTimeout(resolve, 0));

        // as rendered: the scroll to the top runs for a mounted view only
        panel.view.mounted = true;
        panel.view.scrollToOffset = () => {scrolls++};
        setDataAndFireLoad(panel.store, rows())
    });

    afterEach(() => {
        panel.destroy();
        Neo.getComponent   = getComponent;
        Neo.main.DomEvents = domEvents;
        Neo.main.DomAccess = domAccess
    });

    const settle = () => new Promise(resolve => setTimeout(resolve, 0)),
          select = id => panel.view.selectionModel.selectRow(panel.body.getRecordId(panel.store.get(id)), true),
          selectedIds = () => panel.view.selectionModel.selectedRows.map(rowId => panel.view.selectionModel.getRowRecord(rowId)?.id);

    it('keeps the scroll position and the selected row over a refresh (keepCount) load', async () => {
        assert.equal(panel.view.constructor.config.className, 'GO.grid.View');
        select(2);
        await settle();
        scrolls = 0;

        const oldRowId = panel.view.selectionModel.selectedRows[0];

        panel.store.fire('beforeLoad', {});
        setDataAndFireLoad(panel.store, rows().map(row => ({...row, name: row.name + ' read'})), {}, true);
        await settle();

        assert.equal(scrolls, 0, 'no scroll to the top');
        assert.deepEqual(selectedIds(), [2], 'the same record stays selected');
        assert.notEqual(panel.view.selectionModel.selectedRows[0], oldRowId, 'by the id of its new row');
        assert.equal(panel.store.keepPosition, false, 'the flag lasts for the load event only')
    });

    it('leaves a selected row the refresh removed as it was (deleteRecords() picks the next row)', async () => {
        select(2);

        const oldRowId = panel.view.selectionModel.selectedRows[0];

        panel.store.fire('beforeLoad', {});
        setDataAndFireLoad(panel.store, rows().filter(row => row.id !== 2), {}, true);
        await settle();

        assert.deepEqual(panel.view.selectionModel.selectedRows, [oldRowId])
    });

    it('remaps a selected row a local filter hides during the refresh', async () => {
        select(2);
        panel.store.filters = [{property: 'id', operator: '!==', value: 2}];
        panel.store.fire('beforeLoad', {});
        // changed data: equal data keeps the records and their row ids
        setDataAndFireLoad(panel.store, rows().map(row => ({...row, name: row.name + ' read'})), {}, true);
        panel.store.filters = [];
        await settle();

        assert.deepEqual(selectedIds(), [2])
    });

    it('moves the range anchor of a multi select grid to the reloaded row', async () => {
        panel.destroy();
        panel = Neo.create(GridPanel, {appName: 'test', columns, multiSelect: true, store: {module: Store, keyProperty: 'id', model}});
        await new Promise(resolve => setTimeout(resolve, 0));
        setDataAndFireLoad(panel.store, rows());

        const sm = panel.view.selectionModel;

        sm.anchorId = panel.body.getRecordId(panel.store.get(3));
        sm.setSelection([sm.anchorId]);

        const oldAnchor = sm.anchorId;

        panel.store.fire('beforeLoad', {});
        setDataAndFireLoad(panel.store, rows().map(row => ({...row, name: row.name + ' read'})), {}, true);

        assert.notEqual(sm.anchorId, oldAnchor);
        assert.equal(sm.anchorId, panel.body.getRecordId(panel.store.get(3)));
        assert.deepEqual(selectedIds(), [3])
    });

    it('a header drag (neo 14.2: columns.moveHeaders()) keeps the new column order', async () => {
        panel.destroy();
        panel = Neo.create(GridPanel, {appName: 'test', columns: [...columns, {dataField: 'id', text: 'ID'}], store: {module: Store, keyProperty: 'id', model}});
        await settle();

        let synced = 0;
        panel.syncColumnOrder = () => synced++;
        panel.columns.moveHeaders({fromField: 'id', toField: 'name'});

        assert.deepEqual(panel.columns.items.map(column => column.dataField), ['id', 'name']);
        assert.ok(panel.columnOrderTimer, 'the order sync is scheduled');
        await new Promise(resolve => setTimeout(resolve, 150));
        assert.equal(synced, 1)
    });

    it('still scrolls to the top on another load', async () => {
        scrolls = 0;
        panel.store.fire('beforeLoad', {});
        setDataAndFireLoad(panel.store, rows().reverse());
        await settle();

        assert.equal(scrolls, 1)
    });
});

describe('JmapStore refresh load', () => {
    let queryGet, store, flags;

    beforeEach(async () => {
        queryGet        = client.queryGet;
        client.queryGet = async () => ({list: [{id: '1'}, {id: '2'}], total: 2});
        store = Neo.create(JmapStore, {entity: 'Contact', autoLoad: false, model: {fields: [{name: 'id'}]}});
        flags = [];
        store.on('load', () => flags.push(store.keepPosition));
        await store.load()
    });

    afterEach(() => {
        store.destroy();
        client.queryGet = queryGet
    });

    it('marks a keepCount load of the same query as a refresh', async () => {
        flags = [];
        await store.load({keepCount: true});
        assert.ok(flags.length && flags.every(Boolean), String(flags));
        assert.equal(store.keepPosition, false)
    });

    it('does not mark a plain load or a keepCount load of another query', async () => {
        flags = [];
        await store.load();
        store.jmapFilter = {text: 'x'};
        await store.load({keepCount: true});
        assert.ok(flags.length && !flags.some(Boolean), String(flags))
    });
});
