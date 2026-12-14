// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: EntityList, withTitle} = await import('../src/grid/EntityList.mjs'),
      {default: TableTitle} = await import('../src/component/TableTitle.mjs'),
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

    ['addFor', 'onAdd', 'getGrid', 'selectWhenLoaded', 'onGridDeleted'].forEach(name => list[name] = proto[name]);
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

    it('returns the first container in the order of the ids, not of the answer', async () => {
        const list = fakeList();

        levels = {1: 50, 2: 50};
        client.get = async (entity, ids) => [...ids].reverse().map(id => ({id, permissionLevel: levels[id]}));
        assert.equal(await list.addFor('NoteBook', [1, 2]), '1');
    });

    it('disables Add instead of hiding it with addDenied disable', async () => {
        const addButton = {hidden: false, disabled: true},
              list      = fakeList({addDenied: 'disable', addButton, getReference: name => name === 'addButton' ? addButton : null});

        levels = {1: 50};
        await list.addFor('NoteBook', 1);
        assert.deepEqual(addButton, {hidden: false, disabled: false});
        await list.addFor('NoteBook', null);
        assert.deepEqual(addButton, {hidden: false, disabled: true});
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

    describe('selectWhenLoaded', () => {
        /**
         * A list over a grid with a store that fires its events by hand
         */
        function selectList(state = {}) {
            const listeners = [],
                  store     = {
                      isLoaded : false,
                      isLoading: false,
                      scoped   : true,
                      rows     : {'7': {id: '7'}},
                      hasScope : () => store.scoped,
                      get      : id => store.rows[id],
                      on       : l => listeners.push(l),
                      un       : l => listeners.splice(listeners.indexOf(l), 1),
                      fire     : (event, state) => {
                          Object.assign(store, state);
                          [...listeners].forEach(l => l[event]?.())
                      },
                      listeners,
                      ...state
                  },
                  grid      = {store, selected: [], selectTraitRecords: records => grid.selected.push(...records)};

            return fakeList({getReference: name => name === 'grid' ? grid : null, grid, store})
        }

        it('selects now when the scoped rows are in', async () => {
            const list = selectList({isLoaded: true});

            assert.deepEqual(await list.selectWhenLoaded(7), {id: '7'});
            assert.deepEqual(list.grid.selected, [{id: '7'}]);
        });

        it('waits for a scoped load that is not running, also after a failed one', async () => {
            const list    = selectList(),
                  {store} = list,
                  result  = list.selectWhenLoaded('7');

            store.fire('load', {isLoaded: true, scoped: false});
            store.fire('load', {isLoaded: true, scoped: true, isLoading: true});
            assert.equal(list.grid.selected.length, 0);
            // a failed load: loadError fires while isLoading is still true, the finally clears it
            store.fire('loadError');
            store.isLoading = false;
            assert.deepEqual(await result, {id: '7'});
            assert.deepEqual(list.grid.selected, [{id: '7'}]);
            assert.equal(store.listeners.length, 0);
        });

        it('a newer call cancels the wait; a row that is not loaded stays unselected', async () => {
            const list    = selectList(),
                  {store} = list,
                  first   = list.selectWhenLoaded('7'),
                  second  = list.selectWhenLoaded('8');

            assert.equal(await first, null);
            assert.equal(store.listeners.length, 1);
            store.fire('loadMore', {isLoaded: true});
            assert.equal(await second, null);
            assert.equal(list.grid.selected.length, 0);
            assert.equal(store.listeners.length, 0);
        });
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

    it('externalSearch: builds no toolbar; search() sets the latest search through applySearch', async () => {
        const {default: ListToolbar} = await import('../src/grid/ListToolbar.mjs'),
              built   = [],
              applied = [],
              {construct, setGrid} = ListToolbar.prototype;

        ListToolbar.prototype.construct = function(...args) { built.push('construct'); return construct.apply(this, args) };
        ListToolbar.prototype.setGrid   = function(...args) { built.push('setGrid'); return setGrid.apply(this, args) };

        const {default: JmapStore} = await import('../src/data/JmapStore.mjs'),
              store = Neo.create(JmapStore, {entity: 'Note', autoLoad: false});

        let list;
        try {
            list = Neo.create(EntityList, {
                externalSearch: true,
                // a plain component for the grid: a real grid needs a rendered DOM
                grid          : {module: Neo.component.Base, store},
                toolbar       : {applySearch(filter) { applied.push(filter); assert.equal(this, list) }}
            });
        } finally {
            Object.assign(ListToolbar.prototype, {construct, setGrid})
        }

        assert.deepEqual(built, [], 'no ListToolbar built or bound to the grid');
        assert.equal(list.getReference('listToolbar'), null);
        assert.equal(list.getReference('addButton'), null);

        store.setFilter = async () => assert.fail('applySearch replaces setFilter');

        list.search('a');
        await list.search('ab');
        assert.deepEqual(applied, [{text: 'ab', search: undefined}], 'only the latest search');

        const running = list.search('abc');
        list.cancelSearch();
        await running;
        assert.equal(applied.length, 1, 'cancelSearch() dropped it');
        list.destroy();
        store.destroy();
    });

        it('relays deleted and lets the module panel leave the shown record unless the grid navigated to the next row', () => {
        const fired = [],
              left  = [],
              list  = fakeList({
                  fire: (name, data) => fired.push([name, data]),
                  up  : config => config.isModulePanel ? {leaveDeletedRecords: (entity, ids) => left.push([entity, ids])} : null
              });

        list.getReference = name => name === 'grid' ? {navigateOnRowClick: true} : null;
        list.onGridDeleted({entity: 'Note', ids: ['1'], next: {id: 2}});
        list.onGridDeleted({entity: 'Note', ids: ['2'], next: null});

        assert.deepEqual(fired.map(([name, data]) => [name, data.ids]), [['deleted', ['1']], ['deleted', ['2']]]);
        assert.deepEqual(left, [['Note', ['2']]]);

        // navigateOnRowClick: false selects the next row without navigating: the shown record is left too
        const quiet = fakeList({
            fire: () => {},
            up  : config => config.isModulePanel ? {leaveDeletedRecords: (entity, ids) => left.push([entity, ids])} : null
        });

        quiet.getReference = name => name === 'grid' ? {navigateOnRowClick: false} : null;
        quiet.onGridDeleted({entity: 'Note', ids: ['4'], next: {id: 5}});
        assert.deepEqual(left, [['Note', ['2']], ['Note', ['4']]]);

        // not inside a module panel: nothing to leave
        fakeList({fire: () => {}, up: () => null}).onGridDeleted({entity: 'Note', ids: ['3'], next: null});
    });
    it('adds a count title after the show sidebar button unless the module has one', () => {
        const west = {cls: ['go-show-west']};

        // no title: one after the show sidebar button
        const plain = EntityList.titleItems([west]);
        assert.equal(plain.length, 2);
        assert.equal(plain[0], west);
        assert.equal(plain[1].title, undefined);
        assert.equal(plain[1].module.prototype.ntype, 'go-table-title');

        // a heading is no title (no conversion): the title goes in next to it
        const heading     = {ntype: 'component', tag: 'h4', cls: ['go-toolbar-heading'], text: 'Certificates'},
              withHeading = EntityList.titleItems([west, heading]);
        assert.equal(withHeading.length, 3);
        assert.equal(withHeading[1].module, plain[1].module);
        assert.equal(withHeading[2], heading);

        // the module's TableTitle stays alone
        const module = [west, {module: plain[1].module, reference: 'tableTitle', title: 'Certificates'}];
        assert.equal(EntityList.titleItems(module), module);

        // an own title stays alone
        const own = [{ntype: 'go-table-title'}];
        assert.equal(EntityList.titleItems(own), own);
    });
});

describe('GO.grid.EntityList module title', () => {
    const west  = {cls: ['small', 'go-show-west']},
          title = {module: TableTitle, title: 'Ares'};

    it('puts the title after the show sidebar button of start items without a title', () => {
        const button = {cls: 'small'};

        assert.deepEqual(withTitle([west, button], 'Ares'), [west, title, button]);
        assert.deepEqual(withTitle([], 'Ares'), [title]);
        const own = {ntype: 'go-table-title', title: 'Own'};
        assert.deepEqual(withTitle([own], 'Ares'), [own]);
    });

    it('keeps start items with a title of their own, or without a module title', () => {
        [
            [west, {module: TableTitle, title: 'Own'}],
            [west, {ntype: 'component', cls: ['go-toolbar-heading'], text: 'Equipment'}],
            [west, {ntype: 'component', cls: 'go-toolbar-title', text: 'Loading Conditions'}],
            [west, {ntype: 'component', tag: 'h4', text: 'Plain'}]
        ].forEach(items => assert.equal(withTitle(items, 'Ares'), items));
        assert.deepEqual(withTitle([west], null), [west]);
    });

    it('decides on the start items a subclass completed (one title in the toolbar)', async () => {
        const {default: ListToolbar} = await import('../src/grid/ListToolbar.mjs'),
              {default: JmapStore}   = await import('../src/data/JmapStore.mjs'),
              {construct, setGrid}   = ListToolbar.prototype,
              starts = [];

        class OwnHeadingList extends EntityList {
            static config = {className: 'Test.OwnHeadingList'}

            construct(config) {
                super.construct({...config, tbarStart: [...config.tbarStart, {ntype: 'component', tag: 'h3', cls: ['go-toolbar-title'], text: 'Own'}]})
            }
        }
        Neo.setupClass(OwnHeadingList);

        ListToolbar.prototype.construct = function(config) { starts.push(config.startItems); return construct.call(this, {...config, startItems: []}) };
        ListToolbar.prototype.setGrid   = () => {};

        const store = Neo.create(JmapStore, {entity: 'Note', autoLoad: false}),
              grid  = {module: Neo.component.Base, store};

        try {
            Neo.create(OwnHeadingList, {tbarStart: [west], moduleTitle: 'Ares', grid}).destroy();
            Neo.create(EntityList, {tbarStart: [west], moduleTitle: 'Ares', grid}).destroy();
        } finally {
            Object.assign(ListToolbar.prototype, {construct, setGrid})
        }

        assert.deepEqual(starts.map(items => items.map(item => item.text ?? item.title ?? 'west')), [['west', 'Own'], ['west', 'Ares']]);
    });
});
