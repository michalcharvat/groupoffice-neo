// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: HtmlEditor}           = await import('../src/form/HtmlEditor.mjs'),
      {default: MarkdownField}        = await import('../src/form/MarkdownField.mjs'),
      {default: client}               = await import('../src/jmap/Client.mjs'),
      {default: uploader, Uploader}   = await import('../src/jmap/Uploader.mjs');
// the main-thread addon registers the real DomAccess: keep setup()'s mock
const domAccessMock = Neo.main.DomAccess;
delete Neo.main.DomAccess;
const {default: EditorAddon}          = await import('../src/main/addon/HtmlEditor.mjs');
Neo.main.DomAccess = domAccessMock;

describe('HtmlEditor replace only when unchanged', () => {
    let restoreDoc;

    beforeEach(() => {
        const saved = Object.getOwnPropertyDescriptor(globalThis, 'document');
        globalThis.document = {activeElement: 'editor', createElement: tag => `<${tag}>`, createDocumentFragment: () => {
            const nodes = [];
            return {nodes, append: (...n) => nodes.push(...n)}
        }};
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
            append  : (...nodes) => {
                calls.push(['append', ...nodes.flatMap(n => n.nodes ?? [n])]);
                addon.args = nodes.length;
                addon.html += nodes.flatMap(n => n.nodes ?? [n]).join('')
            }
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

    it('addon: a paste of many lines is appended as one node, not one argument per line', () => {
        const addon = stubAddon('<p>sent</p>', {focused: false}),
              text  = Array(300000).fill('x').join('\n');

        assert.equal(addon.replaceValue({id: 'ed', expected: '<p>sent</p>', text}).replaced, true);
        assert.equal(addon.args, 1);
        assert.equal(addon.html, text.replace(/\n/g, '<br>'))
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
        assert.deepEqual(await field.replaceIfUnchanged('&lt;b&gt;', {text: 'a\nb'}), {replaced: true, value: 'a<br>b'},
            'lines like the mounted editor');
        field.destroy()
    });

    for (const [label, destroyInstance] of [
        ['rejects', () => Promise.reject(new Error('window gone'))],
        ['returns no HTML', async () => undefined]
    ]) {
        it(`field: a closed editor whose destroyInstance() ${label} is not replaced blindly`, async () => {
            const field       = Neo.create(HtmlEditor, {appName: 'test', value: '<p>a</p>', windowId: 'w1'}),
                  importAddon = Neo.Main.importAddon;

            Neo.Main.importAddon = async () => {};
            Object.defineProperty(field, 'addon', {value: {createInstance: async () => {}, setReadOnly: async () => {}, destroyInstance}});

            try {
                field.mounted = true;
                await new Promise(resolve => setTimeout(resolve, 0));
                field.mounted = false;

                await assert.rejects(field.replaceIfUnchanged('<p>a</p>'), /did not hand back/);
                assert.equal(field.value, '<p>a</p>', 'the draft is kept')
            } finally {
                Neo.Main.importAddon = importAddon;
                field.destroy()
            }
        })
    }

    it('field: an editor that does not answer rejects; a closing editor hands back its HTML first', async () => {
        const field  = Neo.create(HtmlEditor, {appName: 'test', value: '<p>a</p>', windowId: 'w1'}),
              importAddon = Neo.Main.importAddon;
        let closed;

        Neo.Main.importAddon = async () => {};
        Object.defineProperty(field, 'addon', {value: {
            createInstance : async () => {},
            setReadOnly    : async () => {},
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

describe('HtmlEditor races with mount and unmount', () => {
    let importAddon;

    beforeEach(() => {
        importAddon = Neo.Main.importAddon;
        Neo.Main.importAddon = async () => {}
    });

    afterEach(() => Neo.Main.importAddon = importAddon);

    const tick = () => new Promise(resolve => setTimeout(resolve, 0));

    function field(addon) {
        const f = Neo.create(HtmlEditor, {appName: 'test', value: 'sent', windowId: 'w1'});
        Object.defineProperty(f, 'addon', {value: {setReadOnly: async () => {}, ...addon}});
        return f
    }

    it('a replace while the editor is being created goes to the editor, not to the worker value', async () => {
        let created;
        const calls = [],
              f     = field({
                  createInstance: () => new Promise(resolve => created = resolve),
                  setValue      : async ({value}) => calls.push(['setValue', value]),
                  replaceValue  : async ({expected}) => (calls.push(['replaceValue', expected]), {replaced: false, value: 'sent!'}),
                  destroyInstance: async () => 'sent!'
              });

        try {
            f.mounted = true;
            await tick();
            const result = f.replaceIfUnchanged('sent');
            created();

            assert.deepEqual(await result, {replaced: false, value: 'sent!'});
            assert.deepEqual(calls, [['replaceValue', 'sent']], 'no blind setValue erasing a keystroke')
        } finally {
            f.destroy()
        }
    });

    it('an unmount right after the call starts is waited for', async () => {
        const f = field({createInstance: async () => {}, destroyInstance: async () => 'sent!'});

        try {
            f.mounted = true;
            await tick();
            const result = f.replaceIfUnchanged('sent');
            f.mounted = false;

            assert.deepEqual(await result, {replaced: false, value: 'sent!'})
        } finally {
            f.destroy()
        }
    });

    it('an editor closed during replaceValue gives the value it handed back', async () => {
        let answer, closed;
        const f = field({
            createInstance : async () => {},
            replaceValue   : () => new Promise(resolve => answer = resolve),
            destroyInstance: () => new Promise(resolve => closed = () => resolve('sent!'))
        });

        try {
            f.mounted = true;
            await tick();
            const result = f.replaceIfUnchanged('sent');
            await tick();
            f.mounted = false;
            answer({replaced: false, value: 'sent!'});
            await tick();
            closed();

            assert.deepEqual(await result, {replaced: false, value: 'sent!'})
        } finally {
            f.destroy()
        }
    });

    it('an editor unmounted while it was being created hands back its HTML', async () => {
        let created;
        const f = field({
            createInstance : () => new Promise(resolve => created = resolve),
            destroyInstance: async ({token}) => token === null ? null : 'sent!'
        });

        try {
            f.mounted = true;
            await tick();
            const result = f.replaceIfUnchanged('sent');
            f.mounted = false;
            created();

            assert.deepEqual(await result, {replaced: false, value: 'sent!'})
        } finally {
            f.destroy()
        }
    });

    it('two quick moves still create the editor in the last window', async () => {
        const windows = [];
        let closed;
        const f = field({
            createInstance : async ({windowId}) => windows.push(windowId),
            destroyInstance: () => new Promise(resolve => closed = () => resolve('sent'))
        });

        try {
            f.mounted = true;
            await tick();
            f.windowId = 'w2';
            f.windowId = 'w3';
            closed();
            await tick();
            await tick();

            assert.deepEqual(windows, ['w1', 'w3'])
        } finally {
            f.destroy()
        }
    });

    it('a move while the old editor is being created: the new one opens only after the old one handed back its HTML', async () => {
        let created;
        const opened = [],
              f      = field({
                  createInstance : ({windowId, value}) => (opened.push([windowId, value]),
                      windowId === 'w1' ? new Promise(resolve => created = resolve) : Promise.resolve()),
                  setValue       : async () => {},
                  destroyInstance: async ({token}) => token === null ? null : 'sent!'
              });

        try {
            f.mounted = true;
            await tick();
            assert.equal(f.editorNode.contenteditable, 'false', 'nothing to type into before the addon filled the node');
            f.windowId = 'w2';
            await tick();
            assert.deepEqual(opened, [['w1', 'sent']], 'no editor in w2 while w1 may still hand back a keystroke');
            assert.equal(f.editorNode.contenteditable, 'false', 'w2 takes no keystroke that createInstance() would erase');

            created();
            await tick();
            await tick();
            assert.deepEqual(opened, [['w1', 'sent'], ['w2', 'sent!']]);
            assert.equal(f.editorNode.contenteditable, 'true', 'editable once filled');

            // typed in w2 and closed: the old editor has nothing left to hand back over it
            f.onHtmlChange({id: f.id, value: 'sent!?'});
            assert.equal(f.value, 'sent!?')
        } finally {
            f.destroy()
        }
    });

    it('an editor whose DOM was missing (createInstance() false) stays locked and takes no focus', async () => {
        const focused = [],
              f       = field({createInstance: async () => false, focus: async () => focused.push(1), destroyInstance: async () => null});

        try {
            f.mounted = true;
            await tick();
            f.focus();
            await tick();

            assert.equal(f.editorWindowId, null);
            assert.equal(f.editorNode.contenteditable, 'false');
            assert.deepEqual(focused, [])
        } finally {
            f.destroy()
        }
    });

    it('the addon gets the readOnly flag that holds once its editor exists, also when it changed meanwhile', async () => {
        let created;
        const calls = [],
              f     = field({
                  createInstance: ({readOnly}) => (calls.push(['create', readOnly]), new Promise(resolve => created = resolve)),
                  setReadOnly   : async ({value}) => calls.push(['setReadOnly', value]),
                  destroyInstance: async () => null
              });

        try {
            f.mounted = true;
            await tick();
            f.readOnly = true;
            created();
            await tick();

            // at once to the pending instance (the addon may already have unlocked it), again once it exists
            assert.deepEqual(calls, [['create', false], ['setReadOnly', true], ['setReadOnly', true]]);
            assert.equal(f.editorNode.contenteditable, 'false')
        } finally {
            f.destroy()
        }
    });

    it('a readOnly set before the addon is loaded goes with createInstance(), not to an addon that is not there', async () => {
        let imported;
        const calls = [],
              f     = field({
                  createInstance: async ({readOnly}) => calls.push(['create', readOnly]),
                  setReadOnly   : async ({value}) => calls.push(['setReadOnly', value]),
                  destroyInstance: async () => null
              });

        Neo.Main.importAddon = () => new Promise(resolve => imported = resolve);

        try {
            f.mounted = true;
            await tick();
            f.readOnly = true;
            imported();
            await tick();

            assert.deepEqual(calls, [['create', true], ['setReadOnly', true]])
        } finally {
            f.destroy()
        }
    });

    it('MarkdownField: the textarea is read-only until its editor is filled, again during a move', async () => {
        let created;
        const m = Neo.create(MarkdownField, {appName: 'test', value: 'sent', windowId: 'w1'});
        Object.defineProperty(m, 'addon', {value: {
            createInstance : ({windowId}) => windowId === 'w1' ? new Promise(resolve => created = resolve) : Promise.resolve(),
            setReadOnly    : async () => {},
            destroyInstance: async ({token}) => token === null ? null : 'sent!'
        }});

        try {
            assert.equal(m.editorNode.readonly, true);
            m.mounted = true;
            await tick();
            m.windowId = 'w2';
            await tick();
            assert.equal(m.editorNode.readonly, true, 'w2 takes no keystroke that createInstance() would erase');

            created();
            await tick();
            await tick();
            assert.equal(m.editorWindowId, 'w2');
            assert.equal(m.editorNode.readonly, null);

            m.readOnly = true;
            assert.equal(m.editorNode.readonly, true)
        } finally {
            m.destroy()
        }
    });

    it('a run superseded while it waited does not load the addon in its window', async () => {
        let created;
        const imported = [],
              f        = field({
                  createInstance : ({windowId}) => windowId === 'w1' ? new Promise(resolve => created = resolve) : Promise.resolve(),
                  destroyInstance: async () => null
              });

        Neo.Main.importAddon = async ({windowId}) => imported.push(windowId);

        try {
            f.mounted = true;
            await tick();
            f.windowId = 'w2';
            f.windowId = 'w3';
            created();
            await tick();
            await tick();

            assert.deepEqual(imported, ['w1', 'w3'])
        } finally {
            f.destroy()
        }
    });

    it('editors created and superseded one after another hand back their HTML in that order', async () => {
        const resolves = {},
              f        = field({
                  createInstance : ({windowId}) => new Promise(resolve => resolves[windowId] = resolve),
                  destroyInstance: async ({windowId, token}) => token === null ? null : {w1: 'sent!', w2: 'never'}[windowId]
              });

        try {
            f.mounted = true;
            await tick();
            f.windowId = 'w2';
            await tick();
            f.mounted = false;
            await tick();
            resolves.w1();
            await tick();
            await tick();

            assert.equal(resolves.w2, undefined, 'unmounted before its turn: w2 never gets an editor');
            assert.equal(f.value, 'sent!')
        } finally {
            f.destroy()
        }
    });

    it('a popout editor starts with the HTML the closed one handed back', async () => {
        let closed;
        const values = [],
              f      = field({
                  createInstance : async ({value}) => values.push(value),
                  destroyInstance: () => new Promise(resolve => closed = () => resolve('sent!'))
              });

        try {
            f.mounted = true;
            await tick();
            f.windowId = 'w2';
            await tick();
            closed();
            await tick();

            assert.deepEqual(values, ['sent', 'sent!'])
        } finally {
            f.destroy()
        }
    });
});

describe('Uploader and an account switch', () => {
    let original, uploaders;

    const track = uploader => (uploaders.push(uploader), uploader);

    beforeEach(() => {
        original  = {session: client.session, upload: client.upload};
        uploaders = [];
        client.session = {userId: 1, capabilities: {maxConcurrentUpload: 1}}
    });

    afterEach(() => {
        uploaders.forEach(uploader => uploader.destroy());
        Object.assign(client, original)
    });

    it('destroy() removes its client listeners', async () => {
        const uploader = new Uploader();
        let signal;

        client.upload = (file, options) => (signal = options.signal, new Promise(() => {}));
        uploader.upload({name: 'a.txt', size: 1}).catch(() => {});
        uploader.destroy();

        // a listening uploader would abort the running upload here
        client.session = {userId: 2, capabilities: {maxConcurrentUpload: 1}};
        client.fire('userChanged', client.session);
        client.fire('logout');
        assert.equal(signal.aborted, false)
    });

    it('a drop on the editor hands out nothing when the account switched before it settled', async () => {
        const upload = uploader.upload,
              f      = Neo.create(HtmlEditor, {appName: 'test', dropFiles: true}),
              got    = [];
        let finishB;

        uploader.upload = file => file.name === 'a.txt'
            ? Promise.resolve({id: 'blobA'})
            : new Promise((resolve, reject) => finishB = reject);
        f.on('filesDropped', data => got.push(data));

        try {
            f.onHtmlDropFiles({id: f.id, files: [{name: 'a.txt'}, {name: 'b.txt'}]});
            await new Promise(resolve => setTimeout(resolve, 0));
            client.session = {userId: 2, capabilities: {maxConcurrentUpload: 2}};
            finishB(new DOMException('Upload aborted', 'AbortError'));
            await Promise.all(f.uploads);

            assert.deepEqual(got, [])
        } finally {
            uploader.upload = upload;
            f.destroy()
        }
    });

    it('uploadMany() hands out nothing when the account switched before the batch settled', async () => {
        const uploader = track(new Uploader());
        let finishB;

        client.session = {userId: 1, capabilities: {maxConcurrentUpload: 2}};
        client.upload = file => file.name === 'a.txt'
            ? Promise.resolve({id: 'blobA'})
            : new Promise((resolve, reject) => finishB = reject);

        const many = uploader.uploadMany([{name: 'a.txt', size: 1}, {name: 'b.txt', size: 1}]);

        // A is done, then the account switches and B aborts
        await new Promise(resolve => setTimeout(resolve, 0));
        client.session = {userId: 2, capabilities: {maxConcurrentUpload: 2}};
        finishB(new DOMException('Upload aborted', 'AbortError'));

        assert.deepEqual(await many, [], "A's blob of the previous account is not handed out")
    });

    it('a queued file of the previous account is not sent; a running one is aborted on userChanged', async () => {
        const uploader = track(new Uploader()),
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
        const uploader = track(new Uploader());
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
