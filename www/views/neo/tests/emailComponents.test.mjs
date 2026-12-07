// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const base = '../../../modules/email/views/neo/',
      {default: SelectAccount} = await import(base + 'form/SelectAccount.mjs'),
      {default: FolderCombo}   = await import(base + 'form/FolderCombo.mjs'),
      {iconRenderer, messageRenderer} = await import(base + 'view/MessagesGrid.mjs');

describe('email module components', () => {
    it('SelectAccount: account_id over email/account/store by user name, filters as baseParams', () => {
        const combo = Neo.create(SelectAccount, {appName: 'test', name: 'syncSettings.account_id', baseParams: {permissionLevel: 30}});

        assert.equal(combo.name, 'syncSettings.account_id');
        assert.equal(combo.url, 'email/account/store');
        assert.equal(combo.displayField, 'username');
        assert.equal(combo.filterName, 'query');
        assert.deepEqual(combo.store.baseParams, {permissionLevel: 30});
        // 0 is "no account": empty, still submitted as 0 (a NOT NULL column)
        combo.value = 0;
        assert.equal(combo.getSubmitValue(), 0);
        assert.equal(combo.value.username, '');
        combo.value = null;
        assert.equal(combo.getSubmitValue(), null);
        combo.emptySubmitValue = 0;
        assert.equal(combo.getSubmitValue(), 0);
        combo.destroy()
    });

    it('FolderCombo: folder names as options, the saved folder stays selectable', () => {
        const combo = Neo.create(FolderCombo, {appName: 'test', folders: ['INBOX', 'Archive'], current: 'Old'});

        assert.equal(combo.name, 'folder');
        assert.deepEqual(combo.store.items.map(r => r.id), ['INBOX', 'Archive', 'Old']);
        combo.value = 'Old';
        assert.equal(combo.getSubmitValue(), 'Old');
        combo.destroy();

        const plain = Neo.create(FolderCombo, {appName: 'test', name: 'target_mailbox', folders: ['INBOX'], current: 'INBOX'});

        assert.equal(plain.name, 'target_mailbox');
        assert.deepEqual(plain.store.items.map(r => r.id), ['INBOX']);
        plain.destroy()
    });

    it('FolderCombo.setFolders(): the folders of another account, a picked folder they lack is cleared', () => {
        const combo = Neo.create(FolderCombo, {appName: 'test', folders: ['INBOX', 'Pohoda']});

        combo.value = 'Pohoda';
        combo.setFolders(['INBOX', 'Pohoda', 'Sent']);
        assert.deepEqual(combo.store.items.map(r => r.id), ['INBOX', 'Pohoda', 'Sent']);
        assert.equal(combo.getSubmitValue(), 'Pohoda');

        combo.setFolders(['INBOX'], 'Saved');
        assert.deepEqual(combo.store.items.map(r => r.id), ['INBOX', 'Saved']);
        assert.equal(combo.value, null);
        combo.value = 'Saved';
        assert.equal(combo.getSubmitValue(), 'Saved');
        combo.destroy()
    });

    it('FolderCombo.setFolders(): a folder typed over that the new list lacks is not restored on blur', () => {
        const combo = Neo.create(FolderCombo, {appName: 'test', folders: ['INBOX', 'Old']});

        combo.value = null;
        combo.valueBeforeInput = {id: 'Old', name: 'Old'};
        combo.setFolders(['INBOX']);
        assert.equal(combo.valueBeforeInput, null);
        combo.destroy()
    });

    it('MessagesGrid: status icons and sender over subject, escaped', () => {
        const icons = iconRenderer({record: {seen: false, answered: true, flagged: true, x_priority: 1}});

        assert.match(icons, /go-email-unseen-dot/);
        assert.match(icons, /reply.*priority_high.*flag/);
        assert.equal(iconRenderer({record: {seen: true}}), '');
        assert.equal(messageRenderer({record: {from: '<a>', subject: 'S&P', sender: 'a@b'}}),
            '<div class="go-email-row-from" title="a@b">&lt;a&gt;</div><div class="go-email-row-subject">S&amp;P</div>')
    });
});
