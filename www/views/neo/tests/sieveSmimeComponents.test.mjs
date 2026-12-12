// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const modules = '../../../modules/',
      {default: FolderCombo}    = await import(modules + 'email/views/neo/form/FolderCombo.mjs'),
      {default: FilterDialog}   = await import(modules + 'email/views/neo/view/account/FilterDialog.mjs'),
      {default: ActionDialog}   = await import(modules + 'sieve/views/neo/view/ActionDialog.mjs'),
      {default: PasswordPrompt} = await import('../src/PasswordPrompt.mjs'),
      {default: askPassword}    = await import(modules + 'smime/views/neo/view/askPassword.mjs'),
      {default: composerPlugin} = await import(modules + 'smime/views/neo/view/composerPlugin.mjs'),
      smimeApi                  = await import(modules + 'smime/views/neo/api.mjs');

const folderField = items => items.find(item => item.module === FolderCombo);

describe('sieve and smime components', () => {
    it('sieve ActionDialog and e-mail FilterDialog pick the folder with e-mail FolderCombo', () => {
        const action = folderField(ActionDialog.prototype.createFormItems.call({folders: ['Archive'], values: {folder: 'Gone'}}));

        // ExtJS: INBOX is always offered first, a saved folder that is gone stays selectable
        assert.deepEqual(action.folders, ['INBOX', 'Archive', 'Gone']);
        assert.equal(action.current, 'Gone');
        assert.equal(action.name, 'folder');
        assert.equal(action.clearable, false);
        // a new action defaults to INBOX: the order stays as before (INBOX after the server's folders)
        assert.deepEqual(folderField(ActionDialog.prototype.createFormItems.call({folders: ['Archive'], values: {folder: 'INBOX'}})).folders, ['Archive', 'INBOX']);

        const filter = folderField(FilterDialog.prototype.createFormItems.call({folders: ['INBOX', 'Archive'], values: {folder: 'Archive'}}));

        assert.deepEqual(filter.folders, ['INBOX', 'Archive']);
        assert.equal(filter.current, 'Archive');
        assert.equal(filter.required, true)
    });

    it('smime askPassword: one prompt for the composer and the message view', async () => {
        const ask   = PasswordPrompt.ask,
              calls = [];

        PasswordPrompt.ask = async config => (calls.push(config), 'secret');

        try {
            assert.equal(await askPassword({appName: 'a', windowId: 1}), 'secret');
            await askPassword({appName: 'a', windowId: 1}, true)
        } finally {
            PasswordPrompt.ask = ask
        }

        assert.equal(calls[0].appName, 'a');
        assert.equal(calls[0].windowId, 1);
        assert.match(calls[0].title, /^SMIME /);
        assert.ok(calls[1].message.endsWith(calls[0].message));
        assert.ok(calls[1].message.length > calls[0].message.length)
    });

    it('smime composerPlugin.sendFailure(): a lost password (4011) is forgotten and Send is tried again', async () => {
        const submits  = [],
              composer = {accountId: 7, submitPromise: Promise.resolve(false), submit: o => submits.push(o)},
              lost     = Object.assign(new Error('lost'), {response: {exceptionCode: 4011}});

        assert.equal(composerPlugin.sendFailure(composer, {error: new Error('other'), draft: false}), true);

        smimeApi.setPassword(7);
        assert.equal(composerPlugin.sendFailure(composer, {error: lost, draft: false, autoSave: false}), false);
        assert.equal(smimeApi.hasPassword(7), false);
        await composer.submitPromise;
        await null;
        assert.deepEqual(submits, [{draft: false}]);

        // a draft save or auto save only forgets it
        assert.equal(composerPlugin.sendFailure(composer, {error: lost, draft: true, autoSave: false}), false);
        assert.equal(composerPlugin.sendFailure(composer, {error: lost, draft: true, autoSave: true}), false);
        await null;
        assert.equal(submits.length, 1)
    });
});
