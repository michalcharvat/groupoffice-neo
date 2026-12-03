// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: HtmlEditor}           = await import('../src/form/HtmlEditor.mjs'),
      {default: client}               = await import('../src/jmap/Client.mjs'),
      {Uploader}                      = await import('../src/jmap/Uploader.mjs');
// the main-thread addon registers the real DomAccess: keep setup()'s mock
const domAccessMock = Neo.main.DomAccess;
delete Neo.main.DomAccess;
const {default: EditorAddon}          = await import('../src/main/addon/HtmlEditor.mjs');
Neo.main.DomAccess = domAccessMock;

describe('HtmlEditor replace only when unchanged', () => {
    let restoreDoc;

    beforeEach(() => {
        const saved = Object.getOwnPropertyDescriptor(globalThis, 'document');
        globalThis.document = {activeElement: 'editor', createElement: tag => `<${tag}>`};
        restoreDoc = () => saved ? Object.defineProperty(globalThis, 'document', saved) : delete globalThis.document
    });

    afterEach(() => restoreDoc());

    /** the real replaceValue() on a stub editor that holds `html`; `inserts`: execCommand succeeds */
    function stubAddon(html, {focused = true, inserts = true} = {}) {
        const calls = [],
              addon = {
                  calls,
                  html,
                  readValue () { return this.html },
                  setValue  ({value}) { calls.push(['setValue', value]); this.html = value },
                  insertText({text}) { calls.push(['insertText', text]); inserts && (this.html += text); return inserts },
                  sync      () { calls.push(['sync']) },
                  replaceValue: EditorAddon.prototype.replaceValue
              };

        addon.map = {ed: {range: {}, editor: {
            contains: node => focused && node === 'editor',
            append  : (...nodes) => { calls.push(['append', ...nodes]); addon.html += nodes.join('') }
        }}};

        return addon
    }

    it('addon: replaces and types the text when the editor still holds the expected HTML', () => {
        const addon  = stubAddon('<p>sent</p>'),
              result = addon.replaceValue({id: 'ed', expected: '<p>sent</p>', text: 'typed'});

        assert.deepEqual(result, {replaced: true, value: 'typed'});
        assert.deepEqual(addon.calls, [['setValue', ''], ['insertText', 'typed']]);
        assert.equal(addon.map.ed.range, null, 'the caret goes to the end of the new content')
    });

    it('addon: an editor without the focus gets the text appended as lines, the focus is not taken', () => {
        const addon  = stubAddon('<p>sent</p>', {focused: false}),
              result = addon.replaceValue({id: 'ed', expected: '<p>sent</p>', text: 'a\nb'});

        assert.deepEqual(result, {replaced: true, value: 'a<br>b'});
        assert.deepEqual(addon.calls, [['setValue', ''], ['append', 'a', '<br>', 'b'], ['sync']])
    });

    it('addon: text the browser refused to insert is appended, not lost', () => {
        const addon = stubAddon('<p>sent</p>', {inserts: false});

        assert.deepEqual(addon.replaceValue({id: 'ed', expected: '<p>sent</p>', text: 'rest'}), {replaced: true, value: 'rest'})
    });

    it('addon: a keystroke after the read leaves the editor untouched and returns its HTML', () => {
        const addon  = stubAddon('<p>sent!</p>'),
              result = addon.replaceValue({id: 'ed', expected: '<p>sent</p>'});

        assert.deepEqual(result, {replaced: false, value: '<p>sent!</p>'});
        assert.deepEqual(addon.calls, []);
        assert.equal(addon.replaceValue({id: 'gone', expected: ''}), null)
    });

    it('field without an editor compares its value and escapes the text', async () => {
        const field = Neo.create(HtmlEditor, {appName: 'test', value: '<p>a</p>'});

        assert.deepEqual(await field.replaceIfUnchanged('<p>b</p>'), {replaced: false, value: '<p>a</p>'});
        assert.deepEqual(await field.replaceIfUnchanged('<p>a</p>', {text: '<b>'}), {replaced: true, value: '&lt;b&gt;'});
        field.destroy()
    });

    it('field: an editor that does not answer rejects; a closing editor hands back its HTML first', async () => {
        const field  = Neo.create(HtmlEditor, {appName: 'test', value: '<p>a</p>', windowId: 'w1'}),
              importAddon = Neo.Main.importAddon;
        let closed;

        Neo.Main.importAddon = async () => {};
        Object.defineProperty(field, 'addon', {value: {
            createInstance : async () => {},
            replaceValue   : async () => null,
            // typed in the editor after the last sync
            destroyInstance: () => new Promise(resolve => closed = () => resolve('<p>a, typed</p>'))
        }});

        try {
            field.mounted = true;
            await new Promise(resolve => setTimeout(resolve, 0));
            await assert.rejects(field.replaceIfUnchanged('<p>a</p>'), /editor is gone/);

            field.mounted = false;
            const result = field.replaceIfUnchanged('<p>a</p>');
            closed();
            assert.deepEqual(await result, {replaced: false, value: '<p>a, typed</p>'})
        } finally {
            Neo.Main.importAddon = importAddon;
            field.destroy()
        }
    });
});

describe('Uploader and an account switch', () => {
    let original;

    beforeEach(() => {
        original = {session: client.session, upload: client.upload};
        client.session = {userId: 1, capabilities: {maxConcurrentUpload: 1}}
    });

    afterEach(() => {
        Object.assign(client, original)
    });

    it('a queued file of the previous account is not sent; a running one is aborted on userChanged', async () => {
        const uploader = new Uploader(),
              signals  = [];

        client.upload = (file, {signal}) => new Promise((resolve, reject) => {
            signals.push(signal);
            signal.addEventListener('abort', () => reject(new DOMException('Upload aborted', 'AbortError')))
        });

        const running = uploader.upload({name: 'a.txt', size: 1}),
              queued  = uploader.upload({name: 'b.txt', size: 1});

        client.session = {userId: 2, capabilities: {maxConcurrentUpload: 1}};
        client.fire('userChanged', client.session);

        await assert.rejects(running, e => Uploader.isAbort(e));
        await assert.rejects(queued, e => Uploader.isAbort(e));
        assert.equal(signals.length, 1, 'the queued file never started');

        // the new account's own uploads go on
        client.upload = async () => ({id: 'b3'});
        assert.deepEqual(await uploader.upload({name: 'c.txt', size: 1}), {id: 'b3', name: 'c.txt'})
    });

    it('a queued file whose account changed before userChanged fired is dropped when its turn comes', async () => {
        const uploader = new Uploader();
        let finish;

        client.upload = () => new Promise(resolve => finish = resolve);

        const first  = uploader.upload({name: 'a.txt', size: 1}),
              second = uploader.upload({name: 'b.txt', size: 1});

        // #setSession() sets the session at once, userChanged comes after the user is read
        client.session = {userId: 2, capabilities: {maxConcurrentUpload: 1}};
        finish({id: 'b1'});

        await assert.rejects(first, e => Uploader.isAbort(e), 'finished after the switch: not handed out');
        await assert.rejects(second, e => Uploader.isAbort(e))
    });
});
