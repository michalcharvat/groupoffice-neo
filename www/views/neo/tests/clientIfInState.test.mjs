// Run from www/views/neo: ../../node_modules/.bin/mocha tests/clientIfInState.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs');

/**
 * A fake api/jmap.php: one state per type, Entity/set checks ifInState as EntityController::defaultSet() does.
 */
describe('client: Entity/set sends ifInState (conflict check)', () => {
    let fetchBefore, server, sent, events, off;

    before(() => {
        fetchBefore  = globalThis.fetch;
        globalThis.fetch = async (url, {body}) => {
            const calls = JSON.parse(body);
            sent.push(...calls);

            const answered  = {},
                  responses = calls.map(([method, args, id]) => {
                if (!args) {
                    return ['error', {type: 'invalidArguments'}, id]
                }

                const [entity, verb] = method.split('/');

                // a result reference (Router::resolveResultReferences()): an error when the call it names failed
                if (args['#ifInState']) {
                    const ref = answered[args['#ifInState'].resultOf];
                    if (!ref || ref[0] === 'error') {
                        return answered[id] = ['error', {type: 'invalidResultReference'}, id]
                    }
                    args = {...args, ifInState: ref[1].newState}
                }

                if (verb === 'get') {
                    return [method, {state: server[entity], list: [], notFound: []}, id]
                }

                if (args.update?.forbidden) {
                    return answered[id] = ['error', {type: 'forbidden', message: 'Forbidden'}, id]
                }

                if (args.ifInState !== undefined && args.ifInState !== server[entity]) {
                    return answered[id] = ['error', {type: 'stateMismatch'}, id]
                }

                const oldState = server[entity];
                server[entity] = oldState + '+';
                return answered[id] = [method, {oldState, newState: server[entity], updated: args.update}, id]
            });

            return {ok: true, status: 200, json: async () => responses}
        };
        off = client.on('stateChange', data => events.push(data))
    });

    after(() => {
        globalThis.fetch = fetchBefore;
        off()
    });

    beforeEach(() => {
        sent   = [];
        events = []
    });

    const setsOf = entity => sent.filter(([method]) => method === entity + '/set').map(([, args]) => args);

    it('sends the known state, and the new one after its own set', async () => {
        server = {IfNote: 'n1'};
        client.watch(['IfNote']);
        await client.get('IfNote', []);

        await client.set('IfNote', {update: {1: {name: 'a'}}});
        await client.set('IfNote', {update: {1: {name: 'b'}}});

        assert.deepEqual(setsOf('IfNote').map(a => a.ifInState), ['n1', 'n1+'], 'a second save does not conflict with the first');
        assert.equal(events.length, 0, 'own sets fire no stateChange; the push of the change does')
    });

    it('a change by someone else: rejects with a message, reads the state, the lists reload, a retry passes', async () => {
        server = {IfBook: 'b1'};
        client.watch(['IfBook']);
        await client.get('IfBook', []);
        server.IfBook = 'b2'; // another client saved, no push yet

        await assert.rejects(client.set('IfBook', {update: {1: {name: 'x'}}}), /Someone else changed/);
        await new Promise(resolve => setTimeout(resolve, 0)); // checkState() runs after the rejection

        assert.deepEqual(events.map(e => e.changed), [['IfBook']]);

        await client.set('IfBook', {update: {1: {name: 'x'}}});
        assert.equal(setsOf('IfBook').at(-1).ifInState, 'b2')
    });

    it('a push moves the state that is sent', async () => {
        server = {IfTask: 't1'};
        client.watch(['IfTask']);
        await client.get('IfTask', []);
        server.IfTask = 't2';
        await client.checkState(['IfTask']); // as a push would

        await client.set('IfTask', {destroy: ['1']});
        assert.equal(setsOf('IfTask')[0].ifInState, 't2')
    });

    it('a later set of a type in one request takes the state the one before left; unwatched types and an explicit ifInState are left alone', async () => {
        server = {IfEvent: 'e1', IfUnwatched: 'u1'};
        client.watch(['IfEvent']);
        await Promise.all([client.get('IfEvent', []), client.get('IfUnwatched', [])]);

        await Promise.all([
            client.set('IfEvent', {update: {1: {name: 'a'}}}),
            client.set('IfEvent', {update: {2: {name: 'b'}}}),
            client.set('IfUnwatched', {update: {1: {name: 'c'}}})
        ]);

        const [first, second] = setsOf('IfEvent');
        assert.equal(first.ifInState, 'e1');
        assert.equal(second.ifInState, undefined);
        assert.equal(second['#ifInState'].path, '/newState');
        assert.equal(setsOf('IfUnwatched')[0].ifInState, undefined);
        assert.equal(setsOf('IfUnwatched')[0]['#ifInState'], undefined);

        await client.set('IfEvent', {update: {1: {name: 'd'}}, ifInState: 'stale'}).catch(() => {});
        assert.equal(setsOf('IfEvent').at(-1).ifInState, 'stale', 'client.set() passes the caller\'s state on');

        await new Promise(resolve => setTimeout(resolve, 0));
        await client.set('IfEvent', {update: {1: {name: 'e'}}});
        assert.equal(setsOf('IfEvent').at(-1).ifInState, 'e1++', 'the batch moved the known state')
    });

    it('when the first set of a request is refused, the later sets of the type in it are refused too', async () => {
        server = {IfChain: 'c1'};
        client.watch(['IfChain']);
        await client.get('IfChain', []);
        server.IfChain = 'c2';

        const results = await Promise.allSettled([
            client.set('IfChain', {update: {1: {name: 'a'}}}),
            client.set('IfChain', {destroy: ['2']})
        ]);

        assert.deepEqual(results.map(r => r.status), ['rejected', 'rejected']);
        assert.match(results[1].reason.message, /Someone else changed/);
        assert.equal(server.IfChain, 'c2', 'nothing was written')
    });

    it('a set after a refused one that was no conflict does not report a conflict', async () => {
        server = {IfForbidden: 'f1'};
        client.watch(['IfForbidden']);
        await client.get('IfForbidden', []);

        const results = await Promise.allSettled([
            client.set('IfForbidden', {update: {forbidden: {name: 'a'}}}),
            client.set('IfForbidden', {update: {1: {name: 'b'}}})
        ]);

        assert.deepEqual(results.map(r => r.status), ['rejected', 'rejected']);
        assert.doesNotMatch(results[1].reason.message, /Someone else changed/)
    });

    it('a push or check that answers after an own set does not move the sent state back', async () => {
        server = {IfLate: 'l1'};
        client.watch(['IfLate']);
        await client.get('IfLate', []);

        // one request: the check reads l1, then the own set moves the server to l1+; the check applies l1 after the set
        await Promise.all([client.checkState(['IfLate']), client.set('IfLate', {update: {1: {name: 'a'}}})]);

        await client.set('IfLate', {update: {1: {name: 'b'}}});
        assert.equal(setsOf('IfLate').at(-1).ifInState, 'l1+')
    });

    it('a malformed set call rejects alone, the other calls of the request still answer', async () => {
        server = {IfOk: 'o1'};
        const results = await Promise.allSettled([client.call('IfOk/set', null), client.get('IfOk', [])]);
        assert.equal(results[1].status, 'fulfilled')
    })
});
