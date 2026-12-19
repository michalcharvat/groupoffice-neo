// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Badges (GO.mainLayout.setNotification()): module counts in the header, counted on start, on pushed changes and after own sets.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {default: badges}         = await import('../src/Badges.mjs');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe('Badges', () => {
    let saved, watched, counts, changes, off;

    beforeEach(() => {
        saved   = {user: client.user, get: client.get, watch: client.watch};
        watched = [];
        counts  = {inbox: 0, other: 0};
        changes = [];
        client.user  = {id: 1};
        client.get   = async () => ({list: []});
        client.watch = types => watched.push(...types);
        ModuleRegistry.register({name: 'inbox', mainView: () => null, badge: {entities: ['BadgeItem'], count: async () => ++counts.inbox}});
        ModuleRegistry.register({name: 'other', mainView: () => null, badge: {count: async () => (++counts.other, 0)}});
        off = badges.onChange(change => changes.push(change))
    });

    afterEach(() => {
        off();
        badges.stop();
        ['inbox', 'other'].forEach(name => ModuleRegistry.unregister(name));
        Object.assign(client, saved)
    });

    it('counts every shown module once on start, watches their entities, and start() again is a no-op', async () => {
        badges.start();
        badges.start();
        await tick();
        await tick();

        assert.deepEqual(watched, ['BadgeItem']);
        assert.deepEqual(counts, {inbox: 1, other: 1});
        assert.equal(badges.get('inbox'), 1);
        assert.equal(badges.get('other'), 0);
        assert.deepEqual(changes, [{name: 'inbox', count: 1}])
    });

    it('counts a module again when one of its entities changes, not on other entities', async () => {
        badges.start();
        await tick();
        await tick();

        client.fire('stateChange', {changed: ['Unrelated']});
        await tick();
        assert.equal(counts.inbox, 1);

        client.fire('stateChange', {changed: ['BadgeItem']});
        await tick();
        assert.equal(badges.get('inbox'), 2)
    });

    it('counts once per own set: by the stateChange the client fires for it, not by its change event too', async () => {
        badges.start();
        await tick();
        await tick();

        // the client fires change, then stateChange for an own set (Client #followOwnSet())
        client.fire('change', {entity: 'BadgeItem', changes: {}});
        await tick();
        assert.equal(counts.inbox, 1);

        client.fire('stateChange', {changed: ['BadgeItem'], states: {BadgeItem: 'b2'}});
        await tick();
        assert.equal(badges.get('inbox'), 2)
    });

    it('a refresh while counting counts once more after it, not twice in parallel', async () => {
        const resolvers = [];
        let running = 0, max = 0;
        badges.start();
        await tick();
        await tick();

        ModuleRegistry.get('inbox').badge.count = () => new Promise(resolve => {
            max = Math.max(max, ++running);
            resolvers.push(value => (running--, resolve(value)))
        });

        const first = badges.refresh('inbox'), second = badges.refresh('inbox'), third = badges.refresh('inbox');
        await tick();
        assert.equal(resolvers.length, 1);
        resolvers[0](5);
        await tick();
        // the calls made while counting give one more count, with the newer value
        assert.equal(resolvers.length, 2);
        resolvers[1](7);
        await Promise.all([first, second, third]);

        assert.equal(max, 1);
        assert.equal(resolvers.length, 2);
        assert.equal(badges.get('inbox'), 7)
    });

    it('logout clears the counts and drops a count that arrives after it', async () => {
        let release;
        badges.start();
        await tick();
        await tick();
        assert.equal(badges.get('inbox'), 1);

        ModuleRegistry.get('inbox').badge.count = () => new Promise(resolve => release = () => resolve(9));
        const pending = badges.refresh('inbox');
        client.fire('logout');
        release();
        await pending;

        assert.equal(badges.get('inbox'), 0);
        assert.deepEqual(changes.at(-1), {name: 'inbox', count: 0})
    });

    it('a failing count keeps the old count and is logged', async () => {
        badges.start();
        await tick();
        await tick();

        const warn = console.warn, warned = [];
        console.warn = (...args) => warned.push(args[0]);
        ModuleRegistry.get('inbox').badge.count = async () => {
            throw new Error('offline')
        };

        try {
            await badges.refresh('inbox')
        } finally {
            console.warn = warn
        }

        assert.deepEqual(warned, ['Badge of inbox']);
        assert.equal(badges.get('inbox'), 1)
    });

    it('set() takes a count from the module (mail check), text() shows 99+ above 99, a listener error does not stop it', () => {
        const error = console.error;
        console.error = () => {};
        const offBroken = badges.onChange(() => {
            throw new Error('broken listener')
        }), after = [], offAfter = badges.onChange(change => after.push(change));

        try {
            badges.set('inbox', '3');
            badges.set('inbox', 3);
            assert.equal(badges.text('inbox'), '3');
            badges.set('inbox', 120);
            assert.equal(badges.text('inbox'), '99+');
            badges.set('inbox', -1);
            assert.equal(badges.text('inbox'), '')
        } finally {
            offBroken();
            offAfter();
            console.error = error
        }

        const expected = [{name: 'inbox', count: 3}, {name: 'inbox', count: 120}, {name: 'inbox', count: 0}];

        assert.deepEqual(changes, expected);
        // a listener after the broken one still hears every change
        assert.deepEqual(after, expected)
    });

    it('does not count without a logged-in user', async () => {
        client.user = null;
        badges.start();
        await badges.refresh('inbox');
        assert.deepEqual(counts, {inbox: 0, other: 0})
    });
});
