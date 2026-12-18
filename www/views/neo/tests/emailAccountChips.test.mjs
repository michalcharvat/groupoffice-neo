// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}       = await import('../src/jmap/Client.mjs'),
      {default: MenuList}     = await import('../src/menu/List.mjs'),
      {default: AccountChips} = await import('../../../modules/email/views/neo/form/AccountChips.mjs');

const ROWS = [{id: '3', email: 'info@example.com', username: 'info'}, {id: '5', email: '', username: 'dmarc'}];

describe('GO.legacy.email.form.AccountChips', () => {
    const {legacy} = client,
          showAt   = MenuList.showAt;
    let shown, calls;

    beforeEach(() => {
        calls = [];
        client.legacy = async (route, params) => {
            calls.push({route, params});
            const text = params.query || '';
            return {results: ROWS.filter(r => (r.email + r.username).includes(text))}
        };
        MenuList.showAt = config => (shown = config, {isDestroyed: false, destroy() {}});
    });
    afterEach(() => { client.legacy = legacy; MenuList.showAt = showAt });

    it('lists email/account/store by e-mail address, else user name, with the typed text and baseParams', async () => {
        const field = Neo.create(AccountChips, {appName: 'test', baseParams: {permissionLevel: 30}});

        field.inputText = 'dm';
        await field.showMenu();

        assert.deepEqual(calls[0], {route: 'email/account/store', params: {permissionLevel: 30, query: 'dm', start: 0, limit: 50}});
        assert.deepEqual(shown.items.map(i => i.text), ['dmarc']);
        shown.items[0].handler();
        assert.deepEqual(field.value, [5]);
        field.destroy()
    });

    it('shows preset ids from one load of every account, "#id" for one it cannot see', async () => {
        const field = Neo.create(AccountChips, {appName: 'test', name: 'settings.emailAccountIds'});

        field.value = [3, 9];
        await field.resolveTexts();

        assert.deepEqual(await field.chipRenderer(3), {text: 'info@example.com'});
        assert.deepEqual(await field.chipRenderer(9), {text: '#9'});
        assert.equal(calls.length, 1);
        assert.equal(calls[0].params.limit, 0);
        assert.deepEqual(field.value, [3, 9]);
        field.destroy()
    });

    it('a failed load of the accounts is asked again for the next chip', async () => {
        const field = Neo.create(AccountChips, {appName: 'test'});
        let fail = true;

        client.legacy = async () => { if (fail) throw new Error('offline'); return {results: ROWS} };
        assert.deepEqual(await field.chipRenderer(3), {text: '#3'});
        fail = false;
        assert.deepEqual(await field.chipRenderer(3), {text: 'info@example.com'});
        field.destroy()
    });
});
