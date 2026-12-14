// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapComboBox} = await import('../src/form/ComboBox.mjs'),
      {default: TextList}     = await import('../src/list/TextList.mjs'),
      {default: client}       = await import('../src/jmap/Client.mjs');

describe('JmapComboBox displayRenderer', () => {
    const get      = client.get,
          queryGet = client.queryGet,
          flags    = {
              1: {id: 1, countryName: 'Malta', register: 'MT', mid: '215', name: 'ignored'},
              2: {id: 2, countryName: 'Panama', register: 'PA', mid: '351', name: 'ignored'}
          },
          tick     = () => new Promise(resolve => setTimeout(resolve, 0));
    let requested;

    beforeEach(() => {
        requested = [];
        client.get = async (entity, ids, properties) => {
            requested.push(properties);
            return ids.map(id => flags[id]).filter(Boolean)
        };
        client.queryGet = async () => ({list: Object.values(flags), total: 2})
    });
    afterEach(() => { client.get = get; client.queryGet = queryGet });

    const combo = config => Neo.create(JmapComboBox, {
        appName        : 'test',
        name           : 'flagId',
        entity         : 'AmdFlag',
        properties     : ['id', 'countryName', 'register', 'mid'],
        displayRenderer: flag => `${flag.countryName} (${flag.register}), MID: ${flag.mid}`,
        ...config
    });

    it('shows the rendered text of a preset id, fetched with the properties', async () => {
        const field = combo();

        field.value = 1;
        assert.equal(field.inputValue, '', 'the placeholder shows no text');
        await tick();

        assert.deepEqual(requested, [['id', 'countryName', 'register', 'mid']]);
        assert.equal(field.inputValue, 'Malta (MT), MID: 215');
        assert.equal(field.getSubmitValue(), 1);
        field.destroy()
    });

    it('updates the input once the text of a preset id arrives, also with a placeholderText (no cls change)', async () => {
        const field = combo({placeholderText: 'Choose a flag'});
        const updated = [];

        field.value = 1;
        field.update = () => updated.push(field.getInputEl().value);
        await tick();

        assert.equal(field.inputValue, 'Malta (MT), MID: 215');
        assert.ok(updated.includes('Malta (MT), MID: 215'), 'an update sends the resolved text to the DOM');
        field.destroy()
    });

    it('shows "Not found or no access!" for an entity that is not found, not the renderer, and keeps the id', async () => {
        const field = combo();

        field.value = 9;
        await tick();

        assert.equal(field.inputValue, 'Not found or no access!');
        assert.equal(field.getSubmitValue(), 9);
        field.destroy()
    });

    it('fires valueNotFound for an id that is not found, and not for one that is', async () => {
        const field = combo(),
              fired = [];

        field.on('valueNotFound', ({value}) => fired.push(value));
        field.value = 1;
        await tick();
        field.value = 9;
        await tick();

        assert.deepEqual(fired, [9]);
        field.destroy()
    });

    it('keeps the extra properties on the list records and renders them in the list and the input', async () => {
        const field = combo();

        await field.store.load();
        const record = field.store.get(2);

        assert.equal(record.mid, '351', 'the record keeps a property of `properties`');
        assert.equal(field.listConfig.displayRenderer, field.displayRenderer, 'the list gets the renderer');

        field.value = record;
        assert.equal(field.inputValue, 'Panama (PA), MID: 351');
        field.destroy()
    });

    it('shows displayField without a renderer', async () => {
        const field = combo({displayRenderer: null});

        field.value = 2;
        await tick();

        assert.equal(field.inputValue, 'ignored');
        field.destroy()
    });

    it('escapes the rendered text in the list', () => {
        // a mounted list needs a DOM: call the method on a stand-in
        const list = {displayField: 'name', displayRenderer: record => `<b>${record.name}</b>`};

        assert.equal(TextList.prototype.createItemContent.call(list, {name: 'x'}), '&lt;b&gt;x&lt;/b&gt;');
        assert.equal(TextList.prototype.createItemContent.call({displayField: 'name'}, {name: '<i>'}), '&lt;i&gt;')
    });
});
