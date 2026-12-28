// Run from www/views/neo: ../../node_modules/.bin/mocha tests/encodedNames.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: TrashGrid}            = await import('../../../modules/files/views/neo/view/TrashGrid.mjs'),
      {default: TemplatePickerDialog} = await import('../../../modules/email/views/neo/view/composer/TemplatePickerDialog.mjs');

// The legacy controllers send these names HTML encoded: decode them, then escape once
describe('names the server sends HTML encoded', () => {
    it('trash: "Deleted by" is escaped once', () => {
        const {renderer} = TrashGrid.config.columns.find(c => c.dataField === 'deletedByUser');

        assert.equal(renderer({value: 'A &amp; B &lt;b&gt;'}), 'A &amp; B &lt;b&gt;');
        assert.equal(renderer({value: null}), '')
    });

    it('template picker: the group name is plain text in the store and for the search', () => {
        const store = {},
              refs  = {searchField: {value: 'a & b'}, grid: {store}};

        TemplatePickerDialog.prototype.filter.call({
            getReference: name => refs[name],
            composer    : {
                defaultTemplateId: () => 1,
                templates        : [{template_id: 1, name: 'Offer', group_name: 'A &amp; B'}, {template_id: 2, name: 'Other', group_name: null}]
            }
        });

        assert.deepEqual(store.data.map(r => r.group_name), ['A & B'])
    })
});
