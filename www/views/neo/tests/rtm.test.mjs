// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs');
const {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs');
const {default: rtm}            = await import('../src/Rtm.mjs');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

class FakeSocket {
    static all = []
    readyState = 1
    sent       = []

    constructor(url) {
        this.url = url;
        FakeSocket.all.push(this)
    }

    send(data) {
        this.sent.push(JSON.parse(data))
    }

    close(code = 1005) {
        this.readyState = 3;
        this.onclose?.({code})
    }

    receive(event, data, channel) {
        this.onmessage({data: JSON.stringify({event, channel, data: JSON.stringify(data)})})
    }
}

describe('GO Rtm (sf/rtm real-time channel)', () => {
    let received, authRequests, origFetch, origQueryGet;

    beforeEach(() => {
        FakeSocket.all = [];
        received       = [];
        authRequests   = [];
        rtm.WebSocket   = FakeSocket;
        rtm.retryDelays = [0];
        origFetch       = globalThis.fetch;
        origQueryGet    = client.queryGet;

        globalThis.fetch = async (url, init) => {
            authRequests.push({url, init});
            return init.body.get('channel_name') === 'presence-online'
                ? {ok: true, json: async () => ({auth: 'key:psig', channel_data: '{"user_id":"7"}'})}
                : {ok: true, json: async () => ({auth: 'key:sig'})}
        };
        client.queryGet = async () => ({list: [{settings: {appKey: 'k', host: 'rtm.test', forceTls: true, wsPort: 6001, wssPort: 6002, activityTimeout: 30000}}]});
        client.session  = {userId: 7, capabilities: {'go:sf:rtm': {mayRead: true}, 'go:amd:dms': {mayRead: true}}};
        client.user     = {id: 7};

        ModuleRegistry.register({package: 'amd', name: 'dms', capability: 'go:amd:dms', rtm: {onRescanComplete: args => received.push(args)}});
        ModuleRegistry.register({package: 'sf', name: 'secret', capability: 'go:sf:secret', rtm: {leak: args => received.push(['secret', args])}})
    });

    afterEach(() => {
        rtm.stop();
        globalThis.fetch = origFetch;
        client.queryGet  = origQueryGet;
        client.session   = null;
        client.user      = null;
        ModuleRegistry.unregister('dms');
        ModuleRegistry.unregister('secret')
    });

    async function connect() {
        await rtm.start();
        const socket = FakeSocket.all.at(-1);
        socket.receive('pusher:connection_established', {socket_id: '1.2', activity_timeout: 120});
        await tick();
        await tick();
        await tick();
        return socket
    }

    /** channel_name of the last user-channel auth request */
    const lastUserAuth = () => authRequests.filter(r => r.init.body.get('channel_name') !== 'presence-online').at(-1);

    it('connects like classic, signs the user and presence channels through auth.php and subscribes', async () => {
        const socket = await connect();

        assert.equal(socket.url, 'wss://rtm.test:6002/app/k?protocol=7&client=js&version=8.6.0&flash=false');
        assert.equal(authRequests.length, 2);
        assert.match(authRequests[0].url, /go\/modules\/sf\/rtm\/auth\.php$/);
        assert.equal(authRequests[0].init.body.get('channel_name'), 'private-user.7');
        assert.equal(authRequests[0].init.body.get('socket_id'), '1.2');
        assert.ok('X-CSRF-Token' in authRequests[0].init.headers);
        assert.equal(authRequests[1].init.body.get('channel_name'), 'presence-online');
        assert.deepEqual(socket.sent, [
            {event: 'pusher:subscribe', data: {channel: 'private-user.7', auth: 'key:sig'}},
            {event: 'pusher:subscribe', data: {channel: 'presence-online', auth: 'key:psig', channel_data: '{"user_id":"7"}'}}
        ])
    });

    it('keeps the presence members from the pusher_internal frames and fires presenceChange', async () => {
        const changes = [],
              off     = rtm.on('presenceChange', e => changes.push(e)),
              socket  = await connect();

        socket.receive('pusher_internal:subscription_succeeded', {presence: {ids: ['7', '8'], hash: {7: {id: 7}, 8: {id: 8}}, count: 2}}, 'presence-online');
        assert.ok(rtm.isOnline(7) && rtm.isOnline('8'));
        assert.ok(!rtm.isOnline(9));

        socket.receive('pusher_internal:member_added', {user_id: '9', user_info: {id: 9}}, 'presence-online');
        socket.receive('pusher_internal:member_removed', {user_id: '8'}, 'presence-online');
        socket.receive('pusher_internal:member_added', {user_id: '10'}, 'private-user.7');
        assert.ok(rtm.isOnline(9) && !rtm.isOnline(8) && !rtm.isOnline(10));

        assert.deepEqual(changes, [
            {added: ['7', '8'], removed: []},
            {added: ['9'], removed: []},
            {added: [], removed: ['8']}
        ]);
        off()
    });

    it('clears the presence members on a drop, logout and userChanged', async () => {
        const changes = [];
        rtm.on('presenceChange', e => changes.push(e));
        const online = socket => socket.receive('pusher_internal:subscription_succeeded', {presence: {hash: {8: {id: 8}}}}, 'presence-online');

        let socket = await connect();
        online(socket);
        socket.close(1006);
        assert.ok(!rtm.isOnline(8), 'cleared on a drop');
        await tick();

        socket = FakeSocket.all.at(-1);
        socket.receive('pusher:connection_established', {socket_id: '2.2'});
        await tick();
        await tick();
        await tick();
        assert.equal(socket.sent.at(-1).data.channel, 'presence-online', 'presence subscribed again after the drop');
        online(socket);
        assert.ok(rtm.isOnline(8));
        client.fire('logout');
        assert.ok(!rtm.isOnline(8), 'cleared on logout');

        socket = await connect();
        online(socket);
        client.user = {id: 9};
        client.fire('userChanged');
        assert.ok(!rtm.isOnline(8), 'cleared on userChanged');
        assert.equal(changes.filter(c => c.removed.length).length, 3)
    });

    it('ignores presence frames once the session belongs to another user', async () => {
        const socket = await connect();

        client.session.userId = 9;
        socket.receive('pusher_internal:member_added', {user_id: '8'}, 'presence-online');
        assert.ok(!rtm.isOnline(8))
    });

    it('keeps reconnecting when a presenceChange listener throws', async () => {
        const off    = rtm.on('presenceChange', () => { throw new Error('listener') }),
              socket = await connect();

        socket.receive('pusher_internal:member_added', {user_id: '8'}, 'presence-online');
        socket.close(1006);
        await tick();
        assert.equal(FakeSocket.all.length, 2);
        off()
    });

    it('stays connected when only the presence signature fails', async () => {
        const fetch = globalThis.fetch;
        globalThis.fetch = async (url, init) => init.body.get('channel_name') === 'presence-online'
            ? {ok: false, status: 403, statusText: 'Forbidden'}
            : fetch(url, init);

        const socket = await connect();
        assert.equal(socket.readyState, 1);
        assert.equal(FakeSocket.all.length, 1);
        assert.deepEqual(socket.sent.map(m => m.data.channel), ['private-user.7'])
    });

    it('dispatches [package, module, method, args] to the rtm key of an accessible module only', async () => {
        const socket = await connect();

        socket.receive('message', ['amd', 'dms', 'onRescanComplete', {folderId: 3}], 'private-user.7');
        socket.receive('message', ['sf', 'secret', 'leak', 1], 'private-user.7');
        socket.receive('message', ['amd', 'dms', 'unknown', 2], 'private-user.7');
        socket.receive('message', ['amd', 'dms', 'onRescanComplete', 'other channel'], 'private-user.8');

        assert.deepEqual(received, [{folderId: 3}])
    });

    it('answers pings', async () => {
        const socket = await connect();

        socket.receive('pusher:ping', {});
        assert.deepEqual(socket.sent.at(-1), {event: 'pusher:pong', data: {}})
    });

    it('reconnects after a drop and subscribes again, but not on a 4000-4099 refusal', async () => {
        const first = await connect();

        first.close(1006);
        await tick();
        assert.equal(FakeSocket.all.length, 2);

        FakeSocket.all[1].receive('pusher:connection_established', {socket_id: '3.4'});
        await tick();
        await tick();
        assert.equal(lastUserAuth().init.body.get('socket_id'), '3.4');
        assert.equal(authRequests.at(-1).init.body.get('channel_name'), 'presence-online', 'presence subscribed again');
        assert.equal(authRequests.at(-1).init.body.get('socket_id'), '3.4');

        FakeSocket.all[1].close(4001);
        await tick();
        assert.equal(FakeSocket.all.length, 2)
    });

    it('does not connect without sf/rtm or its settings', async () => {
        client.session.capabilities = {};
        await rtm.start();
        assert.equal(FakeSocket.all.length, 0);

        client.session.capabilities = {'go:sf:rtm': {mayRead: true}};
        client.queryGet = async () => ({list: [{settings: {appKey: ''}}]});
        await rtm.start();
        assert.equal(FakeSocket.all.length, 0)
    });

    it('closes on logout and connects again for another user', async () => {
        const socket = await connect();

        client.fire('logout');
        assert.equal(socket.readyState, 3);
        await tick();
        assert.equal(FakeSocket.all.length, 1, 'no reconnect after logout');

        client.user = {id: 9};
        client.fire('userChanged');
        await tick();
        assert.equal(FakeSocket.all.length, 2);
        FakeSocket.all[1].receive('pusher:connection_established', {socket_id: '5.6'});
        await tick();
        await tick();
        assert.equal(lastUserAuth().init.body.get('channel_name'), 'private-user.9')
    })
    it('ignores messages once the session belongs to another user', async () => {
        const socket = await connect();

        client.session.userId = 9;
        socket.receive('message', ['amd', 'dms', 'onRescanComplete', 'for 7'], 'private-user.7');
        assert.deepEqual(received, [])
    });

    it('reconnects when auth.php fails and does not send a signature to a newer socket', async () => {
        let release;
        globalThis.fetch = () => new Promise(resolve => release = resolve);

        await rtm.start();
        const first = FakeSocket.all[0];
        first.receive('pusher:connection_established', {socket_id: '1.1'});
        first.close(1006);
        await tick();
        release({ok: true, json: async () => ({auth: 'stale'})});
        await tick();
        await tick();
        assert.deepEqual(FakeSocket.all[1].sent, [], 'no stale signature on the new socket');

        globalThis.fetch = async () => ({ok: false, status: 500, statusText: 'RTM not configured'});
        FakeSocket.all[1].receive('pusher:connection_established', {socket_id: '2.2'});
        await tick();
        await tick();
        await tick();
        assert.equal(FakeSocket.all[1].readyState, 3);
        assert.equal(FakeSocket.all.length, 3)
    });

    it('switches to wss on close code 4000', async () => {
        client.queryGet = async () => ({list: [{settings: {appKey: 'k', host: 'rtm.test', forceTls: false, wsPort: 6001, wssPort: 6002}}]});
        const http = globalThis.location?.protocol !== 'https:';

        await rtm.start();
        FakeSocket.all[0].close(4000);
        await tick();
        assert.equal(FakeSocket.all.length, http ? 2 : 1);
        http && assert.match(FakeSocket.all[1].url, /^wss:\/\/rtm\.test:6002\//)
    });

    it('tries again after a failed settings query', async () => {
        client.queryGet = async () => { throw new Error('offline') };
        await rtm.start();
        assert.equal(FakeSocket.all.length, 0);

        client.queryGet = async () => ({list: [{settings: {appKey: 'k', host: 'rtm.test'}}]});
        await rtm.start();
        assert.equal(FakeSocket.all.length, 1)
    });
});
