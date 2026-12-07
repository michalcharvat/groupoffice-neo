// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ModuleRegistry}    = await import('../src/ModuleRegistry.mjs'),
      {default: client}            = await import('../src/jmap/Client.mjs'),
      {default: SelectFilesDialog} = await import('../../../modules/files/views/neo/view/SelectFilesDialog.mjs');

await import('../../../modules/files/views/neo/Index.mjs');

describe('files: a file picker for other modules', () => {
    function fakeDialog(single) {
        const nodes = new Map([['f1', {id: 'f1', check: true}], ['f2', {id: 'f2', check: true}], ['d', {id: 'd'}]]),
              tree  = {
                  getChecked: () => [...nodes.values()].filter(n => n.check === true),
                  setChecked: (id, checked) => nodes.get(id).check = checked
              };

        return {single, nodes, getReference: () => tree}
    }

    it('single: checking a file unchecks the others', () => {
        const dialog = fakeDialog(true);

        SelectFilesDialog.prototype.onCheckChange.call(dialog, {node: {id: 'f2'}, checked: true});
        assert.deepEqual([...dialog.nodes.values()].map(n => n.check), [false, true, undefined]);
    });

    it('several files: checks stay', () => {
        const dialog = fakeDialog(false);

        SelectFilesDialog.prototype.onCheckChange.call(dialog, {node: {id: 'f2'}, checked: true});
        assert.deepEqual([...dialog.nodes.values()].map(n => n.check), [true, true, undefined]);
    });

    it('ModuleRegistry selectFile opens the dialog for one file and resolves to it, null when cancelled', async () => {
        const ask           = SelectFilesDialog.ask,
              hasCapability = client.hasCapability;
        let asked, answer = [{id: 5, name: 'logo.png', path: 'users/admin/logo.png'}];

        SelectFilesDialog.ask = async config => (asked = config, answer);
        client.hasCapability  = name => name === 'go:legacy:files';
        try {
            const selectFile = ModuleRegistry.getConfigs('selectFile')[0];

            assert.deepEqual(await selectFile({appName: 'test', folderId: 3}), answer[0]);
            assert.equal(asked.single, true);
            assert.equal(asked.folderId, 3);
            assert.equal(asked.title, 'Select file');

            answer = null;
            assert.equal(await selectFile({appName: 'test'}), null);
        } finally {
            SelectFilesDialog.ask = ask;
            client.hasCapability  = hasCapability
        }
    });
});
