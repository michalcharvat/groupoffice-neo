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
      {bodyHtml, headerHtml}   = await import(base + 'view/message/messageHtml.mjs');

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
                  isDestroyed: false,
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

describe('GO.legacy.email.message.MessagePanel setMessage() with reload', () => {
    /**
     * @returns {Object} a stand-in panel with the prototype's setMessage / reload
     */
    async function fakePanel() {
        const {default: MessagePanel} = await import(base + 'view/message/MessagePanel.mjs'),
              proto = MessagePanel.prototype;

        return {
            shown: [],
            addCls() {},
            fire() {},
            showMessage(data) {this.shown.push(data); return Promise.resolve()},
            setMessage: proto.setMessage,
            reload    : proto.reload
        }
    }

    it('reload() asks the reload function with the flags collected so far and shows its data', async () => {
        const panel = await fakePanel(),
              calls = [],
              reload = options => {calls.push(options); return Promise.resolve({subject: 'v' + calls.length})};

        await panel.setMessage({subject: 'v0'}, {reload});
        await panel.reload({unblock: true});
        await panel.reload({no_max_body_size: true});

        assert.deepEqual(calls, [{unblock: true}, {unblock: true, no_max_body_size: true}]);
        assert.deepEqual(panel.shown.map(d => d.subject), ['v0', 'v1', 'v2']);
        assert.equal(panel.message.data.subject, 'v2')
    });

    it('overlapping reloads: the last one carries both flags and only it shows', async () => {
        const panel    = await fakePanel(),
              calls    = [],
              releases = [];

        await panel.setMessage({subject: 'v0'}, {reload: options => {
            calls.push(options);
            return new Promise(resolve => releases.push(resolve))
        }});
        const first  = panel.reload({unblock: true}),
              second = panel.reload({no_max_body_size: true});

        await new Promise(resolve => setTimeout(resolve));
        assert.deepEqual(calls, [{unblock: true}, {unblock: true, no_max_body_size: true}]);
        releases[1]({subject: 'both'});
        releases[0]({subject: 'unblocked only'});
        assert.equal(await first, null);
        assert.equal((await second).subject, 'both');
        assert.equal(panel.message.data.subject, 'both');
        assert.deepEqual(panel.options, {unblock: true, no_max_body_size: true})
    });

    it('a reload answered after another message was shown is dropped', async () => {
        const panel = await fakePanel();
        let release;

        await panel.setMessage({subject: 'a'}, {reload: () => new Promise(resolve => release = resolve)});
        const pending = panel.reload({unblock: true});

        await new Promise(resolve => setTimeout(resolve));
        await panel.setMessage({subject: 'b'});
        release({subject: 'a2'});
        assert.equal(await pending, null);
        assert.equal(panel.message.data.subject, 'b')
    });
});

describe('GO.legacy.email.message.MessagePanel addressItems', () => {
    const data = {sender: 'jan@example.com', from: 'Jan', to: [{email: 'Petr@Example.com', personal: 'Petr'}, {email: 'x@example.com'}], cc: [{email: 'jan@example.com'}]};

    it('without items the header is the HTML from before the hook, byte for byte', () => {
        // headerHtml() of neo-ui before addressItems (8c5f92476d)
        const before = "<div class=\"go-email-message-header\">\n        <table class=\"go-email-message-header-table\">\n            <tr><th>From</th><td>: Jan &amp; Co &lt;<a class=\"go-email-address\" id=\"p-address-0\" data-address=\"0\" tabindex=\"0\">jan@example.com</a>&gt;<i class=\"go-icon go-email-priority-high\" title=\"Priority: High\">priority_high</i></td></tr>\n            <tr><th>Subject</th><td>: S</td></tr>\n            \n            <tr><th>To</th><td>: Petr &lt;<a class=\"go-email-address\" id=\"p-address-1\" data-address=\"1\" tabindex=\"0\">Petr@Example.com</a>&gt;; <span class=\"go-email-noaddress\">n</span>;</td></tr>\n            <tr><th>CC</th><td>: &lt;<a class=\"go-email-address\" id=\"p-address-2\" data-address=\"2\" tabindex=\"0\">c@example.com</a>&gt;;</td></tr>\n            \n        </table>\n        <a class=\"go-email-avatar go-email-address\" id=\"p-address-3\" data-address=\"3\" tabindex=\"0\" title=\"Jan &amp; Co\"><span class=\"go-avatar go-email-avatar-unknown\"></span></a>\n        <div class=\"go-email-attachments\">\n        <div class=\"go-email-attachments-header\">\n            <h3>Attachments</h3>\n            <a class=\"go-icon go-email-attachments-more\" id=\"p-allmore\" tabindex=\"0\" title=\"More options\">more_horiz</a>\n        </div>\n        <div class=\"go-email-attachment-list\">\n            <div class=\"go-email-attachment\" id=\"p-attachment-0\" data-attachment=\"0\" tabindex=\"0\" title=\"f.pdf\">\n                <span class=\"go-filetype go-filetype-pdf\"></span>\n                <span class=\"go-email-attachment-name\">f.pdf (1 KB)</span>\n                <a class=\"go-icon go-email-attachment-more\" id=\"p-more-0\" tabindex=\"0\" title=\"More options\">more_vert</a>\n            </div>\n        </div>\n    </div>\n        \n        \n    </div>\n    <div class=\"go-email-warning go-email-blocked\"><i class=\"go-icon\">image_not_supported</i><span>2 external images were blocked for your security. <a class=\"go-email-unblock\" tabindex=\"0\">Click here to unblock them</a></span></div><div class=\"go-email-spambar\">Click <a class=\"go-email-spam\" tabindex=\"0\">here</a> if you think this message is spam.</div>",
              message = {sender: 'jan@example.com', from: 'Jan &amp; Co', subject: 'S', to: [{email: 'Petr@Example.com', personal: 'Petr'}, {email: '', personal: 'n'}],
                  cc: [{email: 'c@example.com'}], priority: 1, attachments: [{name: 'f.pdf', extension: 'pdf', human_size: '1 KB'}], blocked_images: 2, account_id: 1, mailbox: 'INBOX'};

        assert.equal(headerHtml(message, [], {prefix: 'p'}), before);
        assert.equal(headerHtml(message, [], {prefix: 'p', items: [], render: 3}), before)
    });

    it('without items the header has no checkbox', () => {
        assert.doesNotMatch(headerHtml(data, [], {prefix: 'p'}), /addressitem/);
        assert.equal(headerHtml(data, [], {prefix: 'p'}), headerHtml(data, [], {prefix: 'p', items: [{email: 'nobody@example.com', text: 'n'}]}))
    });

    it('puts a checkbox after every matching address, case insensitive and escaped', () => {
        const html = headerHtml(data, [], {prefix: 'p', items: [
            {email: 'petr@example.com', checked: true, text: 'Petr <b>'},
            {email: 'jan@example.com', checked: false, text: 'Jan'}
        ]});

        assert.match(html, /p-address-1"[^>]*>Petr@Example\.com<\/a>&gt; <label class="go-email-addressitem-label"><input type="checkbox" class="go-check go-email-addressitem" data-item="0" data-render="0" checked>Petr &lt;b&gt;<\/label>;/);
        // the sender in From and in CC, not after the avatar
        assert.equal(html.match(/data-item="1" data-render="0">Jan</g).length, 2);
        assert.doesNotMatch(html, /x@example\.com<\/a>&gt; <label/)
    });

    /**
     * @param {Object[]} plugins emailMessagePanelPlugins configs
     * @returns {Object} a stand-in panel with the prototype's header and click code
     */
    async function fakePanel(plugins) {
        const {default: MessagePanel} = await import(base + 'view/message/MessagePanel.mjs'),
              proto  = MessagePanel.prototype,
              header = {};

        return {
            id: 'p', header, messageData: data, message: {},
            getReference: () => header,
            messagePlugins: () => plugins,
            refreshHeader     : proto.refreshHeader,
            pluginAddressItems: proto.pluginAddressItems,
            onAddressItem     : proto.onAddressItem,
            onContentClick    : proto.onContentClick
        }
    }

    it('routes a checkbox click to its handler with the new state; refreshHeader() asks the plugins again', async () => {
        let linked = false;
        const calls  = [],
              errors = [],
              error  = console.error,
              panel  = await fakePanel([
                  {id: 'broken', addressItems: () => {throw new Error('x')}},
                  {id: 'test', addressItems: (message, p) => ({'PETR@example.com': [{checked: linked, text: 'Link', handler: (checked, m, pp) => calls.push([checked, m === data, pp === p])}]})}
              ]);

        console.error = (...args) => errors.push(args[0]);

        try {
            panel.refreshHeader();
        } finally {
            console.error = error
        }

        assert.deepEqual(errors, ['emailMessagePanelPlugins broken addressItems']);
        assert.match(panel.header.html, /data-item="0" data-render="1">Link/);
        assert.doesNotMatch(panel.header.html, / checked/);

        panel.onContentClick({path: [{cls: ['go-email-addressitem'], data: {item: '0', render: '1'}, checked: true}, {cls: ['go-email-addressitem-label']}]});
        // the label's own click (its path has no input) does nothing
        panel.onContentClick({path: [{cls: ['go-email-addressitem-label']}]});
        assert.deepEqual(calls, [[true, true, true]]);

        // the plugin failed and still answers unlinked: the header HTML differs (render number), so neo replaces the toggled box
        const failed = panel.header.html;

        panel.refreshHeader();
        assert.notEqual(panel.header.html, failed);
        assert.doesNotMatch(panel.header.html, / checked/);

        // the clicked input's state wins (an address shown twice has two inputs for one item): two ticks, two times true
        const render = String(panel.headerRender);

        panel.onContentClick({path: [{cls: ['go-email-addressitem'], data: {item: '0', render}, checked: true}]});
        panel.onContentClick({path: [{cls: ['go-email-addressitem'], data: {item: '0', render}, checked: true}]});
        assert.deepEqual(calls.slice(1), [[true, true, true], [true, true, true]]);

        // a click from an older render is ignored
        panel.onContentClick({path: [{cls: ['go-email-addressitem'], data: {item: '0', render: '0'}, checked: true}]});
        assert.equal(calls.length, 3);

        linked = true;
        panel.refreshHeader();
        assert.match(panel.header.html, /data-item="0" data-render="\d+" checked>Link/)
    });
});
