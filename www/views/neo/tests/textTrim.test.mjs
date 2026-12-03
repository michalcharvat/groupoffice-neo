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

    const type  = (field, value) => field.onInputValueChange({value}),
          // like neo's FocusManager: containsFocus first, then the handler
          focus = field => {field.containsFocus = true; field.onFocusEnter({path: []})},
          blur  = field => {field.containsFocus = false; field.onFocusLeave({oldPath: []})};

    it('trim: false keeps spaces while typing, after blur and on reset', () => {
        const field       = create({trim: false}),
              changes     = [],
              userChanges = [];

        field.on('change', ({value}) => changes.push(value));
        field.on('userChange', ({value, oldValue}) => userChanges.push([oldValue, value]));

        focus(field);
        type(field, ' a ');
        assert.equal(field.value, ' a ');
        assert.equal(field.getInputEl().value, ' a ');
        assert.equal(field.reportedInputValue, ' a ', 'a render on its way does not write a stale input back');
        assert.deepEqual(changes, [' a ']);

        blur(field);
        assert.equal(field.value, ' a ');
        assert.equal(field.getInputEl().value, ' a ');
        assert.deepEqual(changes, [' a '], 'blur fires no change');

        // a deliberate removal of the space is an edit
        focus(field);
        type(field, 'a ');
        assert.equal(field.value, 'a ');
        blur(field);
        assert.equal(field.getInputEl().value, 'a ', 'kept in the input after blur');
        assert.deepEqual(userChanges, [[null, ' a '], [' a ', 'a ']]);

        field.reset(' kg');
        assert.equal(field.value, ' kg');
        assert.equal(field.getInputEl().value, ' kg');

        // a programmatic set after typing reaches the input, no typed spelling kept over it
        focus(field);
        type(field, ' b ');
        field.value = 'b';
        assert.equal(field.getInputEl().value, 'b')
    });

    it('default trims as neo does', () => {
        const field = create();

        focus(field);
        type(field, ' a ');
        assert.equal(field.value, 'a');
        assert.equal(field.getInputEl().value, ' a ', 'typed spaces stay in the input while typing');

        blur(field);
        assert.equal(field.value, 'a');
        assert.equal(field.getInputEl().value, 'a')
    });
});
