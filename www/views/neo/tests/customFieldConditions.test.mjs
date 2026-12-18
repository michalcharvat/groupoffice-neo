// Run from www/views/neo: ../../node_modules/.bin/mocha tests/customFieldConditions.test.mjs
import assert from 'node:assert/strict';
import {conditionFieldNames, conditionValue, evaluateCondition, parseCondition} from '../src/customfields/conditions.mjs';

// A custom field's relatedFieldCondition (ExtJS customfields/type/Text.js checkRequiredCondition()) makes it required
// or hides it while it matches; FieldDialog refuses a condition parseCondition() rejects.

/**
 * Evaluates a condition against plain form values
 * @param {String} condition
 * @param {Object} values name → value
 * @returns {Boolean}
 */
const matches = (condition, values) => evaluateCondition(parseCondition(condition), name => conditionValue(null, values[name]));

describe('custom field conditions', () => {
    it('parses comparisons, "is empty" and AND before OR, and lists the fields it reads', () => {
        const tree = parseCondition('a = x AND (b = 1 OR c is not empty) OR customFields.d == y');

        assert.deepEqual(tree, {
            op: 'or',
            left: {
                op: 'and',
                left: {name: 'a', operator: '=', value: 'x'},
                right: {op: 'or', left: {name: 'b', operator: '=', value: '1'}, right: {name: 'c', empty: false}}
            },
            right: {name: 'customFields.d', operator: '=', value: 'y'}
        });
        assert.deepEqual(conditionFieldNames(tree), ['a', 'b', 'c', 'customFields.d']);
        assert.deepEqual(conditionFieldNames(null), [])
    });

    it('keeps spaces in a value and strips quotes around it', () => {
        assert.deepEqual(parseCondition('city = New York'), {name: 'city', operator: '=', value: 'New York'});
        assert.deepEqual(parseCondition("city != 'Den Haag'"), {name: 'city', operator: '!=', value: 'Den Haag'});
        assert.equal(parseCondition(''), null);
        assert.equal(parseCondition('   '), null)
    });

    it('refuses conditions that are not well formed', () => {
        assert.throws(() => parseCondition('a ='), /Invalid condition near "a ="/);
        assert.throws(() => parseCondition('(a = 1'), /Missing "\)"/);
        assert.throws(() => parseCondition('a = 1 )'), /Unexpected "\)"/);
        assert.throws(() => parseCondition('just words'), /Invalid condition/)
    });

    it('compares text with = and !=, numbers with < > <= >=', () => {
        assert.equal(matches('a = x', {a: 'x'}), true);
        assert.equal(matches('a = x', {a: 'y'}), false);
        assert.equal(matches('a != x', {a: 'y'}), true);
        // numbers as numbers: ExtJS compared text, so "10" < "9" was true there
        assert.equal(matches('n < 9', {n: '10'}), false);
        assert.equal(matches('n > 9', {n: 10}), true);
        assert.equal(matches('n <= 10', {n: 10}), true);
        assert.equal(matches('n >= 11', {n: 10}), false);
        // text that is not a number compares as text
        assert.equal(matches('s < b', {s: 'a'}), true)
    });

    it('treats a checkbox as 1 / 0 and an empty list or value as empty', () => {
        assert.equal(matches('done = 1', {done: true}), true);
        assert.equal(matches('done = 0', {done: false}), true);
        assert.equal(matches('done is empty', {done: false}), false);
        assert.equal(matches('tags is empty', {tags: []}), true);
        assert.equal(matches('tags = b', {tags: ['a', 'b']}), true);
        assert.equal(matches('x is empty', {}), true);
        assert.equal(matches('x is not empty', {x: 'v'}), true)
    });

    it('AND and OR combine, no condition never matches', () => {
        assert.equal(matches('a = 1 AND b = 2', {a: 1, b: 2}), true);
        assert.equal(matches('a = 1 AND b = 2', {a: 1, b: 3}), false);
        assert.equal(matches('a = 1 OR b = 2', {a: 0, b: 2}), true);
        assert.equal(evaluateCondition(null, () => ({})), false)
    });

    it('reads a form field: its submit value, a checkbox as 1 / 0, a select also by its text', () => {
        assert.deepEqual(conditionValue({getSubmitValue: () => true}), {value: 1, texts: ['1']});
        assert.deepEqual(conditionValue({getSubmitValue: () => ''}), {value: '', texts: ['']});
        assert.deepEqual(conditionValue({getSubmitValue: () => [1, 2]}), {value: [1, 2], texts: ['1', '2']});

        const select = {displayField: 'text', value: {id: 3, text: 'Red'}, getSubmitValue: () => 3};

        assert.deepEqual(conditionValue(select), {value: 3, texts: ['3', 'Red']});
        assert.equal(evaluateCondition(parseCondition('color = Red'), () => conditionValue(select)), true);
        assert.equal(evaluateCondition(parseCondition('color = 3'), () => conditionValue(select)), true)
    })
});
