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
            return {ok: true, json: async () => ({auth: 'key:sig'})}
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
        return socket
    }

    it('connects like classic, signs the user channel through auth.php and subscribes', async () => {
        const socket = await connect();

        assert.equal(socket.url, 'wss://rtm.test:6002/app/k?protocol=7&client=js&version=8.6.0&flash=false');
        assert.equal(authRequests.length, 1);
        assert.match(authRequests[0].url, /go\/modules\/sf\/rtm\/auth\.php$/);
        assert.equal(authRequests[0].init.body.get('channel_name'), 'private-user.7');
        assert.equal(authRequests[0].init.body.get('socket_id'), '1.2');
        assert.ok('X-CSRF-Token' in authRequests[0].init.headers);
        assert.deepEqual(socket.sent, [{event: 'pusher:subscribe', data: {channel: 'private-user.7', auth: 'key:sig'}}])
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
        assert.equal(authRequests.at(-1).init.body.get('channel_name'), 'private-user.9')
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
