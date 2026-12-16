// Run from www/views/neo: ../../node_modules/.bin/mocha tests/phoneList.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: PhoneList, rowOffset, sectionHeaders} = await import('../src/list/PhoneList.mjs');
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

    describe('sections', () => {
        const letter = record => record.name?.[0] || null;

        it('sectionHeaders(): a header where the section differs from the previous record\'s', () => {
            const names = ['Anna', 'Adam', 'Bob', '', 'Bert', 'Carl', null, 'Cleo'].map(name => ({name}));

            assert.deepEqual([...sectionHeaders(names, letter)], [[0, 'A'], [2, 'B'], [4, 'B'], [5, 'C'], [7, 'C']],
                'after a record without a section the same section gets a header again');
            assert.equal(sectionHeaders(names, () => null).size, 0, 'null: no headers (not sorted by the key)');
            assert.equal(sectionHeaders([], letter).size, 0);
        });

        it('rowOffset(): the rows above plus their headers', () => {
            assert.equal(rowOffset(0, [0, 2], 50, 20), 0, 'the header of row 0 is part of row 0');
            assert.equal(rowOffset(1, [0, 2], 50, 20), 70);
            assert.equal(rowOffset(2, [0, 2], 50, 20), 120);
            assert.equal(rowOffset(3, [0, 2], 50, 20), 190);
            assert.equal(rowOffset(3, [], 50, 20), 150);
        });

        it('a section-start row is taller and the buffer counts the headers', () => {
            const list = Neo.create(PhoneList, {
                      appName: 'test',
                      section: letter,
                      store  : {keyProperty: 'id', model: {fields: [{name: 'id'}, {name: 'name'}]},
                          data: ['Anna', 'Adam', 'Bob', 'Bert', 'Carl'].map((name, id) => ({id, name}))}
                  }),
                  h = list.itemHeight,
                  H = list.headerHeight;

            assert.equal(list.getSectionHeader(0), 'A');
            assert.equal(list.getSectionHeader(1), null);
            assert.equal(list.getMaxScrollTop() + list.viewportHeight, 5 * h + 3 * H);
            assert.equal(list.rowAt(h + H - 1), 0);
            assert.equal(list.rowAt(h + H), 1);
            assert.equal(list.rowAt(2 * h + 2 * H), 2);

            const vdom = list.createPooledItem({record: list.store.getAt(2), logicalIndex: 2, poolIndex: 0});

            assert.equal(vdom.data.section, 'B');
            assert.equal(vdom.style.height, (h + H) + 'px');
            assert.ok(!list.createPooledItem({record: list.store.getAt(1), logicalIndex: 1, poolIndex: 0}).data.section);

            // a rename moves the header; a section returning null takes them all away
            list.store.get(1).name = 'Zed';
            assert.equal(list.getSectionHeader(1), 'Z');
            list.section = () => null;
            list.refreshTiles();
            assert.equal(list.getSectionHeader(0), null);
            assert.equal(list.getMaxScrollTop() + list.viewportHeight, Math.max(5 * h, list.viewportHeight));

            list.destroy()
        });
    });
});
