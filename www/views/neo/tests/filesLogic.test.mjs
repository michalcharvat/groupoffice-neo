// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Logic of the files module (modules/files/views/neo) and the modules that plug into it (syncfusion): names, icons,
// tree nodes, which URL a server handler may open, the handler choice a file save keeps, the folder store's request.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const files = '../../../modules/files/views/neo/',
      {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      util                      = await import(files + 'util.mjs'),
      {runHandler, submitFile, downloadUrl} = await import(files + 'fileHandlers.mjs'),
      {default: FolderStore}    = await import(files + 'data/FolderStore.mjs'),
      {extensionOf}             = await import('../../../go/modules/community/syncfusion/views/neo/view/EditorWindow.mjs');

await import('../../../go/modules/community/syncfusion/views/neo/Index.mjs');

describe('files: names, icons and tree nodes', () => {
    it('a name the server accepts: no path or shell characters, no trailing space or dot', () => {
        for (const name of ['report.pdf', 'Nový dokument', 'a b.c']) {
            assert.equal(util.isValidName(name), true, name)
        }
        for (const name of ['', 'a/b', 'a\\b', 'a:b', 'a*b', 'a?b', 'a"b', 'a<b', 'a>b', 'a|b', 'a&b', 'trailing ', 'dot.']) {
            assert.equal(util.isValidName(name), false, name)
        }
    });

    it('splitFileName: the last dot splits, a leading dot or none keeps the whole name', () => {
        assert.deepEqual(util.splitFileName('a.b.txt'), {name: 'a.b', extension: 'txt'});
        assert.deepEqual(util.splitFileName('README'), {name: 'README'});
        assert.deepEqual(util.splitFileName('.htaccess'), {name: '.htaccess'})
    });

    it('folders by extension or type_id; a shared folder its own icon unless it is a system folder', () => {
        assert.equal(util.isFolder({type_id: 'd:5'}), true);
        assert.equal(util.isFolder({extension: 'folder'}), true);
        assert.equal(util.isFolder({type_id: 'f:5', extension: 'txt'}), false);
        assert.equal(util.isFolder(null), false);
        assert.equal(util.fileIcon({type_id: 'd:1', acl_id: 7, readonly: '0'}), 'folder_shared');
        assert.equal(util.fileIcon({type_id: 'd:1', acl_id: 7, readonly: '1'}), 'folder');
        assert.equal(util.fileIcon({extension: 'PDF'}), 'picture_as_pdf');
        assert.equal(util.fileIcon({extension: 'xyz'}), 'description')
    });

    it('tree nodes: folders decoded with their state, files as f:<id> with raw names, not draggable', () => {
        const [folder] = [util.toTreeNode({id: 3, text: 'A &amp; B', iconCls: 'ic-home', expanded: true, readonly: 1, draggable: true,
            children: [{id: 3, leaf: true, text: 'x &amp; y.txt', extension: 'txt', path: 'p/x', size: 4}]})];

        assert.equal(folder.id, '3');
        assert.equal(folder.text, 'A & B');
        assert.equal(folder.icon, 'home');
        assert.equal(folder.expanded, true);
        assert.equal(folder.readonly, true);
        assert.deepEqual(folder.children[0], {id: 'f:3', fileId: '3', text: 'x &amp; y.txt', icon: 'article', children: [],
            check: false, path: 'p/x', size: 4, extension: 'txt', draggable: false});
        assert.equal(util.toTreeNode({id: 4, text: 'empty', expanded: true, children: []}).expanded, false, 'no children: collapsed');
        assert.equal(util.treeIcon('ic-unknown'), 'folder')
    });
});

describe('files: handlers and file saves', () => {
    const windowOpen = Neo.Main.windowOpen,
          legacy     = client.legacy;
    let opened, calls;

    beforeEach(() => {
        opened = [];
        calls  = [];
        Neo.Main.windowOpen = async ({url}) => opened.push(url)
    });
    afterEach(() => {
        Neo.Main.windowOpen = windowOpen;
        client.legacy       = legacy
    });

    it('a server handler opens its own URL only when it is a relative path or http(s), else the file inline', () => {
        const file   = {id: 9},
              inline = downloadUrl(file, true),
              open   = js => runHandler({cls: 'GO\\Wopi\\Edit', handler: js}, file, {windowId: 1});

        open("window.open('/wopi/edit/2/9')");
        open('window.open("https://office.example.com/x")');
        open("window.open('//evil.example.com/x')");
        open("window.open('javascript:alert(1)')");
        open('alert(1)');
        runHandler(null, file, {windowId: 1});

        assert.deepEqual(opened, ['/wopi/edit/2/9', 'https://office.example.com/x', inline, inline, inline, inline])
    });

    it('a save keeps the user\'s "Open with" choice: handlerCls is loaded when the caller does not send it', async () => {
        client.legacy = async (route, params) => {
            calls.push({route, params});
            return route === 'files/file/load' ? {data: {handlerCls: 'GO\\Files\\Filehandler\\Inline'}} : {success: true}
        };

        await submitFile({id: 4, locked_user_id: 0});
        assert.deepEqual(calls.map(c => c.route), ['files/file/load', 'files/file/submit']);
        assert.deepEqual(calls[1].params, {id: 4, locked_user_id: 0, handlerCls: 'GO\\Files\\Filehandler\\Inline'});

        calls = [];
        await submitFile({id: 4, name: 'x', handlerCls: ''});
        assert.deepEqual(calls.map(c => c.route), ['files/file/submit'], 'given: no load')
    });

    it('the folder store asks for its folder (the home folder as \'\'), the search text only when set', () => {
        const store = Neo.create(FolderStore);

        assert.equal(store.canLoad(), false, 'no folder yet');
        store.folderId = '';
        assert.equal(store.canLoad(), true);
        assert.equal(store.getParams(0, 100).folder_id, '');
        assert.equal('query' in store.getParams(0, 100), false);
        store.folderId = '12';
        store.query    = 'report';
        assert.equal(store.getParams(0, 100).folder_id, '12');
        assert.equal(store.getParams(0, 100).query, 'report');
        store.destroy()
    });
});

describe('syncfusion: which files it edits', () => {
    it('extensionOf: the lower case part after the last dot', () => {
        assert.equal(extensionOf('Report.DOCX'), 'docx');
        assert.equal(extensionOf('a.b.csv'), 'csv');
        assert.equal(extensionOf('noext'), '');
        assert.equal(extensionOf(null), '')
    });

    const hasCapability = client.hasCapability;

    before(() => {client.hasCapability = name => name === 'go:community:syncfusion'});
    after(() => {client.hasCapability = hasCapability});

    it('the files menu offers "Edit with Syncfusion" for documents and spreadsheets only', () => {
        const items = name => ModuleRegistry.getConfigs('fileMenuItems').flatMap(fn => fn({file: {id: 1, name}, component: {}}) || []).map(i => i.text);

        for (const name of ['a.docx', 'b.DOC', 'c.dotx', 'd.rtf', 'e.txt', 'f.xlsx', 'g.xls', 'h.csv']) {
            assert.deepEqual(items(name), ['Edit with Syncfusion'], name)
        }
        for (const name of ['a.pdf', 'b.png', 'noext', '']) {
            assert.deepEqual(items(name), [], name)
        }
    });
});
