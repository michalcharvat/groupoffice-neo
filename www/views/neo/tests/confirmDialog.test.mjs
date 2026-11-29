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

        it('shows messageHtml as HTML, message as text', () => {
            ConfirmDialog.alert({appName: 'test', messageHtml: '<b>x</b>'});
            assert.ok(dialogs.at(-1).down({ntype: 'component', html: '<b>x</b>'}));
            ConfirmDialog.alert({appName: 'test', message: '<b>x</b>'});
            assert.ok(dialogs.at(-1).down({ntype: 'component', text: '<b>x</b>'}));
            assert.equal(dialogs.at(-1).down({ntype: 'component', html: '<b>x</b>'}), null)
        })
    })
});
