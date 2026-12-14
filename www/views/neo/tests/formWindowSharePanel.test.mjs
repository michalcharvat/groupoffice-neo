// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Dialog}     = await import('../src/form/Dialog.mjs');
const {default: SharePanel} = await import('../src/permissions/SharePanel.mjs');

/**
 * A stand-in for a Dialog: records the card, the formReady listener and what reaches the panel and the form
 */
function fakeDialog({entityData = {}, defaultAcl = {2: 10}, failSetEntity = false} = {}) {
    const panel = {
              readOnly: null,
              bound   : null,
              value   : null,
              async setEntity(entity, id) {
                  this.bound = [entity, id];
                  if (failSetEntity) {
                      throw new Error('offline')
                  }
                  id || (this.value = defaultAcl)
              },
              getSubmitValue() {return this.value}
          },
          dialog = {
              entityName : 'NoteBook',
              isDestroyed: false,
              original   : {},
              listeners  : {},
              form       : {entityData, properties: null, setOriginalValue(path, value) {dialog.original[path] = value}},
              addCard(config) {this.card = config; return config},
              on(event, fn) {this.listeners[event] = fn},
              getReference: name => name === 'sharePanel' ? panel : null,
              ready(currentId) {return this.listeners.formReady({currentId})}
          };

    dialog.panel = panel;
    return dialog
}

const add = (dialog, options) => Dialog.prototype.addSharePanel.call(dialog, options);

describe('GO.form.Dialog addSharePanel()', () => {
    let error;

    beforeEach(() => {error = console.error; console.error = () => {}});
    afterEach(() => console.error = error);

    it("adds a SharePanel card, 'manage' policy, with the default levels", () => {
        const dialog = fakeDialog(),
              item   = add(dialog).items[0];

        assert.equal(item.module, SharePanel);
        assert.equal(item.reference, 'sharePanel');
        assert.equal(item.levels, null);
        assert.equal(item.readOnly, true);
        assert.ok(dialog.card.header.text);
    });

    it('binds a new entity to the default ACL and takes it as unmodified', async () => {
        const dialog = fakeDialog();

        add(dialog);
        await dialog.ready(null);

        assert.deepEqual(dialog.panel.bound, ['NoteBook', null]);
        assert.deepEqual(dialog.original, {acl: {2: 10}});
        assert.equal(dialog.panel.readOnly, false);
    });

    it('binds a saved entity without touching the unmodified state', async () => {
        const dialog = fakeDialog();

        add(dialog);
        await dialog.ready('5');

        assert.deepEqual(dialog.panel.bound, ['NoteBook', '5']);
        assert.deepEqual(dialog.original, {});
        assert.equal(dialog.panel.readOnly, true);
    });

    it("'manage' adds permissionLevel to a form that lists its properties", () => {
        const dialog = fakeDialog(),
              listed = fakeDialog();

        listed.form.properties = ['id', 'name', 'acl'];
        add(dialog);
        add(listed);
        add(listed);

        assert.equal(dialog.form.properties, null);
        assert.deepEqual(listed.form.properties, ['id', 'name', 'acl', 'permissionLevel'])
    });

    it('readOnly false: editable without manage', async () => {
        const dialog = fakeDialog({entityData: {permissionLevel: 30}});

        assert.equal(add(dialog, {readOnly: false}).items[0].readOnly, false);
        await dialog.ready('5');
        assert.equal(dialog.panel.readOnly, false);
    });

    it('takes another entity and levels', async () => {
        const dialog = fakeDialog(),
              levels = [{value: '', name: ''}, {value: 10, name: 'Read'}];

        assert.equal(add(dialog, {entity: 'Calendar', levels}).items[0].levels, levels);
        await dialog.ready('3');
        assert.deepEqual(dialog.panel.bound, ['Calendar', '3']);
    });

    it("'manage': read-only while loading and for a saved entity without manage", async () => {
        const low = fakeDialog({entityData: {permissionLevel: 30}});

        assert.equal(add(low, {readOnly: 'manage'}).items[0].readOnly, true);
        await low.ready('5');
        assert.equal(low.panel.readOnly, true);

        const manager = fakeDialog({entityData: {permissionLevel: 50}});
        add(manager, {readOnly: 'manage'});
        await manager.ready('5');
        assert.equal(manager.panel.readOnly, false);

        // a new entity is the creator's
        const fresh = fakeDialog();
        add(fresh, {readOnly: 'manage'});
        await fresh.ready(null);
        assert.equal(fresh.panel.readOnly, false);
    });

    it('applies a policy function with the loaded entity', async () => {
        const dialog = fakeDialog({entityData: {permissionLevel: 50, owned: false}});
        let seen;

        add(dialog, {readOnly: context => {seen = context; return !context.entityData.owned}});
        await dialog.ready('7');

        assert.equal(dialog.panel.readOnly, true);
        assert.equal(seen.currentId, '7');
        assert.equal(seen.dialog, dialog);
    });

    it('does nothing more once the dialog closed during the load', async () => {
        const dialog = fakeDialog();

        add(dialog, {readOnly: true});
        const ready = dialog.ready(null);
        dialog.isDestroyed = true;
        await ready;

        assert.deepEqual(dialog.original, {});
        assert.equal(dialog.panel.readOnly, null);
    });

    it('survives a failed load of the groups', async () => {
        const dialog = fakeDialog({failSetEntity: true});

        add(dialog, {readOnly: 'manage'});
        await dialog.ready('5');

        assert.equal(dialog.panel.readOnly, true);
    });
});

describe('GO.permissions.SharePanel', () => {
    const fakePanel = (value, levels = null) => {
        const field = {
            value,
            fired: null,
            fireUserChangeEvent(v, old) {this.fired = [v, old]}
        };

        return {valueField: field, levels, readOnly: false, syncRows() {this.synced = true}, getLevels: SharePanel.prototype.getLevels,
            get addLevel() {return Object.getOwnPropertyDescriptor(SharePanel.prototype, 'addLevel').get.call(this)}}
    };
    const record = id => ({id, level: null, selected: false, set(v) {Object.assign(this, v)}});

    it('a check grants the first level, an uncheck sets the group to null', () => {
        const panel = fakePanel({2: 50}),
              r     = record('3');

        SharePanel.prototype.onAfterEdit.call(panel, {record: r, dataField: 'selected', value: true});
        assert.deepEqual(panel.valueField.value, {2: 50, 3: 10});
        assert.equal(r.level, 10);
        assert.ok(panel.valueField.fired);

        SharePanel.prototype.onAfterEdit.call(panel, {record: r, dataField: 'selected', value: false});
        assert.deepEqual(panel.valueField.value, {2: 50, 3: null});
        assert.equal(r.selected, false)
    });

    it('a level edit sets the level and checks the row', () => {
        const panel = fakePanel(null),
              r     = record('4');

        SharePanel.prototype.onAfterEdit.call(panel, {record: r, dataField: 'level', value: 30});
        assert.deepEqual(panel.valueField.value, {4: 30});
        assert.equal(r.selected, true)
    });

    it('read-only: an edit is undone, the value stays', () => {
        const panel = fakePanel({2: 50});

        panel.readOnly = true;
        SharePanel.prototype.onAfterEdit.call(panel, {record: record('2'), dataField: 'level', value: 10});
        assert.deepEqual(panel.valueField.value, {2: 50});
        assert.ok(panel.synced)
    });

    it('ignores edits of other columns', () => {
        const panel = fakePanel({2: 50});

        SharePanel.prototype.onAfterEdit.call(panel, {record: record('2'), dataField: 'name', value: 'x'});
        assert.deepEqual(panel.valueField.value, {2: 50});
        assert.equal(panel.valueField.fired, null)
    });

    it('name cell: escaped name and members, the count of the rest', async () => {
        const {groupCell} = await import('../src/permissions/SharePanel.mjs'),
              html = groupCell({name: '<b>Staff</b>', users: [{name: 'Ann'}, {name: 'Bob'}, {name: 'Cy'}], _meta: {users: {total: 5}}});

        assert.ok(html.includes('&lt;b&gt;Staff&lt;/b&gt;'));
        assert.ok(html.includes('Ann, Bob, Cy'));
        assert.ok(/2 more/.test(html))
    });
});
