// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: FormWindow} = await import('../src/form/Dialog.mjs');

/** A subclass that sets only its own cls, as module dialogs do */
class OwnClsDialog extends FormWindow {
    static config = {
        className: 'Test.form.OwnClsDialog',
        cls      : ['test-own-dialog']
    }
}

Neo.setupClass(OwnClsDialog);

describe('GO.form.Dialog cls', () => {
    for (const cls of [undefined, ['test-caller-dialog']]) {
        it(`keeps go-form-window and the neo dialog classes with ${cls ? 'a caller' : 'a subclass'} cls`, () => {
            const win = Neo.create(OwnClsDialog, {appName: 'test', ...cls && {cls}});

            try {
                const own = cls ? cls[0] : 'test-own-dialog';

                ['go-form-window', 'neo-dialog', 'neo-panel', 'neo-container', own].forEach(c => assert.ok(win.cls.includes(c), c));
            } finally {
                win.destroy()
            }
        });
    }
});
