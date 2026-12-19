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
    let fetchBefore, server, sent, events, off, push;

    before(() => {
        fetchBefore  = globalThis.fetch;
        globalThis.fetch = async (url, {body, signal}) => {
            // the push connection (sse.php): a stream the test writes events to, closed when the client aborts it
            if (String(url).includes('sse.php')) {
                return {ok: true, status: 200, body: new ReadableStream({start: c => {
                    push = c;
                    signal?.addEventListener('abort', () => c.close())
                }})}
            }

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

                // Entity/changes: the test names the records someone else changed (server.changed)
                if (verb === 'changes') {
                    return [method, {oldState: args.sinceState, newState: server[entity], hasMoreChanges: false,
                        created: [], updated: server.changed?.[entity] ?? [], destroyed: []}, id]
                }

                if (verb === 'get') {
                    return [method, {state: server[entity], list: [], notFound: []}, id]
                }

                // refused per record: the state stays (EntityController::defaultSet() notUpdated)
                if (args.update?.refused) {
                    return answered[id] = [method, {oldState: server[entity], newState: server[entity], notUpdated: {refused: {type: 'forbidden'}}}, id]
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
        // the lists follow an own set right away, not only when its push comes (the push connection may be down)
        assert.deepEqual(events.map(e => e.states), [{IfNote: 'n1+'}, {IfNote: 'n1++'}], 'each own set fires stateChange with its new state')
    });

    it('an own set of a type with no known state yet fires stateChange: a first load in its request may have read before it', async () => {
        server = {IfFresh: 'f1'};
        await client.set('IfFresh', {update: {1: {name: 'a'}}});
        assert.deepEqual(events.map(e => e.states), [{IfFresh: 'f1+'}])
    });

    it('a set refused per record moves past no state: the change of someone else it reports still fires', async () => {
        server = {IfNoop: 'z1'};
        client.watch(['IfNoop']);
        await client.get('IfNoop', []);
        server.IfNoop = 'z2'; // someone else, no push yet
        await client.get('IfNoop', []); // a read learns the state to send

        await assert.rejects(client.set('IfNoop', {update: {refused: {name: 'x'}}}), /forbidden/);
        assert.deepEqual(events.map(e => e.states), [{IfNoop: 'z2'}], 'the lists follow the state the set reported')
    });

    it('a listener that throws keeps neither the others from the stateChange nor the set from answering', async () => {
        server = {IfThrow: 't1'};
        client.watch(['IfThrow']);
        await client.get('IfThrow', []);

        const offThrow = client.on('stateChange', () => {throw new Error('listener')}),
              errorBefore = console.error,
              later = [];
        const offLater = client.on('stateChange', e => later.push(e.states));

        console.error = () => {};
        try {
            await client.set('IfThrow', {update: {1: {name: 'a'}}})
        } finally {
            console.error = errorBefore;
            offThrow();
            offLater()
        }
        assert.deepEqual(later, [{IfThrow: 't1+'}])
    });

    it('a change by someone else to the saved record: rejects with a message, the lists reload, a retry passes', async () => {
        server = {IfBook: 'b1', changed: {IfBook: ['1']}};
        client.watch(['IfBook']);
        await client.get('IfBook', []);
        server.IfBook = 'b2'; // another client saved, no push yet

        await assert.rejects(client.set('IfBook', {update: {1: {name: 'x'}}}), /Someone else changed/);

        assert.deepEqual(events.map(e => e.changed), [['IfBook']]);
        assert.equal(sent.filter(([method]) => method === 'IfBook/changes')[0][1].sinceState, 'b1');

        await client.set('IfBook', {update: {1: {name: 'x'}}});
        assert.equal(setsOf('IfBook').at(-1).ifInState, 'b2')
    });

    it('a change by someone else to another record or a create: the lists reload and the sets are sent again with the new state', async () => {
        server = {IfContact: 'k1', changed: {IfContact: ['7']}};
        client.watch(['IfContact']);
        await client.get('IfContact', []);
        server.IfContact = 'k2'; // contact 7 changed elsewhere, no push yet

        await Promise.all([
            client.set('IfContact', {update: {6: {name: 'x'}}}),
            client.set('IfContact', {create: {n: {name: 'y'}}})
        ]);

        const sets = setsOf('IfContact');
        assert.deepEqual(sets.map(a => a.ifInState), ['k1', undefined, 'k2', undefined]);
        assert.equal(sets[3]['#ifInState'].path, '/newState', 'the second set chains on the first again');
        assert.equal(server.IfContact, 'k2++');
        // the read changes, then each own set that passed
        assert.deepEqual(events.map(e => e.states), [{IfContact: 'k2'}, {IfContact: 'k2+'}, {IfContact: 'k2++'}]);

        // refused every time: the user decides after MAX_RETRIES, no endless loop
        server.changed = {};
        let count = 0;
        const fetchOk = globalThis.fetch;
        globalThis.fetch = async (url, init) => {
            const calls = JSON.parse(init.body);
            if (calls.some(([method]) => method === 'IfContact/set')) {
                count++;
                return {ok: true, status: 200, json: async () => calls.map(([, , id]) => ['error', {type: 'stateMismatch'}, id])}
            }
            return fetchOk(url, init)
        };
        try {
            await assert.rejects(client.set('IfContact', {update: {6: {name: 'z'}}}), /Someone else changed/);
            assert.equal(count, 4, 'sent once and retried three times')
        } finally {
            globalThis.fetch = fetchOk
        }
    });

    it('others change another record again while the set is sent again: it is sent once more and passes (a busy type)', async () => {
        server = {IfComment: 'c1', changed: {IfComment: ['8']}};
        client.watch(['IfComment']);
        await client.get('IfComment', []);
        server.IfComment = 'c2'; // comment 8 changed elsewhere

        // the first resend is refused too: comment 8 changes again between the changes read and the set
        const fetchOk = globalThis.fetch;
        let resends = 0;
        globalThis.fetch = async (url, init) => {
            if (JSON.parse(init.body).some(([method]) => method === 'IfComment/set') && resends++ === 1) {
                server.IfComment = 'c3'
            }
            return fetchOk(url, init)
        };

        try {
            const {destroyed} = await client.set('IfComment', {destroy: ['9']});
            assert.equal(destroyed, undefined, 'the fake server answers no destroyed list');
            assert.deepEqual(setsOf('IfComment').map(a => a.ifInState), ['c1', 'c2', 'c3']);
            assert.equal(server.IfComment, 'c3+', 'saved once')
        } finally {
            globalThis.fetch = fetchOk
        }
    });

    it('a resend and a new set of the type in one request are two chains: each is checked from its own state', async () => {
        server = {IfLabel: 'l1', changed: {IfLabel: ['8']}};
        client.watch(['IfLabel']);
        await client.get('IfLabel', []);
        server.IfLabel = 'l2'; // label 8 changed elsewhere

        // the reload after the refusal saves another label: it joins the resend's request
        let added;
        const offOnce = client.on('stateChange', () => {
            offOnce();
            added = client.set('IfLabel', {update: {5: {name: 'n'}}})
        });

        const fetchOk = globalThis.fetch;
        let sets = 0;
        globalThis.fetch = async (url, init) => {
            // others change label 8 again just before the request with both sets
            JSON.parse(init.body).some(([method]) => method === 'IfLabel/set') && sets++ === 1 && (server.IfLabel = 'l3');
            return fetchOk(url, init)
        };

        try {
            await client.set('IfLabel', {destroy: ['9']});
            await added;
            const changes = sent.filter(([method]) => method === 'IfLabel/changes').map(([, args]) => args.sinceState);
            // both resends carry l3 on their own (no chain), so the second is refused by the first and read again
            assert.deepEqual(changes, ['l1', 'l2', 'l2', 'l3'], 'one read for the first refusal, then one per chain');
            assert.equal(server.IfLabel, 'l3++', 'both saved')
        } finally {
            globalThis.fetch = fetchOk
        }
    });

    it('a set chained on one with the caller\'s own refused state is not sent again, nor one naming an id of its request', async () => {
        server = {IfMixed: 'm1', changed: {IfMixed: ['9']}};
        client.watch(['IfMixed']);
        await client.get('IfMixed', []);
        server.IfMixed = 'm2';

        const results = await Promise.allSettled([
            client.set('IfMixed', {update: {1: {name: 'a'}}}),
            client.set('IfMixed', {update: {2: {name: 'b'}}, ifInState: 'stale'}),
            client.set('IfMixed', {update: {3: {name: 'c'}}})
        ]);

        assert.deepEqual(results.map(r => r.status), ['fulfilled', 'rejected', 'rejected']);
        assert.equal(server.IfMixed, 'm2+', 'only the first was sent again')

        server.IfMixed = 'm3';
        await assert.rejects(client.set('IfMixed', {update: {5: {book: '#newBook'}}}), /Someone else changed/);
        assert.equal(server.IfMixed, 'm3', 'a creation id of the old request would not resolve in a new one')
    });

    it('every Entity/get answer moves the state that is sent', async () => {
        server = {IfGroup: 'g1'};
        client.watch(['IfGroup']);
        await client.get('IfGroup', []);
        server.IfGroup = 'g1 new acl'; // e.g. an ACL change, no push

        await client.get('IfGroup', []);
        await client.set('IfGroup', {create: {n: {name: 'a'}}});
        assert.equal(setsOf('IfGroup')[0].ifInState, 'g1 new acl')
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
        server = {IfChain: 'c1', changed: {IfChain: ['2']}};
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

    it('late pushes of states own sets moved past fire no stateChange again', async () => {
        const session = client.session,
              state   = data => push.enqueue(new TextEncoder().encode('event: state\ndata: ' + JSON.stringify(data) + '\n\n'));

        server = {IfQuick: 'q1'};
        push   = null;
        client.session = {...session, eventSourceUrl: 'sse'};

        try {
            client.watch(['IfQuick']);
            await client.get('IfQuick', []);
            while (!push) {
                await new Promise(resolve => setTimeout(resolve, 5))
            }

            await client.set('IfQuick', {update: {1: {name: 'a'}}});
            await client.set('IfQuick', {update: {1: {name: 'b'}}});
            assert.deepEqual(events.map(e => e.states), [{IfQuick: 'q1+'}, {IfQuick: 'q1++'}]);

            // the pushes of both sets come after them: the first carries a state the second set moved past
            state({IfQuick: 'q1+'});
            state({IfQuick: 'q1++'});
            state({IfQuick: 'q1+++'});
            while (events.length < 3) {
                await new Promise(resolve => setTimeout(resolve, 5))
            }
            assert.deepEqual(events.map(e => e.states), [{IfQuick: 'q1+'}, {IfQuick: 'q1++'}, {IfQuick: 'q1+++'}],
                'only a newer state fires')
        } finally {
            client.stopPush();
            client.session = session
        }
    });

    it('a push state is not sent: an Entity/get answer gives the state, the push may carry an old ACL part', async () => {
        const session = client.session,
              state   = data => push.enqueue(new TextEncoder().encode('event: state\ndata: ' + JSON.stringify(data) + '\n\n')),
              changed = async count => {
                  while (events.length < count) {
                      await new Promise(resolve => setTimeout(resolve, 5))
                  }
              };

        server = {IfAclBook: 'a1'};
        push   = null;
        // watching a new type opens a new push connection, only with a session that has push
        client.session = {...session, eventSourceUrl: 'sse'};

        try {
            client.watch(['IfAclBook']);
            await client.get('IfAclBook', []);
            while (!push) {
                await new Promise(resolve => setTimeout(resolve, 5))
            }

            await client.set('IfAclBook', {create: {n: {name: 'a'}}});
            // the SSE process reports the own change with the ACL part it had before (GO core PushDispatcher)
            state({IfAclBook: 'a1+ old acl'});
            await changed(1);

            await client.set('IfAclBook', {update: {1: {name: 'b'}}});
            assert.equal(setsOf('IfAclBook').at(-1).ifInState, 'a1+', 'still the state of the own set');

            // the lists reload on the push
            await client.get('IfAclBook', []);

            // someone else changed it; the push of that, then the lists reload
            server.IfAclBook = 'a3';
            state({IfAclBook: 'a3 old acl'});
            await changed(2);
            await client.set('IfAclBook', {update: {1: {name: 'c'}}});
            assert.deepEqual(setsOf('IfAclBook').slice(-2).map(a => a.ifInState), ['a1++', 'a3'],
                'before the reload: the last known state, not the push\'s; refused, it is sent again with the state of the changes');

            server.IfAclBook = 'a4';
            await client.get('IfAclBook', []);
            await client.set('IfAclBook', {update: {1: {name: 'd'}}});
            assert.equal(setsOf('IfAclBook').at(-1).ifInState, 'a4', 'the state of the reload')
        } finally {
            client.stopPush();
            client.session = session
        }
    });

    it('a malformed set call rejects alone, the other calls of the request still answer', async () => {
        server = {IfOk: 'o1'};
        const results = await Promise.allSettled([client.call('IfOk/set', null), client.get('IfOk', [])]);
        assert.equal(results[1].status, 'fulfilled')
    })
});
