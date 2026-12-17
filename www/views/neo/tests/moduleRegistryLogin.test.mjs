// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// ModuleRegistry at login (apps/go/view/Viewport.mjs, LoginView.mjs): login panels of authenticators,
// onLogin() and main view extensions; one broken module must not stop the login of the others.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: shared}         = await import('../src/ModuleRegistry.mjs');

// a registry of its own: init() runs every onLogin(), also of modules other test files registered in this process
const ModuleRegistry = new shared.constructor();

describe('ModuleRegistry at login', () => {
    const names = ['lrOtp', 'lrGood', 'lrBroken', 'lrNoAccess'];
    let session, errors, errorLog;

    beforeEach(() => {
        session        = client.session;
        client.session = {capabilities: {'go:community:lrgood': {mayRead: true}}};
        errors         = [];
        errorLog       = console.error;
        console.error  = msg => errors.push(msg)
    });

    afterEach(() => {
        names.forEach(name => ModuleRegistry.unregister(name));
        client.session = session;
        console.error  = errorLog
    });

    it('getLoginPanel() finds the login step of an authenticator in any module, null for an unknown one', () => {
        const otpPanel = () => import('../src/Translate.mjs');

        ModuleRegistry.register({name: 'lrOtp', loginPanels: {otpauthenticator: otpPanel}});

        assert.equal(ModuleRegistry.getLoginPanel('otpauthenticator'), otpPanel);
        assert.equal(ModuleRegistry.getLoginPanel('unknown'), null)
    });

    it('init() runs every onLogin(), also after one that throws or rejects', async () => {
        const ran = [];

        ModuleRegistry.register({name: 'lrBroken', onLogin: () => {
            throw new Error('sync')
        }});
        ModuleRegistry.register({name: 'lrNoAccess', onLogin: async () => {
            throw new Error('async')
        }});
        ModuleRegistry.register({name: 'lrGood', onLogin: async () => ran.push('good')});

        await ModuleRegistry.init();

        assert.deepEqual(ran, ['good']);
        assert.deepEqual(errors.sort(), ['Module lrBroken onLogin', 'Module lrNoAccess onLogin'])
    });

    it('loadMainViewExtensions() gives the classes of accessible modules and leaves out one that fails to load', async () => {
        class Extension {}

        ModuleRegistry.register({name: 'lrGood', mainViewExtension: async () => ({default: Extension})});
        ModuleRegistry.register({name: 'lrBroken', mainViewExtension: async () => {
            throw new Error('404')
        }});
        // no capability for it: not loaded at all
        ModuleRegistry.register({name: 'lrNoAccess', capability: 'go:community:lrnoaccess', mainViewExtension: async () => {
            throw new Error('must not load')
        }});

        assert.deepEqual(await ModuleRegistry.loadMainViewExtensions(), [Extension]);
        assert.deepEqual(errors, ['mainViewExtension of lrBroken'])
    });
});
