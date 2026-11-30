// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapComboBox} = await import('../src/form/ComboBox.mjs'),
      {default: relations}    = await import('../src/Relations.mjs'),
      {default: client}       = await import('../src/jmap/Client.mjs');

relations.register('TestComboFolder', {parentFolder: {store: 'TestComboFolder', fk: 'parentId'}, children: {store: 'TestComboFolder', fk: 'childIds'}});

describe('JmapComboBox relations', () => {
    const get      = client.get,
          queryGet = client.queryGet,
          folders  = {
              1: {id: 1, name: 'Shipboard', parentId: null, childIds: [2, 3]},
              2: {id: 2, name: 'sub', parentId: 1, childIds: []},
              3: {id: 3, name: 'other', parentId: 1, childIds: []}
          },
          render   = f => f.parentFolder ? `${f.parentFolder.name} / ${f.name}` : f.name,
          tick     = () => new Promise(resolve => setTimeout(resolve, 0));
    let queryArgs;

    beforeEach(() => {
        client.get = async (entity, ids) => ids.map(id => folders[id] && {...folders[id]}).filter(Boolean);
        client.queryGet = async (entity, args) => {
            queryArgs = args;
            return {list: Object.values(folders).map(f => ({...f})), total: 2}
        }
    });
    afterEach(() => { client.get = get; client.queryGet = queryGet });

    const combo = config => Neo.create(JmapComboBox, {
        appName   : 'test',
        name      : 'parentId',
        entity    : 'TestComboFolder',
        relations : ['parentFolder'],
        listConfig: {displayRenderer: render},
        ...config
    });

    it('passes relations to the store and keeps the related entity on the records', async () => {
        const field = combo();

        assert.deepEqual(field.store.relations, ['parentFolder']);
        await field.store.load();

        const record = field.store.get(2);
        assert.equal(record.parentFolder?.name, 'Shipboard');
        assert.equal(render(record), 'Shipboard / sub');
        assert.equal(field.listConfig.displayRenderer, render, 'the list renderer stays');
        field.destroy()
    });

    it('resolves the relation of a preset id; the input shows displayField', async () => {
        const field = combo();

        field.value = 2;
        await tick();
        await tick();

        assert.equal(field.value.parentFolder?.name, 'Shipboard');
        assert.equal(field.inputValue, 'sub');
        assert.equal(field.getSubmitValue(), 2);
        field.destroy()
    });

    it('keeps _meta of a limited relation on list records and on a preset id alike', async () => {
        const field = combo({relations: [{name: 'children', limit: 1}]});

        await field.store.load();
        assert.equal(field.store.get(1)._meta?.children?.total, 2);
        assert.equal(field.store.get(1).children.length, 1);

        field.store.clear();
        field.value = 1;
        await tick();
        await tick();
        assert.equal(field.value._meta?.children?.total, 2);
        field.destroy()
    });

    it('does not ask for relations when the value changed during the entity lookup', async () => {
        const field   = combo(),
              related = relations.get;
        let calls = 0, release;

        client.get = (entity, ids) => new Promise(resolve => release = () => resolve(ids.map(id => ({...folders[id]}))));
        relations.get = async (...args) => { calls++; return related.apply(relations, args) };

        try {
            field.value = 2;
            field.value = null;
            release();
            await tick();
            await tick();
            assert.equal(calls, 0);
        } finally {
            relations.get = related;
            field.destroy()
        }
    });

    it('drops the relations answer when the value changed while it was pending', async () => {
        const field   = combo(),
              related = relations.get;
        let release;

        relations.get = (...args) => new Promise(resolve => release = () => resolve(related.apply(relations, args)));

        try {
            field.value = 2;
            await tick();
            field.value = {id: 3, name: 'other'};
            release();
            await tick();
            await tick();
            assert.equal(field.value.id, 3);
            assert.equal(field.inputValue, 'other');
        } finally {
            relations.get = related;
            field.destroy()
        }
    });

    it('adds no relation fields to a url combo', () => {
        const field = combo({url: 'x', relations: [{name: 'children', limit: 1}]}),
              names = field.store.model.fields.map(f => f.name);

        assert.ok(!names.includes('children') && !names.includes('_meta'));
        field.destroy()
    });
});
