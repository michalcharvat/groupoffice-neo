// Run from www/views/neo: ../../node_modules/.bin/mocha tests/jmapStoreOwnChange.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Component} = await import('../node_modules/neo.mjs/src/component/Base.mjs');
const {default: JmapStore} = await import('../src/data/JmapStore.mjs');
const {default: client}    = await import('../src/jmap/Client.mjs');

const tick = () => new Promise(resolve => setTimeout(resolve, 10));

/**
 * A fake api/jmap.php with one entity type (OwnNote): query, get and set move one state as the server does.
 */
describe('JmapStore: own changes patch, hidden stores wait (GOUI DataSourceStore)', () => {
    let fetchBefore, rows, state, queries, store, gate, normalize;

    before(() => {
        fetchBefore = globalThis.fetch;
        globalThis.fetch = async (url, {body, signal} = {}) => {
            if (String(url).includes('sse.php')) {
                return {ok: true, status: 200, body: new ReadableStream({start: c => signal?.addEventListener('abort', () => c.close())})}
            }

            // a test holds a set until it opens the gate
            gate && String(body).includes('/set') && await gate;

            const answered  = {},
                  responses = JSON.parse(body).map(([method, args, id]) => {
                const verb = method.split('/')[1];

                if (args['#ifInState']) {
                    args = {...args, ifInState: answered[args['#ifInState'].resultOf].newState}
                }

                if (verb === 'query') {
                    queries++;
                    return answered[id] = [method, {ids: rows.map(r => r.id), total: rows.length, position: 0}, id]
                }

                // no change log: the store reloads the page
                if (verb === 'changes') {
                    return [method, {oldState: args.sinceState, newState: String(state), hasMoreChanges: true}, id]
                }

                if (verb === 'get') {
                    return [method, {state: String(state), list: structuredClone(rows), notFound: []}, id]
                }

                const oldState = String(state),
                      updated  = {},
                      created  = {};

                Object.entries(args.create || {}).forEach(([key, values]) => {
                    const row = {id: String(rows.length + 10), modifiedAt: '', ...values};
                    rows.push(row);
                    created[key] = {id: row.id}
                });
                rows = rows.filter(r => !(args.destroy || []).includes(r.id));

                Object.entries(args.update || {}).forEach(([rowId, patch]) => {
                    const server = {modifiedAt: 'server', ...normalize?.(patch)};

                    Object.assign(rows.find(r => r.id === rowId), patch, server);
                    updated[rowId] = server
                });
                state++;

                return answered[id] = [method, {oldState, newState: String(state), updated, created, destroyed: args.destroy || []}, id]
            });

            return {ok: true, status: 200, json: async () => responses}
        }
    });

    after(() => globalThis.fetch = fetchBefore);

    beforeEach(async () => {
        rows    = [{id: '1', name: 'a', modifiedAt: ''}, {id: '2', name: 'b', modifiedAt: ''}];
        gate    = normalize = null;
        state   = 1;
        queries = 0;
        store   = Neo.create(JmapStore, {
            entity      : 'OwnNote',
            autoLoad    : false,
            trackChanges: true,
            model       : {fields: [{name: 'id'}, {name: 'name'}, {name: 'modifiedAt'}]},
            // an explicit sort of a field the tests do not change: without one any change could reorder
            jmapSort    : [{property: 'id'}]
        });
        await store.load();
        queries = 0
    });

    afterEach(() => store.destroy());

    // the store shows the query just set (as after its load): each guard test then tests its own condition
    const asLoaded = () => store.loadedQueryKey = store.queryKey();

    // a valid own change; `extra` varies one condition (its `changes` are merged into the valid ones)
    const change = ({changes, ...extra} = {}) => ({
        entity : 'OwnNote',
        origin : store,
        patches: {1: {name: 'x', modifiedAt: 'server'}},
        serverUpdated: {1: {modifiedAt: 'server'}},
        ...extra,
        changes: {created: [], updated: ['1'], destroyed: [], oldState: '1', newState: '2', ...changes}
    });

    it('a valid own change of another origin patches the sent values too (a dialog given the store as origin)', () => {
        client.fire('change', change());
        assert.equal(store.get('1').name, 'x');
        assert.equal(store.get('1').modifiedAt, 'server');
        assert.equal(store.loadedState, '2')
    });

    it('does not patch a new id of a relation the store resolves (the row shows the related name), nor a JMAP patch path', () => {
        // creator (Principal by createdBy) needs no declaration
        store.relations = ['creator'];

        client.fire('change', change({patches: {1: {createdBy: '5'}}}));
        assert.equal(store.loadedState, '1', 'relation id: the push reloads the row with its new creator');

        client.fire('change', change({patches: {1: {'customFields/color': 'red'}}}));
        assert.equal(store.loadedState, '1', 'patch path');

        client.fire('change', change());
        assert.equal(store.get('1').name, 'x', 'another field of the same store is still patched')
    });

    it('does not patch a change of a field the filter or the sort uses, or any field during a text search', () => {
        store.jmapFilter = {name: 'a'};
        asLoaded();
        client.fire('change', change());
        assert.equal(store.loadedState, '1', 'filter');

        store.jmapFilter = {};

        asLoaded();
        store.jmapSort = [{property: 'name'}];
        asLoaded();
        client.fire('change', change());
        assert.equal(store.loadedState, '1', 'sort');

        store.jmapSort = [];

        asLoaded();
        store.setFilter('search', {text: 'q'}).catch(() => {});
        store.isLoading = false;
        asLoaded();
        client.fire('change', change({patches: {1: {modifiedAt: 'server'}}}));
        assert.equal(store.loadedState, '1', 'text')
    });

    it('keeps a field edited again while the save ran, the next save sends it', async () => {
        const record = store.get('1');
        let open;

        gate      = new Promise(resolve => open = resolve);
        // the server changes the saved name (as a trim would)
        normalize = patch => patch.name ? {name: patch.name.toUpperCase()} : {};

        record.set({name: 'first'});
        const saving = store.save();
        await tick();
        record.set({name: 'second'});
        open();
        await saving;

        assert.equal(record.name, 'second', 'the newer edit stays');
        assert.equal(record.modifiedAt, 'server', 'the other server values are patched in');
        assert.equal(store.hasChanges(), true);

        gate = null;
        await store.save();
        assert.equal(rows[0].name, 'SECOND', 'the next save sent it')
    });

    it('a load while the save ran: no patch, the push reloads', async () => {
        let open;

        gate = new Promise(resolve => open = resolve);
        store.get('1').set({name: 'x'});
        const saving = store.save();
        await tick();
        store.dropCount++;   // as a load replacing the records
        open();
        await saving;
        assert.equal(store.loadedState, '1')
    });

    it('patches nothing when an updated id is not loaded but the filter uses the field, or a filter is no record field', () => {
        store.jmapFilter = {name: 'a'};
        asLoaded();
        client.fire('change', change({changes: {updated: ['9']}, patches: {9: {name: 'a'}}}));
        assert.equal(store.loadedState, '1', 'an unloaded id that may come in');

        store.jmapFilter = {hasEmailAddresses: true};

        asLoaded();
        client.fire('change', change());
        assert.equal(store.loadedState, '1', 'a derived filter');

        store.jmapFilter = {};

        asLoaded();
        store.jmapSort = [{property: 'category'}];
        asLoaded();
        client.fire('change', change({patches: {1: {name: 'x'}}}));
        assert.equal(store.loadedState, '1', 'a sort by no field of the records');

        store.jmapSort = [{property: 'modifiedAt'}];

        asLoaded();
        client.fire('change', change({serverUpdated: {1: null}, patches: {1: {name: 'x'}}}));
        assert.equal(store.loadedState, '1', 'updated null: maybe no longer readable');

        client.fire('change', change({patches: {1: {name: 'x'}}}));
        assert.equal(store.loadedState, '2', 'a field neither filter nor sort uses')
    });

    it('save() patches its own update and skips the push of it', async () => {
        assert.equal(store.loadedState, '1');
        store.get('1').set({name: 'edited'});
        await store.save();

        assert.equal(store.get('1').modifiedAt, 'server', 'the server value is patched in');
        assert.equal(store.get('1').name, 'edited');
        assert.equal(store.hasChanges(), false, 'the patch is no edit');
        assert.equal(store.loadedState, '2');

        // the push of that save
        client.fire('stateChange', {changed: ['OwnNote'], states: {OwnNote: '2'}});
        await tick();
        assert.equal(queries, 0, 'no reload')
    });

    it('a late push of the state before an own change reloads nothing', async () => {
        store.get('1').set({name: 'edited'});
        await store.save();
        client.fire('stateChange', {changed: ['OwnNote'], states: {OwnNote: '1'}});
        await tick();
        assert.equal(queries, 0)
    });

    it('a component in an inactive card (kept in the DOM) counts as hidden; activating the card reloads', async () => {
        const card = Neo.create(Component, {}),
              grid = Neo.create(Component, {parentComponent: card});

        grid.store = store;
        grid.mounted = card.mounted = true;
        card.wrapperCls = ['neo-inactive-item'];
        assert.equal(store.isHidden(), true);

        client.fire('stateChange', {changed: ['OwnNote'], states: {OwnNote: '5'}});
        await tick();
        assert.equal(queries, 0);

        card.wrapperCls = ['neo-active-item'];
        await store.pushLoad;
        assert.equal(queries, 1);
        grid.destroy();
        card.destroy()
    });

    it('an own create or destroy reaches the list without its push (the push connection is down)', async () => {
        // a state the client has not seen yet: the fake server starts each test at 1 again
        state = 1000;
        await store.load();
        await client.set('OwnNote', {create: {n: {name: 'new'}}});
        await store.pushLoad;
        await tick();
        assert.deepEqual(store.items.map(r => r.name), ['a', 'b', 'new'], 'the create shows');

        await client.set('OwnNote', {destroy: ['1']});
        await store.pushLoad;
        await tick();
        assert.deepEqual(store.items.map(r => r.name), ['b', 'new'], 'the destroy shows');

        // the push of the destroy comes late: the store is at its state already
        queries = 0;
        client.fire('stateChange', {changed: ['OwnNote'], states: {OwnNote: store.loadedState}});
        await tick();
        assert.equal(queries, 0)
    });

    it('a push of a newer state reloads', async () => {
        client.fire('stateChange', {changed: ['OwnNote'], states: {OwnNote: '5'}});
        await store.pushLoad;
        assert.equal(queries, 1)
    });

    it('a push without states (reconnect) reloads', async () => {
        client.fire('stateChange', {reconnect: true, changed: ['OwnNote']});
        await store.pushLoad;
        assert.equal(queries, 1)
    });

    it('does not patch on a state gap, a foreign update, a create, a destroy or a foreign origin', () => {
        const cases = {
            'state gap'    : change({changes: {oldState: '0'}}),
            'foreign update': change({changes: {updated: ['1', '2']}}),
            'create'       : change({changes: {created: ['3']}}),
            'destroy'      : change({changes: {destroyed: ['2']}}),
            'no origin'    : change({origin: null}),
            'other origin' : change({origin: {id: 'elsewhere'}})
        };

        store.boundComponents = () => [{id: 'grid'}];

        Object.entries(cases).forEach(([name, event]) => {
            client.fire('change', event);
            assert.equal(store.get('1').name, 'a', name);
            assert.equal(store.loadedState, '1', name)
        })
    });

    it('patches for an origin that holds every bound component, not for one beside another', () => {
        const grid = {id: 'grid'};

        store.boundComponents = () => [grid, {id: 'other'}];
        client.fire('change', change({origin: grid}));
        assert.equal(store.get('1').name, 'a');

        store.boundComponents = () => [grid];
        client.fire('change', change({origin: grid}));
        assert.equal(store.get('1').name, 'x', 'the sent value is patched in too');
        assert.equal(store.loadedState, '2')
    });

    it('a hidden store reloads once when a component becomes visible', async () => {
        const grid = Neo.create(Component, {});

        grid.store = store;
        assert.equal(store.isHidden(), true);

        client.fire('stateChange', {changed: ['OwnNote'], states: {OwnNote: '5'}});
        client.fire('stateChange', {changed: ['OwnNote'], states: {OwnNote: '6'}});
        await tick();
        assert.equal(queries, 0, 'nothing while hidden');
        assert.equal(store.dirty, true);

        grid.mounted = true;
        await store.pushLoad;
        await tick();
        assert.equal(queries, 1, 'one reload');
        assert.equal(store.dirty, false);

        grid.mounted = false;
        grid.mounted = true;
        await tick();
        assert.equal(queries, 1, 'not again');
        grid.destroy()
    });

    it('an empty hidden store reloads right away (a card hidden while empty shows its first row)', async () => {
        const grid = Neo.create(Component, {});

        rows = [];
        await store.load();
        grid.store = store;
        assert.equal(store.isHidden(), true);
        assert.equal(store.getCount(), 0);
        queries = 0;

        rows = [{id: '3', name: 'c', modifiedAt: ''}];
        client.fire('stateChange', {changed: ['OwnNote'], states: {OwnNote: '5'}});
        await store.pushLoad;
        await tick();
        assert.equal(store.dirty, false, 'not postponed');
        assert.equal(store.getCount(), 1, 'the first row is there while hidden');
        grid.destroy()
    });

    it('a store emptied by emptyScope() (a cleared detail card) does not query on a push', async () => {
        const grid = Neo.create(Component, {});

        grid.store = store;
        store.emptyScope();
        queries = 0;
        client.fire('stateChange', {changed: ['OwnNote'], states: {OwnNote: '5'}});
        await tick();
        assert.equal(queries, 0);
        assert.equal(store.getCount(), 0);
        grid.destroy()
    });

    it('reloadWhenHidden reloads a hidden store right away', async () => {
        const grid = Neo.create(Component, {});

        grid.store = store;
        store.reloadWhenHidden = true;
        client.fire('stateChange', {changed: ['OwnNote'], states: {OwnNote: '5'}});
        await store.pushLoad;
        assert.equal(queries, 1);
        grid.destroy()
    });
});
