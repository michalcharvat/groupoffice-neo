// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {resolveRoute}            = await import('../src/links/linkTypes.mjs');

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
    // tab bar, main menu / launcher, "+" menu and badges read getShown(); routes (MainView.routeHash(), resolveRoute()) getAvailable()
    const ours  = list => list.map(m => m.name).filter(n => ['old', 'rpnew', 'other'].includes(n)),
          names = () => ours(ModuleRegistry.getShown());

    it('hides the tab, menu and "+" entry of a module another accessible module replaces', () => {
        as('go:rptest:old', 'go:rptest:new');
        assert.deepEqual(names(), ['rpnew']);
        assert.equal(ModuleRegistry.getShown().some(m => m.quickAdd?.text === 'Old'), false)
    });

    it('keeps the replaced module available: its route opens it (classic amd/tasks hid only the tab)', () => {
        as('go:rptest:old', 'go:rptest:new');
        assert.deepEqual(ours(ModuleRegistry.getAvailable()), ['old', 'rpnew']);
        assert.equal(resolveRoute('RpOld', 5), 'old/old/5')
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

    it('replaces also while the replacing module\'s own main view is not available to the user', () => {
        ModuleRegistry.register({package: 'rptest', name: 'hidden', capability: 'go:rptest:hidden', mainView: view, mainViewAvailable: () => false, replaces: ['rptest/old']});
        try {
            as('go:rptest:old', 'go:rptest:hidden');
            assert.deepEqual(names(), []);
            assert.deepEqual(ours(ModuleRegistry.getAvailable()), ['old'])
        } finally {
            ModuleRegistry.unregister('hidden')
        }
    });

    it('matches the replaced module by its folder, not its registry name', () => {
        as('go:rptest:old', 'go:rptest:new', 'go:rptest:other');
        assert.deepEqual(names(), ['other'])
    });
});
