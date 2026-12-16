// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import Store from '../node_modules/neo.mjs/src/data/Store.mjs';
import {setDataAndFireLoad} from '../src/data/setData.mjs';

setup({appConfig: {name: 'test'}});

const {default: Grid}              = await import('../src/grid/GridPanel.mjs'),
      {default: GridTrait}         = await import('../src/grid/GridTrait.mjs'),
      {default: SelectAllCheckbox} = await import('../src/grid/SelectAllCheckBox.mjs'),
      {default: CheckList}         = await import('../src/list/CheckList.mjs'),
      {default: JmapStore}         = await import('../src/data/JmapStore.mjs'),
      {rowStyle}                   = await import('../src/customfields/types.mjs'),
      {default: TableTitle}        = await import('../src/component/TableTitle.mjs');

const proto = Grid.prototype;

describe('GO.grid.GridTrait', () => {
    it('is mixed into the grid and the lists', () => {
        ['nextRecordAfter', 'selectNextAfterDelete', 'hasMoreRecords', 'selectAllRecords', 'allRecordsSelected'].forEach(name => {
            assert.equal(typeof proto[name], 'function', 'grid ' + name);
            assert.equal(typeof CheckList.prototype[name], 'function', 'list ' + name)
        });
        assert.equal(proto.nextRecordAfter, GridTrait.prototype.nextRecordAfter)
    });

    it('nextRecordAfter(): the row after the last deleted one, else the one before', () => {
        const items = [{id: 1}, {id: 2}, {id: 3}, {id: 4}],
              host  = {store: {items}},
              next  = records => proto.nextRecordAfter.call(host, records)?.id ?? null;

        assert.equal(next([{id: 2}]), 3);
        assert.equal(next([{id: 2}, {id: 3}]), 4);
        // the selection is not contiguous: after the last one
        assert.equal(next([{id: 1}, {id: 3}]), 4);
        assert.equal(next([{id: 3}, {id: 4}]), 2);
        assert.equal(next(items), null);
        assert.equal(next([{id: 9}]), null);
        // ids as strings (deep links) match numbers
        assert.equal(next([{id: '1'}]), 2)
    });

    it('hasMoreRecords() follows showMore and the store', () => {
        const host = {showMore: true, store: {hasMore: () => true}};

        assert.equal(GridTrait.prototype.hasMoreRecords.call(host), true);
        assert.equal(GridTrait.prototype.hasMoreRecords.call({...host, showMore: false}), false)
    });

    it('fires navigate once the arrow keys rest on one row, not with shift or other keys', async () => {
        const fired = [],
              host  = {getSelectedRecords: () => [{id: 7}], fire: (name, data) => fired.push([name, data.record.id])},
              key   = data => GridTrait.prototype.onTraitNavigateKey.call(host, data);

        key({key: 'ArrowDown'});
        key({key: 'ArrowDown'});
        key({key: 'ArrowUp', shiftKey: true});
        key({key: 'a'});
        await new Promise(resolve => setTimeout(resolve, 350));

        assert.deepEqual(fired, [['navigate', 7]])
    });
});

describe('GO.grid.GridPanel trait parity', () => {
    it('footerConfig(): the Show more bar with a height', () => {
        const bar = Grid.footerConfig(1);

        assert.deepEqual(bar.cls, ['go-grid-footer']);
        assert.ok(parseInt(bar.style.height) > 0)
    });

    it('fieldValue() reads dotted fields (custom field columns)', () => {
        assert.equal(Grid.fieldValue({customFields: {status: 3}}, 'customFields.status'), 3);
        assert.equal(Grid.fieldValue({name: 'A'}, 'name'), 'A');
        assert.equal(Grid.fieldValue({}, 'customFields.status'), undefined)
    });

    it('orderColumns() keeps unknown columns in their places', () => {
        const cols = ['a', 'b', 'c', 'd'].map(dataField => ({dataField})),
              keys = Grid.orderColumns(cols, ['c', 'a', 'x'], c => c.dataField).map(c => c.dataField);

        assert.deepEqual(keys, ['c', 'b', 'a', 'd'])
    });

    it('offers group by in the header menu with enableGrouping only', () => {
        let shown = null;
        const grid = {
            enableGrouping   : true,
            groupBy          : null,
            allColumns       : [{dataField: 'name', text: 'Name'}, {dataField: 'id', text: 'Id', groupable: false}],
            columnMenuItems  : () => [],
            showHeaderMenuList: (target, items) => shown = items.filter(item => item.text).map(item => item.text)
        };

        proto.showHeaderMenu.call(grid, {id: 'b', dataField: 'name', sortable: false});
        assert.deepEqual(shown, ['Group by this field']);

        grid.groupBy = 'name';
        proto.showHeaderMenu.call(grid, {id: 'b', dataField: 'name', sortable: false});
        assert.deepEqual(shown, ["Don't group"]);

        proto.showHeaderMenu.call(grid, {id: 'b', dataField: 'id', sortable: false});
        assert.deepEqual(shown, ["Don't group"]);

        // the row ⋮ (no text, not sortable) offers no grouping
        grid.groupBy = null;
        grid.allColumns.push({dataField: 'rowMenu', text: '', sortable: false});
        proto.showHeaderMenu.call(grid, {id: 'b', dataField: 'rowMenu', sortable: false});
        assert.deepEqual(shown, []);

        grid.enableGrouping = false;
        proto.showHeaderMenu.call(grid, {id: 'b', dataField: 'name', sortable: false});
        assert.deepEqual(shown, [])
    });

    it('setGroupBy() puts the group sorter first and drops the old one', () => {
        const grid = {
            groupBy        : null,
            groupListeners : {},
            // neo 14.2: the row geometry may still be loading, content-sized rows is what counts
            view           : {contentSizedRows: true, rowGeometry: null},
            store          : {sorters: [{property: 'name', direction: 'DESC'}]},
            saved          : 0,
            syncSortCss    () {},
            updateGroups   () {},
            resetGroupState() {},
            saveColumnState() {grid.saved++}
        };

        proto.setGroupBy.call(grid, 'status');
        assert.deepEqual(grid.store.sorters, [{property: 'status', direction: 'ASC'}, {property: 'name', direction: 'DESC'}]);

        proto.setGroupBy.call(grid, 'type');
        assert.deepEqual(grid.store.sorters, [{property: 'type', direction: 'ASC'}, {property: 'name', direction: 'DESC'}]);

        proto.setGroupBy.call(grid, null);
        assert.deepEqual(grid.store.sorters, [{property: 'name', direction: 'DESC'}]);
        assert.equal(grid.groupBy, null);
        assert.equal(grid.saved, 3)
    });

    describe('state', () => {
        let stored, getAddon, getComputedStyle;

        before(() => {
            const app = Neo.ns('Neo.worker.App', true),
                  dom = Neo.ns('Neo.main.DomAccess', true);

            getAddon         = app.getAddon;
            getComputedStyle = dom.getComputedStyle;
            app.getAddon     = async () => ({
                readLocalStorageItem  : async ({key}) => ({value: stored[key] ?? null}),
                updateLocalStorageItem: async ({key, value}) => {stored[key] = value}
            });
            dom.getComputedStyle = async () => ({'--density': '10'})
        });

        after(() => {
            Neo.worker.App.getAddon          = getAddon;
            Neo.main.DomAccess.getComputedStyle = getComputedStyle
        });

        beforeEach(() => stored = {});

        const fakeGrid = sorters => {
            const store = {sorters, serverSortProperties: {creator: 'createdBy'}, jmapSort: []};

            store.getJmapSort = JmapStore.prototype.getJmapSort.bind(store);

            const grid = {
                stateId       : 'test-grid',
                windowId      : 1,
                enableGrouping: true,
                groupBy       : null,
                groupListeners: {},
                view          : {rowGeometry: {}},
                store,
                touchedColumns: new Set(),
                allColumns    : [{dataField: 'name', hideable: true, hidden: false}, {dataField: 'creator', hideable: true, hidden: false}],
                applied       : 0,
                applyColumns  : async () => grid.applied++,
                syncSortCss   () {},
                updateGroups  () {},
                resetGroupState() {},
                loadCustomFieldNames() {}
            };

            ['saveColumnState', 'restoreColumnState', 'restoreSortState', 'stateSort', 'sortersOfState'].forEach(name => grid[name] = proto[name]);
            return grid
        };

        it('saves the sort as JMAP server properties, the column order and the group field', async () => {
            const grid = fakeGrid([{property: 'status', direction: 'ASC'}, {property: 'creator', direction: 'DESC'}]);

            grid.groupBy    = 'status';
            grid.allColumns = [grid.allColumns[1], grid.allColumns[0]];
            await grid.saveColumnState();

            const state = JSON.parse(stored['state-test-grid']);

            assert.deepEqual(state.sort, [{property: 'status', isAscending: true}, {property: 'createdBy', isAscending: false}]);
            assert.deepEqual(state.columnSort, ['creator', 'name']);
            assert.equal(state.groupBy, 'status')
        });

        it('leaves the paged store\'s sortTieBreaker out of the saved sort', async () => {
            const grid = fakeGrid([{property: 'name', direction: 'DESC'}]);

            Object.assign(grid.store, {pageSize: 50, sortTieBreaker: 'id'});
            assert.equal(grid.store.getJmapSort().length, 2);
            await grid.saveColumnState();
            assert.deepEqual(JSON.parse(stored['state-test-grid']).sort, [{property: 'name', isAscending: false}])
        });

        it('after switchState() a state without a sort gets the configured sort', async () => {
            const grid = fakeGrid([{property: 'name', direction: 'DESC'}]);

            grid.defaultSort = [{property: 'creator', direction: 'ASC'}];
            grid.resetSort   = true;
            stored['state-test-grid'] = JSON.stringify({columns: {}});
            await grid.restoreColumnState();
            assert.deepEqual(grid.store.sorters, [{property: 'creator', direction: 'ASC'}]);
            assert.equal(grid.resetSort, false)
        });

        it('a save waits for the restore: a sort clicked meanwhile keeps the stored columns', async () => {
            stored['state-test-grid'] = JSON.stringify({columns: {creator: {hidden: true}}});

            const grid = fakeGrid([{property: 'name', direction: 'ASC'}]);

            grid.sortTouched    = true;
            grid.stateRestoring = grid.restoreColumnState();
            await grid.saveColumnState();

            const state = JSON.parse(stored['state-test-grid']);
            assert.equal(state.columns.creator.hidden, true);
            assert.deepEqual(state.sort, [{property: 'name', isAscending: true}])
        });

        it('a cleared sort leaves no sort in the state', async () => {
            const grid = fakeGrid([]);

            stored['state-test-grid'] = JSON.stringify({sort: [{property: 'name', isAscending: true}]});
            await grid.saveColumnState();
            assert.equal('sort' in JSON.parse(stored['state-test-grid']), false)
        });

        it('restores sort, order and group field, unless the user sorted meanwhile', async () => {
            stored['state-test-grid'] = JSON.stringify({
                columns   : {name: {hidden: false}},
                columnSort: ['creator', 'name'],
                sort      : [{property: 'createdBy', isAscending: false}],
                groupBy   : 'status'
            });

            const grid = fakeGrid([]);

            await grid.restoreColumnState();
            assert.deepEqual(grid.store.sorters, [{property: 'status', direction: 'ASC'}, {property: 'creator', direction: 'DESC'}]);
            assert.equal(grid.groupBy, 'status');
            assert.deepEqual(grid.allColumns.map(c => c.dataField), ['creator', 'name']);
            assert.equal(grid.applied, 1);

            // another state took over while this one was read
            const switched = fakeGrid([]),
                  read     = switched.restoreColumnState();

            switched.stateId = 'other-grid';
            await read;
            assert.deepEqual(switched.store.sorters, []);
            assert.equal(switched.applied, 0);

            const touched = fakeGrid([{property: 'name', direction: 'ASC'}]);

            touched.sortTouched = true;
            await touched.restoreColumnState();
            assert.deepEqual(touched.store.sorters, [{property: 'name', direction: 'ASC'}]);
            assert.equal(touched.groupBy, null)
        });
    });
});

describe('custom field row style', () => {
    const field = {
        type    : 'Select',
        dataType: {options: [
            {id: 1, text: 'Red', renderMode: 'row', backgroundColor: 'FF0000', foregroundColor: 'fff'},
            {id: 2, text: 'Cell', renderMode: 'cell', backgroundColor: '00FF00'},
            {id: 3, text: 'Parent', children: [{id: 4, text: 'Child', renderMode: 'row', backgroundColor: '0000FF'}]},
            {id: 5, text: 'Bad', renderMode: 'row', backgroundColor: 'red;background:url(x)'}
        ]}
    };

    it('colors only options with render mode "row", children too', () => {
        assert.deepEqual(rowStyle(field, 1), {color: '#fff', backgroundColor: '#FF0000'});
        assert.deepEqual(rowStyle(field, '4'), {backgroundColor: '#0000FF'});
        assert.equal(rowStyle(field, 2), null);
        assert.equal(rowStyle(field, null), null);
        assert.equal(rowStyle({...field, type: 'Text'}, 1), null)
    });

    it('takes only hex colors (admin input goes into a style)', () => {
        assert.equal(rowStyle(field, 5), null)
    });

    it('GridPanel colors a row by the first custom field with a row option and keeps its position style', () => {
        const grid = {allColumns: [{dataField: 'name'}, {goCustomField: {...field, databaseName: 'status'}}]},
              row  = (value, cls = ['neo-grid-row']) => ({
                  record: {customFields: {status: value}},
                  vdom  : {cls: [...cls], style: {height: '35px', transform: 'translate(0px, 70px)'}}
              });

        const colored = row(1);
        proto.decorateRowStyle.call(grid, colored);
        assert.deepEqual(colored.vdom.style, {height: '35px', transform: 'translate(0px, 70px)', color: '#fff', backgroundColor: '#FF0000'});
        assert.ok(colored.vdom.cls.includes('go-cf-row'));

        // a recycled row that showed a colored record before
        const plain = row(2, ['neo-grid-row', 'go-cf-row']);
        proto.decorateRowStyle.call(grid, plain);
        assert.deepEqual(plain.vdom.style, {height: '35px', transform: 'translate(0px, 70px)'});
        assert.equal(plain.vdom.cls.includes('go-cf-row'), false)
    });
});

describe('GO.list.CheckList select-all API and GO.grid.SelectAllCheckbox', () => {
    let list, store, getComponent;

    beforeEach(() => {
        // the selection model finds its view through the component manager; another test file stubs it
        getComponent     = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        store = Neo.create(Store, {keyProperty: 'id', model: {fields: [{name: 'id', type: 'String'}, {name: 'name', type: 'String'}]}});
        list  = Neo.create(CheckList, {appName: 'test', displayField: 'name', store});
        setDataAndFireLoad(store, [{id: 'a', name: 'A'}, {id: 'b', name: 'B'}, {id: 'c', name: 'C'}])
    });

    afterEach(() => {
        list?.destroy();
        store?.destroy();
        Neo.getComponent = getComponent
    });

    it('selects all, none and some rows', () => {
        list.selectAllRecords();
        assert.equal(list.allRecordsSelected(), true);
        assert.deepEqual(list.getSelectedRecords().map(r => r.id), ['a', 'b', 'c']);

        list.clearSelection();
        assert.deepEqual(list.getSelectedRecords(), []);

        list.selectTraitRecords([store.get('b')]);
        assert.deepEqual(list.getCheckedIds(), ['b']);
        assert.equal(list.allRecordsSelected(), false)
    });

    it('the box selects all, then the first row or none, and follows the selection', () => {
        const box = Neo.create(SelectAllCheckbox, {appName: 'test', grid: list});

        box.onSelectAllChange(true);
        assert.equal(list.allRecordsSelected(), true);

        box.onSelectAllChange(false);
        assert.deepEqual(list.getSelectedRecords().map(r => r.id), ['a']);

        box.selectFirst = false;
        box.onSelectAllChange(false);
        assert.deepEqual(list.getSelectedRecords(), []);

        box.bindGrid();
        list.selectAllRecords();
        assert.equal(box.checked, true);
        list.clearSelection();
        assert.equal(box.checked, false);

        box.destroy()
    });

    it('shows "Show more..." only with showMore while the store has more', () => {
        const more = () => list.getVdomRoot().cn.some(node => node.cls?.includes('go-list-more'));

        store.hasMore = () => true;
        list.createItems();
        assert.equal(more(), false);

        list.showMore = true;
        list.updateTraitDisplay();
        assert.equal(more(), true)
    });
});

describe('GO.component.TableTitle', () => {
    it('shows the store total after each load, also 0, and lets go of the store', () => {
        const store = Neo.create(Store, {keyProperty: 'id', model: {fields: [{name: 'id', type: 'String'}]}}),
              title = Neo.create(TableTitle, {appName: 'test', title: 'Notes'}),
              // the title's handlers on the store
              bound = () => ['load', 'loadMore', 'filter'].flatMap(name => store[Object.getOwnPropertySymbols(store).find(symbol => symbol.description === 'eventMap')]?.[name] || []).filter(handler => handler.scope === title).length;

        title.store = store;
        assert.equal(bound(), 3);
        setDataAndFireLoad(store, [{id: 'a'}, {id: 'b'}]);
        assert.equal(title.subtitle, '2 items');

        setDataAndFireLoad(store, []);
        assert.equal(title.subtitle, '0 items');

        title.store = null;
        assert.equal(bound(), 0);
        // no count of the store it left
        assert.equal(title.subtitle, '');

        title.store = store;
        title.destroy();
        assert.equal(bound(), 0);
        store.destroy()
    });
});
