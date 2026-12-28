// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: WaitDialog}     = await import('../src/WaitDialog.mjs');
const {default: TextWindow}     = await import('../src/TextWindow.mjs');
const {default: PasswordPrompt} = await import('../src/PasswordPrompt.mjs');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('wait dialog, text window, password prompt', () => {
// the dialogs Neo.create() made during a test, by className
const create = Neo.create;
let created;
// no DOM in the tests: neo syncs the mask when a modal dialog goes
Neo.main.DomAccess.syncModalMask ??= () => Promise.resolve();
beforeEach(() => {
    created = [];
    Neo.create = (...args) => {
        const c = create.apply(Neo, args);
        c?.className?.startsWith('GO.') && created.push(c);
        return c
    }
});
afterEach(() => {
    Neo.create = create;
    created.forEach(c => c.isDestroyed || c.destroy())
});
const last = className => created.filter(c => c.className === className).at(-1);
const closeTool = dialog => dialog.headerToolbar.items.find(item => item.action === 'close');

describe('GO.WaitDialog', () => {
    let delay;
    before(() => {
        delay = WaitDialog.successDelay;
        WaitDialog.successDelay = 10
    });
    after(() => WaitDialog.successDelay = delay);

    it('is not closable and ignores Escape while the call runs', async () => {
        let finish;
        const p = WaitDialog.run({appName: 'test', text: 'Working'}, () => new Promise(resolve => finish = resolve)),
              dialog = last('GO.WaitDialog');

        assert.equal(dialog.modal, true);
        assert.equal(dialog.title, 'Processing...');
        assert.ok(closeTool(dialog).cls.includes('go-wait-dialog-close'));
        assert.ok(!dialog.cls.includes('go-wait-error'));
        dialog.onEscape({});
        assert.ok(!dialog.isDestroyed);
        assert.equal(dialog.getReference('status').text, 'Working');

        finish(1);
        await p
    });

    it('shows the success state, closes itself, then resolves with the result', async () => {
        const p = WaitDialog.run({appName: 'test', successText: 'Installed'}, async () => ({output: ['ok']})),
              dialog = last('GO.WaitDialog');

        await tick();
        assert.equal(dialog.getReference('icon').text, 'check_circle');
        assert.equal(dialog.getReference('status').text, 'Installed');
        assert.ok(!dialog.isDestroyed);
        assert.deepEqual(await p, {output: ['ok']});
        assert.equal(dialog.isDestroyed, true)
    });

    it('defaults to "Please wait..." while running and "Complete!" on success', async () => {
        const p = WaitDialog.run({appName: 'test'}, async () => 1),
              dialog = last('GO.WaitDialog');

        assert.equal(dialog.getReference('status').text, 'Please wait...');
        await tick();
        assert.equal(dialog.getReference('status').text, 'Complete!');
        await p
    });

    it('successText: null closes as soon as the call answers', async () => {
        const p = WaitDialog.run({appName: 'test', successText: null}, async () => 'status'),
              dialog = last('GO.WaitDialog');

        await tick();
        assert.equal(dialog.isDestroyed, true);
        assert.equal(await p, 'status')
    });

    it('a dialog closed before it mounted rejects without running the call', async () => {
        let called = false;
        Neo.config.unitTestMode = false;
        try {
            const p = WaitDialog.run({appName: 'test'}, async () => called = true);
            last('GO.WaitDialog').close();
            await assert.rejects(p, /closed before/);
        } finally {
            Neo.config.unitTestMode = true
        }
        assert.equal(called, false)
    });

    it('a dialog destroyed before it mounted rejects without running the call', async () => {
        let called = false;
        Neo.config.unitTestMode = false;
        try {
            const p = WaitDialog.run({appName: 'test'}, async () => called = true);
            last('GO.WaitDialog').destroy();
            await assert.rejects(p, /closed before/);
        } finally {
            Neo.config.unitTestMode = true
        }
        assert.equal(called, false)
    });

    it('a second run for the same window while one runs is refused without a dialog or the call', async () => {
        let finish, calls = 0;
        const p = WaitDialog.run({appName: 'test', windowId: 1}, () => new Promise(resolve => {calls++; finish = resolve})),
              dialog = last('GO.WaitDialog');

        await assert.rejects(WaitDialog.run({appName: 'test', windowId: 1}, async () => calls++), /already running/);
        assert.equal(last('GO.WaitDialog'), dialog);
        assert.equal(calls, 1);

        // another window has its own mask
        await WaitDialog.run({appName: 'test', windowId: 2, successText: null}, async () => calls++);
        assert.equal(calls, 2);

        // the same window id of another app is another window
        await WaitDialog.run({appName: 'other', windowId: 1, successText: null}, async () => calls++);
        assert.equal(calls, 3);

        finish();
        await p;
        await WaitDialog.run({appName: 'test', windowId: 1, successText: null}, async () => calls++);
        assert.equal(calls, 4)
    });

    it('a second launch before the first dialog mounted opens no dialog and runs nothing', async () => {
        let calls = 0;
        Neo.config.unitTestMode = false;
        try {
            const first  = assert.rejects(WaitDialog.run({appName: 'test', windowId: 3}, async () => calls++), /closed before/),
                  second = assert.rejects(WaitDialog.run({appName: 'test', windowId: 3}, async () => calls++), /already running/);
            assert.equal(created.filter(c => c.className === 'GO.WaitDialog').length, 1);
            // in the same tick: it mounts in the next one
            last('GO.WaitDialog').destroy();
            await Promise.all([first, second])
        } finally {
            Neo.config.unitTestMode = true
        }
        assert.equal(calls, 0);
        // the closed run freed the window
        await WaitDialog.run({appName: 'test', windowId: 3, successText: null}, async () => calls++);
        assert.equal(calls, 1)
    });

    it('a failed run frees its key; a rejection without a reason shows "Error"', async () => {
        const p = WaitDialog.run({appName: 'test'}, () => Promise.reject()),
              dialog = last('GO.WaitDialog');

        await assert.rejects(p, e => e === undefined);
        assert.equal(dialog.getReference('status').text, 'Error');

        const empty = WaitDialog.run({appName: 'test'}, () => Promise.reject('')),
              emptyDialog = last('GO.WaitDialog');

        await assert.rejects(empty, e => e === '');
        assert.equal(emptyDialog.getReference('status').text, 'Error');

        const nul = WaitDialog.run({appName: 'test'}, () => Promise.reject(null)),
              nulDialog = last('GO.WaitDialog');

        await assert.rejects(nul, e => e === null);
        assert.equal(nulDialog.getReference('status').text, 'Error');

        // without a windowId and with windowId null: the same default window
        let finish;
        const pending = WaitDialog.run({appName: 'test', successText: null}, () => new Promise(resolve => finish = resolve));
        await assert.rejects(WaitDialog.run({appName: 'test', windowId: null}, async () => 1), /already running/);
        finish();
        await assert.doesNotReject(pending);
        await WaitDialog.run({appName: 'test', successText: null}, async () => 1)
    });

    it('an error shows the message, makes it closable and rejects', async () => {
        const p = WaitDialog.run({appName: 'test'}, async () => {throw new Error('No server')}),
              dialog = last('GO.WaitDialog');

        await assert.rejects(p, /No server/);
        assert.ok(!dialog.isDestroyed);
        assert.equal(dialog.getReference('icon').text, 'error');
        assert.equal(dialog.getReference('status').text, 'No server');
        assert.ok(dialog.cls.includes('go-wait-error'));
        dialog.onEscape({});
        assert.equal(dialog.isDestroyed, true)
    });
});

describe('GO.TextWindow', () => {
    it('without mode shows the text escaped in a <pre>, without buttons', () => {
        const win  = TextWindow.show({appName: 'test', title: 'Output', text: '<b>a</b>\nb'}),
              view = win.getReference('text');

        assert.equal(view.tag, 'pre');
        assert.equal(view.html, '&lt;b&gt;a&lt;/b&gt;\nb');
        assert.equal(win.getReference('saveButton'), null);
        assert.ok(win.headerToolbar.items.some(item => item.action === 'maximize'))
    });

    it('opens at once and fills when load answers', async () => {
        let answer;
        const win = TextWindow.show({appName: 'test', load: () => new Promise(resolve => answer = resolve)});

        assert.equal(win.getReference('text').html, '');
        answer('line 1');
        await tick();
        assert.equal(win.getReference('text').html, 'line 1')
    });

    it('an editable window closed while load is pending ignores the late answer', async () => {
        let answer;
        const unhandled = [], emit = process.emit,
              win = TextWindow.show({appName: 'test', mode: 'txt', load: () => new Promise(resolve => answer = resolve), save: async () => {}});

        // neo swallows Neo.isDestroyed rejections in its own process.emit wrapper: listen around it
        process.emit = function(name, reason) {
            name === 'unhandledRejection' && unhandled.push(reason);
            return emit.apply(this, arguments)
        };

        try {
            // neo 14.1's dialog loads its Resizable plugin through trap(), which rejects with Neo.isDestroyed
            // (swallowed by neo in a browser) when the dialog is closed before it arrives
            await tick();
            win.close();
            assert.equal(win.isDestroyed, true);
            answer('late');
            await tick();
            await tick()
        } finally {
            process.emit = emit
        }

        assert.deepEqual(unhandled, [])
    });

    it('with mode and no save is a read-only CodeField', async () => {
        const win   = TextWindow.show({appName: 'test', mode: 'txt', load: async () => 'log'}),
              field = win.getReference('text');

        await tick();
        assert.equal(field.className, 'GO.form.CodeField');
        assert.equal(field.mode, 'txt');
        assert.equal(field.readOnly, true);
        assert.equal(field.value, 'log')
    });

    it('with save: editable once loaded; Save closes on success, stays open on an error', async () => {
        const saved = [];
        let fail = true;
        const win = TextWindow.show({appName: 'test', mode: 'txt', load: async () => 'port 1194',
            save: async text => {
                saved.push(text);
                if (fail) throw new Error('Directive not allowed')
            }});

        assert.equal(win.getReference('saveButton').disabled, true);
        assert.equal(win.getReference('text').readOnly, true);
        await tick();
        assert.equal(win.getReference('saveButton').disabled, false);
        assert.equal(win.getReference('text').readOnly, false);

        await win.onSave();
        assert.deepEqual(saved, ['port 1194']);
        assert.ok(!win.isDestroyed);
        assert.equal(last('GO.WaitDialog').getReference('status').text, 'Directive not allowed');

        fail = false;
        const delay = WaitDialog.successDelay;
        WaitDialog.successDelay = 0;
        await win.onSave();
        WaitDialog.successDelay = delay;
        assert.equal(win.isDestroyed, true)
    });

    it('a second Save click while saving does nothing; save without mode is ignored', async () => {
        const saved = [];
        let finish;
        const win = TextWindow.show({appName: 'test', mode: 'txt', text: 'a', save: text => new Promise(resolve => {saved.push(text); finish = resolve})});

        const first = win.onSave();
        await win.onSave();
        await tick();
        assert.deepEqual(saved, ['a']);
        const delay = WaitDialog.successDelay;
        WaitDialog.successDelay = 0;
        finish();
        await first;
        WaitDialog.successDelay = delay;
        assert.equal(win.isDestroyed, true);

        const pre = TextWindow.show({appName: 'test', text: 'a', save: async () => {}});
        assert.equal(pre.save, null);
        assert.equal(pre.getReference('saveButton'), null)
    });
});

describe('GO.PasswordPrompt', () => {
    // neo's input handler, as the DOM's input event calls it; it looks for the input in the rendered vnode
    const type = (field, value) => {
        field.vnode ??= {id: field.id, childNodes: [{id: field.getInputElId(), attributes: {}, childNodes: []}]};
        field.onInputValueChange({value})
    };

    const answer = async (config, value) => {
        const p      = PasswordPrompt.ask({appName: 'test', ...config}),
              dialog = last('GO.PasswordPrompt');

        // through neo's input handler, which trims the value it keeps (not a direct field.value)
        const field = dialog.getReference('password');
        type(field, value);
        await dialog.onOk();
        return {p, dialog}
    };

    it('refuses an empty password by default', async () => {
        const {dialog} = await answer({}, '');
        assert.ok(!dialog.isDestroyed);
        assert.ok(dialog.getReference('password').error)
    });

    it('typing only spaces after an empty OK clears "Required field"', async () => {
        const {p, dialog} = await answer({}, ''),
              field       = dialog.getReference('password');

        assert.equal(field.error, 'Required field');
        type(field, '  ');
        assert.equal(field.error, null);
        await dialog.onOk();
        assert.equal(await p, '  ')
    });

    it('focus leave keeps the spaces in the input, so typing on keeps them', async () => {
        const p     = PasswordPrompt.ask({appName: 'test'}),
              dialog = last('GO.PasswordPrompt'),
              field  = dialog.getReference('password');

        type(field, 'pw ');
        field.onFocusLeave({});
        assert.equal(field.getInputEl().value, 'pw ');
        type(field, 'pw x');
        await dialog.onOk();
        assert.equal(await p, 'pw x')
    });

    it('a reset after typing drops the typed password', async () => {
        const p      = PasswordPrompt.ask({appName: 'test', allowEmpty: true}),
              dialog = last('GO.PasswordPrompt'),
              field  = dialog.getReference('password');

        type(field, ' old ');
        field.reset();
        await dialog.onOk();
        assert.equal(await p, '')
    });

    it('a reset after typing only spaces does not submit them', async () => {
        const p      = PasswordPrompt.ask({appName: 'test', allowEmpty: true}),
              dialog = last('GO.PasswordPrompt'),
              field  = dialog.getReference('password');

        type(field, '  ');
        field.reset();
        await dialog.onOk();
        assert.equal(await p, '')
    });

    it('a programmatic value replaces the typed one', async () => {
        const p      = PasswordPrompt.ask({appName: 'test'}),
              dialog = last('GO.PasswordPrompt'),
              field  = dialog.getReference('password');

        // the trimmed typed value: neo's value does not change, the typed spaces still go
        type(field, 'x ');
        field.value = 'x';
        await dialog.onOk();
        assert.equal(await p, 'x')
    });

    it('allowEmpty: OK with an empty field resolves an empty string', async () => {
        const {p} = await answer({allowEmpty: true}, '');
        assert.equal(await p, '')
    });

    it('keeps spaces and resolves null on Cancel', async () => {
        assert.equal(await (await answer({allowEmpty: true}, ' pw ')).p, ' pw ');
        // a space only is a password, not an empty field
        assert.equal(await (await answer({}, ' ')).p, ' ');

        const p = PasswordPrompt.ask({appName: 'test', allowEmpty: true});
        last('GO.PasswordPrompt').close();
        assert.equal(await p, null)
    });
});
});
