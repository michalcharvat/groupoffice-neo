// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: EntityListPanel, EntityListStore, listFilter, storeFilter} = await import('../src/systemsettings/EntityListPanel.mjs'),
      {default: ActionTable}                 = await import('../src/list/ActionTable.mjs'),
      {default: client}                      = await import('../src/jmap/Client.mjs');

const proto = EntityListPanel.prototype;

/**
 * A stand-in for an EntityListPanel: its JmapStore a recording object, the class methods on it
 */
function fakePanel(config = {}) {
    const panel = {
              entity    : 'TestEntity',
              jmapSort  : [],
              jmapFilter: null,
              listStore : {loads: 0, load() {this.loads++; return Promise.resolve([])}},
              ...config
          };

    ['load', 'onSort', 'applySearch', 'onGridChange', 'createToolbarItems'].forEach(name => panel[name] = proto[name]);
    return panel
}

describe('GO.systemsettings.EntityListPanel search and sort', () => {
    it('ANDs the search with jmapFilter, either alone otherwise (listFilter, for own queries)', () => {
        assert.equal(listFilter(null, null), undefined);
        assert.deepEqual(listFilter({a: 1}, null), {a: 1});
        assert.deepEqual(listFilter(null, {text: 'x'}), {text: 'x'});
        assert.deepEqual(listFilter({a: 1}, {text: 'x'}), {operator: 'AND', conditions: [{a: 1}, {text: 'x'}]});
    });

    it('puts the toolbar search into the store filter as an AND group', () => {
        const group = {operator: 'AND', conditions: [{name: ['x']}]};

        assert.deepEqual(storeFilter(null), {});
        assert.deepEqual(storeFilter({a: 1}, {text: undefined, search: undefined}), {a: 1});
        // a key of the fixed filter named like the search stays
        assert.deepEqual(storeFilter({text: 'fixed'}, {text: 'abc'}), {text: 'fixed', goSearch: {operator: 'AND', conditions: [{text: 'abc'}]}});
        assert.deepEqual(storeFilter({a: 1}, {search: group}), {a: 1, goSearch: {operator: 'AND', conditions: [group]}});
        assert.deepEqual(storeFilter(group), {goFilter: group});
    });

    it('loads the store with jmapFilter, the search when searchable, and jmapSort', async () => {
        const panel = fakePanel({jmapFilter: {userId: 2}, searchable: true});

        await panel.applySearch({text: 'abc'});
        assert.deepEqual(panel.listStore.jmapFilter, {userId: 2, goSearch: {operator: 'AND', conditions: [{text: 'abc'}]}});

        // a subclass changed its filter: the next load takes it
        panel.jmapFilter = {userId: 3};
        panel.searchable = false;
        await panel.load();
        assert.deepEqual(panel.listStore.jmapFilter, {userId: 3});
        assert.equal(panel.listStore.loads, 2);
        assert.deepEqual(fakePanel({searchable: true}).createToolbarItems(), []);
    });

    it('a header sort becomes the jmapSort of the next query', async () => {
        const panel = fakePanel();

        await panel.onSort([{property: 'name', isAscending: false}]);

        assert.deepEqual(panel.jmapSort, [{property: 'name', isAscending: false}]);
        assert.deepEqual(panel.listStore.jmapSort, [{property: 'name', isAscending: false}]);
    });

    it('a load before the grid exists runs once the table made its grid; none without entity', async () => {
        const store = fakePanel().listStore,
              panel = fakePanel({listStore: null, getReference: () => null});

        await panel.load();
        assert.equal(panel.loadPending, true);

        panel.listStore = store;
        await panel.onGridChange();
        assert.equal(store.loads, 1);
        assert.equal(panel.loadPending, false);

        const none = fakePanel({entity: null, listStore: null});
        await none.load();
        assert.equal(none.loadPending, false);
    });
});

describe('GO.systemsettings.EntityListStore', () => {
    const queryGet = client.queryGet;
    let store;

    afterEach(() => {
        client.queryGet = queryGet;
        store?.destroy()
    });

    it('prepare() changes the queried entities before they become rows, on load and loadMore', async () => {
        client.queryGet = async (entity, {position}) => ({list: [{id: String(position + 1)}], total: 2});
        store = Neo.create(EntityListStore, {
            entity    : 'TestEntity',
            autoLoad  : false,
            scrollLoad: true,
            pageSize  : 1,
            model     : {fields: [{name: 'id'}, {name: 'label'}]},
            prepare   : async list => list.map(e => ({...e, label: 'n' + e.id}))
        });

        await store.load();
        await store.loadMore();
        assert.deepEqual(store.items.map(r => r.label), ['n1', 'n2']);
    });
});

describe('GO.systemsettings.EntityListPanel paging (GO 26 ScrollLoader: pages of 40 on an autoHeight grid)', () => {
    const queryGet = client.queryGet;
    let store, calls, rows;

    afterEach(() => {
        client.queryGet = queryGet;
        store?.destroy()
    });

    // a server of `rows` that sorts and filters: each query is recorded
    function serve() {
        client.queryGet = async (entity, {position = 0, limit, sort, filter}) => {
            calls.push({position, limit, sort: sort?.[0]?.property ? (sort[0].isAscending === false ? '-' : '') + sort[0].property : null});
            // the store sends the search as a condition of its JMAP filter
            const text = JSON.stringify(filter || {}).match(/"text":"([^"]*)"/)?.[1];
            let list = rows.filter(r => !text || r.name.includes(text));
            sort?.[0]?.isAscending === false && (list = [...list].reverse());
            return {list: list.slice(position, limit ? position + limit : undefined), total: list.length}
        }
    }

    // the store bound to an ActionTable stand-in: its onStoreLoad() asks for the next page
    function boundStore() {
        const table = {
            // neo drops a listener whose scope has no id
            id         : 'test-table',
            jmapStore  : {},
            recordMap  : new Map(),
            settingRows: false,
            showSort() {},
            fire() {},
            onStoreLoad : ActionTable.prototype.onStoreLoad,
            loadNextPage: ActionTable.prototype.loadNextPage
        };

        store = Neo.create(EntityListStore, {
            entity    : 'TestEntity',
            autoLoad  : false,
            scrollLoad: true,
            pageSize  : 2,
            model     : {fields: [{name: 'id'}, {name: 'name'}, {name: 'label'}]},
            prepare   : async list => list.map(e => ({...e, label: 'p' + e.id}))
        });
        table.grid = {store, refreshRows() {}, fitToRows: count => table.fitted = count};
        ActionTable.prototype.bindStore.call(table);
        return table
    }

    const idle = async () => {
        for (let i = 0; i < 100 && (store.isLoading || store.hasMore()); i++) {
            await new Promise(resolve => setTimeout(resolve, 2))
        }
    };

    beforeEach(() => {
        calls = [];
        rows  = Array.from({length: 5}, (v, i) => ({id: String(i + 1), name: 'row' + (i + 1)}));
        serve()
    });

    it('the panel\'s store pages by 40 (scrollLoad) and change reloads keep the loaded count', async () => {
        const src = (await import('node:fs')).readFileSync(new URL('../src/systemsettings/EntityListPanel.mjs', import.meta.url), 'utf8');

        assert.match(src, /scrollLoad: true,\s*pageSize  : 40/);

        const panel = fakePanel(),
              opts  = [];

        panel.listStore.load = o => (opts.push(o), Promise.resolve([]));
        await panel.load({keepCount: true});
        await panel.load();
        assert.deepEqual(opts, [{keepCount: true}, undefined]);
    });

    it('a grid sized to its rows loads page after page until all are there; prepare() runs per page', async () => {
        boundStore();

        await store.load();
        await idle();

        assert.deepEqual(calls.map(c => [c.position, c.limit]), [[0, 2], [2, 2], [4, 2]]);
        assert.deepEqual(store.items.map(r => r.label), ['p1', 'p2', 'p3', 'p4', 'p5']);
        assert.equal(store.hasMore(), false);
    });

    it('sort and search query the server from the first page, then page on', async () => {
        boundStore();
        await store.load();
        await idle();
        calls = [];

        store.jmapSort = [{property: 'name', isAscending: false}];
        await store.load();
        await idle();
        assert.deepEqual(calls.map(c => [c.position, c.sort]), [[0, '-name'], [2, '-name'], [4, '-name']]);
        assert.deepEqual(store.items.map(r => r.id), ['5', '4', '3', '2', '1']);

        calls = [];
        store.jmapFilter = {goSearch: {operator: 'AND', conditions: [{text: 'row'}]}};
        rows.push({id: '6', name: 'other'});
        await store.load();
        await idle();
        assert.equal(calls[0].position, 0);
        assert.equal(store.count, 5);
    });

    it('a change reload and a push with two pages loaded query them in one go (keepCount)', async () => {
        boundStore();

        // two pages, then the chain is held back
        store.pageSize = 2;
        rows.push(...Array.from({length: 4}, (v, i) => ({id: String(i + 6), name: 'more' + i})));
        const hasMore = store.hasMore;
        store.hasMore = function () {return this.count < 4 && hasMore.call(this)};
        await store.load();
        await idle();
        await store.loadMore();
        assert.equal(store.count, 4);
        calls = [];

        rows[0] = {id: '1', name: 'renamed'};
        await store.load({keepCount: true});
        assert.deepEqual(calls.map(c => [c.position, c.limit]), [[0, 4]]);
        assert.equal(store.get('1').name, 'renamed');

        // another admin added a row: the push reload keeps the four
        calls = [];
        rows.unshift({id: '0', name: 'row0'});
        await store.pushReload();
        assert.deepEqual(calls[0], {position: 0, limit: 4, sort: null});
        assert.deepEqual(store.items.map(r => r.id), ['0', '1', '2', '3']);
    });

    it('asks for no page while one loads, when the store has all, or twice for one position', () => {
        let more = 0;
        const grid  = {refreshRows() {}, fitToRows() {}, store: {items: [], loadGeneration: 1, loadedCount: () => 40, hasMore: () => true, isLoading: true, loadMore: () => (more++, Promise.resolve())}},
              table = {jmapStore: {}, grid, recordMap: new Map(), showSort() {}, fire() {}, loadNextPage: ActionTable.prototype.loadNextPage};

        ActionTable.prototype.onStoreLoad.call(table);
        grid.store.isLoading = false;
        grid.store.hasMore   = () => false;
        ActionTable.prototype.onStoreLoad.call(table);
        assert.equal(more, 0);
        grid.store.hasMore = () => true;
        ActionTable.prototype.onStoreLoad.call(table);
        assert.equal(more, 1);
        // the page brought nothing: no second request for position 40; a new load asks again
        ActionTable.prototype.onStoreLoad.call(table);
        assert.equal(more, 1);
        grid.store.loadGeneration = 2;
        ActionTable.prototype.onStoreLoad.call(table);
        assert.equal(more, 2);
    });

    it('a query whose total promises more than its pages hold stops after one empty page', async () => {
        client.queryGet = async (entity, {position = 0, limit}) => (calls.push({position, limit}), {list: rows.slice(position, position + limit), ids: rows.slice(position, position + limit).map(r => r.id), total: 9});
        boundStore();

        await store.load();
        await new Promise(resolve => setTimeout(resolve, 50));

        // 0, 2, 4 (one row), then position 5 (empty) once
        assert.deepEqual(calls.map(c => c.position), [0, 2, 4, 5]);
    });

    it('records set by hand query nothing (no page during loadRows())', async () => {
        const table = boundStore();

        Object.assign(table, {
            records : [{id: 1, name: 'own'}],
            columns : [{text: 'Name', field: 'name'}],
            toRows  : ActionTable.prototype.toRows,
            loadRows: ActionTable.prototype.loadRows
        });
        await store.load();
        await idle();
        calls = [];

        table.loadRows();
        await new Promise(resolve => setTimeout(resolve, 30));
        assert.deepEqual(calls, []);
    });

    it('authDomains: read again once a load has all its pages (not per page, not twice)', () => {
        let reloads = 0, more = true;
        const reload = client.reloadAuthDomains,
              store  = {loadGeneration: 1, count: 40, hasMore: () => more},
              panel  = {authDomains: true, listStore: store, onRowsLoaded: proto.onRowsLoaded};

        client.reloadAuthDomains = () => (reloads++, Promise.resolve());

        try {
            panel.onRowsLoaded();
            more = false;
            store.count = 41;
            // the last page fires load and loadMore
            panel.onRowsLoaded();
            panel.onRowsLoaded();
            assert.equal(reloads, 1);
            // a push reload
            store.loadGeneration = 2;
            panel.onRowsLoaded();
            assert.equal(reloads, 2);
        } finally {
            client.reloadAuthDomains = reload
        }
    });
});

describe('GO.list.ActionTable header sorting', () => {
    it('sorts a sortable column by its field or the given property', () => {
        assert.equal(ActionTable.sortProperty({field: 'name', sortable: true}), 'name');
        assert.equal(ActionTable.sortProperty({field: 'userId', sortable: 'userName'}), 'userName');
        assert.equal(ActionTable.sortProperty({field: 'name'}), null);
    });

    it('a click sorts ascending, the same column again reverses', () => {
        assert.deepEqual(ActionTable.nextSort([], 'name'), [{property: 'name', isAscending: true}]);
        assert.deepEqual(ActionTable.nextSort([{property: 'name', isAscending: true}], 'name'), [{property: 'name', isAscending: false}]);
        assert.deepEqual(ActionTable.nextSort([{property: 'name', isAscending: false}], 'name'), [{property: 'name', isAscending: true}]);
        assert.deepEqual(ActionTable.nextSort([{property: 'name', isAscending: false}], 'code'), [{property: 'code', isAscending: true}]);
        // JMAP default: an omitted isAscending is ascending, so the first click reverses
        assert.deepEqual(ActionTable.nextSort([{property: 'name'}], 'name'), [{property: 'name', isAscending: false}]);
    });

});

describe('GO.list.ActionTable on a GridPanel', () => {
    const plain = record => record,
          noop  = () => {};

    it('maps columns: flex, align end, cls, hidden (offered in the chooser), check, render text', () => {
        const columns = ActionTable.gridColumns([
                  {text: 'ID', field: 'id', hidden: true},
                  {text: 'Name', field: 'name', flex: true},
                  {text: 'Rate', field: 'rate', align: 'end', cls: ['x']},
                  {text: 'On', field: 'on', type: 'check'},
                  {text: '', render: r => r.name + '!'},
                  {text: 'Again', field: 'name'}
              ], [], {plain, action: noop}),
              [id, name, rate, on, rendered, again] = columns;

        assert.deepEqual([id.hidden, id.hideable], [true, true]);
        // the first shown column can't be hidden
        assert.deepEqual([name.hideable, name.flex, name.width], [false, 1, 400]);
        assert.deepEqual([rate.cellAlign, rate.cellCls], ['right', ['x']]);
        assert.equal(on.type, 'check');
        // a column without field, or a second one on a field, gets its own dataField
        assert.equal(rendered.dataField, 'goColumn4');
        assert.equal(again.dataField, 'goColumn5');

        // a check column keeps its field, also after a text column on it
        const [text, check] = ActionTable.gridColumns([{text: 'State', field: 'on'}, {text: 'On', field: 'on', type: 'check'}], [], {plain, action: noop});

        assert.deepEqual([text.dataField, check.dataField], ['goColumn0', 'on']);
        assert.deepEqual(rendered.renderer({record: {name: 'A'}}), {text: 'A!'});
        // text, never HTML
        assert.deepEqual(name.renderer({record: {name: '<b>'}}), {text: '<b>'});
        assert.equal(name.renderer({record: {name: null}}), '');
    });

    it('maps actions onto action columns with hidden and disabled per record', () => {
        const fired = [],
              [col] = ActionTable.gridColumns([], [{action: 'del', icon: 'delete', tooltip: 'Delete', disabled: r => r.locked, hidden: r => r.gone}],
                  {plain, action: (...args) => fired.push(args)}),
              grid  = {id: 'g', store: {getKey: r => r.id}};

        assert.equal(col.dataField, 'goAction-del');
        assert.equal(col.renderer({record: {id: 1, gone: true}, gridContainer: grid}), '');
        assert.ok(col.renderer({record: {id: 1, locked: true}, gridContainer: grid}).includes(' disabled'));
        assert.ok(col.renderer({record: {id: 2}, gridContainer: grid}).includes('id="g__goAction-del__2"'));

        col.goActionHandler({id: 2}, grid, 'g__goAction-del__2');
        assert.deepEqual(fired, [['del', {id: 2}, 'g__goAction-del__2']]);
    });

    /**
     * An ActionTable stand-in: its configs, a recording grid, the class methods on it
     */
    function fakeTable(config = {}) {
        const fired = [],
              table = {
                  loadNextPage: ActionTable.prototype.loadNextPage,
                  keyProperty: 'id',
                  columns    : [],
                  records    : [],
                  sort       : [],
                  deleteKey  : false,
                  recordMap  : new Map(),
                  fire       : (name, data) => fired.push([name, data]),
                  fired,
                  ...config
              };

        ['getRecord', 'plainRecord', 'loadRows', 'toRows', 'onStoreLoad', 'showSort', 'onAfterEdit', 'onHeaderSort', 'onDeleteKey', 'onRowDoubleClick', 'phoneConfig', 'columnsTile']
            .forEach(name => table[name] = ActionTable.prototype[name]);
        table.grid = {
            store      : {hasMore: () => false, items: [], set data(rows) {this.items = this.rows = rows}, getKey: row => row.goRowKey, on() {}, un() {}, fire() {}, clear() {this.items = []}, add(rows) {this.items = this.rows = rows}, rows: []},
            refreshRows: () => table.refreshed = true,
            fitToRows  : count => table.fitted = count,
            syncSortCss: sorters => table.arrows = sorters,
            allColumns : ActionTable.gridColumns(table.columns, [], {plain: r => r, action: () => {}})
        };
        return table
    }

    it('puts the records into the grid by key, fitted, and fires check, deleteKey, rowDoubleClick with them', () => {
        const records = [{id: 7, name: 'A', on: false}, {id: 8, name: 'B', on: true}, {id: 7, name: 'dup'}],
              table   = fakeTable({deleteKey: true, columns: [{text: 'Name', field: 'name'}, {text: 'On', field: 'on', type: 'check'}], records});

        table.loadRows();

        // a taken key gets a unique one: every record has a row
        assert.deepEqual(table.grid.store.rows, [{goRowKey: '7', name: 'A', on: false}, {goRowKey: '8', name: 'B', on: true}, {goRowKey: '7#2', name: 'dup', on: null}]);
        assert.equal(table.fitted, 3);
        assert.equal(table.refreshed, true);
        assert.equal(table.getRecord(7), records[0]);

        table.onAfterEdit({record: {goRowKey: '7'}, dataField: 'on', value: true});
        table.onDeleteKey({records: [{goRowKey: '8'}]});
        table.onRowDoubleClick({record: {goRowKey: '7'}});

        assert.deepEqual(table.fired, [
            ['check', {record: records[0], field: 'on', checked: true}],
            ['deleteKey', {record: records[1]}],
            ['rowDoubleClick', {record: records[0]}]
        ]);
        // the caller's record got the value
        assert.equal(records[0].on, true);

        table.records = [];
        table.loadRows();
        assert.deepEqual(table.grid.store.rows, []);
        assert.equal(table.fitted, 1);
    });

    it('jmapStore: queried pages become rows by id, records are the loaded ones; records set by hand stop push reloads', () => {
        const table = fakeTable({jmapStore: {entity: 'TestEntity'}, columns: [{text: 'Name', field: 'name'}]}),
              page1 = [{id: 7, name: 'A', extra: 1}],
              page2 = [{id: 8, name: 'B'}];

        // toRecords of each page: the earlier pages keep their records
        table.grid.store.items = [...table.toRows(page1, false), ...table.toRows(page2, false)];
        table.onStoreLoad();

        assert.equal(table._records.length, 2);
        assert.equal(table._records[0], page1[0]);
        assert.equal(table.fitted, 2);
        assert.deepEqual(table.fired, [['load', {records: [page1[0], page2[0]]}]]);

        // a reload without row 8: its record is forgotten
        table.grid.store.items = table.toRows(page1, false);
        table.onStoreLoad();
        assert.equal(table.getRecord(8), null);
        assert.deepEqual(table._records, [page1[0]]);

        // a JmapStore unless the config names its own class
        const config = ActionTable.prototype.gridConfig.call({...table, columns: [], actions: [], rowCls: null});
        assert.equal(config.store.module.prototype.className, 'GO.data.JmapStore');
        assert.equal(config.store.entity, 'TestEntity');

        table.records = [{id: 9, name: 'own'}];
        table.grid.store.isLoaded = true;
        table.loadRows();
        assert.equal(table.grid.store.isLoaded, false);
    });

    it('fires no deleteKey without deleteKey', () => {
        const table = fakeTable({records: [{id: 7}]});

        table.loadRows();
        table.onDeleteKey({records: [{goRowKey: '7'}]});
        assert.deepEqual(table.fired, []);
    });

    it('a sortable header fires sort with the next JMAP sort and shows its arrow; the rows stay', () => {
        const table = fakeTable({
            columns: [{text: 'Name', field: 'name', sortable: true}, {text: 'User', field: 'userId', sortable: 'userName'}, {text: 'Code', field: 'code'}],
            sort   : [{property: 'name', isAscending: false}]
        });

        table.showSort();
        assert.deepEqual(table.arrows, [{property: 'name', direction: 'DESC'}]);

        table.onHeaderSort({property: 'name'});
        table.onHeaderSort({property: 'userId'});
        table.onHeaderSort({property: 'code'});

        assert.deepEqual(table.fired, [
            ['sort', {sort: [{property: 'name', isAscending: true}]}],
            ['sort', {sort: [{property: 'userName', isAscending: true}]}]
        ]);

        table.showSort();
        assert.deepEqual(table.arrows, [{property: 'userId', direction: 'ASC'}]);
    });

    it('the header menu Sort descending on an unsorted column sorts descending', () => {
        const table = fakeTable({columns: [{text: 'Name', field: 'name', sortable: true}]});

        table.onHeaderSort({property: 'name', direction: 'DESC'});
        assert.deepEqual(table.fired, [['sort', {sort: [{property: 'name', isAscending: false}]}]]);
    });
});
