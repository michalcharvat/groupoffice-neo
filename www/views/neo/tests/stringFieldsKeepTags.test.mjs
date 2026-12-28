// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

await import('../src/data/stringFieldsKeepTags.mjs');

const {default: JmapStore}           = await import('../src/data/JmapStore.mjs'),
      {setDataAndFireLoad}           = await import('../src/data/setData.mjs'),
      {default: Column}              = await import('../src/grid/Column.mjs'),
      {default: TreeColumn}          = await import('../src/grid/TreeColumn.mjs'),
      {default: TextList}            = await import('../src/list/TextList.mjs'),
      {default: LocalCombo}          = await import('../src/form/LocalCombo.mjs'),
      {default: ResourceModel}       = await import('../src/scheduler/ResourceModel.mjs'),
      {default: Store}               = await import('../node_modules/neo.mjs/src/data/Store.mjs');

const RAW     = 'R&D <Test>',
      ESCAPED = 'R&amp;D &lt;Test&gt;',
      XSS     = '<img src=x onerror=alert(1)>';

describe('String fields keep their value (stringFieldsKeepTags)', () => {
    let store;

    beforeEach(() => {
        store = Neo.create(JmapStore, {
            entity  : 'Contact',
            autoLoad: false,
            model   : {fields: [{name: 'id', type: 'String'}, {name: 'name', type: 'String'}, {name: 'n', type: 'String'}]}
        });
        setDataAndFireLoad(store, [{id: '1', name: RAW, n: 5}, {id: '2', name: XSS}])
    });
    afterEach(() => store.destroy());

    it('a JmapStore record keeps "<...>", a non-string still becomes a string', () => {
        assert.equal(store.get('1').name, RAW);
        assert.equal(store.get('1').n, '5');
        store.get('1').set({n: 0});
        assert.equal(store.get('1').n, '0');
        assert.equal(store.get('2').name, XSS);

        store.get('1').set({name: 'a <b> c'});
        assert.equal(store.get('1').name, 'a <b> c')
    });

    it('a grid cell and a tree cell show it escaped', () => {
        const column = Neo.create(Column, {dataField: 'name'}),
              tree   = Neo.create(TreeColumn, {dataField: 'name'});

        try {
            const cell = record => column.renderer.call({htmlValue: true}, {column, value: record.name});

            assert.equal(cell(store.get('1')), ESCAPED);
            assert.equal(cell(store.get('2')), '&lt;img src=x onerror=alert(1)&gt;');
            assert.equal(tree.applyRecordConfigs({}, {id: '1', name: store.get('1').name, isLeaf: true}).value, ESCAPED)
        } finally {
            column.destroy();
            tree.destroy()
        }
    });

    it('the scheduler ResourceModel keeps it', () => {
        const resources = Neo.create(Store, {model: ResourceModel, data: [{id: 'r', name: RAW}]});

        assert.equal(resources.get('r').name, RAW);
        resources.destroy()
    });

    it('a LocalCombo (neo ComboBox default String store) lists the option escaped', () => {
        const combo = Neo.create(LocalCombo, {appName: 'test', store: {data: [{id: 1, name: XSS}]}, displayField: 'name', valueField: 'id'});

        try {
            assert.equal(combo.store.items[0].name, XSS);
            assert.equal(combo.listConfig.module, TextList);
            assert.equal(TextList.prototype.createItemContent.call({displayField: 'name'}, combo.store.items[0]), '&lt;img src=x onerror=alert(1)&gt;')
        } finally {
            combo.destroy()
        }
    })
});
