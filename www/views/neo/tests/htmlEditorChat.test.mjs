// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
// neo's own unit-test globals (no browser): setup.mjs first, then the engine
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {isSubmitEnter}                    = await import('../src/main/htmlEditorKeys.mjs');
const {default: HtmlEditor}              = await import('../src/form/HtmlEditor.mjs');
const {default: HtmlEditorMentionPlugin} = await import('../src/form/HtmlEditorMentionPlugin.mjs');
const {default: uploader}                = await import('../src/jmap/Uploader.mjs');
const {default: client}                  = await import('../src/jmap/Client.mjs');

/**
 * Collects the events of one name a component fires
 */
function events(component, name) {
    const list = [];
    component.on(name, data => list.push(data));
    return list
}

describe('HtmlEditor chat composer mode', () => {
    let restore = [];

    afterEach(() => {
        restore.forEach(fn => fn());
        restore = []
    });

    it('isSubmitEnter(): plain Enter only, not Shift+Enter, modifiers, auto-repeat or IME composing', () => {
        assert.equal(isSubmitEnter({key: 'Enter'}), true);
        assert.equal(isSubmitEnter({key: 'Enter', shiftKey: true}), false);
        assert.equal(isSubmitEnter({key: 'Enter', ctrlKey: true}), false);
        assert.equal(isSubmitEnter({key: 'Enter', metaKey: true}), false);
        assert.equal(isSubmitEnter({key: 'Enter', isComposing: true}), false);
        assert.equal(isSubmitEnter({key: 'a'}), false);
        assert.equal(isSubmitEnter({key: 'Enter', repeat: true}), false);
        assert.equal(isSubmitEnter({key: 'Enter', keyCode: 229}), false);
    });

    it('compact hides the toolbar by class; the default editor keeps it', () => {
        assert.ok(Neo.create(HtmlEditor, {appName: 'test', compact: true}).cls.includes('go-compact'));
        assert.ok(!Neo.create(HtmlEditor, {appName: 'test'}).cls.includes('go-compact'));
    });

    it('htmlSubmit fires "submit" with the value only with submitOnEnter and when editable', () => {
        const field = Neo.create(HtmlEditor, {appName: 'test', submitOnEnter: true, value: '<p>hi</p>'}),
              plain = Neo.create(HtmlEditor, {appName: 'test'}),
              got   = events(field, 'submit'),
              none  = events(plain, 'submit');

        field.onHtmlSubmit({id: field.id});
        field.onHtmlSubmit({id: 'other-field'});
        plain.onHtmlSubmit({id: plain.id});
        field.readOnly = true;
        field.onHtmlSubmit({id: field.id});

        assert.deepEqual(got.map(e => e.value), ['<p>hi</p>']);
        assert.equal(none.length, 0);
    });

    it('dropped files are uploaded and fired as blobs; a failed one is left out, flush() waits', async () => {
        const original = uploader.upload;
        uploader.upload = file => file.name === 'bad.txt' ? Promise.reject(new Error('Too large')) : Promise.resolve({blobId: 'b-' + file.name, name: file.name});
        restore.push(() => uploader.upload = original);

        const field = Neo.create(HtmlEditor, {appName: 'test', dropFiles: true}),
              got   = events(field, 'filesDropped'),
              error = console.error;

        console.error = () => {};
        restore.push(() => console.error = error);

        field.onHtmlDropFiles({id: field.id, files: [{name: 'a.pdf'}, {name: 'bad.txt'}, {name: 'c.png'}]});
        await field.flush();

        assert.equal(got.length, 1);
        assert.deepEqual(got[0].blobs.map(b => b.blobId), ['b-a.pdf', 'b-c.png']);
        // nothing went into the editor's value
        assert.equal(field.value, '');
    });

    it('drops are ignored without dropFiles', async () => {
        let calls = 0;
        const original = uploader.upload;
        uploader.upload = () => (calls++, Promise.resolve({blobId: 'x'}));
        restore.push(() => uploader.upload = original);

        const field = Neo.create(HtmlEditor, {appName: 'test'});
        field.onHtmlDropFiles({id: field.id, files: [{name: 'a.pdf'}]});
        await field.flush();

        assert.equal(calls, 0);
    });

    it('a mention pick fires "mentionPick" {id, name} on the editor', () => {
        const field = Neo.create(HtmlEditor, {appName: 'test', plugins: [{module: HtmlEditorMentionPlugin, provider: HtmlEditorMentionPlugin.userIdProvider}]}),
              got   = events(field, 'mentionPick');

        field.mentionPlugin.onMentionPick({id: field.id, value: '7', display: 'John Smith'});
        field.mentionPlugin.onMentionPick({id: 'other-field', value: '8', display: 'X'});

        assert.deepEqual(got.map(({id, name}) => ({id, name})), [{id: '7', name: 'John Smith'}]);
    });

    it('userIdProvider() suggests users by id and inserts their name; userProvider() still inserts the username', async () => {
        const original = client.queryGet;
        client.queryGet = async () => ({list: [
            {id: 5, name: 'John Smith', description: 'john'},
            {id: 6, name: 'Mail User', description: 'mail@example.com'}
        ]});
        restore.push(() => client.queryGet = original);

        assert.deepEqual(await HtmlEditorMentionPlugin.userIdProvider('jo', 10), [
            {value: 5, display: 'John Smith', insert: 'John Smith', sub: 'john'},
            {value: 6, display: 'Mail User', insert: 'Mail User', sub: 'mail@example.com'}
        ]);
        // comments: unchanged, no insert, e-mail usernames left out
        assert.deepEqual(await HtmlEditorMentionPlugin.userProvider('jo', 10), [
            {value: 'john', display: 'John Smith', sub: '@john'}
        ]);
    });
});
