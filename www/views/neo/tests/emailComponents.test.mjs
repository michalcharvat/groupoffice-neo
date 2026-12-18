// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const base = '../../../modules/email/views/neo/',
      {default: SelectAccount} = await import(base + 'form/SelectAccount.mjs'),
      {default: FolderCombo}   = await import(base + 'form/FolderCombo.mjs'),
      {iconRenderer, messageRenderer} = await import(base + 'view/MessagesGrid.mjs'),
      {default: MessageStore}  = await import(base + 'data/MessageStore.mjs'),
      {bodyHtml}               = await import(base + 'view/message/messageHtml.mjs');

describe('email module components', () => {
    it('bodyHtml: inline images carry their token for the attachment menu, other images stay plain', () => {
        const html = bodyHtml({htmlbody: '<p><img src="index.php?r=email/message/attachment&amp;token=ab12cd"><img src="https://example.com/x.png"></p>'}, 'p');

        assert.match(html, /<img class="go-email-inline-image" id="p-inline-0" data-token="ab12cd" src="[^"]*index\.php\?r=email\/message\/attachment&amp;token=ab12cd"/);
        assert.doesNotMatch(html, /x\.png"[^>]*go-email-inline-image|go-email-inline-image"[^>]*x\.png/);
        assert.equal(html.match(/go-email-inline-image/g).length, 1)
    });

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

    it('MessageStore: a display name that is another e-mail address than the sender is spoofed, not in Sent/Drafts', () => {
        const store   = Neo.create(MessageStore, {}),
              spoofed = (from, sender, response = {}) => store.toRecord({uid: 1, from, sender}, response).spoofed;

        assert.equal(spoofed('ceo@bank.com', 'evil@x.org'), true);
        assert.equal(spoofed('CEO@Bank.com', 'ceo@bank.com'), false);
        assert.equal(spoofed('Bank CEO', 'evil@x.org'), false);
        assert.equal(spoofed('ceo@bank.com', 'evil@x.org', {sent: true}), false);
        assert.equal(spoofed('ceo@bank.com', 'evil@x.org', {drafts: true}), false);
        assert.match(messageRenderer({record: {from: 'ceo@bank.com', sender: 'evil@x.org', spoofed: true, subject: ''}}),
            /ceo@bank\.com &lt;evil@x\.org&gt;/)
    });
});

describe('GO.legacy.email.message.MessagePanel setMessage()', () => {
    /**
     * @returns {Object} a stand-in panel with the prototype's setMessage / reload / updateButtons
     */
    async function fakePanel() {
        const {default: MessagePanel} = await import(base + 'view/message/MessagePanel.mjs'),
              proto  = MessagePanel.prototype,
              refs   = {},
              panel  = {
                  shown: [], fired: [], cls: [],
                  addCls(cls) {this.cls.push(cls)},
                  fire(name, event) {this.fired.push([name, event.message])},
                  showMessage(data) {this.messageData = data; this.shown.push(data); return Promise.resolve()},
                  getReference: name => refs[name] ||= {},
                  permissionLevel: proto.permissionLevel,
                  setMessage: proto.setMessage,
                  reload: proto.reload,
                  updateButtons: proto.updateButtons
              };

        return panel
    }

    it('shows the given data read only, fires load and shows it again on reload()', async () => {
        const panel = await fakePanel(),
              data  = {subject: 'Invoice', htmlbody: '<p>x</p>'};

        assert.equal(await panel.setMessage(data), data);
        assert.equal(panel.message.attachment.name, 'Invoice');
        assert.equal(panel.message.parent, null);
        assert.deepEqual(panel.cls, ['go-has-selection']);
        assert.deepEqual(panel.fired, [['load', data]]);

        await panel.reload({unblock: true});
        assert.deepEqual(panel.shown, [data, data])
    });

    it('a later setMessage() outdates the earlier one', async () => {
        const panel = await fakePanel();
        let release;

        panel.showMessage = () => new Promise(resolve => release = resolve);
        const first = panel.setMessage({subject: 'a'});

        panel.showMessage = () => Promise.resolve();
        await panel.setMessage({subject: 'b'});
        release();
        assert.equal(await first, null);
        assert.equal(panel.message.data.subject, 'b')
    });

    it('forwards only with a temporary copy, replies and deletes not without an account level', async () => {
        const panel = await fakePanel();

        await panel.setMessage({subject: 'a'});
        panel.updateButtons();
        assert.equal(panel.getReference('forwardButton').disabled, true);
        assert.equal(panel.getReference('replyButton').disabled, true);
        assert.equal(panel.getReference('deleteButton').hidden, true);

        await panel.setMessage({subject: 'a', permission_level: 50});
        panel.updateButtons();
        assert.equal(panel.getReference('replyButton').disabled, true);

        await panel.setMessage({subject: 'a', path: 'email/tmp.eml', permission_level: 50});
        panel.updateButtons();
        assert.equal(panel.getReference('forwardButton').disabled, false);
        assert.equal(panel.getReference('replyButton').disabled, false)
    });
});
