// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}                                      = await import('../src/jmap/Client.mjs'),
      {getState, setState, flushServerState, resetServerState} = await import('../src/State.mjs'),
      {default: TabbedFormDialog}                            = await import('../src/dialog/TabbedFormDialog.mjs');

describe('State on the server (GO.state.HttpProvider)', () => {
    let stored, calls, storageCalls, getAddon, call, session, user, fail;

    before(() => {
        const app = Neo.ns('Neo.worker.App', true);

        getAddon     = app.getAddon;
        call         = client.call;
        session      = client.session;
        user         = client.user;
        app.getAddon = async () => ({
            readLocalStorageItem  : async ({key}) => (storageCalls++, {value: stored[key] ?? null}),
            updateLocalStorageItem: async ({key, value}) => {storageCalls++; stored[key] = value}
        });
        client.call = async (method, args) => {
            calls.push({method, args});
            if (fail) {
                fail--;
                throw new Error('offline')
            }
            return {}
        }
    });

    after(() => {
        Neo.worker.App.getAddon = getAddon;
        client.call             = call;
        client.session          = session;
        client.user             = user
    });

    beforeEach(() => {
        stored = {};
        calls  = [];
        storageCalls = 0;
        fail   = 0;
        client.session = {userId: 2, neoState: []};
        client.user    = {id: 2}
    });

    it('prefers the session copy and falls back to localStorage', async () => {
        stored['state-user-2-a'] = '{"local":1}';
        stored['state-user-2-b'] = '{"local":2}';
        client.session.neoState = {a: '{"server":1}'};

        assert.deepEqual(await getState('a', 'w'), {server: 1});
        assert.deepEqual(await getState('b', 'w'), {local: 2});
    });

    it('writes both, sends once per name in one request', async () => {
        await setState('grid', {w: 1}, 'w');
        await setState('grid', {w: 2}, 'w');
        await setState('go-module-tabs-last-2', {tabs: []}, 'w');
        await setState('bad name', {x: 1}, 'w');

        assert.equal(stored['state-user-2-grid'], '{"w":2}');
        assert.equal(stored['state-go-module-tabs-last-2'], '{"tabs":[]}');
        assert.equal(stored['state-bad name'], '{"x":1}');
        assert.deepEqual(client.session.neoState, {grid: '{"w":2}'}, 'a new window reads the session copy');

        await flushServerState();
        assert.deepEqual(calls, [{method: 'core/Webclient/saveState', args: {state: {grid: '{"w":2}'}}}],
            'local-only and invalid names stay in this browser');
    });

    it('another login in the same browser does not read the local copy', async () => {
        stored['state-grid'] = '{"goui":1}';
        await setState('grid', {w: 1}, 'w');
        client.session = {userId: 3, neoState: {}};
        client.user    = {id: 3};

        assert.deepEqual(await getState('grid', 'w'), {}, 'nor the per-browser GOUI key');
        client.session = null;
        assert.deepEqual(await getState('grid', 'w'), {goui: 1}, 'without a user: the GOUI key');
    });

    it('reads and writes nothing while the worker switches accounts', async () => {
        stored['state-grid'] = '{"goui":1}';
        client.user = null;

        assert.deepEqual(await getState('grid', 'w'), {});
        await setState('grid', {w: 1}, 'w');
        assert.equal(storageCalls, 0);
        assert.deepEqual(calls, []);
    });

    it('reset keeps the per-user copies of other users', async () => {
        const {default: Preferences} = await import('../src/main/addon/Preferences.mjs'),
              keys = ['state-a', 'state-user-2-a', 'state-user-3-a', 'other'],
              data = Object.fromEntries(keys.map(k => [k, '1'])),
              orig = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

        Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: Object.assign(Object.create({
            removeItem: k => delete data[k]
        }), data)});

        try {
            // own enumerable keys of the stub are the stored items
            Preferences.prototype.clearState.call({}, {userId: 2});
            assert.deepEqual(Object.keys(data), ['state-user-3-a', 'other']);
        } finally {
            orig ? Object.defineProperty(globalThis, 'localStorage', orig) : delete globalThis.localStorage
        }
    });

    it('never sends a previous account\'s state', async () => {
        await setState('grid', {w: 1}, 'w');
        client.session = {userId: 3, neoState: {}};
        await flushServerState();
        assert.deepEqual(calls, []);

        // the next account's session before its user: nothing is queued for either
        await setState('grid', {w: 2}, 'w');
        await flushServerState();
        assert.deepEqual(calls, []);
    });

    it('keeps a queued value when a window opens a new session of the same user', async () => {
        client.session.neoState = {grid: '{"w":1}'};
        await setState('grid', {w: 2}, 'w');
        client.session = {userId: 2, neoState: {grid: '{"w":1}'}};

        assert.deepEqual(await getState('grid', 'w'), {w: 2}, 'the queued value, not the older server copy');
        await flushServerState();
        assert.equal(calls.length, 1);
        assert.equal(client.session.neoState.grid, '{"w":2}', 'the new session copy is updated');
    });

    it('queues a failed batch again for the next change', async () => {
        fail = 1;
        await setState('a', {v: 1}, 'w');
        await flushServerState();
        await setState('b', {v: 2}, 'w');
        await flushServerState();

        assert.deepEqual(calls[1].args, {state: {a: '{"v":1}', b: '{"v":2}'}});
    });

    it('removes the server copy of a value too long for it', async () => {
        client.session.neoState = {big: '{"old":1}'};
        await setState('big', {text: 'x'.repeat(70000)}, 'w');
        await flushServerState();

        assert.equal(client.session.neoState.big, undefined);
        assert.deepEqual(calls[0].args, {state: {big: null}});
        assert.equal((await getState('big', 'w')).text.length, 70000);
    });

    it('a failed reset does not stop later saves', async () => {
        fail = 1;
        await assert.rejects(resetServerState());
        await setState('grid', {w: 1}, 'w');
        await flushServerState();

        assert.equal(calls.length, 2);
    });

    it('reset drops the queue and the server state', async () => {
        await setState('grid', {w: 1}, 'w');
        await resetServerState();
        await flushServerState();

        assert.deepEqual(client.session.neoState, {});
        assert.deepEqual(calls, [{method: 'core/Webclient/saveState', args: {reset: true}}]);
    });
});

describe('GO.dialog.TabbedFormDialog formControllerUrl', () => {
    let legacy;

    before(() => legacy = client.legacy);
    after(() => client.legacy = legacy);

    const fakeDialog = (config, response) => {
        const posts = [],
              win   = {formControllerUrl: 'notes/note', submitAction: 'submit', remoteModelId: 0, ...config, posts};

        client.legacy = async (route, params) => {
            posts.push({route, params});
            if (response instanceof Error) {
                throw response
            }
            return response
        };
        win.save = TabbedFormDialog.prototype.save;
        return win
    };

    it('posts the changed values with the id and takes the new id', async () => {
        const win    = fakeDialog({}, {success: true, id: 12}),
              result = await win.save({name: 'A', done: true, off: false, empty: null, list: [1]}, {});

        assert.deepEqual(win.posts, [{route: 'notes/note/submit', params: {id: 0, name: 'A', done: 1, off: 0, empty: '', list: '[1]'}}]);
        assert.equal(win.remoteModelId, 12);
        assert.equal(result.id, 12);
    });

    it('posts every value of a new record, only the changes of an existing one', async () => {
        const win = fakeDialog({}, {success: true, id: 3});

        await win.save({name: 'A'}, {parentId: 7, name: 'A'});
        await win.save({name: 'B'}, {parentId: 7, name: 'B'});

        assert.deepEqual(win.posts.map(p => p.params), [{id: 0, parentId: 7, name: 'A'}, {id: 3, name: 'B'}]);
    });

    it('saves nothing itself without formControllerUrl', async () => {
        const win = fakeDialog({formControllerUrl: null}, {});

        assert.deepEqual(await win.save({name: 'A'}, {}), {});
        assert.deepEqual(win.posts, []);
    });

    it('open() loads the record into values', async () => {
        let created;
        const create = Neo.create;

        client.legacy = async (route, params) => ({data: {route, ...params}});
        Neo.create    = (cls, config) => created = config;

        try {
            class Sub {
                static config = {formControllerUrl: 'notes/note', loadAction: 'load'};
                static loadValues = TabbedFormDialog.loadValues
            }

            await TabbedFormDialog.open.call(Sub, {remoteModelId: 5, windowId: 'w'});
            assert.deepEqual(created.values, {route: 'notes/note/load', id: 5});

            await TabbedFormDialog.open.call(Sub, {values: {a: 1}});
            assert.deepEqual(created.values, {a: 1}, 'a new record is not loaded');
        } finally {
            Neo.create = create
        }
    });

});

describe('Client session: installed modules', () => {
    it('restoreSession() takes installedModules from core/Webclient/getState before login fires', async () => {
        const fetch = globalThis.fetch,
              get   = client.get,
              call  = client.call,
              session = client.session,
              user  = client.user;
        let atLogin;

        globalThis.fetch = async () => ({ok: true, status: 200, json: async () => ({userId: 2, capabilities: {}})});
        client.get       = async () => [{id: 2}];
        client.call      = async () => ({state: {a: '1'}, installedModules: ['go:sf:editorjs']});
        const off        = client.on('login', () => {atLogin = client.session.installedModules});

        try {
            await client.restoreSession();
            assert.deepEqual(atLogin, ['go:sf:editorjs']);
            assert.deepEqual(client.session.neoState, {a: '1'});

            client.call = async () => {throw new Error('offline')};
            await client.restoreSession();
            assert.deepEqual(client.session.installedModules, ['go:sf:editorjs'], 'the same user keeps the old copy');

            globalThis.fetch = async () => ({ok: true, status: 200, json: async () => ({userId: 3, capabilities: {}})});
            client.get       = async () => [{id: 3}];
            await client.restoreSession();
            assert.deepEqual(client.session.installedModules, [], 'another user does not get the old copy');
        } finally {
            off();
            globalThis.fetch = fetch;
            client.get       = get;
            client.call      = call;
            client.session   = session;
            client.user      = user
        }
    });
});
