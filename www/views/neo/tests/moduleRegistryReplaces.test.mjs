// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs');

describe('ModuleRegistry replaces', () => {
    let user, session;
    const view = () => Promise.resolve({default: class {}});

    before(() => {
        user = client.user; session = client.session;
        ModuleRegistry.register({
            package: 'rptest', name: 'old', capability: 'go:rptest:old', mainView: view,
            quickAdd: {text: 'Old', icon: 'add'}, routes: {RpOld: id => 'old/' + id},
            userSettings: {title: 'Old', panel: view}
        });
        // registered under another name than its folder, as amd/tasks ('amdtasks', folder 'tasks')
        ModuleRegistry.register({package: 'rptest', name: 'rpnew', module: 'new', capability: 'go:rptest:new', mainView: view, replaces: ['rptest/old']});
        ModuleRegistry.register({package: 'rptest', name: 'other', capability: 'go:rptest:other', mainView: view, replaces: ['rptest/new']})
    });
    after(() => {
        client.user = user; client.session = session;
        ['old', 'rpnew', 'other'].forEach(name => ModuleRegistry.unregister(name))
    });

    const as = (...caps) => {
        client.user    = {id: 9, isAdmin: false};
        client.session = {capabilities: Object.fromEntries(caps.map(cap => [cap, {mayRead: true}]))}
    };
    // tab bar, main menu, "+" menu and routes (MainView.routeHash(), resolveRoute()) all read getAvailable()
    const names = () => ModuleRegistry.getAvailable().map(m => m.name).filter(n => ['old', 'rpnew', 'other'].includes(n));

    it('hides the main view of a module another accessible module replaces', () => {
        as('go:rptest:old', 'go:rptest:new');
        assert.deepEqual(names(), ['rpnew']);
        assert.equal(ModuleRegistry.getAvailable().some(m => m.quickAdd?.text === 'Old'), false)
    });

    it('keeps the replaced module\'s settings cards and registry entry', async () => {
        as('go:rptest:old', 'go:rptest:new');
        const cards = await ModuleRegistry.loadSettingsPanels('userSettings');
        assert.equal(cards.filter(c => c.module.name === 'old').length, 1);
        assert.ok(ModuleRegistry.get('old'))
    });

    it('shows the module when the user has no access to the one replacing it', () => {
        as('go:rptest:old');
        assert.deepEqual(names(), ['old'])
    });

    it('matches the replaced module by its folder, not its registry name', () => {
        as('go:rptest:old', 'go:rptest:new', 'go:rptest:other');
        assert.deepEqual(names(), ['other'])
    });
});
