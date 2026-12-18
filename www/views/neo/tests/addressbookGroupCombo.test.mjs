// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: GroupCombo} = await import('../../../go/modules/community/addressbook/views/neo/form/GroupCombo.mjs');

describe('GO.community.addressbook.form.GroupCombo', () => {
    const combo = config => Neo.create(GroupCombo, {appName: 'test', ...config});

    it('lists AddressBookGroup by name, with addressBookId for the AclItemEntity get', () => {
        const field = combo();

        assert.equal(field.name, 'groupId');
        assert.equal(field.store.entity, 'AddressBookGroup');
        assert.ok(field.store.properties.includes('addressBookId'));
        assert.deepEqual(field.store.jmapFilter, {});
        assert.deepEqual(field.store.jmapSort, [{property: 'name', isAscending: true}]);
        field.destroy()
    });

    it('limits the groups to an address book, the caller jmapFilter on top', () => {
        const field = combo({addressBookId: 3, jmapFilter: {text: 'x'}});

        assert.deepEqual(field.store.jmapFilter, {addressBookId: 3, text: 'x'});
        field.destroy()
    });

    it('setAddressBookId() filters by the new book and clears a group of another book', async () => {
        const field = combo({addressBookId: 3});

        field.value = {id: 8, name: 'Friends', addressBookId: 3};
        await field.setAddressBookId(3);
        assert.equal(field.value?.id, 8);

        await field.setAddressBookId(5);
        assert.equal(field.value, null);
        assert.equal(field.store.jmapFilter.addressBookId, 5);

        await field.setAddressBookId(null);
        assert.equal(field.store.jmapFilter.addressBookId, undefined);
        field.destroy()
    });

    it('setAddressBookId() keeps a preset group still being fetched, clears one typed over of another book', async () => {
        const field = combo();

        // a preset id before AddressBookGroup/get answered: its book is not known yet
        field.value = {id: 8, name: '8'};
        await field.setAddressBookId(3);
        assert.equal(field.value?.id, 8);

        // typing over a group empties the value and keeps the group to restore on blur
        field.value = null;
        field.valueBeforeInput = {id: 9, name: 'Team', addressBookId: 3};
        await field.setAddressBookId(5);
        assert.equal(field.valueBeforeInput, null);
        field.destroy()
    });
});
