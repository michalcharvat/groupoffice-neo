// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {default: CommentEditor}  = await import('../src/comments/CommentEditor.mjs'),
      {default: CommentsPanel}  = await import('../src/detail/CommentsPanel.mjs'),
      {default: LinkDetailWindow} = await import('../src/links/LinkDetailWindow.mjs'),
      {confirmUnlink, openEntity} = await import('../src/links/links.mjs'),
      {default: MenuList}       = await import('../src/menu/List.mjs'),
      {default: ConfirmDialog}  = await import('../src/view/ConfirmDialog.mjs'),
      {default: TaskDialog}     = await import('../../../go/modules/community/tasks/views/neo/view/TaskDialog.mjs');
const {default: uploader}       = await import('../src/jmap/Uploader.mjs'),
      {sanitizeHtml}            = await import('../src/Format.mjs');

const tick = () => new Promise(r => setTimeout(r, 10));

describe('GO.comments.CommentEditor', () => {
    let call;

    beforeEach(() => { call = client.call });
    afterEach(() => { client.call = call });

    it('names its fields text and labels for a form over Comment, none with fieldNames: false', () => {
        client.call = async () => ({ids: []});

        const named   = Neo.create(CommentEditor, {appName: 'test'}),
              unnamed = Neo.create(CommentEditor, {appName: 'test', fieldNames: false});

        assert.deepEqual([named.getReference('text').name, named.getReference('labels').name], ['text', 'labels']);
        assert.deepEqual([unnamed.getReference('text').name, unnamed.getReference('labels').name], [null, null]);
        named.destroy();
        unnamed.destroy()
    });

    it('shows the labels only when a CommentLabel exists', async () => {
        for (const ids of [[], ['1']]) {
            client.call = async method => (assert.equal(method, 'CommentLabel/query'), {ids});

            const editor = Neo.create(CommentEditor, {appName: 'test'});

            await tick();
            assert.equal(editor.getReference('labels').hidden, !ids.length);
            editor.destroy()
        }
    });

    it('currentValues() trims the text and copies the attachments and labels, clear() empties them', () => {
        client.call = async () => ({ids: []});

        const editor = Neo.create(CommentEditor, {appName: 'test'}),
              labels = editor.getReference('labels');

        editor.getReference('text').value = '  <p>Hi</p> ';
        labels.value = ['2'];
        editor.getReference('attachments').value = [{blobId: 'b1', name: 'a.txt'}];

        const values = editor.currentValues();

        assert.deepEqual(values, {text: '<p>Hi</p>', attachments: [{blobId: 'b1', name: 'a.txt'}], labels: ['2']});
        assert.notEqual(values.labels, labels.value);

        editor.clear();
        assert.deepEqual(editor.currentValues(), {text: '', attachments: [], labels: []});
        editor.destroy()
    });
});

describe('GO.detail.CommentsPanel edit and delete', () => {
    it('a comment the user may change (permissionLevel manage: own, or an administrator) gets a ⋮, others none', () => {
        const list  = {html: '', shown: null, setLabelsShown(shown) {this.shown = shown}},
              panel = {id: 'p1', labels: {}, comments: {}, getReference: () => list};

        assert.equal(CommentsPanel.mayChange({permissionLevel: 50}), true);
        assert.equal(CommentsPanel.mayChange({permissionLevel: 20}), false);
        assert.equal(CommentsPanel.mayChange({}), false);

        CommentsPanel.prototype.showData.call(panel, {labels: [], list: [
            {id: 7, text: 'mine', date: '2026-12-07T10:00:00Z', permissionLevel: 50, creator: {name: 'Me'}},
            {id: 8, text: 'theirs', date: '2026-12-07T10:00:00Z', permissionLevel: 20, creator: {name: 'Other'}}
        ]});

        assert.equal((list.html.match(/go-comment-more/g) || []).length, 1);
        assert.ok(list.html.includes('id="p1__more-7" data-comment-id="7"'));
        assert.deepEqual(Object.keys(panel.comments), ['7', '8']);
        // no labels on this load: the editor hides its labels field
        assert.equal(list.shown, false)
    });
});

describe('GO.detail.CommentsPanel menu: ⋮ and right click (GOUI CommentList contextmenu)', () => {
    let showAt;

    beforeEach(() => { showAt = MenuList.showAt });
    afterEach(() => { MenuList.showAt = showAt });

    it('Edit / Delete on the clicked comment, disabled and inert when the user may not change it', () => {
        let shown;
        const done  = [],
              panel = {appName: 'test', windowId: 1, comments: {7: {id: 7, permissionLevel: 50}, 8: {id: 8, permissionLevel: 20}},
                  editComment: c => done.push(['edit', c.id]), deleteComment: c => done.push(['delete', c.id])},
              click = id => CommentsPanel.prototype.onListClick.call(panel, {path: [{id: 'x'}, {id: 'c' + id, data: {commentId: String(id)}}]});

        MenuList.showAt = config => { shown = config };

        click(7);
        assert.equal(shown.target, 'c7');
        assert.deepEqual(shown.items.map(i => [i.text, i.disabled]), [['Edit', false], ['Delete', false]]);
        shown.items.forEach(i => i.handler());
        assert.deepEqual(done, [['edit', 7], ['delete', 7]]);

        click(8);
        assert.deepEqual(shown.items.map(i => i.disabled), [true, true]);
        shown.items.forEach(i => i.handler());
        assert.equal(done.length, 2);

        // outside a comment: no menu
        shown = null;
        CommentsPanel.prototype.onListClick.call(panel, {path: [{id: 'x'}]});
        assert.equal(shown, null)
    });
});

describe('links confirmUnlink(): classic LinksDetailPanel question, then Link/set destroy', () => {
    let ask, set;

    beforeEach(() => { ask = ConfirmDialog.ask; set = client.set });
    afterEach(() => { ConfirmDialog.ask = ask; client.set = set });

    it('asks "unlink this item?", destroys the link only on yes', async () => {
        const asked = [], destroyed = [];
        let answer = false;

        ConfirmDialog.ask = async config => (asked.push(config), answer);
        client.set = async (entity, params) => destroyed.push([entity, params]);

        assert.equal(await confirmUnlink({appName: 'test', windowId: 1}, {link: {id: 3}, to: {name: 'RDC Alpha'}}), false);
        assert.deepEqual(destroyed, []);
        assert.equal(asked[0].title, 'Delete');
        assert.equal(asked[0].message, 'Are you sure you want to unlink this item?');

        answer = true;
        assert.equal(await confirmUnlink({appName: 'test', windowId: 1}, {link: {id: 3}}), true);
        assert.deepEqual(destroyed, [['Link', {destroy: [3]}]])
    });
});

describe('GO.detail.CommentsPanel display (GOUI CommentList)', () => {
    const userBefore = client.user;

    afterEach(() => client.user = userBefore);

    it('the tooltip names the author, the editor when edited, and a changed date', () => {
        const at = '2026-12-07T10:00:00Z',
              title = CommentsPanel.commentTitle({createdAt: at, modifiedAt: at, date: at, creator: {name: 'Ann'}});

        assert.equal(title.split('\n').length, 1);
        assert.ok(title.includes('Ann'));

        const edited = CommentsPanel.commentTitle({createdAt: at, modifiedAt: '2026-12-08T10:00:00Z', date: '2026-12-01T10:00:00Z',
            creator: null, modifier: {name: 'Bob'}}).split('\n');

        assert.equal(edited.length, 3);
        assert.ok(edited[0].includes('Unknown user'));
        assert.ok(edited[1].includes('Bob'));
        // edited without a known editor: no edit line
        assert.equal(CommentsPanel.commentTitle({createdAt: at, modifiedAt: '2026-12-08T10:00:00Z', date: at, creator: {name: 'Ann'}}).split('\n').length, 1);
    });

    it('a header per day, own comments apart, the photo opens the author, the mail status icon', () => {
        const list  = {html: '', setLabelsShown() {}},
              panel = {id: 'p1', labels: {}, comments: {}, getReference: () => list};

        client.user = {id: 2};
        CommentsPanel.prototype.showData.call(panel, {labels: [], list: [
            {id: 1, text: 'a', date: '2026-12-06T10:00:00Z', createdBy: 2, creator: {name: 'Me', avatarId: 'blob1'}},
            {id: 2, text: 'b', date: '2026-12-06T11:00:00Z', createdBy: 'Contact:9', creator: {name: 'Customer'}, mailStatus: 'received'},
            {id: 3, text: 'c', date: '2026-12-08T10:00:00Z', createdBy: 3, creator: {name: 'Other'}, mailStatus: 'bogus'}
        ]});

        assert.equal((list.html.match(/go-comment-day/g) || []).length, 2);
        assert.equal((list.html.match(/go-comment go-comment-own/g) || []).length, 1);
        assert.ok(list.html.includes('data-principal-id="Contact:9"'));
        assert.ok(/<img [^>]*blob=blob1/.test(list.html));
        assert.equal((list.html.match(/go-comment-mail-status/g) || []).length, 1);
        assert.ok(list.html.includes('go-comment-mail-status go-info'));
    });
});

describe('tasks TaskDialog comment of a new task', () => {
    let set;

    beforeEach(() => { set = client.set });
    afterEach(() => { client.set = set });

    const stand = () => {
        const set    = {hidden: false},
              editor = {cleared: 0, currentValues: () => ({text: '<p>Note</p>', attachments: [{blobId: 'b1', name: 'a.txt'}], labels: ['3']}), clear() {this.cleared++}};

        return {set, editor, dialog: {appName: 'test', windowId: 1, getReference: ref => ref === 'commentSet' ? set : editor}}
    };

    it('adds the typed comment once to the saved task, then hides and empties the field', async () => {
        const sent = [], {set, editor, dialog} = stand();

        client.set = async (entity, args) => (sent.push([entity, args.create.c]), {});

        await TaskDialog.prototype.addComment.call(dialog, '12');

        assert.deepEqual(sent, [['Comment', {entity: 'Task', entityId: '12', text: '<p>Note</p>', attachments: [{blobId: 'b1', name: 'a.txt'}], labels: ['3']}]]);
        assert.equal(set.hidden, true);
        assert.equal(editor.cleared, 1);

        editor.currentValues = () => ({text: '', labels: []});
        await TaskDialog.prototype.addComment.call(dialog, '12');
        assert.equal(sent.length, 1)
    });

    it('a failed comment says so and keeps the field for the next save (Apply)', async () => {
        const toasts = [], origToast = Neo.toast, {set, editor, dialog} = stand();

        client.set = async () => {throw new Error('refused')};
        Neo.toast = args => toasts.push(args.msg);

        try {
            await TaskDialog.prototype.addComment.call(dialog, '12')
        } finally {
            Neo.toast = origToast
        }

        assert.equal(toasts.length, 1);
        assert.equal(set.hidden, false);
        assert.equal(editor.cleared, 0)
    });
});

describe('links openEntity(): an entity without a module tab opens its detail view in a window', () => {
    let user, session, open;

    before(() => { user = client.user; session = client.session; open = LinkDetailWindow.open });
    afterEach(() => {
        client.user = user;
        client.session = session;
        LinkDetailWindow.open = open;
        ModuleRegistry.unregister('commenttest')
    });

    it('opens the registered detail view (comments: Comment), false when there is none', () => {
        const opened = [];

        ModuleRegistry.register({name: 'commenttest', package: 'test', capability: 'go:test:commenttest',
            detailViews: {CommentTest: () => Promise.resolve({default: class {}})}});
        client.user = {id: 9, isAdmin: false};
        client.session = {capabilities: {'go:core:core': {}, 'go:test:commenttest': {}}};
        LinkDetailWindow.open = async config => opened.push(config);

        const owner = {appName: 'test', windowId: 1};

        assert.equal(openEntity(owner, 'CommentTest', 5), true);
        assert.deepEqual(opened, [{appName: 'test', windowId: 1, entity: 'CommentTest', entityId: 5}]);
        assert.equal(openEntity(owner, 'Nothing', 5), false)
    });
});

describe('comment attachments and formatting', () => {
    const uploadMany = uploader.uploadMany;

    afterEach(() => { uploader.uploadMany = uploadMany });

    it('clear() drops an upload still running (another entity), clearSent() keeps files attached during the save', async () => {
        client.call = async () => ({ids: []});

        const editor      = Neo.create(CommentEditor, {appName: 'test'}),
              attachments = editor.getReference('attachments');
        let finish;

        uploader.uploadMany = () => new Promise(r => finish = r);
        const upload = editor.addFiles([{name: 'a.txt'}]);

        editor.clear();
        finish([{blobId: 'b1', name: 'a.txt'}]);
        await upload;
        assert.deepEqual(attachments.value, []);

        attachments.value = [{blobId: 'sent', name: 's.txt'}, {blobId: 'later', name: 'l.txt'}];
        editor.getReference('labels').value = ['2'];
        editor.clearSent([{blobId: 'sent', name: 's.txt'}]);
        assert.deepEqual(editor.currentValues(), {text: '', attachments: [{blobId: 'later', name: 'l.txt'}], labels: []});
        editor.destroy()
    });

    it('sanitizeHtml keeps alignment and colours of the editor, nothing else in a style', () => {
        assert.equal(sanitizeHtml('<div style="text-align: center;"><span style="color: rgb(211, 47, 47); background-color: #ffeb3b">x</span></div>'),
            '<div style="text-align: center"><span style="color: rgb(211, 47, 47); background-color: #ffeb3b">x</span></div>');
        assert.equal(sanitizeHtml('<span style="color: red; position: fixed; background: url(javascript:x)">x</span>'), '<span>x</span>');
        assert.equal(sanitizeHtml('<p style="color: #fff&quot; onmouseover=&quot;x">x</p>'), '<p>x</p>');
        assert.equal(sanitizeHtml('<p style="text-align: center&#59; width: 9999px">x</p>'), '<p style="text-align: center">x</p>')
    });
});
