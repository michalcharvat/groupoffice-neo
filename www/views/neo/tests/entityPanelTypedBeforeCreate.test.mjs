// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.form.EntityPanel create(): what the user typed before a new entity's form was prepared (GO.form.Dialog awaits
// custom fields first) is kept, as in classic go.form.Dialog, whose setValues() touched only the given fields.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: EntityPanel} = await import('../src/form/EntityPanel.mjs'),
      {default: TextField}   = await import('../node_modules/neo.mjs/src/form/field/Text.mjs'),
      {default: BoolCheckBox} = await import('../src/form/BoolCheckBox.mjs');

describe('GO.form.EntityPanel create() after early typing', () => {
    let panel;

    beforeEach(() => {
        panel = Neo.create(EntityPanel, {appName: 'test', windowId: 1, entity: 'Note',
            items: [{module: TextField, name: 'name'}, {module: TextField, name: 'content'}, {module: TextField, name: 'noteBookId'},
                {module: BoolCheckBox, name: 'flag'}]})
    });

    afterEach(() => panel.destroy());

    // what onInputValueChange() does for a keystroke
    const type = async (name, text) => {
        const field = await panel.getField(name), old = field.value;

        field.value = text;
        field.fireUserChangeEvent(text, old)
    };

    it('keeps a value typed before create(), applies the defaults to the other fields', async () => {
        await type('name', 'Typed fast');
        await panel.create({noteBookId: '3', content: 'default'});

        assert.equal((await panel.getField('name')).value, 'Typed fast');
        assert.equal((await panel.getField('noteBookId')).value, '3');
        assert.equal((await panel.getField('content')).value, 'default');
        // still a change of the user's: closing asks to discard, the save sends it
        assert.equal(await panel.isModified(), true);
        assert.equal((await panel.getEntityValues()).name, 'Typed fast')
    });

    it('keeps a checkbox ticked before create()', async () => {
        const box = await panel.getField('flag');

        box.checked = true;
        box.fireUserChangeEvent(true, false);
        await panel.create({});

        assert.equal(box.checked, true);
        assert.equal((await panel.getEntityValues()).flag, true)
    });

    it('the user wins over a default given for the same field', async () => {
        await type('content', 'Mine');
        await panel.create({content: 'default'});

        assert.equal((await panel.getField('content')).value, 'Mine')
    });

    it('a later create() resets typing done after the form was ready', async () => {
        await panel.create({});
        await type('name', 'After ready');
        await panel.create({});

        assert.equal((await panel.getField('name')).value, null)
    });

    it('a value set by code (no user change) is still reset', async () => {
        (await panel.getField('name')).value = 'by code';
        await panel.create({});

        assert.equal((await panel.getField('name')).value, null)
    });
});
