// Run from www/views/neo: ../../node_modules/.bin/mocha tests/jmapStorePushChanges.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

await import('../node_modules/neo.mjs/src/component/Base.mjs');
const {default: JmapStore} = await import('../src/data/JmapStore.mjs');
const {default: client}    = await import('../src/jmap/Client.mjs');

/**
 * A fake api/jmap.php with one entity type (PushNote) and a change log: Entity/changes answers what changed since a
 * state, query sorts and filters by name, get counts the entities it reads.
 */
describe('JmapStore: a push gets only the changed records (Entity/changes)', () => {
    let fetchBefore, rows, state, log, read, calls, store, cannotCalculate;

    before(() => {
        fetchBefore = globalThis.fetch;
        globalThis.fetch = async (url, {body, signal} = {}) => {
            if (String(url).includes('sse.php')) {
                return {ok: true, status: 200, body: new ReadableStream({start: c => signal?.addEventListener('abort', () => c.close())})}
            }

            const responses = JSON.parse(body).map(([method, args, id]) => {
                const verb = method.split('/')[1];

                calls?.push(verb);

                if (verb === 'changes') {
                    if (cannotCalculate) {
                        return ['error', {type: 'cannotCalculateChanges'}, id]
                    }

                    const since = log.filter(c => c.state > Number(args.sinceState)),
                          ids   = type => [...new Set(since.filter(c => c.type === type).map(c => c.id))];

                    return [method, {oldState: args.sinceState, newState: String(state), created: ids('created'),
                        updated: ids('updated'), destroyed: ids('destroyed'), hasMoreChanges: false}, id]
                }

                if (verb === 'query') {
                    const dir    = args.sort?.[0]?.isAscending === false ? -1 : 1,
                          sorted = rows.filter(r => !args.filter?.name || r.name.startsWith(args.filter.name))
                              .sort((a, b) => dir * a.name.localeCompare(b.name)),
                          ids    = sorted.map(r => r.id).slice(args.position || 0, args.limit ? (args.position || 0) + args.limit : undefined);

                    return [method, {ids, total: sorted.length, position: args.position || 0, queryState: String(state)}, id]
                }

                // get, by ids or by the query's ids (result reference)
                // a result reference (query → get) is filled in below
                const list = args.ids ? structuredClone(rows.filter(r => args.ids.includes(r.id))) : null;

                return [method, {state: String(state), list, notFound: []}, id]
            });

            // resolve the result references of query → get
            const byId = Object.fromEntries(responses.map(r => [r[2], r]));

            JSON.parse(body).forEach(([, args, id]) => {
                if (args['#ids']) {
                    const ids = byId[args['#ids'].resultOf][1].ids;
                    byId[id][1].list = structuredClone(rows.filter(r => ids.includes(r.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)))
                }
            });

            responses.forEach(([method, args]) => method.endsWith('/get') && (read += args.list.length));

            return {ok: true, status: 200, json: async () => responses}
        }
    });

    after(() => globalThis.fetch = fetchBefore);

    // a change on the server by someone else: the row, the log, the state
    const serverChange = (type, row) => {
        state++;

        if (type === 'created') {
            rows.push(row)
        } else if (type === 'destroyed') {
            rows = rows.filter(r => r.id !== row.id)
        } else {
            Object.assign(rows.find(r => r.id === row.id), row)
        }

        log.push({state, type, id: row.id})
    };

    const push = async () => {
        client.fire('stateChange', {changed: ['PushNote'], states: {PushNote: String(state)}});
        await store.pushLoad
    };

    const names = () => store.items.map(r => r.name);

    const create = config => Neo.create(JmapStore, {
        entity  : 'PushNote',
        autoLoad: false,
        model   : {fields: [{name: 'id'}, {name: 'name'}, {name: 'note'}]},
        jmapSort: [{property: 'name', isAscending: true}],
        ...config
    });

    beforeEach(async () => {
        calls = [];
        rows  = ['a', 'b', 'c', 'd', 'e', 'f'].map((name, i) => ({id: String(i + 1), name, note: ''}));
        state = 1;
        log   = [];
        cannotCalculate = false;
        store = create();
        await store.load();
        read  = 0;
        calls = []
    });

    afterEach(() => store.destroy());

    it('a foreign update of a field no filter or sort uses: Entity/get of that record only, a refresh load', async () => {
        const events = [];

        store.on({beforeLoad: () => events.push('beforeLoad'), load: () => events.push('load:' + store.keepPosition)});
        serverChange('updated', {id: '2', note: 'changed'});
        await push();

        assert.deepEqual(calls, ['changes', 'get']);
        assert.equal(read, 1);
        assert.equal(store.get('2').note, 'changed');
        assert.deepEqual(names(), ['a', 'b', 'c', 'd', 'e', 'f']);
        // the grid keeps its rows' keys (selection) and its position; name loaders (ContactGrid) follow the load event
        assert.deepEqual(events, ['beforeLoad', 'load:true']);
        assert.equal(store.loadedState, String(state))
    });

    it('an updated record the server no longer gives (deleted, no longer readable) leaves the page', async () => {
        serverChange('created', {id: '7', name: 'g', note: ''});
        // updated, then gone before the get: the query still lists it, the get leaves it out
        serverChange('updated', {id: '2', note: 'x'});
        const getBefore = globalThis.fetch;
        globalThis.fetch = async (url, init) => {
            const response = await getBefore(url, init), json = await response.json();

            json.forEach(([method, args]) => method === 'PushNote/get' && args.list && (args.list = args.list.filter(r => r.id !== '2')));
            return {...response, json: async () => json}
        };

        try {
            await push()
        } finally {
            globalThis.fetch = getBefore
        }

        assert.deepEqual(names(), ['a', 'c', 'd', 'e', 'f', 'g'])
    });

    it('answers read at a newer state than the changes: the page reloads', async () => {
        serverChange('updated', {id: '2', note: 'x'});
        const changesBefore = globalThis.fetch;
        // another change lands between Entity/changes and the get
        globalThis.fetch = async (url, init) => {
            String(init?.body).includes('/get') && log.length === 1 && serverChange('updated', {id: '3', note: 'y'});
            return changesBefore(url, init)
        };

        try {
            await push()
        } finally {
            globalThis.fetch = changesBefore
        }

        assert.deepEqual(calls, ['changes', 'get', 'query', 'get']);
        assert.equal(store.get('3').note, 'y')
    });

    it('a record patched locally since the load shows the server value of a change that restores the loaded data', async () => {
        // an own change patched in (onClientChange()), not in the data the store got last
        store.get('2').set({note: 'saved'});
        serverChange('updated', {id: '2', note: ''});
        await push();

        assert.equal(store.get('2').note, '')
    });

    it('a push right after pushLoad starts a new pass', async () => {
        serverChange('updated', {id: '2', note: 'x'});
        await push();
        serverChange('updated', {id: '3', note: 'y'});
        await push();

        assert.equal(calls.filter(c => c === 'changes').length, 2);
        assert.equal(store.get('3').note, 'y')
    });

    it('no changes (another state only): beforeLoad and a refresh load still fire, nothing is read', async () => {
        const events = [];

        store.on({beforeLoad: () => events.push('beforeLoad'), load: () => events.push('load')});
        state++;
        await push();

        assert.deepEqual(calls, ['changes']);
        assert.deepEqual(events, ['beforeLoad', 'load']);
        assert.equal(store.loadedState, String(state))
    });

    it('after a failed load the push reloads the page asked for', async () => {
        store.loadFailed = true;
        serverChange('updated', {id: '2', note: 'x'});
        await push();

        assert.deepEqual(calls, ['query', 'get'])
    });

    it('a change of the sort field: query of the ids, the record moves; nothing else is read again', async () => {
        serverChange('updated', {id: '1', name: 'z'});
        await push();

        assert.deepEqual(calls, ['changes', 'get', 'query']);
        assert.equal(read, 1);
        assert.deepEqual(names(), ['b', 'c', 'd', 'e', 'f', 'z'])
    });

    it('a create and a destroy: query of the ids, Entity/get of the new record only', async () => {
        serverChange('created', {id: '7', name: 'bb', note: ''});
        serverChange('destroyed', {id: '3'});
        await push();

        assert.deepEqual(calls, ['changes', 'query', 'get']);
        assert.equal(read, 1);
        assert.deepEqual(names(), ['a', 'b', 'bb', 'd', 'e', 'f']);
        assert.equal(store.totalCount, 6)
    });

    it('an update of a record not on the page that now matches the filter comes in', async () => {
        store.destroy();
        store = create({jmapFilter: {name: 'a'}});
        await store.load();
        read  = 0;
        calls = [];

        serverChange('updated', {id: '4', name: 'ad'});
        await push();

        assert.deepEqual(calls, ['changes', 'query', 'get']);
        assert.equal(read, 1);
        assert.deepEqual(names(), ['a', 'ad'])
    });

    it('cannotCalculateChanges: the page reloads as before', async () => {
        cannotCalculate = true;
        serverChange('updated', {id: '2', note: 'x'});
        await push();

        assert.deepEqual(calls, ['changes', 'query', 'get']);
        assert.equal(read, 6);
        assert.equal(store.get('2').note, 'x')
    });

    it('stores of one type at one state share the Entity/changes call', async () => {
        const other = create();

        await other.load();
        calls = [];
        serverChange('updated', {id: '2', note: 'x'});
        client.fire('stateChange', {changed: ['PushNote'], states: {PushNote: String(state)}});
        await Promise.all([store.pushLoad, other.pushLoad]);

        assert.equal(calls.filter(c => c === 'changes').length, 1);
        assert.equal(other.get('2').note, 'x');
        other.destroy()
    });

    it('scrollLoad keeps the count loaded: the query asks for as many as are on screen', async () => {
        store.destroy();
        store = create({scrollLoad: true, pageSize: 2});
        await store.load();
        await store.loadMore();
        read  = 0;
        calls = [];

        serverChange('created', {id: '7', name: 'aa', note: ''});
        await push();

        assert.deepEqual(calls, ['changes', 'query', 'get']);
        assert.equal(read, 1);
        assert.deepEqual(names(), ['a', 'aa', 'b', 'c'], 'four rows, as loaded');
        assert.equal(store.totalCount, 7)
    });

    it('a change of a related or watched type reloads the page', async () => {
        store.destroy();
        store = create({watch: ['PushNote', 'Other']});
        await store.load();
        calls = [];

        client.fire('stateChange', {changed: ['Other'], states: {Other: '9'}});
        await store.pushLoad;

        assert.deepEqual(calls, ['query', 'get'])
    });

    it('a push while an update runs is followed after it, from the new state', async () => {
        serverChange('updated', {id: '2', note: 'x'});
        client.fire('stateChange', {changed: ['PushNote'], states: {PushNote: String(state)}});
        serverChange('updated', {id: '3', note: 'y'});
        client.fire('stateChange', {changed: ['PushNote'], states: {PushNote: String(state)}});
        // pushLoad (a pull to refresh waits for it) ends after the second pass too
        await store.pushLoad;

        assert.equal(calls.filter(c => c === 'changes').length, 2);
        assert.equal(store.get('2').note, 'x');
        assert.equal(store.get('3').note, 'y');
        assert.equal(store.loadedState, String(state))
    });
});
