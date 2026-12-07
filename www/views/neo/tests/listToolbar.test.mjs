// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ListToolbar, QUERY_FILTERS} = await import('../src/grid/ListToolbar.mjs'),
      {default: Grid}                       = await import('../src/grid/GridPanel.mjs'),
      {default: Container}                  = await import('../node_modules/neo.mjs/src/container/Base.mjs'),
      {default: Store}                      = await import('../node_modules/neo.mjs/src/data/Store.mjs'),
      {default: MultiSelectToolbar, resolveGrid, bindGridRef} = await import('../src/grid/MultiSelectToolbar.mjs');

const proto = ListToolbar.prototype;

/**
 * A stand-in for a list toolbar bound to a grid: the ListToolbar methods on it
 */
function fakeToolbar(config = {}, selected = []) {
    const deleteButton = {disabled: null},
          filters      = [],
          grid         = {
              store             : {entity: 'Group', setFilter: async filter => filters.push(filter)},
              getSelectedRecords: () => selected,
              canDelete         : Grid.prototype.canDelete,
              entityActions     : {}
          };

    grid.deleteSelectedMenuItem = Grid.prototype.deleteSelectedMenuItem.bind(grid);

    const toolbar = {
        searchFilters: QUERY_FILTERS,
        exportFormats: null,
        moreItems    : null,
        applySearch  : null,
        grid,
        filters,
        deleteButton,
        getReference : name => name === 'deleteSelectedButton' ? deleteButton : null,
        ...config
    };

    ['search', 'cancelSearch', 'moreMenuItems', 'onSelectionChange'].forEach(name => toolbar[name] = proto[name]);
    return toolbar
}

describe('GO.grid.ListToolbar', () => {
    it('sets the query filter of the search text', async () => {
        const toolbar = fakeToolbar();

        await toolbar.search('piet');
        await toolbar.search('');
        assert.deepEqual(toolbar.filters, [{text: 'piet', search: undefined}, {text: undefined, search: undefined}]);
    });

    it('turns "name: value" into a tbsearch filter', async () => {
        const toolbar = fakeToolbar({searchFilters: [...QUERY_FILTERS, {name: 'name', type: 'string', title: 'Name'}]});

        toolbar.grid.store.entity = null; // no custom field filters from the server
        await toolbar.search('name: admins');
        assert.equal(toolbar.filters.length, 1);
        assert.equal(toolbar.filters[0].text, undefined);
        assert.ok(toolbar.filters[0].search?.operator);
    });

    it('applies only the latest search', async () => {
        const toolbar = fakeToolbar(),
              first   = toolbar.search('a'),
              second  = toolbar.search('ab');

        await Promise.all([first, second]);
        assert.deepEqual(toolbar.filters, [{text: 'ab', search: undefined}]);
    });

    it('cancelSearch() drops a running search', async () => {
        const toolbar = fakeToolbar(),
              running = toolbar.search('a');

        toolbar.cancelSearch();
        await running;
        assert.deepEqual(toolbar.filters, []);
    });

    it('hands the search filter to applySearch instead of the store', async () => {
        const applied = [],
              toolbar = fakeToolbar({applySearch: async filter => applied.push(filter)});

        await toolbar.search('piet');
        assert.deepEqual(applied, [{text: 'piet', search: undefined}]);
        assert.deepEqual(toolbar.filters, []);
    });

    it('survives an applySearch that throws or returns nothing', async () => {
        await fakeToolbar({applySearch: () => { throw new Error('x') }}).search('a');
        await fakeToolbar({applySearch: () => undefined}).search('a');
    });

    it('offers delete selected in the ⋮, after the export when there is one', () => {
        const rows = [{id: 1, permissionLevel: 50}];

        assert.deepEqual(fakeToolbar({}, rows).moreMenuItems().map(item => item.text), ['Delete']);
        assert.deepEqual(fakeToolbar({exportFormats: ['csv']}, rows).moreMenuItems().map(item => item.text || 'sep'), ['Export', 'sep', 'Delete']);
    });

    it('disables export and delete selected while the store has no scope', () => {
        const rows    = [{id: 1, permissionLevel: 50}],
              toolbar = fakeToolbar({exportFormats: ['csv']}, rows);

        toolbar.grid.store.hasScope = () => false;
        assert.deepEqual(toolbar.moreMenuItems().map(item => item.disabled), [true, undefined, true]);
        toolbar.grid.store.hasScope = () => true;
        assert.deepEqual(toolbar.moreMenuItems().map(item => item.disabled), [false, undefined, false]);
    });

    it('lets the host order the ⋮ and drops the missing export', () => {
        const toolbar = fakeToolbar({moreItems: ({export: exp, delete: del}) => [{text: 'Import'}, exp, del]});

        assert.deepEqual(toolbar.moreMenuItems().map(item => item.text), ['Import', 'Delete']);
    });

    it('deleteSelected: false leaves delete selected out of the ⋮ and the multi select toolbar', () => {
        const rows = [{id: 1, permissionLevel: 50}],
              none = fakeToolbar({deleteSelected: false, getReference: () => null}, rows);

        assert.deepEqual(none.moreMenuItems(), []);
        assert.deepEqual(fakeToolbar({deleteSelected: false, exportFormats: ['csv']}, rows).moreMenuItems().map(item => item.text), ['Export']);
        // no button to follow the selection
        none.onSelectionChange();

        const real = Neo.create(ListToolbar, {appName: 'test', deleteSelected: false, batchEdit: false});
        assert.equal(real.getReference('deleteSelectedButton'), null);
        real.destroy()
    });

    it('disables the bulk delete while no selected row may be deleted', () => {
        const none = fakeToolbar({}, [{id: 1, permissionLevel: 30}]),
              some = fakeToolbar({}, [{id: 1, permissionLevel: 30}, {id: 2, permissionLevel: 50}]);

        none.onSelectionChange();
        some.onSelectionChange();
        assert.equal(none.deleteButton.disabled, true);
        assert.equal(some.deleteButton.disabled, false);
    });
});

describe('gridRef of GO.grid.ListToolbar and GO.grid.MultiSelectToolbar', () => {
    let getComponent, domEvents;

    beforeEach(() => {
        // the selection model finds its view through the component manager; another test file stubs it
        getComponent     = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        // the App worker's remote of the main thread DomEvents, which the grid's onConstructed() calls
        Neo.main ??= {};
        domEvents = Neo.main.DomEvents;
        Neo.main.DomEvents ??= {registerPreventDefaultTargets: async () => {}}
    });

    afterEach(() => {
        Neo.getComponent   = getComponent;
        Neo.main.DomEvents = domEvents
    });

    it('resolves a component, a reference of the nearest parent that has it, and a resolver', () => {
        const near    = {id: 'near'},
              far     = {id: 'far'},
              outer   = {getReference: name => name === 'grid' ? far : null},
              inner   = {parent: outer, getReference: name => name === 'grid' ? near : null},
              toolbar = {parent: {parent: inner, getReference: () => null}};

        assert.equal(resolveGrid(toolbar, near), near);
        assert.equal(resolveGrid(toolbar, 'grid'), near);
        assert.equal(resolveGrid(toolbar, 'other'), null);
        assert.equal(resolveGrid(toolbar, tb => tb === toolbar ? far : null), far);
        assert.equal(resolveGrid(toolbar, null), null)
    });

    it('bindGridRef() binds once, and not a destroyed grid or a destroyed toolbar', () => {
        const grid    = {},
              bound   = [],
              toolbar = {gridRef: grid, grid: null, setGrid(g) { bound.push(g); this.grid = g }};

        bindGridRef(toolbar);
        bindGridRef(toolbar);
        assert.deepEqual(bound, [grid]);

        // a grid bound by setGrid() stays, a destroyed one is replaced
        toolbar.gridRef = {};
        bindGridRef(toolbar);
        assert.deepEqual(bound, [grid]);
        grid.isDestroyed = true;
        bindGridRef(toolbar);
        assert.equal(bound.length, 2);
        bound.pop();

        toolbar.gridRef = {isDestroyed: true};
        bindGridRef(toolbar);
        toolbar.gridRef = {};
        toolbar.isDestroyed = true;
        bindGridRef(toolbar);
        assert.equal(bound.length, 1)
    });

    it('binds the grid named by a sibling reference once the container is built', async () => {
        const store     = Neo.create(Store, {keyProperty: 'id', model: {fields: [{name: 'id'}, {name: 'name'}]}}),
              container = Neo.create(Container, {appName: 'test', items: [{
                  module   : ListToolbar,
                  reference: 'listToolbar',
                  gridRef  : 'grid',
                  batchEdit: false
              }, {
                  ntype: 'container',
                  items: [{module: MultiSelectToolbar, reference: 'mstb', gridRef: 'grid'}]
              }, {
                  module     : Grid,
                  reference  : 'grid',
                  multiSelect: true,
                  columns    : [{dataField: 'name', text: 'Name'}],
                  store
              }]}),
              grid      = container.getReference('grid');

        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(container.getReference('listToolbar').grid, grid);
        assert.equal(container.getReference('mstb').grid, grid);
        // the list toolbar's own multi select toolbar follows the same grid
        assert.equal(container.getReference('listToolbar').getReference('multiSelectToolbar').grid, grid);

        container.destroy();
        store.destroy()
    });

    it('a multi select toolbar counts again after a reload replaced the selected rows', async () => {
        const store     = Neo.create(Store, {keyProperty: 'id', model: {fields: [{name: 'id'}, {name: 'name'}]}}),
              container = Neo.create(Container, {appName: 'test', items: [{
                  ntype: 'container',
                  items: [{module: MultiSelectToolbar, reference: 'mstb', gridRef: 'grid'}]
              }, {
                  module     : Grid,
                  reference  : 'grid',
                  multiSelect: true,
                  columns    : [{dataField: 'name', text: 'Name'}],
                  store
              }]}),
              grid      = container.getReference('grid'),
              toolbar   = container.getReference('mstb');

        await new Promise(resolve => setTimeout(resolve, 0));
        store.data = [{id: 1, name: 'A'}, {id: 2, name: 'B'}, {id: 3, name: 'C'}];
        grid.view.selectionModel.setSelection([grid.view.getRecordId(store.get(1)), grid.view.getRecordId(store.get(2))]);
        assert.equal(toolbar.getReference('label').text, '2 selected');
        assert.equal(toolbar.hidden, false);

        // the reload (a keepCount load) drops the selected rows: no selectionChange, the toolbar counts on load
        store.data = [{id: 3, name: 'C'}];
        store.fire('load', {items: store.items});
        assert.equal(toolbar.getReference('label').text, '0 selected');
        assert.equal(toolbar.hidden, true);

        // a store set later: a selection in it moves the load listener there
        const other = Neo.create(Store, {keyProperty: 'id', model: {fields: [{name: 'id'}, {name: 'name'}]}});

        grid.store = other;
        other.data = [{id: 7, name: 'G'}, {id: 8, name: 'H'}];
        grid.view.selectionModel.setSelection([grid.view.getRecordId(other.get(7)), grid.view.getRecordId(other.get(8))]);
        assert.equal(toolbar.getReference('label').text, '2 selected');
        other.data = [];
        other.fire('load', {items: other.items});
        assert.equal(toolbar.getReference('label').text, '0 selected');

        container.destroy();
        store.destroy();
        other.destroy()
    });

    it('a hidden multi select toolbar added to the grid\'s container later binds the grid', async () => {
        const store     = Neo.create(Store, {keyProperty: 'id', model: {fields: [{name: 'id'}, {name: 'name'}]}}),
              container = Neo.create(Container, {appName: 'test', items: [{
                  module: Grid, reference: 'grid', multiSelect: true, columns: [{dataField: 'name', text: 'Name'}], store
              }]}),
              mstb      = Neo.create(MultiSelectToolbar, {appName: 'test', gridRef: 'grid'});

        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(mstb.grid, null);
        container.add(mstb);
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(mstb.hidden, true);
        assert.equal(mstb.grid, container.getReference('grid'));

        container.destroy();
        store.destroy()
    });
});

describe('GO.grid.ListToolbar showMore', () => {
    let getComponent, domEvents;

    beforeEach(() => {
        getComponent     = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        Neo.main ??= {};
        domEvents = Neo.main.DomEvents;
        Neo.main.DomEvents ??= {registerPreventDefaultTargets: async () => {}}
    });

    afterEach(() => {
        Neo.getComponent   = getComponent;
        Neo.main.DomEvents = domEvents
    });

    /**
     * A container with a list toolbar (`config`) bound to a grid
     */
    async function build(config) {
        const store     = Neo.create(Store, {keyProperty: 'id', model: {fields: [{name: 'id'}, {name: 'name'}]}}),
              container = Neo.create(Container, {appName: 'test', items: [
                  {module: ListToolbar, reference: 'listToolbar', gridRef: 'grid', batchEdit: false, ...config},
                  {module: Grid, reference: 'grid', multiSelect: true, columns: [{dataField: 'name', text: 'Name'}], store}
              ]});

        await new Promise(resolve => setTimeout(resolve, 0));

        const toolbar = container.getReference('listToolbar');

        return {toolbar, more: toolbar.getReference('moreButton'), done: () => { container.destroy(); store.destroy() }}
    }

    it('shows ⋮ by default and leaves a ⋮ the host hid alone when the grid is bound again', async () => {
        const {toolbar, more, done} = await build({});

        assert.equal(more.hidden, false);
        more.hidden = true;
        toolbar.setGrid(toolbar.grid);
        assert.equal(more.hidden, true);
        done()
    });

    it('false hides ⋮, and setting it shows or hides it', async () => {
        const {toolbar, more, done} = await build({showMore: false});

        assert.equal(more.hidden, true);
        toolbar.showMore = true;
        assert.equal(more.hidden, false);
        toolbar.showMore = false;
        assert.equal(more.hidden, true);
        done()
    });

    it("'auto' shows ⋮ only while its menu has an item other than a separator", async () => {
        let extra = [];
        const {toolbar, more, done} = await build({showMore: 'auto', moreItems: () => [{separator: true}, ...extra]});

        assert.equal(more.hidden, true);
        extra = [{text: 'Import'}];
        toolbar.syncMoreButton();
        assert.equal(more.hidden, false);
        extra = [];
        toolbar.syncMoreButton();
        assert.equal(more.hidden, true);
        done()
    });

    it("'auto' with the default menu (delete selected) shows ⋮", async () => {
        const {more, done} = await build({showMore: 'auto'});

        assert.equal(more.hidden, false);
        done()
    });
});
