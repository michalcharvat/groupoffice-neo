// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Module `poll` (ExtJS GO.checker.registerRequest()): src/alerts/Reminders.mjs runs it on its checker timer,
// e.g. files/notification/unsent, which mails the folder change notifications.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {default: reminders}      = await import('../src/alerts/Reminders.mjs');

describe('module poll on the checker timer', () => {
    let user, legacy, hasCapability, calls, warn;

    beforeEach(() => {
        user = client.user; legacy = client.legacy; hasCapability = client.hasCapability; warn = console.warn;
        calls = [];
        client.legacy = async route => {
            calls.push(route);
            return {results: []}
        };
        client.hasCapability = cap => cap !== 'go:pt:denied';
        console.warn = () => {};
        client.user = {id: 77}
    });

    afterEach(() => {
        reminders.stop();
        ['pollok', 'pollbroken', 'polldenied'].forEach(name => ModuleRegistry.unregister(name));
        client.user = user; client.legacy = legacy; client.hasCapability = hasCapability; console.warn = warn
    });

    it('runs the poll of accessible modules only, a failing one does not stop the others', async () => {
        let ok = 0, denied = 0;

        ModuleRegistry.register({package: 'pt', name: 'pollbroken', poll: () => { throw new Error('boom') }});
        ModuleRegistry.register({package: 'pt', name: 'polldenied', capability: 'go:pt:denied', poll: () => denied++});
        ModuleRegistry.register({package: 'pt', name: 'pollok', poll: () => ok++});

        reminders.start();
        await new Promise(resolve => setTimeout(resolve));

        assert.equal(ok, 1);
        assert.equal(denied, 0);
        assert.ok(calls.includes('reminder/store'), 'reminders still load')
    });

    it('skips a poll whose previous request is still running', async () => {
        let runs = 0, finish;

        ModuleRegistry.register({package: 'pt', name: 'pollok', poll: () => (runs++, new Promise(resolve => finish = resolve))});

        reminders.start();
        await reminders.check();
        assert.equal(runs, 1, 'second check while the first poll runs');

        finish();
        await new Promise(resolve => setTimeout(resolve));
        await reminders.check();
        assert.equal(runs, 2)
    });

    it('files polls files/notification/unsent (FileBrowser.js registerRequest)', async () => {
        await import('../../../modules/files/views/neo/Index.mjs');

        const files = ModuleRegistry.get('files');

        assert.equal(typeof files.poll, 'function');
        await files.poll();
        assert.deepEqual(calls, ['files/notification/unsent'])
    });
});
