// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}            = await import('../src/jmap/Client.mjs'),
      {findOrCreateOrganization} = await import('../../../go/modules/community/addressbook/views/neo/form/OrganizationChips.mjs');

describe('GO.addressbook findOrCreateOrganization (OrganizationChips allowNew)', () => {
    const saved = {};
    let sets;

    beforeEach(() => {
        Object.assign(saved, {queryGet: client.queryGet, set: client.set});
        sets = [];
        client.queryGet = async () => ({list: [{id: '5', name: 'Acme', addressBookId: 1}]});
    });
    afterEach(() => Object.assign(client, saved));

    it('picks an existing organization by its whole name, any case', async () => {
        client.set = async (...args) => { sets.push(args) };
        assert.equal(await findOrCreateOrganization(' acme ', 3), '5');
        assert.equal(sets.length, 0)
    });

    it('creates a new one in the given address book, also from an async function', async () => {
        client.set = async (entity, args) => { sets.push(args.create.org); return {created: {org: {id: '9'}}} };
        assert.equal(await findOrCreateOrganization('Beta', 3), '9');
        assert.equal(await findOrCreateOrganization('Gamma', async () => 4), '9');
        assert.deepEqual(sets.map(o => [o.name, o.addressBookId, o.isOrganization]), [['Beta', 3, true], ['Gamma', 4, true]])
    });

    it('a refused create gives null (no chip) instead of throwing', async () => {
        client.set = async () => ({notCreated: {org: {type: 'forbidden', description: 'No permission'}}});
        const toast = Neo.toast, logged = [], log = console.error;
        let shown;
        Neo.toast = config => { shown = config };
        console.error = e => logged.push(e);
        try {
            assert.equal(await findOrCreateOrganization('Beta', 3, {appName: 'test', windowId: 1}), null)
        } finally {
            Object.assign(Neo, {toast}); console.error = log
        }
        assert.match(shown.msg, /No permission/);
        assert.equal(logged.length, 1);
        assert.equal(await findOrCreateOrganization('', 3), null)
    });
});
