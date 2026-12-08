// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ConfirmDialog} = await import('../src/view/ConfirmDialog.mjs');

const buttons = config => ConfirmDialog.prototype.getButtons.call({okOnly: false, buttons: null, ...config});

describe('ConfirmDialog', () => {
    it('ask() shows No / Yes, alert() OK alone, Yes and OK primary', () => {
        assert.deepEqual(buttons().map(b => [b.id, b.text, b.ui]), [[false, 'No', undefined], [true, 'Yes', 'primary']]);
        assert.deepEqual(buttons({okOnly: true}).map(b => [b.id, b.ui]), [[true, 'primary']])
    });

    it('choose() shows the given buttons as they are', () => {
        const styled = [{id: 'all', text: 'All', ui: 'primary', cls: ['danger']}, {id: null, text: 'Cancel'}];
        assert.deepEqual(buttons({buttons: styled}), styled)
    });

    // real dialogs: the promise must come from the clicked button's handler, or from close()
    describe('answers', () => {
        const create = Neo.create;
        let dialogs;
        beforeEach(() => {
            dialogs = [];
            Neo.create = (...args) => {
                const c = create.apply(Neo, args);
                c?.className === 'GO.view.ConfirmDialog' && dialogs.push(c);
                return c
            }
        });
        afterEach(() => Neo.create = create);

        const click = text => {
            const button = dialogs.at(-1).down({ntype: "button", text});
            button.handler.call(button)
        };
        const choices = [{id: 'all', text: 'All'}, {id: 'one', text: 'One'}, {id: null, text: 'Cancel'}];

        it('choose() resolves the clicked id', async () => {
            const p = ConfirmDialog.choose({appName: 'test', buttons: choices});
            click('One');
            assert.equal(await p, 'one')
        });

        it('choose() resolves null on Cancel and on close', async () => {
            let p = ConfirmDialog.choose({appName: 'test', buttons: choices});
            click('Cancel');
            assert.equal(await p, null);
            p = ConfirmDialog.choose({appName: 'test', buttons: choices});
            dialogs.at(-1).close();
            assert.equal(await p, null)
        });

        it('ask() resolves true on Yes, false on No and on close', async () => {
            let p = ConfirmDialog.ask({appName: 'test'});
            click('Yes');
            assert.equal(await p, true);
            p = ConfirmDialog.ask({appName: 'test'});
            click('No');
            assert.equal(await p, false);
            p = ConfirmDialog.ask({appName: 'test'});
            dialogs.at(-1).close();
            assert.equal(await p, false)
        });

        it('alert() shows OK alone', async () => {
            const p = ConfirmDialog.alert({appName: 'test', message: 'x'});
            assert.equal(dialogs.at(-1).down({ntype: "button", text: "No"}), null);
            click('Ok');
            assert.equal(await p, undefined)
        });

        // classic Ext.Msg focused OK / Yes, so Enter pressed it; Enter on body reaches onBodyKeyDown() (GO.Window)
        it('Enter presses the primary button: OK of alert(), Yes of ask(), the primary choice', async () => {
            let p = ConfirmDialog.alert({appName: 'test', message: 'x'});
            assert.equal(dialogs.at(-1).getDefaultButton().text, 'Ok');
            dialogs.at(-1).onBodyKeyDown({key: 'Enter'});
            assert.equal(await p, undefined);

            p = ConfirmDialog.ask({appName: 'test'});
            dialogs.at(-1).onBodyKeyDown({key: 'a'});
            assert.equal(dialogs.at(-1).answer, null);
            dialogs.at(-1).onBodyKeyDown({key: 'Enter'});
            assert.equal(await p, true);

            p = ConfirmDialog.choose({appName: 'test', buttons: [{id: 'one', text: 'One'}, {id: 'all', text: 'All', ui: 'primary'}]});
            dialogs.at(-1).onBodyKeyDown({key: 'Enter'});
            assert.equal(await p, 'all')
        });

        it('choose() without a primary button has no default: Enter answers nothing', () => {
            ConfirmDialog.choose({appName: 'test', buttons: choices});
            assert.equal(dialogs.at(-1).getDefaultButton(), null);
            const dialog = dialogs.at(-1);
            let closed = false;
            dialog.on('close', () => closed = true);
            dialog.onBodyKeyDown({key: 'Enter'});
            assert.equal(closed, false, 'still open');
            dialog.close()
        });

        it('Enter does not press a disabled primary button', () => {
            ConfirmDialog.choose({appName: 'test', buttons: [{id: 'all', text: 'All', ui: 'primary', disabled: true}, {id: null, text: 'Cancel'}]});
            const dialog = dialogs.at(-1);
            let closed = false;
            dialog.on('close', () => closed = true);
            dialog.onBodyKeyDown({key: 'Enter'});
            assert.equal(closed, false, 'still open');
            dialog.close()
        });

        it('shows messageHtml as HTML, message as text', () => {
            ConfirmDialog.alert({appName: 'test', messageHtml: '<b>x</b>'});
            assert.ok(dialogs.at(-1).down({ntype: 'component', html: '<b>x</b>'}));
            ConfirmDialog.alert({appName: 'test', message: '<b>x</b>'});
            assert.ok(dialogs.at(-1).down({ntype: 'component', text: '<b>x</b>'}));
            assert.equal(dialogs.at(-1).down({ntype: 'component', html: '<b>x</b>'}), null)
        })
    })
});
