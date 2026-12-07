// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}    = await import('../src/jmap/Client.mjs'),
      {default: MenuList}  = await import('../src/menu/List.mjs'),
      {default: UserChips} = await import('../src/users/UserChips.mjs');

describe('GO.users.UserChips', () => {
    const {queryGet} = client,
          showAt     = MenuList.showAt;
    let shown, asked;

    beforeEach(() => {
        client.queryGet = async (entity, args) => {
            asked = {entity, ...args};
            return {list: [{id: '2', name: 'Ann Admin', description: 'admin'}, {id: '7', name: 'Bob', description: null}]}
        };
        MenuList.showAt = config => (shown = config, {isDestroyed: false, destroy() {}});
    });
    afterEach(() => { client.queryGet = queryGet; MenuList.showAt = showAt });

    it('lists users (principals of entity User) by name with the user name below', async () => {
        const field = Neo.create(UserChips, {appName: 'test'});

        await field.showMenu();

        assert.equal(asked.entity, 'Principal');
        assert.deepEqual(asked.filter, {entity: 'User'});
        assert.deepEqual(asked.sort, [{property: 'name', isAscending: true}]);
        assert.ok(asked.properties.includes('description'));
        assert.deepEqual(shown.items.map(i => [i.text, i.detail]), [['Ann Admin', 'admin'], ['Bob', null]]);
        field.destroy()
    });

    it('a picked user adds its user id as a number', async () => {
        const field = Neo.create(UserChips, {appName: 'test', name: 'memberUserIds'});

        await field.showMenu();
        shown.items[1].handler();

        assert.equal(field.name, 'memberUserIds');
        assert.deepEqual(field.value, [7]);
        field.destroy()
    });

    it('a value given at construction shows the user names, not the ids', async () => {
        const get = client.get;

        client.get = async (entity, ids) => ids.map(id => ({id, name: 'User ' + id}));
        try {
            const field = Neo.create(UserChips, {appName: 'test', value: [5]});

            await field.resolveTexts();
            await new Promise(resolve => setTimeout(resolve, 0));
            assert.equal(field.chipTexts.get('5'), 'User 5');
            field.destroy()
        } finally {
            client.get = get
        }
    });
});
