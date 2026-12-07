// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}                   = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry, folderOf} = await import('../src/ModuleRegistry.mjs'),
      {loadClassicApps}                   = await import('../src/classicApps.mjs');

describe('ModuleRegistry module folder', () => {
    let user, session;
    const view = () => Promise.resolve({default: class {}});

    before(() => {
        user = client.user; session = client.session;
        // amd/tasks registers as 'amdtasks': community/tasks owns the name 'tasks'
        ModuleRegistry.register({package: 'community', name: 'tasks', capability: 'go:community:tasks', mainView: view});
        ModuleRegistry.register({package: 'amd', name: 'amdtasks', module: 'tasks', capability: 'go:amd:tasks', mainView: view});
        ModuleRegistry.register({package: 'amd', name: 'nofolder', capability: 'go:amd:nofolder', mainView: view})
    });
    after(() => {
        client.user = user; client.session = session;
        ['tasks', 'amdtasks', 'nofolder'].forEach(name => ModuleRegistry.unregister(name))
    });

    const as = (...caps) => {
        client.user    = {id: 9, isAdmin: false};
        client.session = {capabilities: Object.fromEntries(caps.map(cap => [cap, {mayRead: true}]))}
    };
    const names = () => ModuleRegistry.getAvailable().map(m => m.name);

    it('takes the folder from the module config, else the name', () => {
        assert.equal(folderOf(ModuleRegistry.get('amdtasks')), 'tasks');
        assert.equal(folderOf(ModuleRegistry.get('tasks')), 'tasks')
    });

    it('sorts a module registered under another name by its folder\'s entry point', () => {
        as('go:community:tasks', 'go:amd:tasks', 'go:amd:nofolder');
        ModuleRegistry.sortByEntryPoints([
            'go/modules/amd/tasks/views/neo/Index.mjs?v=1',
            'go/modules/amd/nofolder/views/neo/Index.mjs?v=1',
            'go/modules/community/tasks/views/neo/Index.mjs?v=1'
        ]);
        assert.deepEqual(names().filter(n => ['tasks', 'amdtasks', 'nofolder'].includes(n)), ['amdtasks', 'nofolder', 'tasks'])
    });

    it('does not list a module registered under another name as a classic app', async () => {
        as('go:amd:tasks');
        const call = client.call;
        client.call = async () => ({list: [{package: 'amd', name: 'tasks', route: 'tasks'}, {package: 'amd', name: 'other', route: 'other'}]});
        try {
            assert.deepEqual((await loadClassicApps()).map(app => app.name), ['other'])
        } finally {
            client.call = call
        }
    });
});
