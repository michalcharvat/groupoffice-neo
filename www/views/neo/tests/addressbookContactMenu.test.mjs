// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs'),
      {default: Main}   = await import('../../../go/modules/community/addressbook/views/neo/view/Main.mjs');

/** the address book panel stand-in: its grid's store logs loads, a Contact/set logs and answers */
function fakeMain(contacts = []) {
    const log   = [],
          panel = {
              log,
              getReference: () => ({store: {load: async options => log.push(['load', options])}}),
              showError   : e => log.push(['error', e.message]),
              confirm     : async () => true
          };

    Object.setPrototypeOf(panel, Main.prototype);
    panel.stubs = {
        // logs once answered: an action that does not await the set would log its reload first
        set: async (entity, args) => {await new Promise(r => setTimeout(r, 5)); log.push(['set', entity, args]); return {}},
        get: async () => contacts
    };
    return panel
}

describe('addressbook contact menu: the grid reloads after its own change', () => {
    let saved;

    beforeEach(() => saved = {set: client.set, get: client.get, user: client.user});
    afterEach(() => Object.assign(client, saved));

    // a set without an origin waits for the push otherwise: seconds on a busy server (card 20261218-181359)
    const cases = [
        ['setStarred',      p => p.setStarred([{id: '1'}], true)],
        ['addToGroup',      p => p.addToGroup([{id: '1', groups: []}], '7')],
        ['removeFromGroup', p => p.removeFromGroup([{id: '1'}], '7')],
        ['moveContacts',    p => p.moveContacts([{id: '1', addressBookId: '2'}], '3')],
        ['dropOnGroup',     p => p.dropOnGroup([{id: '1', addressBookId: '2', groups: []}], {id: '7', addressBookId: '2'})]
    ];

    cases.forEach(([name, run]) => it(name + ' sets the contact, then reloads the grid', async () => {
        const panel = fakeMain([{id: '1', groups: ['7']}]);

        client.set  = panel.stubs.set;
        client.get  = panel.stubs.get;
        client.user = {confirmOnMove: false};

        await run(panel);

        assert.deepEqual(panel.log.map(e => e[0]), ['set', 'load']);
        assert.deepEqual(panel.log[1][1], {keepCount: true})
    }));

    // reloadGrid() is the book/group filter: a second method of that name replaced it and the grid showed every contact
    it('reloadGrid() still applies the address book and group filter', () => {
        const filters = [],
              panel   = Object.setPrototypeOf({
                  addressBookIds: ['3'],
                  groupFilter   : {id: '7'},
                  getReference  : () => ({store: {setFilter: async f => filters.push(f)}})
              }, Main.prototype);

        panel.reloadGrid();

        assert.deepEqual(filters, [{addressBookId: ['3'], groupId: '7'}])
    });

    it('a failed set shows the error and reloads nothing', async () => {
        const panel = fakeMain();

        client.set = async () => {throw new Error('denied')};

        await panel.addToGroup([{id: '1', groups: []}], '7');

        assert.deepEqual(panel.log, [['error', 'denied']])
    })
});
