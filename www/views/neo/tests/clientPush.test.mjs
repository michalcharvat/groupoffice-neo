// Run from www/views/neo: ../../node_modules/.bin/mocha tests/clientPush.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs');

const wait = ms => new Promise(r => setTimeout(r, ms));

describe('client.watch() (push stream)', function () {
    this.timeout(10000);

    let fetch, session, requests, streams, events, off;

    before(() => {
        fetch         = globalThis.fetch;
        session       = client.session;
        client.session = {eventSourceUrl: 'sse.php'};
        // every request answers with the next stream's first state event, then the stream ends (MAX_LIFE_TIME)
        globalThis.fetch = async (url, init) => {
            requests.push({url, init});
            const states = streams.shift() ?? {};
            return new Response('event: state\ndata: ' + JSON.stringify(states) + '\n\n', {status: 200})
        };
        off = client.on('stateChange', data => events.push(data))
    });

    after(() => {
        client.stopPush();
        globalThis.fetch = fetch;
        client.session   = session;
        off()
    });

    it('starts one POST stream for types watched in one go, without a reload when a quiet stream reconnects', async () => {
        requests = [];
        events   = [];
        streams  = [{PushNote: 'n1', PushBook: 'b1'}, {PushNote: 'n1', PushBook: 'b1'}, {PushNote: 'n2', PushBook: 'b1'}];

        for (let i = 0; i < 50; i++) {
            client.watch([i % 2 ? 'PushNote' : 'PushBook'])
        }
        client.watch(['PushNote', 'PushBook']);

        await wait(300);
        assert.equal(requests.length, 1, 'one stream for all watch() calls');
        assert.match(requests[0].url, /sse\.php$/, 'no types in the query string');
        assert.equal(requests[0].init.method, 'POST');
        // other test files of the run may have watched more types on the shared client
        assert.deepEqual(JSON.parse(requests[0].init.body).filter(t => t.startsWith('Push')).sort(), ['PushBook', 'PushNote']);
        assert.equal(events.length, 0, 'the first states are the baseline');

        // the stream ended: reconnect, same states
        await wait(2300);
        assert.equal(requests.length, 2);
        assert.equal(events.length, 0, 'a quiet reconnect reloads nothing');

        // the next reconnect finds one type that changed meanwhile
        await wait(2300);
        assert.equal(requests.length, 3);
        assert.equal(events.length, 1);
        assert.deepEqual(events[0].changed, ['PushNote'])
    })
});
