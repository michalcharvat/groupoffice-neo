// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapStore} = await import('../src/data/JmapStore.mjs');
const {default: client}    = await import('../src/jmap/Client.mjs');

describe('JmapStore toRecords and pushes during the first load', () => {
    let store, queryGet, queries;

    beforeEach(() => {
        queries  = [];
        queryGet = client.queryGet;
        client.queryGet = async (entity, params) => {
            queries.push(params);
            await new Promise(resolve => setTimeout(resolve, 5));
            // two messages, one returned per page, two files each
            const id = String(params.position + 1);
            return {list: [{id, files: ['a', 'b']}], total: 2}
        };
    });
    afterEach(() => {
        client.queryGet = queryGet;
        store.destroy()
    });

    it('toRecords: rows of the entities, paging by entity position', async () => {
        store = Neo.create(JmapStore, {
            entity    : 'SfChatMessage',
            autoLoad  : false,
            scrollLoad: true,
            pageSize  : 1,
            model     : {fields: [{name: 'id'}, {name: 'name'}]},
            toRecords : list => list.flatMap(m => m.files.map(name => ({id: m.id + ':' + name, name})))
        });

        await store.load();
        assert.deepEqual(store.items.map(r => r.id), ['1:a', '1:b']);
        assert.equal(store.hasMore(), true, 'one of two messages loaded');

        const added = await store.loadMore();
        assert.equal(queries[1].position, 1, 'the next message, not the third row');
        assert.deepEqual(added.map(r => r.id), ['2:a', '2:b']);
        assert.equal(store.count, 4);
        assert.equal(store.hasMore(), false);

        await store.load({keepCount: true});
        assert.equal(queries[2].limit, 2, 'keepCount reloads the loaded messages');
    });

    it('toRecords: pages without rows load on; paging follows the query ids', async () => {
        // message 1 has no files, Entity/get leaves out message 2
        client.queryGet = async (entity, params) => {
            queries.push(params);
            const id = String(params.position + 1);
            return {list: id === '2' ? [] : [{id, files: id === '1' ? [] : ['a']}], ids: [id], total: 3}
        };
        store = Neo.create(JmapStore, {
            entity    : 'SfChatMessage',
            autoLoad  : false,
            scrollLoad: true,
            pageSize  : 1,
            model     : {fields: [{name: 'id'}, {name: 'name'}]},
            toRecords : list => list.flatMap(m => m.files.map(name => ({id: m.id + ':' + name, name})))
        });

        // load() awaits the continuation
        await store.load();
        assert.deepEqual(queries.map(q => q.position), [0, 1, 2]);
        assert.deepEqual(store.items.map(r => r.id), ['3:a']);
        assert.equal(store.hasMore(), false);
    });

    it('toRecords: a failed continuation of a first page without rows rejects load()', async () => {
        client.queryGet = async (entity, params) => {
            queries.push(params);
            if (params.position) {
                throw new Error('offline')
            }
            return {list: [{id: '1', files: []}], total: 2}
        };
        store = Neo.create(JmapStore, {
            entity    : 'SfChatMessage',
            autoLoad  : false,
            scrollLoad: true,
            pageSize  : 1,
            model     : {fields: [{name: 'id'}, {name: 'name'}]},
            toRecords : list => list.flatMap(m => m.files.map(name => ({id: m.id + ':' + name, name})))
        });

        await assert.rejects(store.load(), /offline/);
        assert.equal(queries.length, 2);
        assert.equal(store.isLoading, false);
    });

    it('toRecords: load() awaits a continuation a load listener started', async () => {
        client.queryGet = async (entity, params) => {
            queries.push(params);
            await new Promise(resolve => setTimeout(resolve, 5));
            if (params.position) {
                throw new Error('offline')
            }
            return {list: [{id: '1', files: []}], total: 2}
        };
        store = Neo.create(JmapStore, {
            entity    : 'SfChatMessage',
            autoLoad  : false,
            scrollLoad: true,
            pageSize  : 1,
            model     : {fields: [{name: 'id'}, {name: 'name'}]},
            toRecords : list => list.flatMap(m => m.files.map(name => ({id: m.id + ':' + name, name})))
        });
        // as the grid asking for more on its load
        store.on('load', () => store.hasMore() && store.loadMore().catch(() => {}));

        await assert.rejects(store.load(), /offline/);
        assert.equal(queries.length, 2, 'one continuation');
    });

    it('toRecords: two pages without rows and a loadMore listener starting page 3: load() awaits page 3', async () => {
        let fail = false;
        client.queryGet = async (entity, params) => {
            queries.push(params);
            await new Promise(resolve => setTimeout(resolve, 5));
            if (fail && params.position === 2) {
                throw new Error('offline')
            }
            const id = String(params.position + 1);
            return {list: [{id, files: id === '3' ? ['a'] : []}], total: 3}
        };
        const create = () => {
            store?.destroy();
            store = Neo.create(JmapStore, {
                entity    : 'SfChatMessage',
                autoLoad  : false,
                scrollLoad: true,
                pageSize  : 1,
                model     : {fields: [{name: 'id'}, {name: 'name'}]},
                toRecords : list => list.flatMap(m => m.files.map(name => ({id: m.id + ':' + name, name})))
            });
            // as the grid asking for more after rows came
            store.on('loadMore', () => store.hasMore() && store.loadMore().catch(() => {}));
        };

        create();
        const items = await store.load();
        assert.deepEqual(queries.map(q => q.position), [0, 1, 2]);
        assert.deepEqual(items.map(r => r.id), ['3:a']);
        assert.equal(store.isLoading, false);

        fail = true;
        queries.length = 0;
        create();
        await assert.rejects(store.load(), /offline/);
        assert.deepEqual(queries.map(q => q.position), [0, 1, 2]);
    });

    it('toRecords: a push during a first page without rows: load() awaits the reload', async () => {
        let total = 1;
        client.queryGet = async (entity, params) => {
            queries.push(params);
            // the server's snapshot when the query arrives: the first query does not see the pushed entity
            const count = total,
                  list  = Array.from({length: count}, (v, i) => ({id: String(i + 1), files: i ? ['a'] : []}));
            await new Promise(resolve => setTimeout(resolve, 5));
            return {list: list.slice(params.position, params.position + params.limit), total: count}
        };
        store = Neo.create(JmapStore, {
            entity    : 'SfChatMessage',
            autoLoad  : false,
            scrollLoad: true,
            pageSize  : 1,
            model     : {fields: [{name: 'id'}, {name: 'name'}]},
            toRecords : list => list.flatMap(m => m.files.map(name => ({id: m.id + ':' + name, name})))
        });

        const running = store.load();
        total = 2;
        client.fire('stateChange', {changed: ['SfChatMessage']});
        const items = await running;
        assert.equal(store.isLoading, false);
        assert.deepEqual(queries.map(q => q.position), [0, 0, 1], 'the replay, then its continuation');
        assert.deepEqual(items.map(r => r.id), ['2:a']);
    });

    it('numbered paging: a last page whose entities Entity/get leaves out loads once, not forever', async () => {
        client.queryGet = async (entity, params) => {
            queries.push(params);
            // page 2 of 2: the query has an id, Entity/get returns nothing
            return {list: params.position ? [] : [{id: '1'}], ids: [String(params.position + 1)], total: 2}
        };
        store = Neo.create(JmapStore, {entity: 'Note', autoLoad: false, pageSize: 1, model: {fields: [{name: 'id'}]}});

        store._currentPage = 2;
        await store.load();
        assert.equal(store.count, 0);

        // the page shrank away from page 3: back to the last page 2 once, which stays empty
        queries.length = 0;
        store._currentPage = 3;
        client.queryGet = async (entity, params) => {
            queries.push(params);
            return {list: [], ids: params.position === 2 ? [] : ['2'], total: 2}
        };
        await store.load();
        assert.deepEqual(queries.map(q => q.position), [2, 1]);
        assert.equal(store.currentPage, 2);
    });

    it('a load started after a push serves it', async () => {
        store = Neo.create(JmapStore, {entity: 'Note', autoLoad: false, model: {fields: [{name: 'id'}]}});

        store.load();
        client.fire('stateChange', {changed: ['Note']});
        await store.load();
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.equal(queries.length, 2);
    });

    it('reloads once after a push that came during the first load', async () => {
        store = Neo.create(JmapStore, {entity: 'Note', autoLoad: false, model: {fields: [{name: 'id'}]}});

        const running = store.load();
        client.fire('stateChange', {changed: ['Note']});
        client.fire('stateChange', {changed: ['Note']});
        await running;
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.equal(queries.length, 2);
        assert.equal(store.pushPending, false);

        // not loaded, not loading: nothing to reload
        store.isLoaded = false;
        client.fire('stateChange', {changed: ['Note']});
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.equal(queries.length, 2);
    });
    it('toRecords with an unlimited page: a push reload stays unlimited and shows a new entity', async () => {
        let total = 1;
        client.queryGet = async (entity, params) => {
            queries.push(params);
            const list = Array.from({length: total}, (v, i) => ({id: String(i + 1), files: ['a']}));
            return {list: params.limit ? list.slice(0, params.limit) : list, total}
        };
        store = Neo.create(JmapStore, {
            entity    : 'SfChatMessage',
            autoLoad  : false,
            scrollLoad: true,
            pageSize  : 0,
            model     : {fields: [{name: 'id'}, {name: 'name'}]},
            toRecords : list => list.flatMap(m => m.files.map(name => ({id: m.id + ':' + name, name})))
        });

        await store.load();
        total = 2;
        client.fire('stateChange', {changed: ['SfChatMessage']});
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.equal(queries[1].limit, undefined, 'no limit at the old entity count');
        assert.deepEqual(store.items.map(r => r.id), ['1:a', '2:a']);
    });

    it('a late response skips toRecords', async () => {
        const calls = [];
        store = Neo.create(JmapStore, {
            entity    : 'SfChatMessage',
            autoLoad  : false,
            scrollLoad: true,
            pageSize  : 1,
            model     : {fields: [{name: 'id'}, {name: 'name'}]},
            toRecords : list => (calls.push(list[0].id), list.map(m => ({id: m.id + ':a', name: 'a'})))
        });

        await store.load();
        const more = store.loadMore();
        // a newer load replaces the page loadMore() asked for
        const load = store.load();
        assert.equal(await more, null);
        await load;
        assert.deepEqual(calls, ['1', '1'], 'not for the late page 2');

        // a load overtaken by another load
        calls.length = 0;
        const old = store.load();
        await store.load();
        assert.equal(await old, null);
        assert.deepEqual(calls, ['1']);
    });

    it('a failed first load is retried once after a push that came during it', async () => {
        let fail = 2;
        const answer = client.queryGet;
        client.queryGet = async (entity, params) => {
            const result = await answer(entity, params);
            if (fail-- > 0) {
                throw new Error('offline')
            }
            return result
        };
        store = Neo.create(JmapStore, {entity: 'Note', autoLoad: false, model: {fields: [{name: 'id'}]}});

        const running = store.load();
        client.fire('stateChange', {changed: ['Note']});
        await assert.rejects(running);
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.equal(queries.length, 2, 'retried once, the retry failed too');
        assert.equal(store.isLoading, false);
        assert.equal(store.pushPending, false);

        // a push during the next first load that succeeds: reloaded after it, not retried
        const next = store.load();
        client.fire('stateChange', {changed: ['Note']});
        await next;
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.equal(queries.length, 4);
        assert.equal(store.isLoaded, true);
    });
    it('toRecords: loadMore() keeps a row whose key equals a loaded entity id', async () => {
        client.queryGet = async (entity, params) => {
            queries.push(params);
            const id = String(params.position + 1);
            return {list: [{id, file: String(params.position + 2)}], total: 2}
        };
        store = Neo.create(JmapStore, {
            entity     : 'SfChatMessage',
            autoLoad   : false,
            scrollLoad : true,
            pageSize   : 1,
            keyProperty: 'file',
            model      : {fields: [{name: 'id'}, {name: 'file'}]},
            toRecords  : list => list.map(m => ({id: m.id, file: m.file}))
        });

        await store.load();
        await store.loadMore();
        assert.deepEqual(store.items.map(r => r.file), ['2', '3']);
    });
});
