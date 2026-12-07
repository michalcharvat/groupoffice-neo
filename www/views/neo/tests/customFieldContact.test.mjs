// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}       = await import('../src/jmap/Client.mjs'),
      {getType}               = await import('../src/customfields/types.mjs'),
      {default: ContactCombo} = await import('../../../go/modules/community/addressbook/views/neo/form/ContactCombo.mjs');

describe('custom field type Contact', () => {
    const hasCapability = client.hasCapability,
          field         = options => ({type: 'Contact', databaseName: 'customer', name: 'Customer', options}),
          formField     = options => getType(field(options)).formField(field(options));

    beforeEach(() => client.hasCapability = name => name === 'go:community:addressbook');
    afterEach(() => client.hasCapability = hasCapability);

    it('is the addressbook ContactCombo with the read filter, persons and organizations alike', () => {
        const config = formField({});

        assert.equal(config.module, ContactCombo);
        assert.equal(config.name, 'customFields.customer');
        assert.equal(config.permissionLevel, 10);
        assert.equal(config.isOrganization, null);
        assert.equal(config.addressBookId, null);
        assert.equal('createDialog' in config, false);

        const combo = Neo.create(ContactCombo, {appName: 'test', ...config});
        assert.deepEqual(combo.store.jmapFilter, {permissionLevel: 10});
        // Contact is an AclItemEntity: the preset contact's Contact/get needs addressBookId
        assert.ok(combo.store.properties.includes('addressBookId'));
        combo.destroy()
    });

    it('takes the type, the address books and allowNew of the field options', () => {
        const config = formField({isOrganization: 1, addressBookId: [4], allowNew: false}),
              combo  = Neo.create(ContactCombo, {appName: 'test', ...config});

        assert.deepEqual(combo.store.jmapFilter, {permissionLevel: 10, isOrganization: true, addressBookId: [4]});
        assert.equal(combo.createDialog, null);
        // the "+" makes contacts in a book the field lists
        assert.equal(formField({addressBookId: [4, 6]}).newAddressBookId, 4);
        assert.equal(formField({isOrganization: false}).isOrganization, false);
        combo.destroy()
    });

    it('no field without the address book', () => {
        client.hasCapability = () => false;
        assert.equal(formField({}), null);
    });
});
