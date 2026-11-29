// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JsonStore}    = await import('../src/data/JsonStore.mjs'),
      {default: JmapComboBox} = await import('../src/form/ComboBox.mjs'),
      {default: client}       = await import('../src/jmap/Client.mjs');

describe('GO.data.JsonStore', () => {
    const legacy = client.legacy,
          rows   = (from, to) => Array.from({length: to - from}, (_, i) => ({id: String(from + i), name: 'Row ' + (from + i)})),
          tick   = () => new Promise(resolve => setTimeout(resolve, 0));
    let calls, answer, store;

    beforeEach(() => {
        calls  = [];
        // 5 rows on the server; `answer` changes the reply of one test
        answer = params => ({results: rows(params.start, Math.min(5, params.start + (params.limit || 5))), total: 5, permission_level: 30});
        client.legacy = async (route, params) => {
            calls.push({route, params});
            await tick();
            return answer(params)
        };
        store = Neo.create(JsonStore, {url: 'test/item/store', pageSize: 2, baseParams: {folder: 1}, model: {fields: [{name: 'id'}, {name: 'name'}]}});
    });
    afterEach(() => {
        client.legacy = legacy;
        store.destroy()
    });

    it('loads the first page with baseParams, sort and paging; meta holds the rest of the answer', async () => {
        let meta;
        store.on('meta', e => { meta = e.meta });
        store.defaultSort = {property: 'name', direction: 'DESC'};
        store.sortMap     = {name: 'title'};

        await store.load();

        assert.equal(calls[0].route, 'test/item/store');
        assert.deepEqual(calls[0].params, {folder: 1, sort: 'title', dir: 'DESC', start: 0, limit: 2});
        assert.deepEqual(store.items.map(r => r.id), ['0', '1']);
        assert.equal(store.totalCount, 5);
        assert.equal(meta.permission_level, 30);
        assert.equal(store.meta.results, undefined);
    });

    it('loadMore() appends the next pages until total, without rows it has already', async () => {
        await store.load();
        // a new row on the server moved the pages: row 1 comes again
        answer = params => ({results: rows(params.start - 1, params.start + 1), total: 5});
        await store.loadMore();
        assert.deepEqual(calls[1].params, {folder: 1, start: 2, limit: 2});
        assert.deepEqual(store.items.map(r => r.id), ['0', '1', '2']);

        answer = params => ({results: rows(params.start, 5), total: 5});
        await store.loadMore();
        await store.loadMore();
        assert.equal(store.count, 5);
        assert.equal(store.hasMore(), false);
        assert.equal(await store.loadMore(), null, 'nothing more to fetch');
        assert.equal(calls.length, 3);
    });

    it('setFilter() merges, removes empty values and reloads; keepCount reloads what is loaded', async () => {
        await store.load();
        await store.loadMore();
        await store.setFilter({query: 'abc', folder: ''});
        assert.deepEqual(calls[2].params, {query: 'abc', start: 0, limit: 2});

        await store.loadMore();
        await store.load({keepCount: true, params: {extra: 1}});
        assert.deepEqual(calls[4].params, {query: 'abc', start: 0, limit: 4, extra: 1});
        assert.equal(store.baseParams.extra, undefined, 'request parameters stay out of baseParams');
    });

    it('drops the answer of an older load', async () => {
        const first  = store.load();
        const second = store.setFilter({query: 'x'});
        assert.equal(await first, null);
        await second;
        assert.equal(store.isLoading, false);
        assert.equal(store.isLoaded, true);
    });

    it('without canLoad() it empties the store and requests nothing', async () => {
        await store.load();
        store.url = null;
        assert.deepEqual(await store.load(), []);
        assert.equal(store.count, 0);
        assert.equal(store.isLoaded, false);
        assert.equal(calls.length, 1);
    });

    it('pageSize 0 loads everything at once; toRecord from the config decodes rows', async () => {
        const all = Neo.create(JsonStore, {url: 'test/item/store', pageSize: 0, toRecord: row => ({...row, name: row.name.toUpperCase()}), model: {fields: [{name: 'id'}, {name: 'name'}]}});
        await all.load();
        assert.equal(calls[0].params.limit, 0);
        assert.equal(all.count, 5);
        assert.equal(all.items[0].name, 'ROW 0');
        assert.equal(all.hasMore(), false);
        all.destroy();
    });

    it('deleteRecords() sends delete_keys with the reload and throws a refused delete', async () => {
        await store.load();
        await store.deleteRecords(['1']);
        assert.equal(calls[1].params.delete_keys, '["1"]');
        assert.equal(calls[1].params.limit, 2);

        answer = () => ({results: rows(0, 2), total: 5, deleteSuccess: false, deleteFeedback: 'No permission'});
        await assert.rejects(store.deleteRecords([{id: 1, type: 'f'}], {deleteParam: 'trash_keys'}), /No permission/);
        assert.equal(calls[2].params.trash_keys, '[{"id":1,"type":"f"}]');
        assert.equal(store.count, 2, 'the rows of the answer are shown');
    });

    it('a refused delete throws also when a newer load replaced its rows', async () => {
        await store.load();
        answer = params => params.delete_keys
            ? {results: [], total: 0, deleteSuccess: false, deleteFeedback: 'Locked'}
            : {results: rows(0, 2), total: 5};
        const deleting = store.deleteRecords(['1']);
        const search   = store.setFilter({query: 'x'});
        await assert.rejects(deleting, /Locked/);
        await search;
        assert.equal(store.count, 2);
    });

    it('a failed load that a newer one replaced resolves null, fires no loadError', async () => {
        let errors = 0;
        store.on('loadError', () => errors++);
        let fail = true;
        client.legacy = async () => {
            const f = fail; fail = false;
            await tick();
            if (f) throw new Error('old');
            return {results: rows(0, 2), total: 2}
        };
        const old = store.load();
        await store.load();
        assert.equal(await old, null);
        assert.equal(errors, 0);
    });

    it('without canLoad() rows added after an empty load go too', async () => {
        answer = () => ({results: [], total: 0});
        await store.load();
        store.add({id: 'x', name: 'X'});
        store.url = null;
        let loads = 0;
        store.on('load', () => loads++);
        await store.load();
        assert.equal(store.count, 0);
        assert.equal(store.isLoaded, false);
        assert.equal(loads > 0, true, 'a load ends a beforeLoad');
    });

    it('remoteSort false sends defaultSort only, not the client sort', async () => {
        const local = Neo.create(JsonStore, {url: 'test/item/store', remoteSort: false, pageSize: 0, model: {fields: [{name: 'id'}, {name: 'name'}]},
            sorters: [{property: 'computed', direction: 'DESC'}]});
        await local.load();
        assert.equal(calls[0].params.sort, undefined);
        local.defaultSort = {property: 'mtime', direction: 'DESC'};
        await local.load();
        assert.equal(calls[1].params.sort, 'mtime');
        local.destroy();
    });

    it('a failed request fires loadError and rejects', async () => {
        let error;
        store.on('loadError', e => { error = e.error });
        client.legacy = async () => { throw new Error('Access denied') };
        await assert.rejects(store.load(), /Access denied/);
        assert.equal(error.message, 'Access denied');
        assert.equal(store.isLoading, false);
    });
});

describe('GO.form.ComboBox with url (legacy controller)', () => {
    const legacy = client.legacy;
    let calls;

    beforeEach(() => {
        calls = [];
        client.legacy = async (route, params) => {
            calls.push({route, params});
            return {results: [{id: 7, username: 'info@example.com'}, {id: 8, username: 'sales@example.com'}], total: 2}
        };
    });
    afterEach(() => { client.legacy = legacy });

    const create = config => Neo.create(JmapComboBox, {appName: 'test', name: 'account_id', url: 'email/account/store', displayField: 'username', baseParams: {permissionLevel: 10}, ...config});

    it('queries the route with the typed text as query and the baseParams', async () => {
        const field = create();
        Object.defineProperty(field, 'containsFocus', {value: false});
        await field.doFilter('info');
        assert.equal(calls[0].route, 'email/account/store');
        assert.equal(calls[0].params.query, 'info');
        assert.equal(calls[0].params.permissionLevel, 10);
        assert.equal(calls[0].params.start, 0);
        assert.deepEqual(field.store.items.map(r => r.id), [7, 8]);
        field.destroy();
    });

    it('a preset id shows remoteText without a request, else its row of the first page', async () => {
        const withText = create({remoteText: 'info@example.com', value: 7});
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(withText.value.username, 'info@example.com');
        assert.equal(withText.getSubmitValue(), 7);
        assert.equal(calls.length, 0);
        withText.destroy();

        const lookup = create({value: 8});
        await new Promise(resolve => setTimeout(resolve, 5));
        assert.equal(lookup.value.username, 'sales@example.com');
        assert.equal(calls.length, 1);

        // another preset id while the first lookup is loading: it waits for those rows
        const pending = create({value: 7});
        pending.value = 8;
        await new Promise(resolve => setTimeout(resolve, 5));
        assert.equal(pending.value.username, 'sales@example.com');
        pending.destroy();

        lookup.value = 99;
        await new Promise(resolve => setTimeout(resolve, 5));
        assert.equal(lookup.value.username, '99', 'not a row: the id');
        lookup.setRemoteText('Removed account');
        assert.equal(lookup.value.username, 'Removed account', 'replaces the fallback text');
        assert.equal(lookup.getSubmitValue(), 99);
        lookup.value = 98;
        await new Promise(resolve => setTimeout(resolve, 5));
        assert.equal(lookup.value.username, '98', 'the text belonged to the other id');
        lookup.destroy();
    });
});
