// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapComboBox} = await import('../src/form/ComboBox.mjs'),
      {default: relations}    = await import('../src/Relations.mjs'),
      {default: client}       = await import('../src/jmap/Client.mjs');

relations.register('TestComboFolder', {parentFolder: {store: 'TestComboFolder', fk: 'parentId'}});

describe('JmapComboBox relations', () => {
    const get      = client.get,
          queryGet = client.queryGet,
          folders  = {
              1: {id: 1, name: 'Shipboard', parentId: null},
              2: {id: 2, name: 'sub', parentId: 1}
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
});
