// Run from www/views/neo: ../../node_modules/.bin/mocha tests/multiselectQueryArgs.test.mjs
// GO.form.multiselect.Field / Window: queryArgs reach the list's JmapStore (ExtJS storeBaseParams), Enter saves the picker.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});
Neo.Main ??= {};
Neo.Main.importAddon ??= async () => {}; // the grid's addons (ResizeObserver...) need the main thread

const {default: MultiselectField}   = await import('../src/form/multiselect/Field.mjs'),
      {default: EntitySelectDialog} = await import('../src/form/multiselect/Window.mjs');

const create = (cls, config) => Neo.create(cls, {appName: 'test', windowId: 1, entity: 'Location', ...config});

describe('GO.form.multiselect queryArgs and Enter', () => {
    it('Field passes queryArgs to its JmapStore', () => {
        const field = create(MultiselectField, {name: 'locations', queryArgs: {viewType: 'combo'}});

        assert.deepEqual(field.grid.store.queryArgs, {viewType: 'combo'});
        field.destroy()
    });

    it('Window passes queryArgs to its list', () => {
        const dialog = create(EntitySelectDialog, {modal: false, queryArgs: {viewType: 'combo'}});

        assert.deepEqual(dialog.getReference('list').grid.store.queryArgs, {viewType: 'combo'});
        dialog.destroy()
    });

    it('Window saves on Enter on a list row, not in the search or on a check box', () => {
        const dialog = create(EntitySelectDialog, {modal: false, value: [3]}),
              enter  = (dialog.keys?.keys || []).find(({key}) => key.toUpperCase() === 'ENTER');
        let closed = 0;

        assert.equal(enter?.fn, 'onEnterKey');
        dialog.close = () => { closed++ };

        dialog.onEnterKey({key: 'Enter', target: {tagName: 'input'}});   // the search
        dialog.onEnterKey({key: 'Enter', target: {tagName: 'button'}});  // a check box
        dialog.onEnterKey({key: 'Enter', ctrlKey: true, target: {tagName: 'div'}});
        assert.equal(closed, 0);
        assert.equal(dialog.answer, null);

        dialog.onEnterKey({key: 'Enter', target: {tagName: 'div'}});     // a focused row
        assert.equal(closed, 1);
        assert.deepEqual(dialog.answer, [3]);
        dialog.destroy()
    });
});
