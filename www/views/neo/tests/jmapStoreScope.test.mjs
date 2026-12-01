// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapStore} = await import('../src/data/JmapStore.mjs');
const {default: client}    = await import('../src/jmap/Client.mjs');

describe('JmapStore scopeKeys', () => {
    let store, queryGet, queries;

    beforeEach(() => {
        queries  = [];
        queryGet = client.queryGet;
        client.queryGet = async (entity, params) => {
            queries.push(params.filter);
            await new Promise(resolve => setTimeout(resolve, 5));
            return {list: [{id: '1'}], total: 3}
        };
        store = Neo.create(JmapStore, {
            entity    : 'AmdPmsJob',
            autoLoad  : false,
            scrollLoad: true,
            pageSize  : 1,
            model     : {fields: [{name: 'id'}]},
            scopeKeys : ['componentIn', 'vessel']
        });
    });
    afterEach(() => {
        client.queryGet = queryGet;
        store.destroy()
    });

    it('hasScope() follows PHP empty()', () => {
        for (const value of [undefined, null, '', 0, '0', false]) {
            store.jmapFilter = {vessel: value, text: 'x'};
            assert.equal(store.hasScope(), false, String(value));
        }
        store.jmapFilter = {componentIn: []};
        assert.equal(store.hasScope(), false, '[]');
        store.jmapFilter = {componentIn: ['5']};
        assert.equal(store.hasScope(), true);
        store.jmapFilter = {vessel: 7};
        assert.equal(store.hasScope(), true);
    });

    it('loads with a scope, empties the store without one and drops a running answer', async () => {
        store.jmapFilter = {vessel: 7};
        await store.load();
        assert.equal(store.count, 1);
        assert.equal(store.isLoaded, true);

        const running = store.load();
        store.jmapFilter = {vessel: ''};

        let loads = 0;
        store.on('load', () => loads++);
        assert.deepEqual(await store.load(), []);

        assert.equal(await running, null);
        assert.equal(store.count, 0);
        assert.equal(loads, 1);
        assert.equal(store.isLoaded, false);
        assert.equal(store.isLoading, false);
        assert.equal(queries.length, 2);
    });

    it('loadMore() queries nothing without a scope', async () => {
        store.jmapFilter = {vessel: 7};
        await store.load();
        store.jmapFilter = {};
        assert.equal(await store.loadMore(), null);
        assert.equal(queries.length, 1);
    });

    it('without scopeKeys every filter loads', async () => {
        store.scopeKeys = null;
        store.jmapFilter = {};
        await store.load();
        assert.equal(queries.length, 1);
    });
});

describe('JmapStore loadMore', () => {
    let store, queryGet;

    beforeEach(() => {
        queryGet = client.queryGet;
        client.queryGet = async (entity, {position}) => ({list: [{id: String(position + 1)}], total: 3});
        store = Neo.create(JmapStore, {
            entity    : 'Note',
            autoLoad  : false,
            scrollLoad: true,
            pageSize  : 1,
            model     : {fields: [{name: 'id'}]}
        });
    });
    afterEach(() => {
        client.queryGet = queryGet;
        store.destroy()
    });

    it('appends as a continuation, so a grid keeps its scroll position', async () => {
        await store.load();
        const loads = [];
        store.on('load', data => loads.push(data));
        await store.loadMore();
        assert.equal(store.count, 2);
        assert.equal(loads.length, 1);
        assert.equal(loads[0].postChunkLoad, true);
    });

    it('reloads from 0 after a failed load left the records of another sort', async () => {
        await store.load();
        await store.loadMore();

        const queries = [];
        store.jmapSort = [{property: 'number', isAscending: true}];
        client.queryGet = async () => {throw new Error('aborted')};
        await assert.rejects(store.load());

        client.queryGet = async (entity, params) => {
            queries.push(params);
            return {list: [{id: 'n' + params.position}], total: 3}
        };
        await store.loadMore();
        assert.equal(queries.length, 1);
        assert.equal(queries[0].position, 0, 'not position = count in the new sort');
        assert.equal(queries[0].sort[0].property, 'number');
        assert.deepEqual(store.items.map(r => r.id), ['n0']);

        // the next page continues in the new sort
        await store.loadMore();
        assert.equal(queries[1].position, 1);
        assert.deepEqual(store.items.map(r => r.id), ['n0', 'n1']);
    });

    it('a fully loaded old query still reloads after a failed load of another one', async () => {
        await store.load();
        await store.loadMore();
        await store.loadMore();
        assert.equal(store.hasMore(), false);

        store.jmapFilter = {text: 'x'};
        client.queryGet = async () => {throw new Error('aborted')};
        await assert.rejects(store.load());
        assert.equal(store.hasMore(), true, 'the old total does not hold for the new filter');

        client.queryGet = async (entity, {position}) => ({list: [{id: 'f' + position}], total: 5});
        await store.loadMore();
        assert.deepEqual(store.items.map(r => r.id), ['f0']);
    });

    it('keeps unsaved edits of the old records: the reload waits for their save', async () => {
        await store.load();
        store.jmapSort = [{property: 'number', isAscending: true}];
        client.queryGet = async () => {throw new Error('aborted')};
        await assert.rejects(store.load());

        let queries = 0;
        client.queryGet = async (entity, {position}) => (queries++, {list: [{id: String(position + 1)}], total: 3});
        store.trackChanges = true;
        store.changes.set('1', {});
        assert.equal(await store.loadMore(), null);
        assert.equal(queries, 0);
        assert.equal(store.hasChanges(), true);
        assert.equal(store.pushPending, true);
    });

    it('labels the loaded records with the query a beforeLoad listener changed', async () => {
        store.on('beforeLoad', () => store.jmapSort = [{property: 'number', isAscending: true}]);
        await store.load();
        assert.equal(store.loadedQueryKey, store.queryKey());
    });
});
