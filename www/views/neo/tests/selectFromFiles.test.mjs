// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: AttachmentsField} = await import('../src/form/AttachmentsField.mjs'),
      {default: HtmlEditor}       = await import('../src/form/HtmlEditor.mjs'),
      {default: ModuleRegistry}   = await import('../src/ModuleRegistry.mjs'),
      {default: client}           = await import('../src/jmap/Client.mjs');

// "Add from GroupOffice": ExtJS AttachmentsField upload menu and HtmlEditorImageInsert, files/file/createBlob
describe('Add from GroupOffice (files module picker → blobs)', () => {
    const legacy = client.legacy;
    let picked, requests;

    beforeEach(() => {
        picked   = null;
        requests = [];
        ModuleRegistry.register({name: 'filestest', package: 'test', selectFiles: async config => (picked = config, config.answer ?? [
            {id: 1, name: 'a.pdf', extension: 'pdf'},
            {id: 2, name: 'b.PNG', extension: 'PNG'}
        ])});
        client.legacy = async (route, params) => {
            requests.push({route, params});
            return {success: true, blobs: params.ids.split(',').map(id => ({blobId: 'b' + id, name: 'file' + id}))}
        }
    });

    afterEach(() => {
        client.legacy = legacy;
        ModuleRegistry.unregister('filestest')
    });

    it('AttachmentsField: the button adds blobs of the picked files once, single fields pick one', async () => {
        const field   = Neo.create(AttachmentsField, {appName: 'test', value: [{blobId: 'b1', name: 'file1'}]}),
              changes = [],
              button  = field.vdom.cn[3];

        assert.equal(button['data-action'], 'files');
        field.on('change', ({value}) => changes.push(value));
        field.onAddButtonClick({path: [{data: {action: 'files'}}]});
        await new Promise(r => setTimeout(r, 0));

        assert.deepEqual(requests, [{route: 'files/file/createBlob', params: {ids: '1,2'}}]);
        assert.equal(picked.single, false);
        // b1 was there already: blobs are content hashes
        assert.deepEqual(field.value.map(a => a.blobId), ['b1', 'b2']);
        assert.equal(field.value[1].attachment, true);
        assert.equal(changes.length, 1);
        field.destroy();

        const single = Neo.create(AttachmentsField, {appName: 'test', multiple: false});
        await single.onAddFromFiles();
        assert.equal(picked.single, true);
        assert.deepEqual(single.value.map(a => a.blobId), ['b2']);
        single.destroy()
    });

    it('flush() waits for a pick whose blobs are still being made: a save right after Ok has the files', async () => {
        const field  = Neo.create(AttachmentsField, {appName: 'test'}),
              editor = Neo.create(HtmlEditor, {appName: 'test', imageUpload: true}),
              html   = [];
        let release;

        client.legacy = (route, params) => new Promise(resolve => release = () => resolve({blobs: [{blobId: 'b' + params.ids, name: 'x.png'}]}));
        editor.insertHtml = async h => html.push(h);

        field.onAddButtonClick({path: [{data: {action: 'files'}}]});
        await new Promise(r => setTimeout(r, 0));
        const flushed = field.flush().then(() => field.value.map(a => a.blobId));
        release();
        assert.deepEqual(await flushed, ['b1,2']);

        editor.onImageFromFilesClick();
        await new Promise(r => setTimeout(r, 0));
        assert.equal(editor.uploads.size, 1);
        release();
        await Promise.allSettled([...editor.uploads]);
        assert.equal(html.length, 1);
        assert.equal(editor.uploads.size, 0);
        field.destroy();
        editor.destroy()
    });

    it('AttachmentsField: a cancelled pick changes nothing, a disabled field does not pick', async () => {
        const field = Neo.create(AttachmentsField, {appName: 'test'});

        ModuleRegistry.unregister('filestest');
        ModuleRegistry.register({name: 'filestest', package: 'test', selectFiles: async () => null});
        await field.onAddFromFiles();
        assert.equal(requests.length, 0);
        assert.deepEqual(field.value, []);

        field.disabled = true;
        let fired = false;
        field.onAddFromFiles = () => fired = true;
        field.onAddButtonClick({path: [{data: {action: 'files'}}]});
        assert.equal(fired, false);
        field.destroy()
    });

    it('AttachmentsField: no button without the files module or with addFromFiles false', () => {
        const off = Neo.create(AttachmentsField, {appName: 'test', addFromFiles: false});
        assert.equal(off.vdom.cn.length, 4);
        off.destroy();

        ModuleRegistry.unregister('filestest');
        const none = Neo.create(AttachmentsField, {appName: 'test'});
        assert.equal(none.vdom.cn.length, 4);
        none.destroy()
    });

    it('HtmlEditor: imageFromFiles follows image with imageUpload and the files module', () => {
        const upload = Neo.create(HtmlEditor, {appName: 'test', imageUpload: true}).getToolbarCommands(),
              plain  = Neo.create(HtmlEditor, {appName: 'test'}).getToolbarCommands();

        assert.equal(upload[upload.indexOf('image') + 1], 'imageFromFiles');
        assert.ok(!plain.includes('imageFromFiles'));

        ModuleRegistry.unregister('filestest');
        assert.ok(!Neo.create(HtmlEditor, {appName: 'test', imageUpload: true}).getToolbarCommands().includes('imageFromFiles'))
    });

    it('HtmlEditor: inserts the picked images as escaped blob images, other files are left out', async () => {
        const editor   = Neo.create(HtmlEditor, {appName: 'test', imageUpload: true}),
              inserted = [];

        editor.insertHtml = async html => inserted.push(html);
        ModuleRegistry.unregister('filestest');
        ModuleRegistry.register({name: 'filestest', package: 'test', selectFiles: async () => [
            {id: 1, name: 'a.pdf', extension: 'pdf'},
            {id: 7, name: 'x"<y>.jpg', extension: 'jpg'}
        ]});
        client.legacy = async () => ({blobs: [{blobId: 'abc', name: 'x"<y>.jpg'}]});

        await editor.onImageFromFilesClick();

        assert.equal(inserted.length, 1);
        assert.match(inserted[0], /^<img style="max-width: 100%" src="[^"]*download\.php\?blob=abc" data-blob-id="abc" alt="x&quot;&lt;y&gt;\.jpg">$/);

        // only PDFs picked: nothing to insert, no blobs made
        let called = false;
        client.legacy = async () => (called = true, {blobs: []});
        ModuleRegistry.unregister('filestest');
        ModuleRegistry.register({name: 'filestest', package: 'test', selectFiles: async () => [{id: 1, name: 'a.pdf', extension: 'pdf'}]});
        await editor.onImageFromFilesClick();
        assert.equal(called, false);
        assert.equal(inserted.length, 1);
        editor.destroy()
    });
});
