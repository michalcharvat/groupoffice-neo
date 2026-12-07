// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.jmap.Client: a 200 answer that is not a JMAP response list (gap noted by the sf neo workaround card).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs');

describe('GO.jmap.Client malformed answers', () => {
    let fetchBefore;

    beforeEach(() => fetchBefore = globalThis.fetch);
    afterEach(() => globalThis.fetch = fetchBefore);

    for (const [name, body] of [['an object', {}], ['null', null], ['an array of non-arrays', [null]], ['an entry without method', [[null, {}, 'c1']]], ['an object call id', [['A/get', {}, {toString: null}]]]]) {
        it(`a 200 answer with ${name} rejects every call of the request`, async () => {
            globalThis.fetch = async () => ({status: 200, ok: true, json: async () => body});

            const results = await Promise.allSettled([client.call('A/get'), client.call('B/get')]);

            assert.deepEqual(results.map(r => r.status), ['rejected', 'rejected']);
            assert.match(results[0].reason.message, /Malformed response/)
        })
    }

    it('scalar and null args are answers: a count method resolves, an error without args rejects its own call only', async () => {
        globalThis.fetch = async (url, init) => ({status: 200, ok: true, json: async () => JSON.parse(init.body).map(([method, , id], i) =>
            i === 0 ? [method, 3, id] : i === 1 ? [method, 0, id] : i === 2 ? ['error', null, id] : ['error', {message: {toString: null}}, id])});

        const results = await Promise.allSettled([client.call('Task/countMine'), client.call('CalendarEvent/countMine'), client.call('B/get'), client.call('C/get')]);

        assert.deepEqual(results.map(r => r.status), ['fulfilled', 'fulfilled', 'rejected', 'rejected']);
        assert.deepEqual([results[0].value, results[1].value], [3, 0]);
        assert.equal(results[2].reason.message, 'JMAP error');
        assert.equal(results[3].reason.message, 'JMAP error')
    });
});
