// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// ModuleRegistry.mayManage() / permissionLevel(): the one module management rule of neo modules.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {LEVEL_MANAGE, LEVEL_READ} = await import('../src/Acl.mjs');

describe('ModuleRegistry module rights', () => {
    let session, user;

    const as = (isAdmin, capabilities) => {
        client.user    = {isAdmin};
        client.session = {capabilities}
    };

    beforeEach(() => {
        session = client.session;
        user    = client.user
    });

    afterEach(() => {
        client.session = session;
        client.user    = user
    });

    it('a user manages with the mayManage right only', () => {
        as(false, {'go:amd:flags': {mayRead: true, mayManage: true}, 'go:amd:ports': {mayRead: true, mayManage: false}});

        assert.equal(ModuleRegistry.mayManage('amd', 'flags'), true);
        assert.equal(ModuleRegistry.mayManage('amd', 'ports'), false);
        assert.equal(ModuleRegistry.permissionLevel('amd', 'flags'), LEVEL_MANAGE);
        assert.equal(ModuleRegistry.permissionLevel('amd', 'ports'), LEVEL_READ)
    });

    it('an administrator manages an available module, also one without a mayManage right', () => {
        as(true, {'go:legacy:summary': {mayRead: true}});

        assert.equal(ModuleRegistry.mayManage('legacy', 'summary'), true);
        assert.equal(ModuleRegistry.permissionLevel('legacy', 'summary'), LEVEL_MANAGE)
    });

    it('nobody manages a module the session has no capability for', () => {
        as(true, {});

        assert.equal(ModuleRegistry.mayManage('amd', 'flags'), false);
        assert.equal(ModuleRegistry.permissionLevel('amd', 'flags'), 0);

        as(false, {'go:amd:flags': {mayRead: false, mayManage: false}});

        assert.equal(ModuleRegistry.permissionLevel('amd', 'flags'), 0)
    });

    it('works without a session', () => {
        client.session = null;
        client.user    = null;

        assert.equal(ModuleRegistry.mayManage('amd', 'flags'), false);
        assert.equal(ModuleRegistry.permissionLevel('amd', 'flags'), 0)
    })
});
