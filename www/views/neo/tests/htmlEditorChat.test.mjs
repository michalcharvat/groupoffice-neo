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

    // shortcut: the firing case needs a mounted addon editor, covered by notes.spec.mjs (Ctrl+Enter saves)
    it('htmlCtrlEnter fires no "ctrlenter" without a current editor (none yet, or an old window\'s one closing)', () => {
        const field = Neo.create(HtmlEditor, {appName: 'test', value: '<p>hi</p>'}),
              got   = events(field, 'ctrlenter');

        field.onHtmlCtrlEnter({id: field.id});
        assert.equal(got.length, 0);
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

    it('the plugin answers a mention query with its request number', async () => {
        const field = Neo.create(HtmlEditor, {appName: 'test', plugins: [{module: HtmlEditorMentionPlugin, provider: async () => []}]}),
              got   = [];
        // the editor's window and main thread addon
        Object.defineProperties(field, {editorWindowId: {value: 1}, addon: {value: {showMentions: async data => got.push(data)}}});

        await field.mentionPlugin.onMentionQuery({id: field.id, query: 'Ja', request: 4});

        assert.deepEqual(got.map(({query, request}) => ({query, request})), [{query: 'Ja', request: 4}]);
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
                submit              : EditorAddon.prototype.submit,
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

        it('comments (no submitOnEnter): Shift+Enter picks the open mention as before', () => {
            addon.map.ed.submitOnEnter = false;

            assert.ok(key({shiftKey: true}).prevented);
            assert.deepEqual(picked, [1]);
            assert.deepEqual(sent, []);
        });

        it('Ctrl/Cmd+Enter sends "htmlCtrlEnter" once (also without submitOnEnter); open suggestions pick first', () => {
            key({ctrlKey: true});
            assert.deepEqual(picked, [1]);
            assert.deepEqual(sent, []);

            addon.map.ed.mention = null;
            addon.map.ed.submitOnEnter = false;
            assert.ok(key({ctrlKey: true}).prevented);
            assert.ok(key({metaKey: true, repeat: true}).prevented);
            key({metaKey: true});

            assert.deepEqual(sent, ['htmlCtrlEnter', 'htmlCtrlEnter']);
        });
    });

    describe('main addon checkMention() / showMentions()', () => {
        let queries, request, addon, text;
        const editor = {contains: () => true, contentEditable: 'true', removeAttribute() {}};

        beforeEach(() => {
            queries = [];
            request = undefined;
            const {sendMessageToApp, getPathFromElement} = DomEvents,
                  {getSelection, document}               = globalThis;
            DomEvents.sendMessageToApp   = msg => {
                queries.push(msg.query);
                request = msg.request
            };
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
                mentionRequests  : 0,
                positionMentions : () => {},
                markActiveMention: () => {}
            });
        });

        const type = value => {
            text.textContent = value;
            addon.checkMention('ed')
        };
        // the worker's answer to the last "mentionQuery" sent
        const answer = data => addon.showMentions({id: 'ed', request, ...data});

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
            answer({query: 'Jane D', items: []});

            assert.equal(addon.map.ed.mention.miss, 'Jane D');
            assert.equal(addon.map.ed.mentionMenu, undefined);

            type('@Jane Do');
            type('@Jane');

            // the first "@Jane D" is text the caret moved into: no live "@", no query
            assert.deepEqual(queries, ['Jane D', 'Jane']);
        });

        it('Backspace after an answer without matches asks again; the found name is picked by Enter, not submitted', () => {
            const picked = [],
                  enter  = () => {
                      const e = {key: 'Enter', preventDefault() {}, stopPropagation() {}};
                      return addon.onMentionKey(addon.map.ed, e)
                  };
            addon.pickMention = (item, index) => picked.push(item.mentionItems[index].value);

            type('@Jane');
            type('@Jane\u00a0');
            type('@Jane\u00a0Dx');
            answer({query: 'Jane Dx', items: []});
            // no list: Enter is not a mention key (the composer submits)
            assert.equal(enter(), false);

            type('@Jane\u00a0Dxy');
            type('@Jane\u00a0Dx');
            type('@Jane\u00a0D');
            answer({query: 'Jane D', items: [{value: '5', display: 'Jane Doe'}]});

            assert.equal(enter(), true);
            assert.deepEqual(queries, ['Jane', 'Jane ', 'Jane Dx', 'Jane D']);
            assert.deepEqual(picked, ['5']);
            addon.map.ed.mentionMenu.remove();
        });

        it('Delete after the caret, then Backspace after a miss asks again', () => {
            const at = offset => globalThis.getSelection = () => ({rangeCount: 1, isCollapsed: true, anchorNode: text, anchorOffset: offset});

            text.textContent = '@Jane\u00a0Dx.';
            at(8);
            addon.map.ed.mention = {node: text, start: 0, query: 'Jane D', length: 8};
            addon.checkMention('ed');
            answer({query: 'Jane Dx', items: []});
            // Delete removes the period: same query
            text.textContent = '@Jane\u00a0Dx';
            addon.checkMention('ed');
            // Backspace removes the "x"
            text.textContent = '@Jane\u00a0D';
            at(7);
            addon.checkMention('ed');

            assert.deepEqual(queries, ['Jane Dx', 'Jane D']);
        });

        it('a failed lookup is not a miss: the next character asks again, also after a bare "@"', () => {
            type('@');
            answer({query: '', items: [], failed: true});
            type('@J');
            answer({query: 'J', items: [], failed: true});
            type('@Ja');
            answer({query: 'Ja', items: [], failed: true});
            type('@Jan');

            assert.deepEqual(queries, ['', 'J', 'Ja', 'Jan']);
        });

        describe('chat: Enter while a lookup is pending', () => {
            let sent;
            // a held Enter must not insert a paragraph (its input event would drop the hold)
            const enter = () => {
                let prevented = false;
                const used = addon.onMentionKey(addon.map.ed, {key: 'Enter', preventDefault() { prevented = true }, stopPropagation() {}});
                assert.equal(prevented, used);
                return used
            };

            beforeEach(() => {
                sent = [];
                addon.submit = id => sent.push('htmlSubmit:' + id);
            });

            it('Backspace after a miss asks again: Enter before the answer waits, a miss then submits', () => {
                type('@Jane');
                type('@Jane\u00a0');
                type('@Jane\u00a0Dx');
                answer({query: 'Jane Dx', items: []});
                type('@Jane\u00a0D');

                // the list is hidden by the miss, the new lookup is pending
                assert.equal(addon.map.ed.mentionMenu, undefined);
                assert.equal(enter(), true);
                assert.deepEqual(sent, []);

                answer({query: 'Jane D', items: []});
                assert.deepEqual(sent, ['htmlSubmit:ed']);
            });

            it('found names after a held Enter open the list for a pick, nothing is sent', () => {
                const picked = [];
                addon.pickMention = (item, index) => picked.push(item.mentionItems[index].value);

                type('@Jane');
                type('@Jane\u00a0');
                type('@Jane\u00a0Dx');
                answer({query: 'Jane Dx', items: []});
                type('@Jane\u00a0D');
                assert.equal(enter(), true);
                answer({query: 'Jane D', items: [{value: '5', display: 'Jane Doe'}]});

                assert.deepEqual(sent, []);
                assert.deepEqual(picked, []);
                assert.equal(enter(), true);
                assert.deepEqual(picked, ['5']);
                addon.map.ed.mentionMenu.remove();
            });

            it('a failed answer after a held Enter submits; typing on before the answer drops the held Enter', () => {
                type('@Ja');
                enter();
                answer({query: 'Ja', items: [], failed: true});
                assert.deepEqual(sent, ['htmlSubmit:ed']);

                type('@Jo');
                enter();
                type('@Jox');
                answer({query: 'Jox', items: []});
                assert.deepEqual(sent, ['htmlSubmit:ed']);
            });

            it('an edit that keeps the query (Delete after the caret) drops the held Enter', () => {
                Object.assign(addon, {scheduleSync() {}, positionResize() {}});
                globalThis.getSelection = () => ({rangeCount: 1, isCollapsed: true, anchorNode: text, anchorOffset: 3});

                text.textContent = '@Ja\u00a0please review';
                addon.onInput('ed');
                enter();
                // Delete removes the space after the caret: the lookup of "Ja" stays
                text.textContent = '@Japlease review';
                addon.onInput('ed');
                answer({query: 'Ja', items: []});

                assert.deepEqual(queries, ['Ja']);
                assert.deepEqual(sent, []);
            });

            it('an answer of an earlier lookup of the same text neither sends nor drops the held Enter', () => {
                type('@Ja');
                const first = request;
                type('@Jan');
                type('@Ja');
                enter();
                // the first "Ja" lookup fails late
                addon.showMentions({id: 'ed', query: 'Ja', request: first, items: [], failed: true});
                assert.deepEqual(sent, []);

                answer({query: 'Ja', items: []});
                assert.deepEqual(sent, ['htmlSubmit:ed']);
            });

            it('a file drop or an uploaded image paste drops the held Enter: only the files are forwarded', () => {
                const item = addon.map.ed;
                Object.assign(item.root, {classList: {remove() {}}});
                globalThis.document.dispatchEvent = () => {};
                DomEvents.sendMessageToApp = msg => msg.type === 'mentionQuery' ? request = msg.request : sent.push(msg.type);
                addon.insertImages = () => sent.push('insertImages');
                const files = [{name: 'photo.png', type: 'image/png'}],
                      event = (type, transfer) => ({type, dataTransfer: transfer, preventDefault() {}, stopPropagation() {}});

                type('@Ja');
                enter();
                addon.onDropFiles('ed', event('drop', {files}));
                answer({query: 'Ja', items: []});
                assert.deepEqual(sent, ['htmlDropFiles']);

                sent.length = 0;
                type('@Jo');
                assert.equal(enter(), true);
                addon.saveRange = () => {};
                addon.onImageFiles('ed', event('paste'), {files});
                answer({query: 'Jo', items: []});
                assert.deepEqual(sent, ['insertImages']);

                // pasted HTML with an image rendering (Word): the browser pastes it, its text is kept
                sent.length = 0;
                let prevented = false;
                addon.onImageFiles('ed', {...event('paste'), preventDefault: () => prevented = true}, {files, types: ['text/html', 'Files']});
                assert.equal(prevented, false);
                assert.deepEqual(sent, []);

                // pasteImages: the images come later from a FileReader
                sent.length = 0;
                type('@Ji');
                assert.equal(enter(), true);
                const {FileReader} = globalThis;
                globalThis.FileReader = class { readAsDataURL() {} };
                restore.push(() => globalThis.FileReader = FileReader);
                addon.onPasteImages('ed', {...event('paste'), clipboardData: {files, types: ['Files']}});
                answer({query: 'Ji', items: []});
                assert.deepEqual(sent, []);

                // a failed upload removes an image pasted before: the draft changed, the held Enter is dropped
                const img = {dataset: {upload: 't1'}, getAttribute: () => 'blob:x', remove() {}};
                item.objectUrls = new Set();
                editor.querySelectorAll = () => [img];
                restore.push(() => delete editor.querySelectorAll);
                addon.sync = () => {};
                type('@Ju');
                assert.equal(enter(), true);
                addon.setImageBlob({id: 'ed', token: 't1'});
                answer({query: 'Ju', items: []});
                assert.deepEqual(sent, []);
            });

            it('setValue() drops the held Enter with the replaced text', () => {
                Object.assign(addon, {readValue: () => '<p>@Ja</p>', fill() {}, updateToolbar() {}});

                type('@Ja');
                enter();
                addon.setValue({id: 'ed', value: ''});
                answer({query: 'Ja', items: []});

                assert.deepEqual(sent, []);
            });
        });

        it('a miss of fewer than 2 characters is asked again (a provider may wait for more), a longer one is cached', () => {
            type('@');
            answer({query: '', items: []});
            type('@J');
            answer({query: 'J', items: []});
            type('@Ja');
            answer({query: 'Ja', items: [{value: 'Jane', display: 'Jane'}]});

            assert.deepEqual(queries, ['', 'J', 'Ja']);
            assert.deepEqual(addon.map.ed.mentionItems.map(i => i.value), ['Jane']);

            // a miss of 2 characters is cached: longer text asks nothing
            type('@Jx');
            answer({query: 'Jx', items: []});
            type('@Jxy');

            assert.deepEqual(queries, ['', 'J', 'Ja', 'Jx']);
            assert.equal(addon.map.ed.mention.miss, 'Jx');

            // one character outside the BMP (two UTF-16 units) is still one character: retried
            type('@\u{20BB7}');
            answer({query: '\u{20BB7}', items: []});
            type('@\u{20BB7}\u7530');

            assert.deepEqual(queries.slice(-2), ['\u{20BB7}', '\u{20BB7}\u7530']);
        });

        it('Delete after the caret keeps a failed answer: Escape then is not taken by the hidden list', () => {
            text.textContent = '@Jane.';
            globalThis.getSelection = () => ({rangeCount: 1, isCollapsed: true, anchorNode: text, anchorOffset: 5});
            addon.checkMention('ed');
            answer({query: 'Jane', items: [], failed: true});
            text.textContent = '@Jane';
            addon.checkMention('ed');

            const e = {key: 'Escape', preventDefault() { assert.fail('Escape taken') }, stopPropagation() {}};
            assert.equal(addon.onMentionKey(addon.map.ed, e), false);
            assert.deepEqual(queries, ['Jane']);
        });

        it('chat: with a live miss, Enter submits, Escape and Tab are not taken by the mention', () => {
            const sent = [];
            DomEvents.sendMessageToApp = msg => sent.push(msg.type);
            Object.assign(addon, {sync: () => {}, hideResize: () => {}, resizeTargetAtCaret: () => null});

            type('@Jane\u00a0');
            type('@Jane\u00a0Dx');
            answer({query: 'Jane Dx', items: []});

            const key = init => {
                const e = {prevented: false, preventDefault() { this.prevented = true }, stopPropagation() {}, ...init};
                addon.onKeyDown('ed', e);
                return e
            };

            assert.equal(key({key: 'Escape'}).prevented, false);
            assert.equal(key({key: 'Tab'}).prevented, false);
            assert.ok(key({key: 'Enter'}).prevented);
            assert.deepEqual(sent, ['htmlSubmit']);
        });

        it('comments (no submitOnEnter): no matches show "No results found" and keep the query', () => {
            addon.map.ed.submitOnEnter = false;
            addon.map.ed.labels        = {noResults: 'Nothing'};
            type('@jx');
            answer({query: 'jx', items: []});

            assert.equal(addon.map.ed.mention.query, 'jx');
            assert.equal(addon.map.ed.mentionMenu.isConnected, true);
            assert.equal(addon.map.ed.mentionMenu.textContent, 'Nothing');
            assert.ok(addon.map.ed.mentionMenu.querySelector('.go-htmleditor-mention-empty'));

            // Enter on the "No results found" row is the editor's own line break
            const e = {key: 'Enter', prevented: false, preventDefault() { this.prevented = true }, stopPropagation() {}};
            Object.assign(addon, {hideResize: () => {}});
            addon.onKeyDown('ed', e);
            assert.equal(e.prevented, false);
            addon.map.ed.mentionMenu.remove();
        });

        it('words typed after a picked mention ask nothing', () => {
            type('@jane');
            answer({query: 'jane', items: [{value: 'jane'}]});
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
            answer({query: 'Jane Doe', items: []});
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
            answer({query: 'jane', items: [{value: 'jane'}]});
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
            answer({query: 'ja', items: [{value: 'jack'}, {value: 'jane'}]});
            type('@jan');
            click(0);
            answer({query: 'jan', items: [{value: 'jane'}]});
            click(0);

            assert.deepEqual(picked, ['jane']);
            addon.map.ed.mentionMenu.remove();
        });
    });

    it('main addon: a file drop on a dropFiles + uploadImages editor is forwarded once, nothing inserted, the upload area around it not reached', () => {
        const doc  = privateWindow.document,
              sent = [];
        let areaDrops = 0, dragEnds = 0, inserted = 0;

        doc.body.innerHTML = '<div id="area"><div id="ed"><div id="ed__editor" contenteditable="false"></div></div></div>';
        doc.getElementById('area').addEventListener('drop', () => areaDrops++);
        const onDragEnd = () => dragEnds++;
        doc.addEventListener('dragend', onDragEnd);

        // createInstance() uses the page's globals: the private window's for this test
        const {sendMessageToApp, getPathFromElement} = DomEvents,
              names = ['document', 'window', 'DOMParser', 'Node', 'NodeFilter', 'Event'],
              saved = Object.fromEntries(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
        DomEvents.sendMessageToApp   = msg => sent.push(msg);
        DomEvents.getPathFromElement = () => [];
        names.forEach(name => Object.defineProperty(globalThis, name, {value: privateWindow[name], configurable: true, writable: true}));

        const addon = Object.create(EditorAddon.prototype);
        addon.map = {};
        addon.insertImages = () => inserted++;

        try {
            addon.createInstance({id: 'ed', dropFiles: true, uploadImages: true, labels: {}});
            // rendered locked, unlocked by the addon in the step that fills it
            assert.equal(doc.getElementById('ed__editor').contentEditable, 'true');

            const file = new privateWindow.File(['x'], 'photo.png', {type: 'image/png'}),
                  drop = new privateWindow.Event('drop', {bubbles: true, cancelable: true});
            drop.dataTransfer = {files: [file], types: ['Files']};
            doc.getElementById('ed__editor').dispatchEvent(drop);

            assert.equal(sent.filter(msg => msg.type === 'htmlDropFiles').length, 1);
            assert.deepEqual(sent.find(msg => msg.type === 'htmlDropFiles').files.map(f => f.name), ['photo.png']);
            assert.ok(drop.defaultPrevented);
            assert.equal(areaDrops, 0);
            assert.equal(dragEnds, 1);
            assert.equal(inserted, 0);
            assert.equal(doc.getElementById('ed__editor').innerHTML, '');

            // its node stays in the DOM (a remount may reuse it): locked, a keystroke there would be lost
            addon.destroyInstance({id: 'ed'});
            assert.equal(doc.getElementById('ed__editor').contentEditable, 'false');
        } finally {
            addon.destroyInstance({id: 'ed'});
            doc.removeEventListener('dragend', onDragEnd);
            Object.assign(DomEvents, {sendMessageToApp, getPathFromElement});
            names.forEach(name => saved[name] ? Object.defineProperty(globalThis, name, saved[name]) : delete globalThis[name]);
            doc.body.innerHTML = ''
        }
    });

    it('main addon: a value and a paste of many top-level nodes reach the editor whole and in order (argument limit)', function () {
        this.timeout(30000);
        // above V8's ~125000 arguments of a spread call
        const count = 130000,
              names = ['document', 'DOMParser'],
              saved = Object.fromEntries(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)])),
              value = '<p>first</p>' + '<br>'.repeat(count) + '<p>last</p>',
              text  = Array.from({length: count / 2}, (_, i) => 'l' + i).join('\n');
        names.forEach(name => Object.defineProperty(globalThis, name, {value: privateWindow[name], configurable: true, writable: true}));

        // a fresh editor each: jsdom updates a read childNodes list on every later change (quadratic)
        const editor = () => privateWindow.document.createElement('div'),
              filled = editor(),
              pasted = editor(),
              addon  = Object.create(EditorAddon.prototype);
        // fill() and the append stay real; the rest of the editor is not part of this
        Object.assign(addon, {map: {ed: {editor: pasted}}, readValue: () => '', hideMentions() {}, updateToolbar() {}, sync() {}});

        try {
            addon.fill(filled, value);
            assert.equal(filled.childNodes.length, count + 2);
            assert.deepEqual([filled.firstChild.textContent, filled.childNodes[1].nodeName, filled.lastChild.textContent], ['first', 'BR', 'last']);

            assert.equal(addon.replaceValue({id: 'ed', expected: '', value: '<p>a</p>', text}).replaced, true);
            const nodes = pasted.childNodes;
            assert.equal(nodes.length, count);
            assert.deepEqual([nodes[0].outerHTML, nodes[1].textContent, nodes[2].nodeName, nodes[3].textContent, pasted.lastChild.textContent],
                ['<p>a</p>', 'l0', 'BR', 'l1', 'l' + (count / 2 - 1)])
        } finally {
            names.forEach(name => saved[name] ? Object.defineProperty(globalThis, name, saved[name]) : delete globalThis[name])
        }
    });
    it('fill() drops svg, math, template and raw-text elements: their content would get past the checks', () => {
        const names = ['document', 'DOMParser'],
              saved = Object.fromEntries(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)])),
              ed    = privateWindow.document.createElement('div');
        names.forEach(name => Object.defineProperty(globalThis, name, {value: privateWindow[name], configurable: true, writable: true}));

        try {
            Object.create(EditorAddon.prototype).fill(ed,
                '<p>a<a href="https://x.test" onclick="x()">l</a></p><svg><a href="#"><set attributeName="href" to="javascript:alert(1)"/><text>t</text></a></svg><math><mi>m</mi></math><template><img src="x" onerror="x()"></template><noscript><p>n</p></noscript><xmp><b>x</b></xmp>');
            assert.equal(ed.innerHTML, '<p>a<a href="https://x.test">l</a></p>');
            // each one alone: plaintext swallows everything after it
            ['noscript', 'noembed', 'noframes', 'template', 'xmp', 'plaintext', 'element-loader'].forEach(tag => {
                Object.create(EditorAddon.prototype).fill(ed, `<p>a</p><${tag}><b>x</b></${tag}>`);
                assert.equal(ed.innerHTML, '<p>a</p>', tag)
            })
        } finally {
            names.forEach(name => saved[name] ? Object.defineProperty(globalThis, name, saved[name]) : delete globalThis[name])
        }
    });
});
