// Run from www/views/neo: ../../node_modules/.bin/mocha tests/tabbedFormDialogPermissions.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}             = await import('../src/jmap/Client.mjs'),
      {default: TabbedFormDialog}   = await import('../src/dialog/TabbedFormDialog.mjs'),
      {default: AnnouncementDialog} = await import('../../../modules/summary/views/neo/view/AnnouncementDialog.mjs');

describe('GO.dialog.TabbedFormDialog addPermissionsPanel (legacy ACL)', () => {
    let legacy, posts;

    before(() => legacy = client.legacy);
    after(() => client.legacy = legacy);

    beforeEach(() => {
        posts = [];
        client.legacy = async (route, params) => (posts.push({route, params}), {success: true, id: 9})
    });

    it('open() takes the record\'s aclId from the load answer\'s acl_id', async () => {
        let created;
        const create = Neo.create;

        client.legacy = async () => ({data: {name: 'A', acl_id: '77'}});
        Neo.create    = (cls, config) => created = config;

        try {
            class Sub {
                static config = {formControllerUrl: 'summary/announcement', loadAction: 'load'};
                static loadValues = TabbedFormDialog.loadValues
            }

            await TabbedFormDialog.open.call(Sub, {remoteModelId: 5});
            assert.equal(created.aclId, 77);

            await TabbedFormDialog.open.call(Sub, {});
            assert.equal(created.aclId, null, 'a new record has no ACL yet');
        } finally {
            Neo.create = create
        }
    });

    it('addPermissionsPanel() adds no card without an ACL (a new record)', () => {
        let added = false;
        const win = {aclId: null, addCard: () => added = true};

        assert.equal(TabbedFormDialog.prototype.addPermissionsPanel.call(win), null);
        assert.equal(added, false);
    });

    it('save() does not post the permissions field to the record\'s controller', async () => {
        const win = {formControllerUrl: 'summary/announcement', submitAction: 'submit', remoteModelId: 3};

        await TabbedFormDialog.prototype.save.call(win, {title: 'T', aclLevels: {2: 10}}, {});
        assert.deepEqual(posts, [{route: 'summary/announcement/submit', params: {id: 3, title: 'T'}}]);
    });

    it('submit() saves the changed levels to the ACL: added, changed and removed groups', async () => {
        const modified = {aclLevels: {2: 10, 3: 30, 4: null}},
              win      = {
                  aclId     : 77,
                  aclValue  : {3: 10, 4: 10, 5: 50},
                  formReady : true,
                  form      : {validate: async () => true, getModified: async () => modified, getEntityValues: async () => modified},
                  getReference: () => ({disabled: false}),
                  showError () {},
                  flushFields: async () => {},
                  save      : async () => ({id: 1}),
                  saveAclLevels: TabbedFormDialog.prototype.saveAclLevels,
                  fire      () {}
              };

        win.form.setOriginalValue = (path, value) => win.original = {path, value};
        await TabbedFormDialog.prototype.submit.call(win);

        assert.deepEqual(posts, [
            {route: 'core/aclGroup/selectedStore', params: {model_id: 77, add: '[2]', addAttributes: '{"level":10}', limit: 1}},
            {route: 'core/aclGroup/updateRecord', params: {model_id: 77, record: '{"id":3,"level":30}'}},
            {route: 'core/aclGroup/selectedStore', params: {model_id: 77, delete_keys: '[4]', limit: 1}}
        ]);
        // after Apply the next save compares with what was saved
        assert.deepEqual(win.aclValue, {2: 10, 3: 30, 5: 50});
        assert.deepEqual(win.original, {path: 'aclLevels', value: modified.aclLevels});
    });

    it('submit() leaves the ACL alone when the levels did not change or save() was cancelled', async () => {
        const win = modified => ({
            aclId: 77, aclValue: {3: 10}, formReady: true,
            form : {validate: async () => true, getModified: async () => modified, getEntityValues: async () => modified},
            getReference: () => ({disabled: false}), showError() {}, flushFields: async () => {},
            save : async () => modified.cancel ? false : {}, saveAclLevels: TabbedFormDialog.prototype.saveAclLevels, fire() {}
        });

        await TabbedFormDialog.prototype.submit.call(win({title: 'T'}));
        await TabbedFormDialog.prototype.submit.call(win({cancel: true, aclLevels: {2: 10}}));
        assert.deepEqual(posts, []);
    });
});

describe('GO.legacy.summary.AnnouncementDialog', () => {
    let legacy, posts;

    before(() => legacy = client.legacy);
    after(() => client.legacy = legacy);

    beforeEach(() => {
        posts = [];
        client.legacy = async (route, params) => (posts.push({route, params}), {success: true, id: 4, acl_id: 12})
    });

    it('loads and posts "Show until" in the user\'s date format', async () => {
        assert.equal(AnnouncementDialog.loadValues({title: 'T', due_time: '31-12-2026'}).due_time, '2026-12-31');

        const win = {formControllerUrl: 'summary/announcement', submitAction: 'submit', remoteModelId: 0};

        await AnnouncementDialog.prototype.save.call(win, {}, {title: 'T', content: '', due_time: '2026-12-31'});
        assert.deepEqual(posts[0], {route: 'summary/announcement/submit', params: {id: 0, title: 'T', content: '', due_time: '31-12-2026'}});
    });

    it('has the Permissions tab of a saved announcement', () => {
        assert.equal(typeof AnnouncementDialog.prototype.addPermissionsPanel, 'function');
        assert.match(AnnouncementDialog.prototype.onConstructed.toString(), /addPermissionsPanel\(\)/);
    });
});

describe('GO.dialog.TabbedFormDialog submit()', () => {
    // the dialog's own logic on a stub: the form, the button and the error line
    function dialog(save) {
        const calls = [];

        return {
            calls,
            formReady: true,
            closeOnSave: true,
            isLoading: false,
            saveButton: {disabled: false},
            form: {
                validate        : async () => true,
                getModified     : async () => ({name: 'x'}),
                getEntityValues : async () => ({name: 'x'}),
                showServerErrors: async errors => calls.push(['marked', errors])
            },
            getReference() { return this.saveButton },
            flushFields: async () => {},
            focusFirstInvalid: async () => calls.push(['focus']),
            showError(text) { calls.push(['error', text]) },
            saveAclLevels: async () => {},
            fire: (name, data) => calls.push([name, data]),
            close: () => calls.push(['close']),
            save
        }
    }

    it('a legacy answer\'s validationErrors mark their fields, the message shows, the first invalid gets the focus', async () => {
        const error = Object.assign(new Error('Name is taken'), {response: {validationErrors: {name: 'Name is taken', other: 'Bad'}}}),
              win   = dialog(async () => { throw error });

        assert.equal(await TabbedFormDialog.prototype.submit.call(win), false);
        assert.deepEqual(win.calls, [
            ['error', ''],
            ['marked', {name: {description: 'Name is taken'}, other: {description: 'Bad'}}],
            ['error', 'Name is taken'],
            ['focus']
        ]);
        assert.equal(win.saveButton.disabled, false, 'Save again possible');
        assert.equal(win.isLoading, false, 'the "Saving..." mask is gone')
    });

    it('saved: fires save with the answer and closes; a cancelled save() keeps the dialog open', async () => {
        let win = dialog(async () => ({id: 4}));

        assert.deepEqual(await TabbedFormDialog.prototype.submit.call(win), {id: 4});
        assert.deepEqual(win.calls.slice(1), [['save', {data: {id: 4}, isNew: false}], ['close']]);

        win = dialog(async () => false);
        assert.equal(await TabbedFormDialog.prototype.submit.call(win), false);
        assert.deepEqual(win.calls, [['error', '']], 'no save event, not closed')
    });

    it('an invalid form is not saved: the first invalid field gets the focus', async () => {
        const win = dialog(async () => assert.fail('saved'));

        win.form.validate = async () => false;
        assert.equal(await TabbedFormDialog.prototype.submit.call(win), false);
        assert.deepEqual(win.calls, [['error', ''], ['focus']])
    });
});
