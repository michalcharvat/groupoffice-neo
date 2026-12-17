// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}        = await import('../src/jmap/Client.mjs'),
      {default: Dialog}        = await import('../src/form/Dialog.mjs'),
      {default: AccountsPanel} = await import('../../../go/modules/community/davclient/views/neo/view/AccountsPanel.mjs'),
      {default: AccountDialog} = await import('../../../go/modules/community/davclient/views/neo/view/AccountDialog.mjs');

describe('davclient AccountsPanel sync (GOUI masks the list while it syncs)', () => {
    const call = client.call;

    afterEach(() => client.call = call);

    it('is busy during a sync and ignores another one meanwhile', async () => {
        let resolve;
        const calls = [],
              panel = {isLoading: false, isDestroyed: false, load() {}};

        client.call = (method, args) => (calls.push(args), new Promise(r => resolve = r));

        const first = AccountsPanel.prototype.onAction.call(panel, 'sync', {id: 4});

        assert.equal(panel.isLoading, 'Sync…');
        await AccountsPanel.prototype.onAction.call(panel, 'sync', {id: 4});
        assert.equal(calls.length, 1);

        resolve({success: true});
        await first;
        assert.equal(panel.isLoading, false);
    });
});

describe('davclient AccountDialog "Remove from sync" (GOUI: on Save)', () => {
    it('keeps GO.form.Dialog afterSave(), which fires save (the account list reloads on it)', () => {
        assert.equal(AccountDialog.prototype.afterSave, Dialog.prototype.afterSave);
    });

    it('takes the collection out of the table only and counts as a change until saved', async () => {
        const table  = {records: null},
              dialog = {
                  collections        : {1: {name: 'A'}, 2: {name: 'B'}},
                  collectionsModified: false,
                  getReference       : () => table,
                  showCollections    : AccountDialog.prototype.showCollections
              },
              superModified = Dialog.prototype.isModified;

        AccountDialog.prototype.removeCollection.call(dialog, {id: '1'});

        assert.deepEqual(dialog.collections, {2: {name: 'B'}});
        assert.deepEqual(table.records, [{name: 'B', id: '2'}]);

        Dialog.prototype.isModified = async () => false;
        try {
            assert.equal(await AccountDialog.prototype.isModified.call(dialog), true);
            dialog.collectionsModified = false;
            assert.equal(await AccountDialog.prototype.isModified.call(dialog), false);
        } finally {
            Dialog.prototype.isModified = superModified
        }
    });
});
