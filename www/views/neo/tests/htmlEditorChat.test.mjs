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
// setup() mocks the worker-side Neo.main.DomAccess; the main-thread addon registers the real one: keep the mock.
// Its DomEvents listens on the document it loads with: a private one, the globals are restored after
const domAccessMock = Neo.main.DomAccess,
      globals       = Object.getOwnPropertyDescriptors(globalThis),
      privateWindow = new (await import('../../../node_modules/jsdom/lib/api.js')).JSDOM('').window;
delete Neo.main.DomAccess;
Object.assign(globalThis, {window: privateWindow, document: privateWindow.document});
const {default: EditorAddon}             = await import('../src/main/addon/HtmlEditor.mjs');
const {default: DomEvents}               = await import('../node_modules/neo.mjs/src/main/DomEvents.mjs');
Neo.main.DomAccess = domAccessMock;
for (const name of ['window', 'document']) {
    globals[name] ? Object.defineProperty(globalThis, name, globals[name]) : delete globalThis[name]
}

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

    describe('main addon onKeyDown() with submitOnEnter', () => {
        let sent, picked, addon;

        beforeEach(() => {
            sent   = [];
            picked = [];
            const {sendMessageToApp, getPathFromElement} = DomEvents;
            DomEvents.sendMessageToApp   = msg => sent.push(msg.type);
            DomEvents.getPathFromElement = () => [];
            restore.push(() => Object.assign(DomEvents, {sendMessageToApp, getPathFromElement}));

            // the real key handlers on a stub editor with the mention suggestions open
            addon = {
                map: {ed: {submitOnEnter: true, root: {}, mention: {}, mentionMenu: {isConnected: true}, mentionItems: [{}, {}], mentionActive: 1}},
                onMentionKey        : EditorAddon.prototype.onMentionKey,
                resizeTargetAtCaret : () => null,
                hideResize          : () => {},
                markActiveMention   : () => {},
                sync                : () => {},
                pickMention         : (item, index) => picked.push(index)
            };
        });

        const key = (init) => {
            const e = {key: 'Enter', prevented: false, preventDefault() { this.prevented = true }, stopPropagation() {}, ...init};
            EditorAddon.prototype.onKeyDown.call(addon, 'ed', e);
            return e
        };

        it('IME Enter (isComposing, or Safari keyCode 229) neither picks a mention nor submits', () => {
            key({keyCode: 229});
            key({isComposing: true});
            addon.map.ed.mention = null;
            key({keyCode: 229});

            assert.deepEqual(picked, []);
            assert.deepEqual(sent, []);
        });

        it('Enter picks the open mention instead of submitting; without suggestions it submits', () => {
            assert.ok(key({}).prevented);
            assert.deepEqual(picked, [1]);
            assert.deepEqual(sent, []);

            addon.map.ed.mention = null;
            assert.ok(key({}).prevented);
            assert.deepEqual(sent, ['htmlSubmit']);
        });

        it('held Enter picks the open mention once, the repeats pick nothing more', () => {
            key({});
            key({repeat: true});

            assert.deepEqual(picked, [1]);
            assert.deepEqual(sent, []);
        });

        it('held Enter submits once, the repeats are consumed (no line breaks), Shift+Enter repeats stay newlines', () => {
            addon.map.ed.mention = null;
            key({});
            const repeats = [key({repeat: true}), key({repeat: true})];
            const shift   = key({repeat: true, shiftKey: true});

            assert.deepEqual(sent, ['htmlSubmit']);
            assert.ok(repeats.every(e => e.prevented));
            assert.equal(shift.prevented, false);
        });

        it('Shift+Enter with the suggestions open is a line break: no pick, no submit, default not prevented', () => {
            const e = key({shiftKey: true});

            assert.equal(e.prevented, false);
            assert.deepEqual(picked, []);
            assert.deepEqual(sent, []);
        });
    });

    describe('main addon checkMention() / showMentions()', () => {
        let queries, addon, text;
        const editor = {contains: () => true, contentEditable: 'true', removeAttribute() {}};

        beforeEach(() => {
            queries = [];
            const {sendMessageToApp, getPathFromElement} = DomEvents,
                  {getSelection, document}               = globalThis;
            DomEvents.sendMessageToApp   = msg => queries.push(msg.query);
            DomEvents.getPathFromElement = () => [];
            text = {nodeType: 3, textContent: '', get length() { return this.textContent.length }};
            // the caret at the end of the one text node; the editor has the focus
            globalThis.getSelection = () => ({rangeCount: 1, isCollapsed: true, anchorNode: text, anchorOffset: text.textContent.length});
            globalThis.document     = {activeElement: editor, body: privateWindow.document.body, createElement: tag => privateWindow.document.createElement(tag)};
            restore.push(() => {
                Object.assign(DomEvents, {sendMessageToApp, getPathFromElement});
                Object.assign(globalThis, {getSelection, document})
            });

            addon = Object.assign(Object.create(EditorAddon.prototype), {
                map              : {ed: {mentions: true, submitOnEnter: true, editor, root: {closest: () => null}, labels: {}}},
                positionMentions : () => {},
                markActiveMention: () => {}
            });
        });

        const type = value => {
            text.textContent = value;
            addon.checkMention('ed')
        };

        it('queries display names with Unicode letters and words after a space; "@ noon" and "mail@x" are none', () => {
            type('Hi @Jiří');
            type('@Jane');
            type('@Jane\u00a0');
            type('@Jane\u00a0D');
            type('mail@example');
            type('Meet @ noon');

            // NBSP from contentEditable goes out as a space
            assert.deepEqual(queries, ['Jiří', 'Jane', 'Jane ', 'Jane D']);
        });

        it('no matches hide the list; more words ask nothing, one word asks again', () => {
            type('@Jane D');
            addon.map.ed.mention = {node: text, start: 0, query: 'Jane ', length: '@Jane '.length};
            type('@Jane D');
            addon.showMentions({id: 'ed', query: 'Jane D', items: []});

            assert.equal(addon.map.ed.mention, null);
            assert.equal(addon.map.ed.mentionMenu, undefined);

            type('@Jane Do');
            type('@Jane');

            // the first "@Jane D" is text the caret moved into: no live "@", no query
            assert.deepEqual(queries, ['Jane D', 'Jane']);
        });

        it('words typed after a picked mention ask nothing', () => {
            type('@jane');
            addon.showMentions({id: 'ed', query: 'jane', items: [{value: 'jane'}]});
            // pickMention() hides the list; insertText leaves "@jane" + NBSP
            addon.hideMentions(addon.map.ed);
            type('@jane\u00a0');
            type('@jane\u00a0D');

            assert.deepEqual(queries, ['jane']);
        });

        it('a paste or IME commit of several characters after "@Jane " continues the query', () => {
            type('@Jane');
            type('@Jane\u00a0');
            type('@Jane\u00a0Doe');
            // the provider decides: no matches hide the list, the next word then asks nothing
            addon.showMentions({id: 'ed', query: 'Jane Doe', items: []});
            type('@Jane\u00a0Doe please');

            assert.deepEqual(queries, ['Jane', 'Jane ', 'Jane Doe']);
        });

        it('End after a live "@Jane" (caret move, text unchanged) does not query the rest of the line', () => {
            text.textContent = '@Jane please review';
            globalThis.getSelection = () => ({rangeCount: 1, isCollapsed: true, anchorNode: text, anchorOffset: 5});
            addon.checkMention('ed');
            globalThis.getSelection = () => ({rangeCount: 1, isCollapsed: true, anchorNode: text, anchorOffset: text.textContent.length});
            addon.checkMention('ed');

            assert.deepEqual(queries, ['Jane']);
            // the list is gone: Enter submits instead of being swallowed by a pending query
            assert.equal(addon.map.ed.mention, null);
        });

        it('Delete after the caret keeps a multi-word "@Jane " open', () => {
            text.textContent = '@Jane X';
            globalThis.getSelection = () => ({rangeCount: 1, isCollapsed: true, anchorNode: text, anchorOffset: 6});
            addon.map.ed.mention = {node: text, start: 0, query: 'Jane', length: 6};
            addon.checkMention('ed');
            text.textContent = '@Jane ';
            addon.checkMention('ed');

            assert.deepEqual(queries, ['Jane ']);
            assert.equal(addon.map.ed.mention?.query, 'Jane ');
        });

        it('comments (no submitOnEnter): a space after "@username" ends the query as before', () => {
            addon.map.ed.submitOnEnter = false;
            type('@jane');
            addon.showMentions({id: 'ed', query: 'jane', items: [{value: 'jane'}]});
            type('@jane\u00a0');

            assert.deepEqual(queries, ['jane']);
            assert.equal(addon.map.ed.mention, null);
            assert.equal(addon.map.ed.mentionMenu.isConnected, false);
        });

        it('a click on a suggestion of the previous query picks nothing until the new answer', () => {
            const picked = [],
                  click  = index => addon.map.ed.mentionMenu.querySelector(`[data-index="${index}"]`)
                      .dispatchEvent(new privateWindow.MouseEvent('mousedown', {bubbles: true, cancelable: true}));
            addon.pickMention = (item, index) => picked.push(item.mentionItems[index].value);

            type('@ja');
            addon.showMentions({id: 'ed', query: 'ja', items: [{value: 'jack'}, {value: 'jane'}]});
            type('@jan');
            click(0);
            addon.showMentions({id: 'ed', query: 'jan', items: [{value: 'jane'}]});
            click(0);

            assert.deepEqual(picked, ['jane']);
            addon.map.ed.mentionMenu.remove();
        });
    });
});
