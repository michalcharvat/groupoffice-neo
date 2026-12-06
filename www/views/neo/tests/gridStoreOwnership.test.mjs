// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: GridPanel} = await import('../src/grid/GridPanel.mjs'),
      {default: Store}     = await import('../node_modules/neo.mjs/src/data/Store.mjs');

describe('GO.grid.GridPanel store ownership', () => {
    const model   = {fields: [{name: 'id'}, {name: 'name'}]},
          columns = [{dataField: 'name', text: 'Name'}],
          // the grid with its async onConstructed() done (GO.grid.GridTrait bound to the store)
          grid    = async store => {
              const panel = Neo.create(GridPanel, {appName: 'test', columns, store});

              await new Promise(resolve => setTimeout(resolve, 0));
              assert.ok(panel.traitListeners, 'onConstructed() ran to the end');
              return panel
          };
    let getComponent, domEvents;

    beforeEach(() => {
        // the selection model finds its view through the component manager; another test file stubs it
        getComponent     = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        // the App worker's remote of the main thread DomEvents, which onConstructed() calls
        Neo.main ??= {};
        domEvents = Neo.main.DomEvents;
        Neo.main.DomEvents ??= {registerPreventDefaultTargets: async () => {}}
    });

    afterEach(() => {
        Neo.getComponent   = getComponent;
        Neo.main.DomEvents = domEvents
    });

    it('destroys the store it made from a config, on destroy and on replacement', async () => {
        const panel = await grid({module: Store, keyProperty: 'id', model}),
              first = panel.store;

        panel.store = {module: Store, keyProperty: 'id', model};
        assert.equal(first.isDestroyed, true, 'replaced');

        const second = panel.store;
        panel.destroy();
        assert.equal(second.isDestroyed, true, 'with the grid')
    });

    it('keeps a store instance passed in, also when replaced', async () => {
        const store  = Neo.create(Store, {keyProperty: 'id', model}),
              other  = Neo.create(Store, {keyProperty: 'id', model}),
              panel  = await grid(store);

        panel.store = other;
        assert.ok(!store.isDestroyed, 'replaced');
        panel.destroy();
        assert.ok(!other.isDestroyed, 'with the grid');
        store.destroy();
        other.destroy()
    });
});
