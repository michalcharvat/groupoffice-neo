// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Chips} = await import('../src/form/Chips.mjs'),
      {getType}        = await import('../src/customfields/types.mjs');

describe('custom field type MultiSelect', () => {
    const field = {type: 'MultiSelect', databaseName: 'colors', name: 'Colors', dataType: {options: [
        {id: 1, text: 'Red'},
        {id: 2, text: 'Green', children: [{id: 3, text: 'Light'}]},
        {id: 4, text: 'Old', enabled: false}
    ]}};

    it('is GO.form.Chips over the options, like GO 26 (ExtJS xtype chips)', () => {
        const config = getType(field).formField(field);

        assert.equal(config.module, Chips);
        assert.equal(config.name, 'customFields.colors');
        assert.equal(config.displayField, 'text');
        assert.deepEqual(config.options.map(o => o.text), ['Red', 'Green', 'Green > Light', 'Old']);
    });

    it('keeps the value an array of option ids and shows their texts, a disabled one too', async () => {
        const chips = Neo.create(Chips, {appName: 'test', ...getType(field).formField(field)});

        chips.reset([1, 4]);
        await chips.resolveTexts();

        assert.deepEqual(chips.getSubmitValue(), [1, 4]);
        assert.equal(chips.chipTexts.get('1'), 'Red');
        assert.equal(chips.chipTexts.get('4'), 'Old');
        assert.equal(chips.isDirty, false);
        // local options: no entity to open
        assert.equal(chips.chipEntity(1), null);

        chips.addValue(3);
        assert.deepEqual(chips.getSubmitValue(), [1, 4, 3]);
        assert.equal(chips.isDirty, true);
        chips.destroy()
    });

    it('offers the enabled options matching the text, without a JMAP query', async () => {
        const chips = Neo.create(Chips, {appName: 'test', ...getType(field).formField(field)});

        assert.deepEqual((await chips.query('', 50)).map(o => o.id), [1, 2, 3]);
        assert.deepEqual((await chips.query('light', 50)).map(o => o.id), [3]);
        assert.equal(await chips.textInputToValue('gre'), 2);
        // Enter skips a chosen match, as the menu does
        chips.reset([2]);
        assert.equal(await chips.textInputToValue('gre'), 3);
        chips.destroy()
    });
});
