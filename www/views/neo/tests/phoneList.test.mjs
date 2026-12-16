// Run from www/views/neo: ../../node_modules/.bin/mocha tests/phoneList.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: PhoneList} = await import('../src/list/PhoneList.mjs');
const {default: ListModel} = await import('../src/list/ListModel.mjs');

describe('GO.list.PhoneList on neo 14.2', () => {
    it('a tap on an open swipe row does not select it', () => {
        const list   = Neo.create(PhoneList, {appName: 'test', store: {keyProperty: 'id', model: {fields: [{name: 'id'}]}, data: [{id: 1}, {id: 2}]}}),
              swipe  = list.plugins.find(plugin => plugin.slotId !== undefined),
              target = {currentTarget: {data: {recordId: 1}}, path: [{id: list.getSlotId(0), tagName: 'li', cls: [list.itemCls]}]};

        assert.ok(list.selectionModel instanceof ListModel, 'GO.list.ListModel skips what getInteractiveItemIndex() skips');

        swipe.slotId = list.getSlotId(0);
        list.selectionModel.onListClick(target);
        assert.equal(list.selectionModel.getSelection().length, 0);

        swipe.slotId = null;
        list.selectionModel.onListClick(target);
        assert.equal(list.selectionModel.getSelection().length, 1, 'a tap on a closed row still selects');

        list.destroy()
    });

    it('a disabled row (the grid\'s rowDisabled) does not select and counts as disabled', () => {
        const parent = {rowDisabled: record => record.id === 1},
              list   = Neo.create(PhoneList, {appName: 'test', store: {keyProperty: 'id', model: {fields: [{name: 'id'}]}, data: [{id: 1}, {id: 2}]}}),
              node   = recordId => ({id: list.getSlotId(recordId - 1), tagName: 'li', cls: [list.itemCls], data: {recordId}});

        Object.defineProperty(list, 'parent', {get: () => parent});

        assert.equal(list.getInteractiveItemIndex([node(1)]), undefined);
        assert.equal(list.getInteractiveItemIndex([node(2)]), 0);
        list.selectionModel.onListClick({currentTarget: node(1), path: [node(1)]});
        assert.equal(list.selectionModel.getSelection().length, 0);
        assert.equal(list.isRecordDisabled(list.store.get(1)), true);

        list.destroy()
    });

    it('showSelected() marks every record of the grid\'s selection', () => {
        const list = Neo.create(PhoneList, {appName: 'test', store: {keyProperty: 'id', model: {fields: [{name: 'id'}]}, data: [{id: 1}, {id: 2}, {id: 3}]}}),
              {store} = list;

        list.showSelected([store.get(1), store.get(3)]);
        assert.equal(list.selectionModel.getSelection().length, 2);

        list.showSelected([store.get(2)]);
        assert.equal(list.selectionModel.getSelection().length, 1);

        // a multi select model too: the old marks go
        list.selectionModel.singleSelect = false;
        list.showSelected([store.get(1), store.get(3)]);
        list.showSelected([store.get(2)]);
        assert.equal(list.selectionModel.getSelection().length, 1);

        list.showSelected([]);
        assert.equal(list.selectionModel.getSelection().length, 0);

        list.destroy()
    })
});
