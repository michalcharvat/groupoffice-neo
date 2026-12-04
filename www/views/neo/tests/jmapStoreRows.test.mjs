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

        await store.load();
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.deepEqual(queries.map(q => q.position), [0, 1, 2]);
        assert.deepEqual(store.items.map(r => r.id), ['3:a']);
        assert.equal(store.hasMore(), false);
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
});
