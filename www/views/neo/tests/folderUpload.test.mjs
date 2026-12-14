// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import idlUtils from '../../../node_modules/jsdom/lib/generated/idl/utils.js';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {droppedFiles, readEntries}            = await import('../src/main/droppedFiles.mjs'),
      {withSubfolders}                       = await import('../src/component/dragDrop.mjs'),
      {default: client}                      = await import('../src/jmap/Client.mjs'),
      {default: uploader, subfolderOf}       = await import('../src/jmap/Uploader.mjs'),
      {default: OverwriteDialog}             = await import('../src/view/OverwriteDialog.mjs'),
      {default: UploadButton}                = await import('../src/component/UploadButton.mjs');
// The main thread addon may import DomAccess and DomEvents: their namespaces hold the App worker's remote proxies
// (set aside while they load), and they listen on the document and the window when created (a jsdom one).
const proxies    = {DomAccess: Neo.main?.DomAccess, DomEvents: Neo.main?.DomEvents},
      bootWindow = new JSDOM('').window;
Object.keys(proxies).forEach(name => delete Neo.main?.[name]);
let FileChooser;
// a global that is there but undefined counts as absent: it gets jsdom, then its own state back
let restoreWindow = () => {},
    restoreDoc    = () => {};
try {
    globalThis.window   || (restoreWindow = setGlobal('window', bootWindow));
    globalThis.document || (restoreDoc = setGlobal('document', bootWindow.document));
    ({default: FileChooser} = await import('../src/main/addon/FileChooser.mjs'))
} finally {
    restoreDoc();
    restoreWindow();
    Object.entries(proxies).forEach(([name, proxy]) => proxy ? (Neo.main[name] = proxy) : delete Neo.main[name])
}

/**
 * Sets an own global, returns a function that puts back what was there: the same own property, or none
 * (an inherited one shows through again). A writable data property keeps its flags: a non-configurable one
 * takes a new value, not new flags.
 * @param {String} name
 * @param {*} value
 * @returns {Function}
 */
function setGlobal(name, value) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, old?.writable ? {...old, value} : {value, configurable: true, writable: true});
    return () => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name]
}

/** FileSystemFileEntry */
const fileEntry = fullPath => ({isFile: true, fullPath, file: ok => ok({name: fullPath.split('/').pop()})});

/** FileSystemDirectoryEntry whose reader returns `pages` of entries, then [] */
function dirEntry(fullPath, ...pages) {
    return {
        isDirectory: true,
        fullPath,
        createReader: () => {
            const queue = [...pages];
            return {readEntries: ok => ok(queue.shift() || [])}
        }
    }
}

describe('folder upload', () => {
    it('reads dropped folders recursively, every page of a reader, with the folder path of each file', async () => {
        const {files, subfolders} = await readEntries([
            fileEntry('/top.txt'),
            dirEntry('/A',
                [fileEntry('/A/a1.txt'), dirEntry('/A/B', [fileEntry('/A/B/b.txt')])],
                [fileEntry('/A/a2.txt')]),
            dirEntry('/Empty')
        ]);

        assert.deepEqual(files.map(f => f.name), ['top.txt', 'a1.txt', 'b.txt', 'a2.txt']);
        assert.deepEqual(subfolders, [[], ['A'], ['A', 'B'], ['A']])
    });

    it('takes an item without an entry as a plain file, the folders next to it still read', async () => {
        const file   = {name: 'x.txt'},
              result = await droppedFiles({items: [
                  {kind: 'file', getAsFile: () => file},
                  {kind: 'file', webkitGetAsEntry: () => dirEntry('/A', [fileEntry('/A/a.txt')])},
                  {kind: 'string'}
              ]});

        assert.deepEqual(result.files.map(f => f.name), ['x.txt', 'a.txt']);
        assert.deepEqual(result.subfolders, [[], ['A']])
    });

    it('keeps the files read before a folder fails', async () => {
        const broken = {isDirectory: true, fullPath: '/B', createReader: () => ({readEntries: (ok, fail) => fail(new Error('gone'))})},
              warn   = console.warn;

        console.warn = () => {};

        try {
            const {files} = await readEntries([fileEntry('/top.txt'), broken, fileEntry('/after.txt')]);
            assert.deepEqual(files.map(f => f.name), ['top.txt', 'after.txt'])
        } finally {
            console.warn = warn
        }
    });

    it('puts the subfolders of a goDrop on its files', () => {
        const a = {}, b = {},
              event = withSubfolders({files: [a, b], subfolders: [['A'], []]});

        assert.deepEqual(event.files.map(f => f.subfolder), [['A'], []])
    });

    it('subfolderOf reads a dropped file or the directory chooser path', () => {
        assert.deepEqual(subfolderOf({subfolder: ['A', 'B']}), ['A', 'B']);
        assert.deepEqual(subfolderOf({webkitRelativePath: 'Dir/sub/f.txt'}), ['Dir', 'sub']);
        assert.deepEqual(subfolderOf({webkitRelativePath: ''}), []);
        assert.deepEqual(subfolderOf({name: 'f.txt'}), [])
    });

    it('the uploader gives the blob the subfolder, none for a single file', async () => {
        const original = client.upload;
        client.upload = async () => ({id: 'b1', name: 'first-name.txt'});

        try {
            const inFolder = await uploader.upload({name: 'f.txt', size: 1, webkitRelativePath: 'Dir/sub/f.txt'}),
                  single   = await uploader.upload({name: 'g.txt', size: 1});

            assert.deepEqual(inFolder, {id: 'b1', name: 'f.txt', subfolder: ['Dir', 'sub']});
            assert.deepEqual(single, {id: 'b1', name: 'g.txt'})
        } finally {
            client.upload = original
        }
    });

    it('UploadButton in directory mode asks for a folder', () => {
        const button = Neo.create(UploadButton, {directory: true}),
              plain  = Neo.create(UploadButton, {});

        assert.equal(button.vdom.cn[0].webkitdirectory, true);
        assert.equal(plain.vdom.cn[0].webkitdirectory, undefined);
        assert.equal(Neo.create(UploadButton, {buttonText: '', tooltip: 'Upload folder'}).vdom['aria-label'], 'Upload folder', 'icon-only: named by its tooltip');
        button.destroy();
        plain.destroy()
    });

    it('UploadButton takes the look of its ui as GO.button.Button: outlined by default, flat and square in a toolbar', () => {
        const plain = Neo.create(UploadButton, {}),
              tool  = Neo.create(UploadButton, {ui: 'ghost', buttonText: '', icon: 'upload_file'});

        assert.ok(plain.cls.includes('neo-button-secondary'));
        assert.ok(!plain.cls.includes('no-text'));
        assert.ok(tool.cls.includes('neo-button-ghost') && !tool.cls.includes('neo-button-secondary'));
        assert.ok(tool.cls.includes('no-text'), 'icon only');
        assert.ok(!tool.cls.some(c => c.startsWith('neo-component-')), 'not neo Component\'s ui class');

        const named = Neo.create(UploadButton, {buttonText: '', tooltip: 'Choose files'});
        named.buttonText = 'Import';
        assert.ok(!named.vdom['aria-label'], 'with text: named by its text');
        named.buttonText = '';
        assert.equal(named.vdom['aria-label'], 'Choose files', 'icon only again: named by its tooltip');
        named.destroy();

        tool.ui = 'primary';
        assert.ok(tool.cls.includes('neo-button-primary') && !tool.cls.includes('neo-button-ghost'));
        plain.destroy();
        tool.destroy()
    });

    it('UploadButton is a keyboard button and empties its input after each choice', async () => {
        const main  = Neo.Main,
              calls = [],
              button = Neo.create(UploadButton, {});

        Neo.Main = {importAddon: async () => true};
        Neo.ns('GO.main.addon', true).FileChooser = {
            open: async ({id}) => calls.push(['open', id])
        };

        try {
            const id    = button.getInputId(),
                  fired = [];

            assert.equal(button.vdom.role, 'button');
            assert.equal(button.vdom.tabIndex, 0, 'Tab reaches it');

            button.on('files', ({files}) => fired.push(files.length));
            await button.onInputChange({files: [{name: 'a.json'}]});
            await button.onInputChange({files: [{name: 'a.json'}]});
            await new Promise(r => setTimeout(r));
            assert.deepEqual(fired, [1, 1]);
            assert.deepEqual(calls, [], 'no round trip after a choice: the addon empties the input');

            button.onKeyDown({key: 'Enter'});
            button.onKeyDown({key: ' '});
            button.onKeyDown({key: 'a'});
            await new Promise(r => setTimeout(r));
            assert.deepEqual(calls, [['open', id], ['open', id]]);

            calls.length    = 0;
            button.disabled = true;
            button.onKeyDown({key: 'Enter'});
            await new Promise(r => setTimeout(r));
            assert.deepEqual(calls, [], 'disabled: no chooser');
            assert.equal(button.vdom.tabIndex, -1, 'disabled: out of the Tab order');
            assert.equal(button.vdom['aria-disabled'], true, 'disabled: announced as unavailable')
        } finally {
            Neo.Main = main;
            delete Neo.ns('GO.main.addon').FileChooser;
            button.destroy()
        }
    });

    it('UploadButton with the real FileChooser: the same file chosen twice fires `files` twice', async () => {
        const Main     = Neo.Main,
              button   = Neo.create(UploadButton, {}),
              id       = button.getInputId(),
              dom      = new JSDOM(`<body><input type="file" class="go-upload-input" id="${id}"><input type="file" id="other"></body>`),
              doc      = dom.window.document,
              file     = new dom.window.File(['{}'], 'a.json'),
              fired    = [],
              sent     = [];

        // an input chosen in before the addon loaded is emptied when it loads
        idlUtils.implForWrapper(doc.getElementById(id)).files.push(idlUtils.implForWrapper(file));
        const restoreDoc = setGlobal('document', doc);
        let addon;
        try {
            addon = Neo.create(FileChooser)
        } finally {
            restoreDoc()
        }
        assert.equal(doc.getElementById(id).files.length, 0, 'emptied when the addon loads');

        // Neo.main.DomEvents on the body: sends the files to the App worker (a copy, like postMessage)
        doc.body.addEventListener('change', ({target}) => sent.push([target, [...target.files]]));

        // like a browser: a change only when the selection differs from what the input holds
        const choose = (input, chosen) => {
            const list = idlUtils.implForWrapper(input).files;

            if (list.length === 1 && list[0] === idlUtils.implForWrapper(chosen)) {
                return false
            }

            list.length = 0;
            list.push(idlUtils.implForWrapper(chosen));
            input.dispatchEvent(new dom.window.Event('change', {bubbles: true}));
            return true
        };

        Neo.Main = {importAddon: async () => true};
        Neo.ns('GO.main.addon', true).FileChooser = addon;

        try {
            button.on('files', ({files}) => fired.push(files[0].name));

            assert.ok(choose(doc.getElementById(id), file));
            assert.equal(doc.getElementById(id).files.length, 0, 'emptied in the same task, after the files were sent');
            assert.ok(choose(doc.getElementById(id), file), 'the same file is a change again');
            for (const [, files] of sent) {
                await button.onInputChange({files})
            }
            assert.deepEqual(fired, ['a.json', 'a.json']);

            assert.ok(choose(doc.getElementById('other'), file));
            assert.equal(doc.getElementById('other').files.length, 1, 'another file input is left alone')
        } finally {
            Neo.Main = Main;
            delete Neo.ns('GO.main.addon').FileChooser;
            addon.destroy();
            button.destroy()
        }
    });

    it('FileChooser destroyed: its document listener is gone, a choice stays in the input', () => {
        const dom   = new JSDOM('<body><input type="file" class="go-upload-input" id="up"></body>'),
              input = dom.window.document.getElementById('up'),
              restoreDoc = setGlobal('document', dom.window.document);

        try {
            const addon = Neo.create(FileChooser);
            // the global document changed meanwhile: destroy() still removes the listener of the original one
            setGlobal('document', new JSDOM('').window.document);
            addon.destroy()
        } finally {
            restoreDoc()
        }

        idlUtils.implForWrapper(input).files.push(idlUtils.implForWrapper(new dom.window.File(['{}'], 'a.json')));
        input.dispatchEvent(new dom.window.Event('change', {bubbles: true}));
        assert.equal(input.files.length, 1)
    });

    it('UploadButton drops its Space registration on unmount and destroy, in the window it was made in', () => {
        const main   = Neo.main.DomEvents,
              Main   = Neo.Main,
              calls  = [],
              button = Neo.create(UploadButton, {windowId: 1});

        Neo.Main = {importAddon: async ({windowId}) => calls.push(['importAddon', windowId])};

        Neo.main.DomEvents = {
            registerPreventDefaultKeys  : ({id, keys, windowId}) => calls.push(['register', id, windowId, keys]),
            unregisterPreventDefaultKeys: ({id, windowId}) => calls.push(['unregister', id, windowId])
        };

        try {
            const {id} = button;

            button.mounted = true;
            button.windowId = 2; // moved while mounted: the unmount drops the registration of window 1
            button.mounted = false;
            button.mounted = true;
            button.destroy();

            assert.deepEqual(calls, [
                ['register', id, 1, [' ']], ['importAddon', 1], ['unregister', id, 1],
                ['register', id, 2, [' ']], ['importAddon', 2], ['unregister', id, 2]
            ])
        } finally {
            Neo.Main           = Main;
            Neo.main.DomEvents = main
        }
    });

    it('OverwriteDialog lists the files not stored as text', () => {
        const dialog = Neo.create(OverwriteDialog, {file: 'a.txt', failed: ['<b>x</b>.txt']}),
              list   = dialog.getReference('failed');

        assert.ok(list, 'failed list shown');
        assert.equal(list.vdom.cn[1].cn[0].text, '<b>x</b>.txt');
        dialog.destroy();

        const plain = Neo.create(OverwriteDialog, {file: 'a.txt'});
        assert.equal(plain.getReference('failed'), null);
        plain.destroy()
    })
});
