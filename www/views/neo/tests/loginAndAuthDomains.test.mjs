// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {passwordChangeData} = await import('../src/login/ForcePasswordChangePanel.mjs');

describe('ForcePasswordChangePanel passwordChangeData()', () => {
    it('sends the new password once confirmed', () => {
        assert.deepEqual(passwordChangeData({password: 'n3w', confirmPassword: 'n3w'}), {password: 'n3w'});
    });

    it('sends nothing when the confirmation differs', () => {
        assert.equal(passwordChangeData({password: 'n3w', confirmPassword: 'n3W'}), null);
    });
});

const {default: client}              = await import('../src/jmap/Client.mjs'),
      {default: AuthenticationPanel} = await import('../src/systemsettings/AuthenticationPanel.mjs');

describe('AuthenticationPanel default domain', () => {
    // number fields register their disabled characters with the main thread
    let domEvents;

    let session;

    before(() => {
        // a session of another test must not give the panel domains
        session        = client.session;
        client.session = null;
        domEvents      = Neo.main.DomEvents;
        Neo.main.DomEvents = {registerDisabledInputChars: () => {}, unregisterDisabledInputChars: () => {}}
    });
    after(() => {
        Neo.main.DomEvents = domEvents;
        client.session     = session
    });

    it('shows the domain choices once an authenticator has domains, and hides them again', () => {
        const panel  = Neo.create(AuthenticationPanel, {appName: 'test'}),
              domain = panel.getReference('domain');

        try {
            assert.equal(domain.hidden, true);

            // not rendered: hide() / show() would update the parent's vdom
            [domain, panel.getReference('domainHint')].forEach(c => c.hide = c.show = () => {});

            client.fire('authDomains', {domains: ['example.test']});
            assert.equal(domain.hidden, false);
            assert.equal(panel.getReference('domainHint').hidden, false);
            assert.deepEqual(domain.store.items.map(r => r.id), ['', 'example.test']);

            client.fire('authDomains', {domains: []});
            assert.equal(domain.hidden, true);
        } finally {
            panel.destroy()
        }

        // destroy() removed the listener
        let called = false;
        panel.setDomains = () => called = true;
        client.fire('authDomains', {domains: ['x.test']});
        assert.equal(called, false);
    });
});
