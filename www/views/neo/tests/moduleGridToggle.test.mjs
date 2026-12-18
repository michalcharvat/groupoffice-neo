// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// System settings → Modules, a tile's Disable / Enable / Install (GO.modules.SystemSettingsModuleGrid.toggle(),
// classic SystemSettingsModuleGrid): which request reaches the server for a refactored, a not installed and a legacy
// module, and that a module which becomes usable shows its permissions. (The e2e can't click it on go-cards: the
// module change reloads the page while GO rebuilds its cache.)
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}                   = await import('../src/jmap/Client.mjs'),
      {default: SystemSettingsModuleGrid} = await import('../src/modules/SystemSettingsModuleGrid.mjs');

describe('SystemSettingsModuleGrid toggle()', () => {
    let calls, saved;

    beforeEach(() => {
        calls = [];
        saved = {set: client.set, call: client.call, legacy: client.legacy};
        client.set    = async (entity, args) => {calls.push(['set', entity, args]); return {}};
        client.call   = async (method, args) => {calls.push(['call', method, args]); return {list: [{id: '42'}]}};
        client.legacy = async (route, args) => {calls.push(['legacy', route, args]); return {id: 'legacy-7'}}
    });

    afterEach(() => Object.assign(client, saved));

    const toggle = async record => {
        const rights = [];
        let job;
        const grid = {isDestroyed: false, busy: (r, fn) => job = fn(), showRights: (id, r) => rights.push([id, r])};

        SystemSettingsModuleGrid.prototype.toggle.call(grid, record);
        await job;
        return rights
    };

    it('disables an enabled refactored module with Module/set, no permissions dialog', async () => {
        const rights = await toggle({isRefactored: true, id: '3', enabled: true, sort_order: '5', name: 'bookmarks', package: 'community'});

        assert.deepEqual(calls, [['set', 'Module', {update: {3: {enabled: false, sort_order: 5}}}]]);
        assert.deepEqual(rights, [])
    });

    it('enables a disabled refactored module and asks its permissions', async () => {
        const rights = await toggle({isRefactored: true, id: '3', enabled: false, sort_order: null, rights: ['mayManage']});

        assert.deepEqual(calls, [['set', 'Module', {update: {3: {enabled: true, sort_order: 0}}}]]);
        assert.deepEqual(rights, [['3', ['mayManage']]])
    });

    it('installs a module that has no id yet with Module/install, then asks its permissions', async () => {
        const rights = await toggle({isRefactored: true, id: null, enabled: false, name: 'bookmarks', package: 'community'});

        assert.deepEqual(calls, [['call', 'Module/install', {name: 'bookmarks', package: 'community'}]]);
        assert.deepEqual(rights, [['42', []]])
    });

    it('switches a legacy module through modules/module/update', async () => {
        const rights = await toggle({isRefactored: false, id: 9, enabled: false, name: 'projects2'});

        assert.deepEqual(calls, [['legacy', 'modules/module/update', {id: 'projects2', enabled: 'true'}]]);
        assert.deepEqual(rights, [['legacy-7', []]])
    })
});
