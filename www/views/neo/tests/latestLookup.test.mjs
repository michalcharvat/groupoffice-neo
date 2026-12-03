// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {latestLookup} from '../src/util/latestLookup.mjs';

/**
 * @summary A promise with its resolve / reject.
 * @returns {{promise: Promise, resolve: Function, reject: Function}}
 */
function deferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej });
    return {promise, resolve, reject}
}

describe('latestLookup (async selection: only the current pick counts)', () => {
    it('Save waits only for the current pick, two lookups resolving out of order', async () => {
        const lookups = latestLookup(),
              first   = deferred(),
              second  = deferred(),
              applied = [];

        lookups.run(async isCurrent => { await first.promise; isCurrent() && applied.push('first'); return true });
        lookups.run(async isCurrent => { await second.promise; isCurrent() && applied.push('second'); return true });

        second.resolve();
        // the first (stale) lookup is still running: wait() must not hang on it
        const result = await lookups.wait();
        assert.deepEqual(result, {waited: true, ok: true});
        assert.deepEqual(applied, ['second']);

        first.resolve();
        await first.promise;
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(applied, ['second'], 'the stale lookup applies nothing');
        assert.deepEqual(await lookups.wait(), {waited: false, ok: true});
    });

    it('a dropped lookup (member cleared) is neither waited for nor current', async () => {
        const lookups = latestLookup(),
              never   = deferred();
        let current;

        lookups.run(isCurrent => { current = isCurrent; return never.promise });
        assert.equal(current(), true);
        lookups.drop();
        assert.equal(current(), false);
        assert.deepEqual(await lookups.wait(), {waited: false, ok: true});
    });

    it('the awaited lookup failing (rejected or false) gives ok false, a failure before the wait does not', async () => {
        const lookups = latestLookup(),
              failing = deferred();

        lookups.run(() => failing.promise);
        const waiting = lookups.wait();
        failing.reject(new Error('network'));
        assert.deepEqual(await waiting, {waited: true, ok: false});

        lookups.run(async () => false);
        assert.deepEqual(await lookups.wait(), {waited: true, ok: false});

        const done = lookups.run(async () => false);
        await done;
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(await lookups.wait(), {waited: false, ok: true});

        let alive = true;
        lookups.run(() => new Promise(() => {}));
        alive = false;
        assert.deepEqual(await lookups.wait(() => alive), {waited: false, ok: true}, 'a destroyed dialog stops waiting');
    });

    it('a Save already waiting on A moves to B when B is picked (B fails first, A succeeds later)', async () => {
        const lookups = latestLookup(),
              first   = deferred(),
              second  = deferred();

        lookups.run(() => first.promise);
        const waiting = lookups.wait();
        lookups.run(() => second.promise);
        second.reject(new Error('network'));
        assert.deepEqual(await waiting, {waited: true, ok: false}, 'B decides, without waiting for A');
        first.resolve(true);
    });

    it('a clear or a closed dialog wakes a waiting Save', async () => {
        const lookups = latestLookup();
        let alive = true;

        lookups.run(() => new Promise(() => {}));
        const cleared = lookups.wait();
        lookups.drop();
        assert.deepEqual(await cleared, {waited: true, ok: true});

        lookups.run(() => new Promise(() => {}));
        const closing = lookups.wait(() => alive);
        alive = false;
        lookups.drop();
        assert.deepEqual(await closing, {waited: true, ok: true}, 'submit() then sees isDestroyed and stops');
    });

    it('B failing at once while a Save waits on A stops the Save', async () => {
        const lookups = latestLookup(),
              first   = deferred();

        lookups.run(() => first.promise);
        const sync = lookups.wait();
        lookups.run(() => false);
        assert.deepEqual(await sync, {waited: true, ok: false});

        const pending = deferred();
        lookups.run(() => pending.promise);
        const thrown = lookups.wait();
        lookups.run(() => { throw new Error('boom') });
        assert.deepEqual(await thrown, {waited: true, ok: false});
        first.resolve(true);
        pending.resolve(true);
    });

    it('a clear in the same turn as A failing lets the Save go through', async () => {
        const lookups = latestLookup(),
              first   = deferred(),
              started = lookups.run(() => first.promise),
              waiting = lookups.wait();

        started.then(() => lookups.drop());
        first.resolve(false);
        assert.deepEqual(await waiting, {waited: true, ok: true});
    });

    it('a wait() that start() itself triggers waits for that lookup', async () => {
        const lookups = latestLookup(),
              pending = deferred();
        let waiting;

        lookups.run(() => { waiting = lookups.wait(); return pending.promise });
        pending.resolve(false);
        assert.deepEqual(await waiting, {waited: true, ok: false});
    })
});
