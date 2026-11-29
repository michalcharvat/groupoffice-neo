// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: BatchEditDialog} = await import('../src/form/BatchEditDialog.mjs');

const proto = BatchEditDialog.prototype;

/**
 * A row as onConstructed() pairs it: checkbox, field and its container
 */
function row(name, value, {checked=true, hidden=false, valid=true, batchValue}={}) {
    return {
        name,
        container: {hidden},
        checkbox : {checked},
        field    : {name, ntype: 'numberfield', isValid: () => valid, validate() {}, getSubmitValue: () => value},
        ...batchValue !== undefined ? {batchValue} : {}
    }
}

describe('GO.form.BatchEditDialog', () => {
    it('wraps module fields with a name in checkbox rows and keeps headings', () => {
        const items = proto.wrapItems.call(proto, [
            {ntype: 'component', tag: 'h4', text: 'Job'},
            {ntype: 'textfield', name: 'rank', labelText: 'Rank', required: true},
            {ntype: 'component', name: 'groupId', batchLabel: 'Remove from group', batchValue: null, text: 'Several vessels'}
        ]);

        assert.equal(items[0].tag, 'h4');
        assert.deepEqual(items[1].goBatchRow, {name: 'rank'});
        assert.equal(items[1].items[0].valueLabel, 'Rank');
        assert.equal(items[1].items[1].disabled, true);
        assert.equal(items[1].items[1].required, false);
        assert.equal(items[1].items[1].labelText, '');
        assert.deepEqual(items[2].goBatchRow, {name: 'groupId', batchValue: null});
        assert.equal(items[2].items[0].valueLabel, 'Remove from group');
        assert.equal('batchValue' in items[2].items[1], false);
        assert.equal('batchLabel' in items[2].items[1], false);
    });

    it('saves only checked, shown rows; a fixed batchValue wins over the field', () => {
        const values = proto.getValues.call({rows: [
            row('rank', 3),
            row('duration', 5, {checked: false}),
            row('componentId', '7', {hidden: true}),
            row('groupId', 'x', {batchValue: null}),
            row('customFields.color', 'red')
        ]});

        assert.deepEqual(values, {rank: 3, groupId: null, customFields: {color: 'red'}});
    });

    it('returns null when a checked field is invalid', () => {
        assert.equal(proto.getValues.call({rows: [row('rank', 'abc', {valid: false})]}), null);
    });

    it('reports every distinct refusal once, with its count', () => {
        const text = BatchEditDialog.describeRefusals({
            1: {type: 'forbidden', description: 'Permission denied'},
            2: {type: 'forbidden', description: 'Permission denied'},
            3: {type: 'invalidProperties', validationErrors: {rank: {description: 'Too high'}}}
        });

        assert.match(text, /3/);
        assert.equal(text.split('\n').slice(1).join('|'), 'Permission denied (2)|rank: Too high');
        assert.equal(BatchEditDialog.describeRefusals({
            1: {type: 'invalidProperties', validationErrors: {name: {description: 'Required'}, rank: {description: 'Too high'}}},
            2: {type: 'invalidProperties', validationErrors: {name: {description: 'Required'}}}
        }).split('\n').slice(1).join('|'), 'name: Required (2)|rank: Too high');
        assert.equal(BatchEditDialog.describeRefusals({}), '');
        assert.equal(BatchEditDialog.describeRefusals(undefined), '');
    });

    it('loads no records without recordProperties', async () => {
        assert.deepEqual(await proto.loadRecords.call({recordProperties: []}), []);
    });

    it('fails when a selected record is missing, so restrictions never see a partial selection', async () => {
        const {default: client} = await import('../src/jmap/Client.mjs'),
              call              = client.call;

        client.call = async () => ({list: [{id: '1', noteBookId: '5'}], notFound: ['2']});

        try {
            await assert.rejects(proto.loadRecords.call({entity: 'Note', ids: ['1', '2'], recordProperties: ['noteBookId']}), /2/);
        } finally {
            client.call = call
        }
    });
});
