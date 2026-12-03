// Run from www/views/neo: ../../node_modules/.bin/mocha tests/ --grep "Text trim"
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: TextField} = await import('../node_modules/neo.mjs/src/form/field/Text.mjs');
await import('../src/form/textTrim.mjs');

describe('Text trim config', () => {
    function create(config = {}) {
        const field = Neo.create(TextField, {appName: 'test', name: 'suffix', ...config});
        // neo's input handler looks for the input in the rendered vnode
        field.vnode = {id: field.id, childNodes: [{id: field.getInputElId(), attributes: {}, childNodes: []}]};
        return field
    }

    const type = (field, value) => field.onInputValueChange({value});

    it('trim: false keeps spaces while typing, after blur and on reset', () => {
        const field       = create({trim: false}),
              changes     = [],
              userChanges = [];

        field.on('change', ({value}) => changes.push(value));
        field.on('userChange', ({value, oldValue}) => userChanges.push([oldValue, value]));

        type(field, ' a ');
        assert.equal(field.value, ' a ');
        assert.equal(field.getInputEl().value, ' a ');
        assert.equal(field.reportedInputValue, ' a ', 'a render on its way does not write a stale input back');
        assert.deepEqual(changes, [' a ']);

        field.onFocusLeave({oldPath: []});
        assert.equal(field.value, ' a ');
        assert.equal(field.getInputEl().value, ' a ');
        assert.deepEqual(changes, [' a '], 'blur fires no change');

        // a deliberate removal of the space is an edit
        type(field, 'a ');
        assert.equal(field.value, 'a ');
        assert.deepEqual(userChanges, [[null, ' a '], [' a ', 'a ']]);

        field.reset(' kg');
        assert.equal(field.value, ' kg');
        assert.equal(field.getInputEl().value, ' kg');

        // a programmatic set after typing reaches the input, no typed spelling kept over it
        type(field, ' b ');
        field.value = 'b';
        assert.equal(field.getInputEl().value, 'b')
    });

    it('default trims as neo does', () => {
        const field = create();

        type(field, ' a ');
        assert.equal(field.value, 'a');
        assert.equal(field.getInputEl().value, ' a ', 'typed spaces stay in the input while typing');

        field.onFocusLeave({oldPath: []});
        assert.equal(field.value, 'a');
        assert.equal(field.getInputEl().value, 'a')
    });
});
