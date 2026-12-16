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
    })
});
