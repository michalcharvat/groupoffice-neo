// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: SharePanel} = await import('../src/permissions/SharePanel.mjs');
const {default: Dialog}     = await import('../src/form/Dialog.mjs');

/**
 * A SharePanel that is never mounted (no Group/query): rows are put into its store by hand
 */
function panel(config = {}) {
    const p = Neo.create(SharePanel, {appName: 'test', ...config});

    p.grid.store.add([{id: '12', name: 'Managers'}, {id: '13', name: 'Sales'}, {id: '14', name: 'Guests'}].map(g => p.toRow(g)));
    return p
}

const row = (p, id) => p.grid.store.get(id);

describe('GO.permissions.SharePanel fixedGroups', () => {
    it('shows a fixed group at its level, locked, with the reason', () => {
        const p = panel({fixedGroups: {12: 50}, fixedReason: 'Book managers always manage'});

        p.reset({13: 10});
        assert.equal(row(p, '12').level, 50);
        assert.equal(row(p, '12').selected, true);
        assert.equal(row(p, '12').fixed, true);

        const html = p.grid.columns.items.find(c => c.dataField === 'level').renderer({value: 50, record: row(p, '12')});
        assert.match(html, /^Manage<i /);
        assert.match(html, /lock/);
        assert.match(html, /Book managers always manage/);
        assert.doesNotMatch(html, /go-sharepanel-trigger/);
        p.destroy()
    });

    it('refuses to edit a fixed row, other rows stay editable', () => {
        const p = panel({fixedGroups: {12: 50}});

        assert.equal(p.grid.mayEditCell(row(p, '12'), 'level'), false);
        assert.equal(p.grid.mayEditCell(row(p, '12'), 'selected'), false);
        assert.equal(p.grid.mayEditCell(row(p, '13'), 'level'), true);

        // an edit that reached the panel anyway changes nothing
        p.reset({13: 10});
        p.onAfterEdit({record: row(p, '12'), dataField: 'selected', value: false});
        assert.equal(row(p, '12').level, 50);
        assert.deepEqual(p.getSubmitValue(), {13: 10});
        p.destroy()
    });

    it('never sends a fixed level, also when the loaded value holds it', () => {
        const p = panel({fixedGroups: {12: 50}});

        p.reset({12: 50, 13: 10});
        assert.deepEqual(p.getSubmitValue(), {13: 10});
        assert.equal(p.isDirty, false);
        p.destroy()
    });

    it('sends a removed ordinary group as null', () => {
        const p = panel({fixedGroups: {12: 50}});

        p.reset({13: 10});
        p.onAfterEdit({record: row(p, '13'), dataField: 'selected', value: false});
        assert.deepEqual(p.getSubmitValue(), {13: null});
        assert.equal(p.isDirty, true);
        p.destroy()
    });

    it('escapes the reason in the tooltip', () => {
        const p    = panel({fixedGroups: {12: 50}, fixedReason: 'a "b" <c>'}),
              html = p.lockHtml();

        assert.match(html, /title="a &quot;b&quot; &lt;c&gt;"/);
        assert.doesNotMatch(html, /<c>/);
        p.destroy()
    });

    it('shows the lock with the name when there is no level column', () => {
        const p    = panel({fixedGroups: {12: 10}, levels: [{value: 10, name: 'Read'}], fixedReason: 'why'}),
              name = p.grid.columns.items.find(c => c.dataField === 'name');

        assert.equal(p.grid.columns.items.some(c => c.dataField === 'level'), false);
        assert.match(name.renderer({record: row(p, '12')}), /go-sharepanel-fixed/);
        assert.doesNotMatch(name.renderer({record: row(p, '13')}), /go-sharepanel-fixed/);
        p.destroy()
    });

    it('an untouched value stays clean when fixedGroups changes after the reset', () => {
        const p = panel({fixedGroups: {12: 50}});

        p.reset({12: 10, 13: 10});
        assert.equal(p.isDirty, false);
        p.fixedGroups = null;
        assert.equal(p.isDirty, false);
        assert.deepEqual(p.getSubmitValue(), {12: 10, 13: 10});
        p.destroy()
    });

    it('follows a later change of fixedGroups', () => {
        const p = panel();

        p.reset({13: 10});
        assert.equal(row(p, '12').level, null);
        p.fixedGroups = {12: 50, 13: 50};
        assert.equal(row(p, '12').level, 50);
        assert.equal(row(p, '13').level, 50);
        assert.equal(row(p, '13').fixed, true);
        assert.deepEqual(p.getSubmitValue(), {});
        p.fixedGroups = null;
        assert.equal(row(p, '12').level, null);
        assert.equal(row(p, '13').level, 10);
        p.destroy()
    });
});

describe('GO.form.Dialog addSharePanel() fixedGroups', () => {
    function stubDialog() {
        const panelStub = {async setEntity() {}, getSubmitValue: () => ({}), fixedGroups: null},
              formListeners = {};

        return {
            panelStub, formListeners,
            entityName: 'SfProject', isDestroyed: false, listeners: {},
            form: {currentId: null, entityData: {}, properties: null, setOriginalValue() {}, on(event, fn) {formListeners[event] = fn}},
            addCard(config) {this.card = config; return config},
            on(event, fn) {this.listeners[event] = fn},
            getReference: name => name === 'sharePanel' ? panelStub : null
        }
    }

    it('evaluates a function before every load, a reload included', () => {
        const dialog = stubDialog(),
              calls  = [];

        Dialog.prototype.addSharePanel.call(dialog, {readOnly: false, fixedReason: 'why',
            fixedGroups: ({currentId, entityData}) => (calls.push(currentId), entityData.fixed)});
        const item = dialog.card.items[0];
        assert.equal(item.fixedReason, 'why');
        assert.equal(item.fixedGroups, null);

        dialog.form.currentId = 5;
        dialog.formListeners.beforeload({data: {fixed: {7: 50}}});
        assert.deepEqual(dialog.panelStub.fixedGroups, {7: 50});

        // an external change moved the project to another book
        dialog.formListeners.beforeload({data: {fixed: {8: 50}}});
        assert.deepEqual(dialog.panelStub.fixedGroups, {8: 50});

        dialog.formListeners.beforeload({data: {}});
        assert.equal(dialog.panelStub.fixedGroups, null);
        assert.deepEqual(calls, [5, 5, 5])
    });

    it('passes a map on as is and adds no load listener', () => {
        const dialog = stubDialog();

        Dialog.prototype.addSharePanel.call(dialog, {readOnly: false, fixedGroups: {3: 50}});
        assert.deepEqual(dialog.card.items[0].fixedGroups, {3: 50});
        assert.equal(dialog.formListeners.beforeload, undefined)
    })
});
