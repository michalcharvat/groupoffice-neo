// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
// neo's own unit-test globals (no browser): setup.mjs first, then the engine
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: HtmlEditor} = await import('../src/form/HtmlEditor.mjs');
const {default: TextPrompt} = await import('../src/view/TextPrompt.mjs');
// the main-thread addon only for its prototype (onToolbarClick), as in htmlEditorChat.test.mjs
const domAccessMock = Neo.main.DomAccess,
      globals       = Object.getOwnPropertyDescriptors(globalThis),
      privateWindow = new (await import('../../../node_modules/jsdom/lib/api.js')).JSDOM('').window;
delete Neo.main.DomAccess;
Object.assign(globalThis, {window: privateWindow, document: privateWindow.document});
const {default: EditorAddon} = await import('../src/main/addon/HtmlEditor.mjs');
Neo.main.DomAccess = domAccessMock;
for (const name of ['window', 'document']) {
    globals[name] ? Object.defineProperty(globalThis, name, globals[name]) : delete globalThis[name]
}

describe('HtmlEditor default toolbar and source edit (GOUI HtmlField parity)', () => {
    const ask = TextPrompt.ask;

    afterEach(() => {
        TextPrompt.ask = ask
    });

    it('the default toolbar has GOUI\'s style menu, code, justify and source edit, each a known command', () => {
        const editor   = Neo.create(HtmlEditor, {appName: 'test'}),
              commands = editor.getToolbarCommands();

        for (const cmd of ['style', 'bold', 'italic', 'underline', 'strikeThrough', 'code', 'foreColor', 'backColor',
            'removeFormat', 'justifyLeft', 'justifyCenter', 'justifyRight', 'insertOrderedList', 'insertUnorderedList',
            'indent', 'outdent', 'createLink', 'sourceEdit']) {
            assert.ok(commands.includes(cmd), cmd)
        }

        commands.filter(cmd => cmd !== '-').forEach(cmd => assert.ok(editor.commands[cmd], cmd));
        // image only where images are uploaded (notes), after createLink (GOUI: before)
        assert.ok(!commands.includes('image'));
        const notes = Neo.create(HtmlEditor, {appName: 'test', imageUpload: true}).getToolbarCommands();
        assert.equal(notes[notes.indexOf('createLink') + 1], 'image')
    });

    it('the source button opens the HTML in a text area, Ok replaces the content and fires a user change', async () => {
        const editor  = Neo.create(HtmlEditor, {appName: 'test', value: '<p>old</p>'}),
              changes = [];
        let asked;

        editor.on('userChange', data => changes.push(data.value));
        TextPrompt.ask = async config => {asked = config; return '<h1>new</h1>'};

        const item = editor.createToolbarItem('sourceEdit');
        assert.equal(item.vdom['data-cmd'], 'sourceEdit');
        await item.handler();

        assert.equal(asked.value, '<p>old</p>');
        assert.equal(asked.multiline, true);
        assert.equal(asked.allowEmpty, true);
        assert.equal(editor.value, '<h1>new</h1>');
        assert.deepEqual(changes, ['<h1>new</h1>'])
    });

    it('Cancel keeps the content; a read-only editor opens no dialog', async () => {
        const editor = Neo.create(HtmlEditor, {appName: 'test', value: '<p>keep</p>'});
        let calls = 0;

        TextPrompt.ask = async () => {calls++; return null};
        await editor.onSourceEditClick();
        assert.equal(editor.value, '<p>keep</p>');
        assert.equal(calls, 1);

        editor.readOnly = true;
        await editor.onSourceEditClick();
        assert.equal(calls, 1)
    });

    it('a second click while the source dialog is open opens no second one; read-only on Ok keeps the content', async () => {
        const editor = Neo.create(HtmlEditor, {appName: 'test', value: '<p>keep</p>'});
        let calls = 0, answer;

        TextPrompt.ask = () => {calls++; return new Promise(resolve => answer = resolve)};

        const first = editor.onSourceEditClick();
        await new Promise(resolve => setTimeout(resolve));
        await editor.onSourceEditClick();
        assert.equal(calls, 1);

        editor.readOnly = true;
        answer('<p>changed</p>');
        await first;
        assert.equal(editor.value, '<p>keep</p>');

        // closed: it opens again
        editor.readOnly = false;
        TextPrompt.ask = async () => {calls++; return null};
        await editor.onSourceEditClick();
        assert.equal(calls, 2)
    });

    it('the addon leaves sourceEdit to the worker: no execCommand, the caret is saved', () => {
        const calls = [],
              addon = Object.assign(Object.create(EditorAddon.prototype), {
                  map       : {ed: {}},
                  saveRange : () => calls.push('save'),
                  restoreRange: () => calls.push('restore'),
                  exec      : (id, cmd) => calls.push('exec ' + cmd)
              }),
              button = {tagName: 'BUTTON', disabled: false, dataset: {cmd: 'sourceEdit'}};

        addon.onToolbarClick('ed', {target: {closest: () => button}});
        assert.deepEqual(calls, ['save'])
    });

    it('TextPrompt.textHeight sizes the multi-line text area (default 120)', () => {
        const height = config => Neo.create(TextPrompt, {appName: 'test', multiline: true, ...config})
            .getReference('text').height;

        assert.equal(height({}), 120);
        assert.equal(height({textHeight: 480}), 480)
    });
});

describe('HtmlEditor submit value', () => {
    it('is \'\' after a reset without a value (a new entity without that property), never null', () => {
        const editor = Neo.create(HtmlEditor, {appName: 'test'});

        editor.reset();
        assert.equal(editor.value, null);
        assert.equal(editor.getSubmitValue(), '');
        assert.equal(editor.isDirty, false);

        editor.reset('<p>x</p>');
        assert.equal(editor.getSubmitValue(), '<p>x</p>');
        editor.value = '';
        assert.equal(editor.isDirty, true);
        editor.destroy()
    });

    it('a {value: null} config is not dirty', () => {
        const editor = Neo.create(HtmlEditor, {appName: 'test', value: null});

        assert.equal(editor.getSubmitValue(), '');
        assert.equal(editor.isDirty, false);
        editor.value = '<p>y</p>';
        assert.equal(editor.isDirty, true);
        editor.destroy()
    })
});
