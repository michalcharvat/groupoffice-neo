// Run from www/views/neo: ../../node_modules/.bin/mocha tests/dragDropFileInput.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Component}             = await import('../node_modules/neo.mjs/src/component/Base.mjs'),
      {enableDragDrop, dropInGroups}   = await import('../src/component/dragDrop.mjs'),
      {default: FileInput}             = await import('../src/component/FileInput.mjs');

describe('enableDragDrop()', () => {
    let main, addons;

    beforeEach(() => {
        main   = Neo.Main;
        addons = [];
        Neo.Main = {importAddon: async cfg => addons.push(cfg)}
    });

    afterEach(() => Neo.Main = main);

    it('puts the options on the drop root for WS/DragDrop and hands it only its own drag events', async () => {
        const root  = Neo.create(Component, {appName: 'test', windowId: 'w1'}),
              calls = [];

        root.update = () => {};

        try {
            await enableDragDrop(root, {
                drag       : '.row',
                handle     : '.grip',
                group      : 'cf',
                files      : true,
                position   : 'between',
                horizontal : true,
                accept     : {'.set': '.set', '.field': '.row'},
                onDrop     : e => calls.push(['drop', e.files?.map(f => f.subfolder)]),
                onHover    : e => calls.push(['hover', e.targetId]),
                onDragStart: e => calls.push(['start', e.itemId]),
                onDragEnd  : () => calls.push(['end'])
            });

            assert.deepEqual(root.vdom.data, {
                goDrag: '.row', goDragHandle: '.grip', goDropGroup: 'cf', goFiles: 'true', goDropPos: 'between',
                goDropHorizontal: 'true', goDropHover: 'true', goDragNotify: 'true',
                goDropAccept: JSON.stringify([['.set', '.set'], ['.field', '.row']]), goDrop: ''
            });
            assert.deepEqual(addons, [{name: 'WS/DragDrop', windowId: 'w1'}]);

            const listener = name => root.domListeners.find(l => l[name])[name];

            // a nested drop root's event bubbles here too: only the own one counts
            listener('goDrop')({id: 'nested', files: []});
            listener('goDragHover')({id: 'nested'});
            assert.deepEqual(calls, []);

            const a = {name: 'a'}, b = {name: 'b'};

            listener('goDrop')({id: root.id, files: [a, b], subfolders: [['x', 'y']]});
            listener('goDragHover')({targetId: 't1'});
            listener('goDragStart')({id: root.id, itemId: 'i1'});
            listener('goDragEnd')({});
            assert.deepEqual(calls, [['drop', [['x', 'y'], []]], ['hover', 't1'], ['start', 'i1'], ['end']],
                'a dropped file keeps its folder path, a single file has []')
        } finally {
            root.destroy()
        }
    });

    it('a sortable list: the default position "on" and no drop selector leave their attributes out', async () => {
        const list = Neo.create(Component, {appName: 'test', windowId: 'w1'});

        list.update = () => {};

        try {
            await enableDragDrop(list, {drag: '.item', drop: '', onDrop: () => {}});
            assert.deepEqual(list.vdom.data, {goDrag: '.item', goDrop: ''});
            assert.equal(list.domListeners.filter(l => l.goDragHover || l.goDragStart || l.goDragEnd).length, 0)
        } finally {
            list.destroy()
        }
    });
});

describe('dropInGroups()', () => {
    // field sets (S) each followed by their fields
    const rows    = ['S1', 'a', 'b', 'S2', 'c', 'd'],
          isGroup = row => row.startsWith('S');

    it('a field moved inside its set gets its new index there', () => {
        assert.deepEqual(dropInGroups(rows, isGroup, 1, 2, 'after'), {group: 'S1', items: ['b', 'a'], index: 1});
        assert.deepEqual(dropInGroups(rows, isGroup, 5, 4, 'before'), {group: 'S2', items: ['d', 'c'], index: 0})
    });

    it('a field moved into another set belongs to the nearest set above the drop', () => {
        assert.deepEqual(dropInGroups(rows, isGroup, 1, 4, 'after'), {group: 'S2', items: ['c', 'a', 'd'], index: 1});
        assert.deepEqual(dropInGroups(rows, isGroup, 4, 3, 'before'), {group: 'S1', items: ['a', 'b', 'c'], index: 2},
            'before the second set: the end of the first')
    });

    it('no move, before the first set, or an unknown row: null', () => {
        assert.equal(dropInGroups(rows, isGroup, 2, 2, 'before'), null);
        assert.equal(dropInGroups(rows, isGroup, 2, 1, 'after'), null, 'after its upper neighbour is where it is');
        assert.equal(dropInGroups(rows, isGroup, 4, 3, 'after'), null, 'the first field right after its own set');
        assert.equal(dropInGroups(rows, isGroup, 1, 0, 'before'), null, 'above every set');
        assert.equal(dropInGroups(rows, isGroup, -1, 2, 'after'), null)
    });
});

describe('GO.component.FileInput', () => {
    it('multiple, accept and directory become input attributes; false multiple is left out', () => {
        const one  = Neo.create(FileInput, {appName: 'test', multiple: false, accept: 'image/*'}),
              dirs = Neo.create(FileInput, {appName: 'test', multiple: true, directory: true});

        try {
            assert.equal(one.vdom.multiple, null);
            assert.equal(one.vdom.accept, 'image/*');
            assert.equal(one.vdom.webkitdirectory, undefined);
            assert.equal(one.getInputId(), one.id);
            assert.equal(dirs.vdom.multiple, true);
            assert.equal(dirs.vdom.webkitdirectory, true)
        } finally {
            one.destroy();
            dirs.destroy()
        }
    });

    it('a choice fires files with the chosen files; an empty choice (cancelled) fires nothing', () => {
        const input = Neo.create(FileInput, {appName: 'test'}),
              fired = [];

        try {
            input.on('files', ({files}) => fired.push(files.map(f => f.name)));
            input.onInputChange({files: [{name: 'a.txt'}, {name: 'b.txt'}]});
            input.onInputChange({files: []});
            input.onInputChange({});
            assert.deepEqual(fired, [['a.txt', 'b.txt']])
        } finally {
            input.destroy()
        }
    });
});
