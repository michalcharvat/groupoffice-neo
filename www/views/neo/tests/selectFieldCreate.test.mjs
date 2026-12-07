// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.form.SelectField onCreate: the classic ComboPlus "+" (gap of the sf/smartemailing neo port).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: SelectField} = await import('../src/form/SelectField.mjs');

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

describe('GO.form.SelectField onCreate', () => {
    const create = (config) => Neo.create(SelectField, {appName: 'test', options: [{value: 1, text: 'A'}], ...config}),
          plus   = field => field.createControl().find(item => item.cls?.includes('go-selectfield-create'));

    it('shows the "+" only with onCreate and while editable', () => {
        const without = create(),
              field   = create({onCreate: async () => null, createText: 'New list'});

        assert.equal(plus(without), undefined);
        assert.equal(plus(field).title, 'New list');
        field.readOnly = true;
        assert.equal(plus(field), undefined);
        without.destroy();
        field.destroy()
    });

    it('the created option joins the options and becomes the value as a user change', async () => {
        const field   = create({onCreate: async f => (assert.equal(f.constructor, SelectField), {value: 7, text: 'New'})}),
              changes = [],
              created = [];

        field.on('userChange', data => changes.push(data.value));
        field.on('create', data => created.push(data.option));
        field.onBoxClick({path: [{cls: ['go-field-tool', 'go-selectfield-create']}, {cls: ['go-field-box']}]});
        await tick();

        assert.equal(field.value, 7);
        assert.deepEqual(field.options.map(o => o.value), [1, 7]);
        assert.deepEqual(changes, [7]);
        assert.deepEqual(created, [{value: 7, text: 'New'}]);
        assert.equal(field.menu, null, 'the click on the "+" does not open the options');
        field.destroy()
    });

    it('an existing value is selected without a duplicate option; cancel and a locked field change nothing', async () => {
        let answer = {value: '1', text: 'A again'};
        const field = create({onCreate: async () => answer});

        await field.create();
        assert.equal(field.value, '1');
        assert.equal(field.options.length, 1);

        answer = null;
        await field.create();
        assert.equal(field.value, '1');

        answer = {value: 9, text: 'X'};
        field.disabled = true;
        field.onBoxClick({path: [{cls: ['go-selectfield-create']}]});
        await tick();
        assert.equal(field.value, '1');
        assert.equal(field.options.length, 1);
        field.destroy()
    });
});
