// createPickerComponent() spreads listConfig over {module: neo List}; it needs a DOM, so the tests check listConfig.
// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: JmapComboBox} = await import('../src/form/ComboBox.mjs'),
      {default: LocalCombo}   = await import('../src/form/LocalCombo.mjs'),
      {default: TextList}     = await import('../src/list/TextList.mjs'),
      {default: List}         = await import('../node_modules/neo.mjs/src/list/Base.mjs');

describe('GO combo listConfig keeps TextList', () => {
    const combos = {
        'GO.form.ComboBox'  : config => Neo.create(JmapComboBox, {appName: 'test', name: 'noteBookId', entity: 'NoteBook', ...config}),
        'GO.form.LocalCombo': config => Neo.create(LocalCombo, {appName: 'test', name: 'priority', store: {data: [{id: 1, name: '<b>High</b>'}]}, ...config})
    };

    for (const [name, create] of Object.entries(combos)) {
        it(`${name}: the default picker is a TextList`, () => {
            const field = create();
            assert.equal(field.listConfig.module, TextList);
            field.destroy()
        });

        it(`${name}: a listConfig without module keeps TextList and its options`, () => {
            const field = create({listConfig: {groupField: 'name', cls: ['my-list']}});
            assert.equal(field.listConfig.module, TextList);
            assert.equal(field.listConfig.groupField, 'name');
            assert.deepEqual(field.listConfig.cls, ['my-list']);
            field.destroy()
        });

        it(`${name}: an explicit module replaces TextList`, () => {
            const field = create({listConfig: {module: List}});
            assert.equal(field.listConfig.module, List);
            field.destroy()
        });

        it(`${name}: an ntype or an empty module keeps TextList (Neo.create() goes by className or module)`, () => {
            const field = create({listConfig: {ntype: 'list', module: null}});
            assert.equal(field.listConfig.module, TextList);
            field.destroy()
        });

        it(`${name}: a listConfig set after construction keeps TextList`, () => {
            const field = create();
            field.listConfig = {groupField: 'name'};
            assert.equal(field.listConfig.module, TextList);
            field.destroy()
        });
    }
});
