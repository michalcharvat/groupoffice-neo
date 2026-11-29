// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: EntityList} = await import('../src/grid/EntityList.mjs'),
      {default: client}     = await import('../src/jmap/Client.mjs');

const proto = EntityList.prototype;

/**
 * A stand-in for an entity list: its Add button and grid, with the EntityList methods on it
 */
function fakeList(config = {}) {
    const addButton = {hidden: true},
          dialogs   = [],
          grid      = {openDialog: async config => dialogs.push(config)},
          list      = {
              addButton,
              dialogs,
              addValues   : null,
              getReference: name => ({addButton, grid})[name] || null,
              ...config
          };

    // the reactive mayAdd: its setter runs afterSetMayAdd()
    let mayAdd = false;
    Object.defineProperty(list, 'mayAdd', {
        get: () => mayAdd,
        set: value => {
            const old = mayAdd;
            mayAdd = value;
            proto.afterSetMayAdd.call(list, value, old)
        }
    });

    ['addFor', 'onAdd', 'getGrid'].forEach(name => list[name] = proto[name]);
    return list
}

describe('GO.grid.EntityList', () => {
    const get = client.get;
    let levels, asked;

    beforeEach(() => {
        asked  = [];
        levels = {};
        client.get = async (entity, ids, properties) => {
            asked.push({entity, ids, properties});
            return ids.map(id => ({id, permissionLevel: levels[id]}))
        }
    });

    afterEach(() => client.get = get);

    it('shows Add when the user may create in one of the containers', async () => {
        const list = fakeList();

        levels = {1: 10, 2: 20};
        assert.equal(await list.addFor('NoteBook', [1, 2]), '2');
        assert.equal(list.mayAdd, true);
        assert.equal(list.addButton.hidden, false);
        assert.deepEqual(asked, [{entity: 'NoteBook', ids: ['1', '2'], properties: ['id', 'permissionLevel']}]);
    });

    it('hides Add without create permission, without ids and when the request fails', async () => {
        const list = fakeList(),
              warn = console.warn;

        levels = {1: 10};
        assert.equal(await list.addFor('NoteBook', 1), null);
        assert.equal(list.addButton.hidden, true);

        assert.equal(await list.addFor('NoteBook', null), null);
        assert.equal(asked.length, 1, 'no request without ids');

        client.get = async () => {
            throw new Error('offline')
        };
        console.warn = () => {};
        try {
            assert.equal(await list.addFor('NoteBook', 1), null);
        } finally {
            console.warn = warn
        }
        assert.equal(list.mayAdd, false);
    });

    it('applies only the latest addFor()', async () => {
        const list = fakeList();
        let release;

        levels = {1: 50, 2: 10};
        const slow = client.get;
        client.get = async (...args) => {
            if (args[1][0] === '1') {
                await new Promise(resolve => release = resolve)
            }
            return slow(...args)
        };

        const first  = list.addFor('NoteBook', 1),
              second = list.addFor('NoteBook', 2);

        await second;
        release();
        assert.equal(await first, null);
        assert.equal(list.mayAdd, false);
    });

    it('opens the entity dialog with a copy of addValues', async () => {
        const values = {noteBookId: '2'},
              list   = fakeList({addValues: values});

        await list.onAdd();
        list.addValues = null;
        await list.onAdd();
        assert.deepEqual(list.dialogs, [{values: {noteBookId: '2'}}, {}]);
        assert.notEqual(list.dialogs[0].values, values);
    });

    describe('loadNames', () => {
        /**
         * bindNames() on a fake list, store and grid; returns the loadNames calls and the refreshes
         */
        function bind(isLoaded, {isLoading = false, loadNames} = {}) {
            const calls     = [],
                  listeners = {},
                  grid      = {refreshed: 0, refreshRows: () => grid.refreshed++},
                  store     = {items: [{id: 1}], isLoaded, isLoading, on: l => Object.assign(listeners, l)},
                  list      = {loadNames: loadNames || (async (records, opts) => calls.push({records, ...opts}))};

            proto.bindNames.call(list, store, grid);
            return {calls, listeners, grid}
        }

        const tick = () => new Promise(resolve => setTimeout(resolve));

        it('runs for the rows a loaded store holds, as a fresh load', async () => {
            const {calls, grid} = bind(true);

            await tick();
            assert.deepEqual(calls, [{records: [{id: 1}], fresh: true}]);
            assert.equal(grid.refreshed, 1);
            assert.equal(bind(false).calls.length, 0, 'nothing before the first load');
            assert.equal(bind(true, {isLoading: true}).calls.length, 0, 'a running load brings its own');
        });

        it('a failing loadNames is logged and the rows render', async () => {
            const error = console.error,
                  logged = [];

            console.error = (...args) => logged.push(args);
            try {
                const {grid} = bind(true, {loadNames: async () => {throw new Error('offline')}});

                await tick();
                assert.equal(grid.refreshed, 1);
                assert.equal(logged.length, 1);
            } finally {
                console.error = error
            }
        });

        it('the end of a chunked load adds names, a local sort none', async () => {
            const {calls, listeners} = bind(false);

            listeners.load({items: []});
            listeners.load({items: [], postChunkLoad: true, total: 50});
            listeners.load({items: [], isSort: true});
            await tick();
            assert.deepEqual(calls.map(call => call.fresh), [true, false]);
        });

        it('tells a full load from a load more and skips the load {postChunkLoad} of a load more', async () => {
            const {calls, listeners, grid} = bind(false);

            listeners.load({items: []});
            listeners.load({items: [], postChunkLoad: true});
            listeners.loadMore({records: []});
            await tick();
            assert.deepEqual(calls.map(call => call.fresh), [true, false]);
            assert.equal(grid.refreshed, 2);
        });
    });
});
