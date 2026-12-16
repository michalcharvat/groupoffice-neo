// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapStore} = await import('../src/data/JmapStore.mjs');

describe('JmapStore setFilter(source, filter)', () => {
    let store;

    beforeEach(() => {
        store = Neo.create(JmapStore, {entity: 'Note', autoLoad: false, jmapFilter: {noteBookId: ['1']}});
        // only the filter is under test
        store.load = () => Promise.resolve()
    });

    afterEach(() => store.destroy());

    it('ANDs the sources: the same key of two sources keeps both conditions', async () => {
        await store.setFilter('west', {categoryId: 3});
        await store.setFilter('custom', {categoryId: 4});

        assert.deepEqual(store.getJmapFilter(), {operator: 'AND', conditions: [
            {noteBookId: ['1']},
            {operator: 'AND', conditions: [{categoryId: 3}]},
            {operator: 'AND', conditions: [{categoryId: 4}]}
        ]});
    });

    it('replaces a source\'s filter; null, undefined values or an empty filter remove the source', async () => {
        await store.setFilter('west', {categoryId: 3, starred: true});
        await store.setFilter('west', {categoryId: 5, starred: undefined});
        assert.deepEqual(store.sourceFilters, {west: {categoryId: 5}});

        await store.setFilter('west', {categoryId: ''});
        assert.deepEqual(store.sourceFilters, {});

        await store.setFilter('west', {categoryId: 5});
        await store.setFilter('west', null);
        assert.deepEqual(store.getJmapFilter(), {noteBookId: ['1']});
    });

    it('keeps the old signature: merges into jmapFilter, undefined and \'\' drop a key', async () => {
        await store.setFilter('west', {categoryId: 3});
        await store.setFilter({text: 'foo', noteBookId: undefined});

        assert.deepEqual(store.jmapFilter, {text: 'foo'});
        assert.deepEqual(store.sourceFilters, {west: {categoryId: 3}});
    });

    it('merges the text of every source into one condition (GO joins its words as w0, w1, …)', async () => {
        await store.setFilter('search', {text: 'foo'});
        await store.setFilter('custom', {operator: 'AND', conditions: [{text: 'bar', categoryId: 3}]});

        assert.deepEqual(store.getJmapFilter(), {operator: 'AND', conditions: [
            {noteBookId: ['1'], text: 'foo bar'},
            {operator: 'AND', conditions: [{categoryId: 3}]}
        ]});
    });

    it('takes an operator group as a source, and a group value of a source as a group of its own', async () => {
        const group = {operator: 'OR', conditions: [{text: 'a'}, {text: 'b'}]};

        await store.setFilter('custom', group);
        await store.setFilter('search', {text: undefined, search: {operator: 'NOT', conditions: [{name: 'x'}]}});

        assert.deepEqual(store.getJmapFilter(), {operator: 'AND', conditions: [
            {noteBookId: ['1']},
            group,
            {operator: 'NOT', conditions: [{name: 'x'}]}
        ]});
    });

    it('finds scopeKeys in the sources too', async () => {
        store.scopeKeys = ['projectId'];
        assert.equal(store.hasScope(), false);

        await store.setFilter('west', {operator: 'AND', conditions: [{operator: 'AND', conditions: [{projectId: '7'}]}]});
        assert.equal(store.hasScope(), true, 'in a nested AND group');

        await store.setFilter('west', {operator: 'OR', conditions: [{projectId: '7'}, {projectId: '8'}]});
        assert.equal(store.hasScope(), false, 'an OR group is no scope');

        await store.setFilter('west', {projectId: '7'});
        assert.equal(store.hasScope(), true);
    });
});
