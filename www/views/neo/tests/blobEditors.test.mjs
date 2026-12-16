// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}           = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry}   = await import('../src/ModuleRegistry.mjs'),
      {default: AttachmentsField} = await import('../src/form/AttachmentsField.mjs'),
      {default: BlobField}        = await import('../src/form/BlobField.mjs'),
      {blobEditors, openBlobWith} = await import('../src/blobEditors.mjs');

/** A fake editor window: listeners by name, fire() calls them */
function fakeWindow() {
    const listeners = {};

    return {
        on  : (name, fn) => {(listeners[name] ||= []).push(fn)},
        fire: (name, data) => (listeners[name] || []).forEach(fn => fn(data))
    }
}

describe('blob editors (ModuleRegistry blobEditors)', () => {
    let user, session, opened;

    const editor = {
        extensions: ['docx', 'xlsx'],
        title     : 'Editor',
        icon      : 'edit_document',
        open      : async config => {opened = {config, win: fakeWindow()}; return opened.win}
    };

    before(() => {
        user = client.user; session = client.session;
        client.user    = {id: 9, isAdmin: false};
        client.session = {capabilities: {'go:betest:editor': {mayRead: true}}};
        ModuleRegistry.register({package: 'betest', name: 'beeditor', capability: 'go:betest:editor', blobEditors: editor})
    });
    after(() => {
        client.user = user; client.session = session;
        ModuleRegistry.unregister('beeditor')
    });
    beforeEach(() => {opened = null});

    it('lists the editors by extension, case-insensitive', () => {
        assert.deepEqual(blobEditors('Report.DOCX'), [editor]);
        assert.deepEqual(blobEditors('photo.png'), []);
        assert.deepEqual(blobEditors('noextension'), [])
    });

    it('opens read-only without save, editable with it', async () => {
        const component = {appName: 'test', windowId: 1};

        await openBlobWith(editor, {blobId: 'a', name: 'a.docx'}, component);
        assert.equal(opened.config.readOnly, true);
        assert.equal(opened.config.blobId, 'a');

        let saved;
        await openBlobWith(editor, {blobId: 'a', name: 'a.docx'}, component, {save: data => saved = data});
        assert.equal(opened.config.readOnly, false);
        opened.win.fire('save', {blobId: 'b', fileName: 'a.docx'});
        assert.deepEqual(saved, {blobId: 'b', fileName: 'a.docx'})
    });

    it('AttachmentsField: a save replaces the file\'s blob, each time', async () => {
        const field = Neo.create(AttachmentsField, {value: [{blobId: 'x', name: 'x.png'}, {blobId: 'a', name: 'a.docx'}]});

        // only the file the editor opens gets a button (chip 2)
        assert.equal(JSON.stringify(field.listNode.cn[0]).includes('go-blobeditor-open'), false);
        assert.equal(JSON.stringify(field.listNode.cn[1]).includes('go-blobeditor-open'), true);

        field.onEditorClick({path: [{data: {editor: '0'}}, {data: {index: '1'}}]});
        await new Promise(r => setTimeout(r, 0));
        assert.equal(opened.config.readOnly, false);

        opened.win.fire('save', {blobId: 'b', fileName: 'a.docx'});
        assert.deepEqual(field.value[1], {blobId: 'b', name: 'a.docx'});
        opened.win.fire('save', {blobId: 'c', fileName: 'a.docx'});
        assert.equal(field.value[1].blobId, 'c');
        assert.equal(field.value[0].blobId, 'x');
        field.destroy()
    });

    it('AttachmentsField: no change once disabled; content another file has keeps one row', async () => {
        const field = Neo.create(AttachmentsField, {value: [{blobId: 'a', name: 'a.xlsx'}, {blobId: 'x', name: 'x.xlsx'}]});

        field.onEditorClick({path: [{data: {editor: '0', index: '0'}}]});
        await new Promise(r => setTimeout(r, 0));

        field.disabled = true;
        opened.win.fire('save', {blobId: 'b', fileName: 'a.xlsx'});
        assert.equal(field.value[0].blobId, 'a');

        field.disabled = false;
        opened.win.fire('save', {blobId: 'x', fileName: 'a.xlsx'});
        assert.deepEqual(field.value, [{blobId: 'x', name: 'x.xlsx'}]);
        field.destroy()
    });

    it('BlobField: a save replaces the blob unless another file was chosen', async () => {
        const field = Neo.create(BlobField, {value: {id: 'a', name: 'a.xlsx'}});

        field.onEditorClick({path: [{data: {editor: '0', index: '0'}}]});
        await new Promise(r => setTimeout(r, 0));
        opened.win.fire('save', {blobId: 'b', fileName: 'a.xlsx'});
        assert.deepEqual(field.value, {id: 'b', name: 'a.xlsx'});

        // an upload of another file started (still running): the editor's save does not overtake it
        field.uploadSeq++;
        opened.win.fire('save', {blobId: 'c', fileName: 'a.xlsx'});
        assert.equal(field.value.id, 'b');

        field.value = {id: 'other', name: 'other.xlsx'};
        opened.win.fire('save', {blobId: 'd', fileName: 'a.xlsx'});
        assert.equal(field.value.id, 'other');
        field.destroy()
    })
});
