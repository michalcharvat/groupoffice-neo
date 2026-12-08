// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.jmap.Client: the legacy security token comes from the JMAP session, not from the page
// (a login in place gives the PHP session a new token; debug=false servers reject the old one).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs');
const Client = client.constructor;

describe('GO.jmap.Client security token', () => {
    let fetchBefore;

    beforeEach(() => fetchBefore = globalThis.fetch);
    afterEach(() => globalThis.fetch = fetchBefore);

    // auth.php answers 201 with the session; the follow-up User/get + getState go to jmap.php
    const serve = (userId, securityToken) => globalThis.fetch = async (url, init) => {
        if (String(url).endsWith('auth.php')) {
            return init.method === 'DELETE' ? {status: 204, ok: true} :
                {status: 201, ok: true, json: async () => ({userId, CSRFToken: 'csrf' + userId, securityToken, accessToken: 'x'})}
        }
        return {status: 200, ok: true, json: async () => JSON.parse(init.body).map(([method, , id]) =>
            [method, method === 'User/get' ? {list: [{id: userId}]} : {}, id])}
    };

    it('takes the token of each login, drops it on logout and never exposes it on the session', async () => {
        globalThis.Neo.config.goSecurityToken = 'stale-page-token';

        serve(1, 'tokenAdmin');
        await client.login('admin', 'pw');
        assert.equal(Client.securityToken(), 'tokenAdmin');
        assert.match(client.legacyUrl('summary/portlet/store'), /security_token=tokenAdmin/);
        assert.equal(client.session.securityToken, undefined);

        await client.logout();
        assert.equal(Client.securityToken(), '');

        serve(2, 'tokenNeotest');
        await client.login('neotest', 'pw');
        assert.equal(Client.securityToken(), 'tokenNeotest');

        // later test files expect a logged-out client
        await client.logout();
        delete globalThis.Neo.config.goSecurityToken
    });
});
