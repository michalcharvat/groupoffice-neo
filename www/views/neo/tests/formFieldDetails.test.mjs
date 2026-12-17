// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Small field details of the core member diff (docs/neo-core-member-diff.md): BlobField idOnly,
// PasswordGeneratorField trigger tooltip, GroupCombo / SelectCountry placeholders, AccountCombo option text.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: BlobField}              = await import('../src/form/BlobField.mjs'),
      {default: PasswordGeneratorField} = await import('../src/form/PasswordGeneratorField.mjs'),
      {default: GroupCombo}             = await import('../src/groups/GroupCombo.mjs'),
      {default: SelectCountry}          = await import('../src/form/SelectCountry.mjs'),
      {default: AccountCombo}           = await import('../src/smtp/AccountCombo.mjs');

const create = (module, config) => Neo.create(module, {appName: 'test', windowId: 1, ...config});

describe('core form field details', () => {
    it('BlobField idOnly submits only the blob id, the default the blob object', () => {
        const ids  = create(BlobField, {name: 'options.blobId', idOnly: true, value: 'abc'}),
              blob = create(BlobField, {name: 'logo', value: {id: 'abc', name: 'a.png'}});

        assert.equal(ids.getSubmitValue(), 'abc');
        // a loaded form: the id as the original value is not a change
        ids.reset('abc');
        assert.equal(ids.isDirty, false);
        assert.equal(ids.getSubmitValue(), 'abc');
        assert.deepEqual(blob.getSubmitValue(), {id: 'abc', name: 'a.png'});

        ids.value = null;
        assert.equal(ids.getSubmitValue(), null);
        ids.destroy();
        blob.destroy()
    });

    it('PasswordGeneratorField: the generate trigger has a tooltip and an accessible name', () => {
        const field   = create(PasswordGeneratorField),
              trigger = field.getTrigger('generate');

        assert.equal(trigger.vdom.title, 'Generate password');
        assert.equal(trigger.vdom.role, 'button');
        assert.equal(trigger.vdom['aria-label'], 'Generate password');
        field.destroy()
    });

    it('GroupCombo hints "Please select..." when empty, a caller placeholder wins', () => {
        const field = create(GroupCombo),
              own   = create(GroupCombo, {placeholderText: 'Any group'}),
              none  = create(GroupCombo, {placeholderText: ''});

        assert.equal(field.placeholderText, 'Please select...');
        assert.equal(own.placeholderText, 'Any group');
        assert.equal(none.placeholderText || '', '');
        none.destroy();
        field.destroy();
        own.destroy()
    });

    it('SelectCountry hints "No country selected" when empty', () => {
        const field = create(SelectCountry);

        assert.equal(field.placeholderText, 'No country selected');
        field.destroy()
    });

    it('AccountCombo shows "fromName: fromEmail", only the address without a name', () => {
        const field = create(AccountCombo);

        assert.equal(field.recordText({fromName: 'Sales', fromEmail: 'a@b.c'}), 'Sales: a@b.c');
        assert.equal(field.recordText({fromName: '', fromEmail: 'a@b.c'}), 'a@b.c');
        field.destroy()
    });
});
