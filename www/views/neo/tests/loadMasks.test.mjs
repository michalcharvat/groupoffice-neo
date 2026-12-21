// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Load masks as in ExtJS: the core containers mask themselves with a text (isLoading: 'Saving...') while a
// request runs and take the mask away on success and on error.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Component}          = await import('../node_modules/neo.mjs/src/component/Base.mjs'),
      {default: client}             = await import('../src/jmap/Client.mjs'),
      {default: FormDialog}         = await import('../src/form/Dialog.mjs'),
      {default: BatchEditDialog}    = await import('../src/form/BatchEditDialog.mjs'),
      {default: TabbedFormDialog}   = await import('../src/dialog/TabbedFormDialog.mjs'),
      {default: SettingsDialog}     = await import('../src/systemsettings/Dialog.mjs'),
      {default: NotificationsPanel} = await import('../src/systemsettings/NotificationsPanel.mjs'),
      {default: SmtpAccountDialog}  = await import('../src/smtp/AccountDialog.mjs'),
      {default: LicenseDialog}      = await import('../src/license/LicenseDialog.mjs'),
      {default: UserDefaultsWindow} = await import('../src/users/UserDefaultsWindow.mjs'),
      {default: CsvMappingDialog}   = await import('../src/import/CsvMappingDialog.mjs'),
      {exportEntities}              = await import('../src/export/exportEntities.mjs'),
      {importFile}                  = await import('../src/import/importFile.mjs'),
      {default: uploader}           = await import('../src/jmap/Uploader.mjs'),
      {default: DetailPanel}        = await import('../src/detail/Panel.mjs');

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * A stand-in owner: every isLoading it gets is recorded in `masks`, `mask` is the current one
 */
function owner(props = {}) {
    const refs = {},
          obj  = {
              appName     : 'test',
              windowId    : 1,
              masks       : [],
              mask        : false,
              isDestroyed : false,
              getReference: name => refs[name] ??= {disabled: false, value: null, text: ''},
              showError   : () => {},
              refs,
              ...props
          };

    Object.defineProperty(obj, 'isLoading', {
        get: () => obj.mask,
        set: value => {obj.mask = value; obj.masks.push(value)}
    });

    return obj
}

/**
 * Runs `fn` while client.call answers with `answer` (a function: may throw), without toasts or console errors
 */
async function withClient(answer, fn) {
    const call = client.call, set = client.set, toast = Neo.toast, error = console.error;

    client.call  = async (...args) => {await tick(1); return answer(...args)};
    client.set   = client.call;
    Neo.toast    = () => {};
    console.error = () => {};

    try {
        return await fn()
    } finally {
        Object.assign(client, {call, set});
        Neo.toast     = toast;
        console.error = error
    }
}

const fail = () => {throw new Error('down')};

describe('Load masks (ExtJS look)', () => {
    it('neo isLoading with a text renders the mask with its message and removes it', () => {
        const cmp  = Neo.create(Component, {appName: 'test', vdom: {cn: []}}),
              mask = () => cmp.vdom.cn.find(node => node.cls?.includes('neo-load-mask'));

        cmp.isLoading = 'Saving...';
        assert.ok(cmp.wrapperCls.includes('neo-masked'));
        assert.equal(mask().cn[0].cn[1].text, 'Saving...');
        assert.equal(mask().cn[0].cn[1].removeDom, false);

        cmp.isLoading = false;
        assert.equal(mask(), undefined);
        assert.ok(!cmp.wrapperCls.includes('neo-masked'));
        cmp.destroy()
    });

    describe('GO.form.Dialog submit', () => {
        function dialog(submit) {
            const win = owner({formReady: true, flushFields: async () => {}, checkPendingExternalChange: () => {}, form: {submit}});
            ['submit', 'setSaveDisabled'].forEach(name => win[name] = FormDialog.prototype[name]);
            return win
        }

        it('masks "Saving..." while it saves, removed on success', async () => {
            let during;
            const win = dialog(async () => {during = win.isLoading; await tick(1); return {id: '1'}});

            await win.submit();
            assert.equal(during, 'Saving...');
            assert.equal(win.isLoading, false);
        });

        it('removes the mask when the save fails', async () => {
            const win = dialog(async () => {await tick(1); throw new Error('refused')});

            await assert.rejects(win.submit());
            assert.deepEqual(win.masks, ['Saving...', false]);
        });
    });

    it('GO.dialog.TabbedFormDialog masks "Saving..." and removes it on error', async () => {
        let saved = 0;
        const win = owner({formReady: true, flushFields: async () => {}, save: async () => {saved++; await tick(1); throw new Error('x')},
            form: {validate: async () => true, getModified: async () => ({a: 1}), getEntityValues: async () => ({a: 1})}});

        assert.equal(await TabbedFormDialog.prototype.submit.call(win), false);
        assert.equal(saved, 1, 'the save ran and failed');
        assert.deepEqual(win.masks, ['Saving...', false]);
    });

    for (const [title, answer, expected] of [['success', () => ({updated: {1: null}}), 'closed'], ['error', fail, 'open']]) {
        it(`GO.form.BatchEditDialog masks "Saving..." (${title})`, async () => {
            const win = owner({ids: ['1'], entity: 'Note', getValues: () => ({name: 'x'}), fire: () => {}, state: 'open'});
            win.close = () => win.state = 'closed';

            await withClient(answer, () => BatchEditDialog.prototype.save.call(win));
            assert.deepEqual(win.masks, ['Saving...', false]);
            assert.equal(win.state, expected);
        });
    }

    for (const [title, save] of [['success', async () => true], ['error', async () => {throw new Error('x')}]]) {
        it(`GO.systemsettings.Dialog masks "Saving..." after validation (${title})`, async () => {
            const panel = {validate: async () => true, save},
                  win   = owner({fire: () => {}, close: () => {}, cards: {markInvalid: () => {}, showCardAt: () => {}}, indexOfPanel: () => 0});
            Object.defineProperty(win, 'panels', {get: () => [panel]});

            await withClient(() => ({}), () => SettingsDialog.prototype.submit.call(win));
            assert.deepEqual(win.masks, ['Saving...', false]);
        });
    }

    it('GO.systemsettings.Dialog does not mask an invalid form', async () => {
        let validated = 0;
        const win = owner({cards: {markInvalid: () => {}, showCardAt: () => {}}, indexOfPanel: () => 0});
        Object.defineProperty(win, 'panels', {get: () => [{validate: async () => (validated++, false)}]});

        assert.equal(await SettingsDialog.prototype.submit.call(win), false);
        assert.equal(validated, 1);
        assert.ok(!win.masks.includes('Saving...'));
        assert.equal(win.isLoading, false);
    });

    for (const [title, answer] of [['success', () => ({})], ['error', fail]]) {
        it(`test messages mask "Sending..." (${title})`, async () => {
            const panel = owner({validate: async () => true, getSetting: async () => 'a@b.c', getModified: async () => ({settings: {}})}),
                  smtp  = owner({checkPendingExternalChange: () => smtp.checked = true, form: {validate: async () => true, getEntityValues: async () => ({fromEmail: 'a@b.c'}), currentId: null}});

            await withClient(answer, async () => {
                await NotificationsPanel.prototype.sendTestMessage.call(panel);
                await SmtpAccountDialog.prototype.sendTestMessage.call(smtp)
            });
            assert.deepEqual(panel.masks, ['Sending...', false]);
            assert.deepEqual(smtp.masks, ['Sending...', false]);
            assert.equal(smtp.checked, true, 'a change pushed meanwhile is offered after the mask');
        });
    }

    it('GO.license.LicenseDialog masks "Saving..." and removes it when the save fails', async () => {
        const win = owner({coreId: '1', setLocked: () => {}, close: () => {}});
        win.refs.license = {value: 'KEY'};

        await withClient(fail, () => LicenseDialog.prototype.save.call(win, false));
        assert.deepEqual(win.masks, ['Saving...', false]);
    });

    it('GO.users.UserDefaultsWindow masks "Saving..." and removes it when the save fails', async () => {
        const win = owner({close: () => {}});
        win.refs.panel = {validate: async () => true, save: async () => {await tick(1); throw new Error('x')}};

        await assert.rejects(UserDefaultsWindow.prototype.submit.call(win));
        assert.deepEqual(win.masks, ['Saving...', false]);
    });

    it('GO.import.CsvMappingDialog setStatus() masks with the status text, "" removes it', () => {
        const win = owner();

        CsvMappingDialog.prototype.setStatus.call(win, 'Importing...');
        CsvMappingDialog.prototype.setStatus.call(win, '');
        assert.deepEqual(win.masks, ['Importing...', false]);
        assert.equal(win.refs.status.text, '');
    });

    it('exportEntities() masks "Exporting..." while the ids load, also when that fails', async () => {
        const grid = owner();

        assert.equal(await withClient(fail, () => exportEntities(grid, {entity: 'Note', extension: 'json'})), false);
        assert.deepEqual(grid.masks, ['Exporting...', false]);

        // not over another mask, and that one stays
        const loading = owner();
        loading.isLoading = 'Loading...';
        await withClient(fail, () => exportEntities(loading, {entity: 'Note', extension: 'json'}));
        assert.deepEqual(loading.masks, ['Loading...']);
    });

    it('importFile() masks "Importing..." while a direct import runs, also when it fails', async () => {
        const panel  = owner(),
              upload = uploader.upload;

        uploader.upload = async () => ({blobId: 'b'});

        try {
            await withClient(fail, () => assert.rejects(importFile(panel, {name: 'a.vcf'}, 'Contact')));
        } finally {
            uploader.upload = upload
        }

        assert.deepEqual(panel.masks, ['Importing...', false]);
    });

    describe('GO.detail.Panel load()', () => {
        const delay = DetailPanel.LOAD_MASK_DELAY;

        function detail(fetchRecord) {
            const panel = owner({fetchRecord, showRecord: () => {}, entityName: 'Note'});
            ['load', 'hideLoadMask'].forEach(name => panel[name] = DetailPanel.prototype[name]);
            return panel
        }

        afterEach(() => DetailPanel.LOAD_MASK_DELAY = delay);

        it('masks "Loading..." while a slow load runs, removed on success and on error', async () => {
            DetailPanel.LOAD_MASK_DELAY = 0;

            const ok = detail(async () => {await tick(10); return {id: '1'}}),
                  ko = detail(async () => {await tick(10); throw new Error('x')});

            await withClient(() => ({}), async () => {await ok.load('1'); await ko.load('1')});
            assert.deepEqual(ok.masks, ['Loading...', false]);
            assert.deepEqual(ko.masks, ['Loading...', false]);
        });

        it('a fast load shows no mask; another mask ("Deleting...") stays', async () => {
            const fast = detail(async () => ({id: '1'}));

            await fast.load('1');
            await tick(DetailPanel.LOAD_MASK_DELAY + 20);
            assert.deepEqual(fast.masks, []);

            DetailPanel.LOAD_MASK_DELAY = 0;
            const busy = detail(async () => {await tick(10); return null});
            busy.isLoading = 'Deleting...';
            await busy.load('1');
            assert.equal(busy.isLoading, 'Deleting...');

            // a delete that masks after the load's mask showed keeps its own
            const later = detail(async () => {await tick(10); later.isLoading = 'Deleting...'; return {id: '1'}});
            await later.load('1');
            assert.equal(later.isLoading, 'Deleting...');
        });

        it('setRecord() during a masked load ends that mask', async () => {
            DetailPanel.LOAD_MASK_DELAY = 0;

            const panel = detail(async () => {await tick(20); return {id: '1'}});
            panel.setRecord = DetailPanel.prototype.setRecord;

            const done = panel.load('1');
            await tick(5);
            assert.equal(panel.isLoading, 'Loading...');
            panel.setRecord({id: '2'});
            assert.equal(panel.isLoading, false);
            await done;
            assert.equal(panel.isLoading, false);
        });
    });
});
