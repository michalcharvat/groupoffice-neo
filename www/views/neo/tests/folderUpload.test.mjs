// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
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

    it('UploadButton is a keyboard button and empties its input after each choice', async () => {
        const main  = Neo.Main,
              calls = [],
              button = Neo.create(UploadButton, {});

        Neo.Main = {importAddon: async () => true};
        Neo.ns('GO.main.addon', true).FileChooser = {
            open : async ({id}) => calls.push(['open', id]),
            reset: async ({id}) => calls.push(['reset', id])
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
            assert.deepEqual(calls, [['reset', id], ['reset', id]], 'the same file can be chosen again');

            calls.length = 0;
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
