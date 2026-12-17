// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: GridPanel}     = await import('../src/grid/GridPanel.mjs'),
      {default: JmapStore}     = await import('../src/data/JmapStore.mjs'),
      {default: client}        = await import('../src/jmap/Client.mjs'),
      {default: ConfirmDialog} = await import('../src/view/ConfirmDialog.mjs'),
      {destroyEntities}        = await import('../src/data/destroyEntities.mjs');

// The main thread addon imports DomEvents: its namespace holds the App worker's remote proxy (set aside while it
// loads), and it listens on the document when created (a jsdom one), as in canvasJsTheme.test.mjs
const proxy      = Neo.main?.DomEvents,
      bootWindow = new JSDOM('').window,
      hadWindow  = 'window' in globalThis,
      hadDoc     = 'document' in globalThis;
delete Neo.main?.DomEvents;
hadDoc    || (globalThis.document = bootWindow.document);
hadWindow || (globalThis.window = bootWindow);
const {default: HotKeys}   = await import('../src/main/addon/HotKeys.mjs'),
      {default: DomEvents} = await import('../node_modules/neo.mjs/src/main/DomEvents.mjs');
hadWindow || delete globalThis.window;
hadDoc    || delete globalThis.document;
proxy ? (Neo.main.DomEvents = proxy) : delete Neo.main?.DomEvents;

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

describe('GO.grid.GridPanel loadMask (core member diff)', () => {
    const delay = GridPanel.LOAD_MASK_DELAY;
    let grid, queryGet, release, getComponent, domEvents;

    beforeEach(async () => {
        GridPanel.LOAD_MASK_DELAY = 0;
        getComponent     = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        Neo.main ??= {};
        domEvents = Neo.main.DomEvents;
        Neo.main.DomEvents ??= {registerPreventDefaultTargets: async () => {}};
        queryGet = client.queryGet;
        client.queryGet = () => new Promise(resolve => release = () => resolve({list: [{id: '1', name: 'A'}], total: 1}));
        grid = Neo.create(GridPanel, {
            appName: 'test',
            columns: [{dataField: 'name', text: 'Name'}],
            store  : {module: JmapStore, entity: 'Note', autoLoad: false, model: {fields: [{name: 'id'}, {name: 'name'}]}}
        });
        await tick()
    });

    afterEach(() => {
        GridPanel.LOAD_MASK_DELAY = delay;
        client.queryGet    = queryGet;
        Neo.getComponent   = getComponent;
        Neo.main.DomEvents = domEvents;
        grid.destroy()
    });

    it('masks "Loading..." while the store loads, not after', async () => {
        const done = grid.store.load();

        await tick(5);
        assert.equal(grid.isLoading, 'Loading...');
        release();
        await done;
        assert.equal(grid.isLoading, false)
    });

    it('a failed load ends the mask', async () => {
        client.queryGet = async () => {await tick(5); throw new Error('down')};
        await assert.rejects(grid.store.load());
        assert.equal(grid.isLoading, false)
    });

    it('loadMask: false masks nothing; a fast load masks nothing before LOAD_MASK_DELAY', async () => {
        grid.loadMask = false;
        const done = grid.store.load();

        await tick(5);
        assert.equal(grid.isLoading, false);
        release();
        await done;

        grid.loadMask = true;
        GridPanel.LOAD_MASK_DELAY = 50;
        const fast = grid.store.load();
        release();
        await fast;
        await tick(60);
        assert.equal(grid.isLoading, false)
    });

    it('a push load dropped for an edit made meanwhile ends the mask (loadEnd)', async () => {
        GridPanel.LOAD_MASK_DELAY = 0;
        const store = grid.store, done = store.load({push: true});

        await tick(5);
        assert.equal(grid.isLoading, 'Loading...');
        // an unsaved edit made while it ran: the push waits for its save
        store.changes.set('1', {name: 'edited'});
        store.changeCount++;
        release();
        assert.equal(await done, null);
        store.changes.clear();
        assert.equal(grid.isLoading, false);
        assert.equal(grid.emptyLoading, false)
    });

    it('a load does not cover "Deleting..." with its mask', async () => {
        grid.isLoading = 'Deleting...';
        const done = grid.store.load();

        await tick(5);
        assert.equal(grid.isLoading, 'Deleting...');
        release();
        await done;
        assert.equal(grid.isLoading, 'Deleting...')
    });

    it('the end of a load leaves a mask it did not set ("Deleting...")', async () => {
        grid.isLoading = 'Deleting...';
        const done = grid.store.load();
        release();
        await done;
        assert.equal(grid.isLoading, 'Deleting...')
    });
});

describe('GO.data.JmapStore unsupportedSort (ExtJS StoreTrait)', () => {
    let store, queryGet;

    beforeEach(() => {
        queryGet = client.queryGet;
        store    = Neo.create(JmapStore, {entity: 'Contact', autoLoad: false, model: {fields: [{name: 'id'}]}})
    });

    afterEach(() => {
        client.queryGet = queryGet;
        store.destroy()
    });

    it('clears a sort the server refuses and loads again unsorted', async () => {
        const sorts = [], fired = [];

        store.sorters = [{property: 'customFields.removed', direction: 'ASC'}];
        await tick();
        client.queryGet = async (entity, {sort}) => {
            sorts.push(sort);
            if (sort?.length) {
                throw Object.assign(new Error('unsupportedSort'), {type: 'unsupportedSort'})
            }
            return {list: [{id: '1'}], total: 1}
        };
        store.on({unsupportedSort: () => fired.push(true), loadError: () => fired.push('loadError')});

        assert.deepEqual((await store.load()).map(r => r.id), ['1'], 'the unsorted load');
        assert.deepEqual(store.sorters.length, 0);
        assert.deepEqual(fired, [true], 'no loadError');
        assert.deepEqual(store.items.map(r => r.id), ['1']);
        assert.equal(sorts.length, 2);
        assert.ok(!sorts[1]?.length, 'the reload is unsorted')
    });

    it('a dbException of a sorted load counts too (MariaDB words the error so GO misses it)', async () => {
        let n = 0;

        store.sorters = [{property: 'customFields.removed', direction: 'ASC'}];
        await tick();
        client.queryGet = async (entity, {sort}) => {
            n++;
            if (sort?.length) {
                throw Object.assign(new Error('Database exception'), {type: 'dbException'})
            }
            return {list: [{id: '1'}], total: 1}
        };
        assert.ok(await store.load());
        assert.equal(store.sorters.length, 0);
        assert.equal(n, 2)
    });

    it('a push load retried unsorted keeps its options; a failing retry rejects to the caller', async () => {
        const seen = [];

        store.sorters = [{property: 'customFields.removed', direction: 'ASC'}];
        await tick();
        const load = store.load.bind(store);
        store.load = opts => (seen.push(opts), load(opts));
        client.queryGet = async () => {throw Object.assign(new Error('down'), {type: 'dbException'})};
        await assert.rejects(store.load({push: true}), /down/);
        assert.deepEqual(seen, [{push: true}, {push: true}])
    });

    it('without a sort of its own the error stays an error', async () => {
        client.queryGet = async () => {throw Object.assign(new Error('unsupportedSort'), {type: 'unsupportedSort'})};
        await assert.rejects(store.load(), /unsupportedSort/)
    });
});

describe('Ctrl+A (GO.main.addon.HotKeys within)', () => {
    let sent, keys, sendMessageToApp, nodes, doc;

    const press  = (target, code = 'KeyA', ctrlKey = true) => {
              let prevented = false;
              keys.onKeyDown({code, key: 'a', ctrlKey, target, preventDefault: () => prevented = true, stopPropagation() {}});
              return prevented
          };

    beforeEach(() => {
        sent  = [];
        nodes = {};
        sendMessageToApp = DomEvents.sendMessageToApp;
        DomEvents.sendMessageToApp = data => sent.push(data);
        doc = Object.getOwnPropertyDescriptor(globalThis, 'document');
        globalThis.document = {getElementById: id => nodes[id]};
        keys = Object.create(HotKeys.prototype);
        keys.targets = new Map();
        keys.scoped  = new Set()
    });

    afterEach(() => {
        DomEvents.sendMessageToApp = sendMessageToApp;
        doc ? Object.defineProperty(globalThis, 'document', doc) : delete globalThis.document
    });

    it('fires only with the focus in the grid, not in a field, and before a window-wide combo', () => {
        const cell  = {tagName: 'DIV'},
              input = {tagName: 'INPUT'},
              out   = {tagName: 'DIV'};

        nodes.grid = {contains: n => n === cell || n === input};
        nodes.main = {contains: () => true};
        keys.register({id: 'main', combos: ['Ctrl+KeyA']});
        keys.register({id: 'grid', combos: ['Ctrl+KeyA'], within: true});

        assert.equal(press(cell), true);
        assert.equal(sent.at(-1).id, 'grid');
        assert.equal(press(input), true, 'the window-wide one');
        assert.equal(sent.at(-1).id, 'main');

        keys.unregister({id: 'main'});
        assert.equal(press(input), false, 'select all of the field text stays');
        assert.equal(press(out), false, 'outside the grid');
        keys.unregister({id: 'grid'});
        assert.equal(keys.scoped.size, 0)
    });

    it('a multi-select grid selects all loaded rows on goHotKey', async () => {
        let registered;
        const ns = Neo.ns('GO.main.addon.HotKeys', true), register = ns.register;
        ns.register = data => registered = data;
        const main = Neo.Main;
        Neo.Main = {importAddon: async () => {}};
        Neo.main ??= {};
        const domEvents = Neo.main.DomEvents;
        Neo.main.DomEvents ??= {registerPreventDefaultTargets: async () => {}};
        const getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);

        try {
            const grid = Neo.create(GridPanel, {appName: 'test', multiSelect: true, columns: [{dataField: 'name'}],
                store: {module: JmapStore, entity: 'Note', autoLoad: false, model: {fields: [{name: 'id'}]}}});
            await tick();
            assert.deepEqual(registered.combos, ['Ctrl+KeyA', 'Meta+KeyA']);
            assert.equal(registered.within, true);

            let selected;
            grid.selectTraitRecords = records => selected = records;
            grid.store.add([{id: 1}, {id: 2}]);
            const listener = [].concat(grid.domListeners).find(l => l.goHotKey);
            listener.goHotKey.call(listener.scope, {id: 'another-grid', combo: 'Ctrl+KeyA'});
            assert.equal(selected, undefined, 'the combination of a grid inside it');
            listener.goHotKey.call(listener.scope, {id: grid.id, combo: 'Ctrl+KeyA'});
            assert.equal(selected.length, 2);
            grid.destroy()
        } finally {
            ns.register = register;
            Neo.Main = main;
            Neo.main.DomEvents = domEvents;
            Neo.getComponent = getComponent
        }
    });
});

describe('destroyEntities() "Deleting..." (ExtJS GridTrait doDelete)', () => {
    const call = client.call, ask = ConfirmDialog.ask;
    let release, calls;

    beforeEach(() => {
        calls = 0;
        ConfirmDialog.ask = async () => true;
        client.call = () => (calls++, new Promise(resolve => release = () => resolve({destroyed: [1]})))
    });

    afterEach(() => {
        client.call = call;
        ConfirmDialog.ask = ask
    });

    it('masks the owner while the request runs and refuses a second delete meanwhile', async () => {
        const owner = {appName: 'test', windowId: 1, isLoading: false},
              done  = destroyEntities(owner, 'Note', [{id: 1}]);

        await tick();
        assert.equal(owner.isLoading, 'Deleting...');
        assert.equal(await destroyEntities(owner, 'Note', [{id: 1}]), false);
        assert.equal(calls, 1);
        release();
        assert.deepEqual(await done, {destroyed: ['1'], failed: {}});
        assert.equal(owner.isLoading, false);

        // asking counts too: a second delete while the question is open is refused
        let answer;
        ConfirmDialog.ask = () => new Promise(resolve => answer = resolve);
        const asking = destroyEntities(owner, 'Note', [{id: 1}]);
        assert.equal(await destroyEntities(owner, 'Note', [{id: 1}]), false);
        answer(false);
        assert.equal(await asking, false);
        assert.equal(owner.isLoading, false);
        ConfirmDialog.ask = async () => true;

        // free again
        const again = destroyEntities(owner, 'Note', [{id: 1}]);
        await tick();
        release();
        assert.ok(await again)
    });
});
