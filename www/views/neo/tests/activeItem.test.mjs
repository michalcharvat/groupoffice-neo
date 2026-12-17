// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: activeItem} = await import('../src/util/activeItem.mjs'),
      {default: client}     = await import('../src/jmap/Client.mjs');

const wait = ms => new Promise(r => setTimeout(r, ms));

describe('activeItem (GOUI util/ActiveItem.ts)', () => {
    let calls, session, user, call;

    beforeEach(() => {
        ({session, user, call} = client);
        calls = [];
        client.call    = async (method, params) => (calls.push({method, params}), {});
        client.user    = {id: 1};
        client.session = {userId: 1, capabilities: {'go:business:mcp': {mayRead: true}}};
        Object.assign(activeItem, {delay: 20, lastKey: null, lastTime: 0, resendAfter: 10 * 60 * 1000})
    });

    afterEach(() => Object.assign(client, {session, user, call}));

    it('sends only the last item when the user clicks through a list', async () => {
        const replaced = activeItem.set('Note', '1', 'One');
        activeItem.set('Note', '2', 'Two');
        activeItem.set('Note', '3', 'Three');
        assert.equal(await replaced, true);
        await wait(40);
        assert.deepEqual(calls, [{method: 'User/setActiveItem', params: {entity: 'Note', id: '3', title: 'Three'}}]);
    });

    it('does not send the same item again until resendAfter', async () => {
        activeItem.set('Note', '3', 'Three');
        await wait(40);
        activeItem.set('Note', '3', 'Three, reloaded');
        await wait(40);
        assert.equal(calls.length, 1);

        activeItem.lastTime -= activeItem.resendAfter;
        activeItem.set('Note', '3', 'Three');
        await wait(40);
        assert.equal(calls.length, 2);
    });

    it('sends nothing without business/mcp', async () => {
        client.session = {capabilities: {}};
        activeItem.set('Note', '3', 'Three');
        await wait(40);
        assert.equal(calls.length, 0);
    });

    it('drops a pending item when another user logged in meanwhile, and reports the same item for the new user', async () => {
        const first = activeItem.set('Note', '3', 'Three');
        // the new session is in place before client.user follows
        client.session = {...client.session, userId: 2};
        assert.equal(await first, false);
        assert.equal(calls.length, 0);
        client.user = {id: 2};

        activeItem.set('Note', '3', 'Three');
        await wait(40);
        assert.equal(calls.length, 1);
    });

    it('sends the item again after a failed request', async () => {
        const warn = console.warn;
        console.warn = () => {};
        client.call = async () => { calls.push(1); throw new Error('offline') };

        try {
            assert.equal(await activeItem.set('Note', '3', 'Three'), false);
            activeItem.set('Note', '3', 'Three');
            await wait(40);
            assert.equal(calls.length, 2);
        } finally {
            console.warn = warn
        }
    });
});
