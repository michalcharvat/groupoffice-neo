// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const base = '../../../modules/files/views/neo/',
      {default: client}       = await import('../src/jmap/Client.mjs'),
      {default: TreePanel}    = await import(base + 'view/TreePanel.mjs');

describe('files module components', () => {
    const legacy = client.legacy;
    let calls;

    beforeEach(() => {
        calls = [];
        client.legacy = async (route, params) => {
            calls.push({route, params});
            return [{id: '5', text: 'Home'}, {id: 'trash', text: 'Trash'}]
        }
    });

    afterEach(() => {client.legacy = legacy});

    // TreePanel.loadNodes() on plain objects: an instance needs a mounted selection model
    const load = (config, node) => TreePanel.prototype.loadNodes.call({showFiles: false, rootFolderId: null, hideTrash: false, expandFolderId: null, ...config}, node);

    it('TreePanel: roots of files/folder/tree, files and a root folder for TreeFilePanel, no trash in a picker', async () => {
        assert.deepEqual((await load({}, null)).map(n => n.id), ['5', 'trash']);
        assert.deepEqual(calls.pop(), {route: 'files/folder/tree', params: {node: 'root'}});

        await load({showFiles: true, rootFolderId: 12}, {id: '7'});
        assert.deepEqual(calls.pop().params, {node: '7', showFiles: 1}, 'root_folder_id only for the roots');
        await load({showFiles: true, rootFolderId: 12}, null);
        assert.deepEqual(calls.pop().params, {node: 'root', showFiles: 1, root_folder_id: 12});

        assert.deepEqual((await load({hideTrash: true}, null)).map(n => n.id), ['5']);

        await load({expandFolderId: '42'}, null);
        assert.equal(calls.pop().params.expand_folder_id, '42', 'a deep link expands the folder');
        await load({expandFolderId: '42'}, {id: '7'});
        assert.equal(calls.pop().params.expand_folder_id, undefined)
    });
});
