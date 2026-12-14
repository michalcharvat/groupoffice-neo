// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import Store from '../node_modules/neo.mjs/src/data/Store.mjs';
import Toolbar from '../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Container from '../node_modules/neo.mjs/src/container/Base.mjs';
import {setDataAndFireLoad} from '../src/data/setData.mjs';

setup({appConfig: {name: 'test'}});

const {default: TableTitle}     = await import('../src/component/TableTitle.mjs'),
      {default: Grid}           = await import('../src/grid/GridPanel.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs');

const newStore = () => Neo.create(Store, {keyProperty: 'id', model: {fields: [{name: 'id', type: 'Number'}]}});

describe('GO.component.TableTitle', () => {
    it('shows the total of its store after each load, also 0, and lets go of it', () => {
        const store = newStore(),
              other = newStore(),
              title = Neo.create(TableTitle, {title: 'Tasks', store});

        assert.equal(title.subtitle, '', 'nothing before the first load');
        setDataAndFireLoad(store, [{id: 1}, {id: 2}]);
        assert.equal(title.subtitle, '2 items');
        setDataAndFireLoad(store, []);
        assert.equal(title.subtitle, '0 items', 'GOUI shows 0 too');

        // the count of the old store goes; the unloaded new one counts after its load
        title.store = other;
        assert.equal(title.subtitle, '');
        title.subtitle = 'kept';
        ['load', 'loadMore', 'filter'].forEach(name => store.fire(name, {}));
        assert.equal(title.subtitle, 'kept', 'the old store is unbound');
        setDataAndFireLoad(other, [{id: 1}]);
        assert.equal(title.subtitle, '1 items');

        // a destroyed title leaves no listener on its store
        // neo keeps the handlers under a private symbol
        const events    = () => Object.getOwnPropertySymbols(other).map(key => other[key]).find(map => map?.load) || {},
              listening = () => ['load', 'loadMore', 'filter'].reduce((n, name) => n + (events()[name]?.filter(cfg => cfg.scope === title).length || 0), 0),
              before    = listening();
        title.destroy();
        assert.equal(before, 3);
        assert.equal(listening(), 0);
        store.destroy();
        other.destroy()
    });

    it('countEntityText: a word after the number or a function', () => {
        const title = Neo.create(TableTitle, {countEntityText: 'tasks'});

        assert.equal(title.getCountText(3), '3 tasks');
        title.countEntityText = count => count === 1 ? '1 task' : `${count} tasks`;
        assert.equal(title.getCountText(1), '1 task');
        title.destroy()
    });
});

describe('GO.grid.GridPanel bindTableTitle()', () => {
    const build = toolbarItems => Neo.create(Container, {
        moduleName: 'tabletitletest',
        items     : [{module: Toolbar, items: toolbarItems}, {module: Neo.component.Base, reference: 'grid'}]
    });

    before(() => ModuleRegistry.register({package: 'test', name: 'tabletitletest', title: 'Test &amp; <b>module</b>'}));
    after(() => ModuleRegistry.unregister('tabletitletest'));

    it('binds the TableTitle of the toolbar above, else adds one with the module name', () => {
        const store = newStore(),
              // parent pinned: other test files stub the component lookup behind the parent getter
              bind  = (grid, view) => Grid.prototype.bindTableTitle.call(Object.defineProperty(Object.assign(grid, {store}), 'parent', {value: view}));

        // a toolbar without a title gets one first, named after the module
        let view = build([{text: 'A'}]);
        bind(view.items[1], view);
        let title = view.items[0].items[0];
        assert.equal(title.className, 'GO.component.TableTitle');
        assert.equal(title.title, 'Test & module');
        assert.equal(title.store, store);
        view.destroy();

        // a title of the module's own: bound, its text kept
        view = build([{text: 'A'}, {module: TableTitle, title: 'All contacts'}]);
        bind(view.items[1], view);
        title = view.items[0].items[1];
        assert.equal(view.items[0].items.length, 2);
        assert.equal(title.store, store);
        assert.equal(title.title, 'All contacts');
        view.destroy();

        // a title with a store of its own keeps it
        const own = newStore();
        view = build([{module: TableTitle, title: 'Tasks', store: own}]);
        bind(view.items[1], view);
        assert.equal(view.items[0].items[0].store, own);
        view.destroy();

        // a toolbar inside an item that holds another grid belongs to that grid
        view = Neo.create(Container, {items: [
            {module: Container, items: [{module: Toolbar, items: [{text: 'A'}]}, {module: Neo.component.Base, ntype: 'grid-container'}]},
            {module: Neo.component.Base}
        ]});
        bind(view.items[1], view);
        assert.equal(view.items[0].items[0].items.length, 1);
        view.destroy();

        // no toolbar above: nothing
        view = Neo.create(Container, {items: [{module: Neo.component.Base}, {module: Toolbar}]});
        bind(view.items[0], view);
        assert.equal(view.items[1].items.length, 0);
        view.destroy();

        store.destroy();
        own.destroy()
    });
});
