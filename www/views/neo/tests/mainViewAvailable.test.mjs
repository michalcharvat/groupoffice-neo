// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {loadClassicApps}         = await import('../src/classicApps.mjs');

describe('ModuleRegistry mainViewAvailable', () => {
    let user, session, hookCalls = 0;

    before(() => {
        user = client.user; session = client.session;
        ModuleRegistry.register({
            name: 'mvtest', package: 'test', capability: 'go:test:mvtest',
            mainView         : () => Promise.resolve({default: class {}}),
            mainViewAvailable: () => client.isAdmin,
            quickAdd         : {text: 'Test', icon: 'add'},
            onMainView       : () => hookCalls++,
            userSettings     : {title: 'User', panel: () => Promise.resolve({default: class {}})},
            systemSettings   : {title: 'System', panel: () => Promise.resolve({default: class {}})}
        })
    });
    after(() => { client.user = user; client.session = session; ModuleRegistry.unregister('mvtest') });

    const as = isAdmin => { client.user = {id: 9, isAdmin}; client.session = {capabilities: {'go:test:mvtest': {mayRead: true}}} };
    const hasMainView = () => ModuleRegistry.getAvailable().some(m => m.name === 'mvtest');
    // the header "+" menu and the #mvtest route (MainView.routeHash() → "Not found") use getAvailable()
    const quickAdds = () => ModuleRegistry.getAvailable().filter(m => m.quickAdd && m.name === 'mvtest').length;
    const cards = async key => (await ModuleRegistry.loadSettingsPanels(key)).filter(c => c.module.name === 'mvtest').length;

    it('leaves the main view out for a plain user but keeps the settings cards', async () => {
        as(false);
        assert.equal(hasMainView(), false);
        assert.equal(quickAdds(), 0);
        hookCalls = 0;
        ModuleRegistry.callHook('onMainView', {});
        assert.equal(hookCalls, 1);
        assert.equal(await cards('userSettings'), 1);
        assert.equal(await cards('systemSettings'), 1);
        assert.equal(ModuleRegistry.hasSettingsPanels('systemSettings'), true)
    });

    it('does not offer the hidden main view as a classic app', async () => {
        as(false);
        const call = client.call;
        client.call = async () => ({list: [{package: 'test', name: 'mvtest', route: 'mvtest'}, {package: 'test', name: 'other', route: 'other'}]});
        try {
            assert.deepEqual((await loadClassicApps()).map(app => app.name), ['other'])
        } finally {
            client.call = call
        }
    });

    it('lists the main view for an administrator', async () => {
        as(true);
        assert.equal(hasMainView(), true);
        assert.equal(quickAdds(), 1);
        assert.equal(await cards('userSettings'), 1)
    });
});
