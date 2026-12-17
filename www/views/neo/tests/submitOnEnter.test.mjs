// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';

const components = new Map();

globalThis.Neo ??= {};

// the fake components first, then the real ones: other test files in the same run look up theirs (a grid's parent)
const getComponent = Neo.getComponent;

Neo.getComponent = id => components.get(id) || getComponent?.(id) || null;
Neo.isString ??= value => typeof value === 'string';

const {focusNextOnEnter, isSubmitEnter, submitOnEnter} = await import('../src/form/submitOnEnter.mjs');

const form    = {id: 'form'},
      field   = {id: 'field'},
      picker  = {id: 'picker', keys: {keys: [{key: 'Enter', fn: 'onKeyDownEnter'}]}},
      chips   = {id: 'chips', ownsEnterKey: () => true},
      // ChipsField: plain Enter adds a chip, Ctrl/Cmd+Enter is the form's
      chipsField = {id: 'chipsField', ownsEnterKey: data => !(data.ctrlKey || data.metaKey)},
      outside = {id: 'outside', keys: {keys: [{key: 'Enter', fn: 'onOpen'}]}};

[form, field, picker, chips, chipsField, outside].forEach(component => components.set(component.id, component));

/**
 * keydown data of neo's main DomEvents: target and path (innermost first)
 */
const enter = (tagName, ids, extra = {}) => ({
    key   : 'Enter',
    target: {tagName, isContentEditable: false},
    path  : [{id: 'input-el'}, ...ids.map(id => ({id}))],
    ...extra
});

describe('submitOnEnter', () => {
    it('submits on Enter in a plain input of the form', () => {
        assert.equal(isSubmitEnter(enter('input', ['field', 'form', 'outside']), form), true);
    });

    it('does not submit from a textarea, rich text, a button or a select', () => {
        assert.equal(isSubmitEnter(enter('textarea', ['field', 'form']), form), false);
        assert.equal(isSubmitEnter(enter('div', ['field', 'form'], {target: {tagName: 'div', isContentEditable: true}}), form), false);
        assert.equal(isSubmitEnter(enter('button', ['form']), form), false);
        assert.equal(isSubmitEnter(enter('select', ['field', 'form']), form), false);
    });

    it('does not submit with Alt or Shift', () => {
        for (const modifier of ['altKey', 'shiftKey']) {
            assert.equal(isSubmitEnter(enter('input', ['field', 'form'], {[modifier]: true}), form), false, modifier);
        }
    });

    it('submits on Ctrl/Cmd+Enter from any field, a textarea and rich text too (GOUI Form)', () => {
        for (const modifier of ['ctrlKey', 'metaKey']) {
            assert.equal(isSubmitEnter(enter('input', ['field', 'form'], {[modifier]: true}), form), true, modifier);
            assert.equal(isSubmitEnter(enter('textarea', ['field', 'form'], {[modifier]: true}), form), true, modifier);
            assert.equal(isSubmitEnter(enter('div', ['field', 'form'], {[modifier]: true, target: {tagName: 'div', isContentEditable: true}}), form), true, modifier);
            // with Shift or Alt, or confirming an IME composition: no
            assert.equal(isSubmitEnter(enter('textarea', ['field', 'form'], {[modifier]: true, shiftKey: true}), form), false, modifier);
            assert.equal(isSubmitEnter(enter('input', ['field', 'form'], {[modifier]: true, keyCode: 229}), form), false, modifier);
            // a component that takes Enter for itself (Ctrl+Enter sends the mail composer) keeps it
            assert.equal(isSubmitEnter(enter('input', ['picker', 'form'], {[modifier]: true}), form), false, modifier);
            assert.equal(isSubmitEnter(enter('input', ['chips', 'form'], {[modifier]: true}), form), false, modifier);
            assert.equal(isSubmitEnter(enter('input', ['chipsField', 'form'], {[modifier]: true}), form), true, modifier);
            assert.equal(isSubmitEnter(enter('input', ['chipsField', 'form']), form), false);
            // not on a button (Cancel) or a link
            assert.equal(isSubmitEnter(enter('button', ['form'], {[modifier]: true}), form), false, modifier);
            assert.equal(isSubmitEnter(enter('a', ['form'], {[modifier]: true}), form), false, modifier);
        }
    });

    it('does not submit the Enter that confirms an IME composition', () => {
        assert.equal(isSubmitEnter(enter('input', ['field', 'form'], {keyCode: 229}), form), false);
    });

    it('passes the event to ownsEnterKey()', () => {
        const color = {id: 'color', ownsEnterKey: ({target}) => target.cls.includes('go-colorfield-picker')};

        components.set('color', color);
        assert.equal(isSubmitEnter(enter('input', ['color', 'form'], {target: {tagName: 'input', cls: ['go-colorfield-picker']}}), form), false);
        assert.equal(isSubmitEnter(enter('input', ['color', 'form'], {target: {tagName: 'input', cls: ['go-field-input']}}), form), true);
    });

    it('leaves Enter to a component inside the form that uses it', () => {
        assert.equal(isSubmitEnter(enter('input', ['picker', 'form']), form), false);
        assert.equal(isSubmitEnter(enter('input', ['chips', 'form']), form), false);
    });

    it('ignores Enter bindings outside the form', () => {
        assert.equal(isSubmitEnter(enter('input', ['field', 'form', 'outside']), form), true);
    });

    it('calls the handler of the form or of a parent ("up.")', () => {
        const calls  = [],
              parent = {onLogin() { calls.push(['onLogin', this]) }},
              child  = {parent, submit() { calls.push(['submit', this]) }};

        components.set('child', child);
        submitOnEnter('submit')(enter('input', ['field', 'child']), child);
        submitOnEnter('up.onLogin')(enter('input', ['field', 'child']), child);
        submitOnEnter('submit')(enter('textarea', ['field', 'child']), child);

        assert.deepEqual(calls, [['submit', child], ['onLogin', parent]]);
    });
});

describe('focusNextOnEnter', () => {
    const make = (id, extra = {}) => ({id, isVisible: true, disabled: false, readOnly: false, focused: null,
        getInputElId() {return id + '__input'}, focus(target) {this.focused = target}, ...extra});

    const setup = () => {
        const fields = [make('a'), make('b', {readOnly: true}), make('c', {isVisible: false}), make('d'), make('e')],
              form   = {getFields: async () => fields};

        fields.forEach(f => f.up = selector => selector.ntype === 'form-container' ? form : null);
        return fields
    };

    it('focuses the next mounted, enabled, editable field of the form', async () => {
        const [a, , , d] = setup();

        await focusNextOnEnter()({key: 'Enter'}, a);
        assert.equal(d.focused, 'd__input')
    });

    it('a field without an input takes the focus on a child; a field out of the form does nothing', async () => {
        const fields = setup();

        fields[3].getInputElId = undefined;
        await focusNextOnEnter()({key: 'Enter'}, fields[0]);
        assert.deepEqual(fields[3].focused, {id: 'd', children: true});

        const stray = make('x', {up: () => ({getFields: async () => fields})});
        await focusNextOnEnter({onLast: () => assert.fail('no onLast')})({key: 'Enter'}, stray);
        assert.equal(fields[0].focused, null)
    });

    it('calls onLast after the last field, leaves modifiers and IME alone', async () => {
        const fields = setup(),
              e      = fields[4];
        let last = null;

        await focusNextOnEnter({onLast: field => last = field})({key: 'Enter'}, e);
        assert.equal(last, e);

        await focusNextOnEnter()({key: 'Enter', shiftKey: true}, fields[0]);
        await focusNextOnEnter()({key: 'Enter', keyCode: 229}, fields[0]);
        assert.equal(fields[3].focused, null)
    });

    it('a field with it in its keys keeps the dialog from saving', () => {
        const own = {id: 'own', keys: {keys: [{key: 'Enter', fn: focusNextOnEnter()}]}};

        components.set('own', own);
        assert.equal(isSubmitEnter(enter('input', ['own', 'form']), form), false)
    });
});
