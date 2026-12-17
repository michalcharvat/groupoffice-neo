// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// LoginView safeRedirect(): where a password recovery link may send the browser after the new password is saved
// (User::sendRecoveryMail() writes "#recover/<hash>-<urlencoded redirect>"). Only this GroupOffice, http(s).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}    = await import('../src/jmap/Client.mjs'),
      {safeRedirect}       = await import('../apps/go/view/LoginView.mjs');

describe('LoginView safeRedirect()', () => {
    let location, baseUrl;

    before(() => {
        location = Object.getOwnPropertyDescriptor(globalThis, 'location');
        baseUrl  = client.baseUrl;
        Object.defineProperty(globalThis, 'location', {value: {href: 'https://go.example.com/groupoffice/views/neo/apps/go/'}, configurable: true});
        client.baseUrl = '/groupoffice/'
    });

    after(() => {
        location ? Object.defineProperty(globalThis, 'location', location) : delete globalThis.location;
        client.baseUrl = baseUrl
    });

    it('no redirect gives null', () => {
        assert.equal(safeRedirect(''), null);
        assert.equal(safeRedirect(undefined), null)
    });

    it('a URL of this installation, PHP-urlencoded, is decoded once', () => {
        assert.equal(safeRedirect(encodeURIComponent('https://go.example.com/groupoffice/index.php?x=a b').replace(/%20/g, '+')),
            'https://go.example.com/groupoffice/index.php?x=a%20b');
        assert.equal(safeRedirect('%2Fgroupoffice%2Fapi%2Foauth.php'), 'https://go.example.com/groupoffice/api/oauth.php')
    });

    it('another host, another installation path or another scheme is refused', () => {
        assert.equal(safeRedirect(encodeURIComponent('https://evil.example.com/groupoffice/')), null);
        assert.equal(safeRedirect(encodeURIComponent('//evil.example.com/groupoffice/')), null);
        assert.equal(safeRedirect(encodeURIComponent('https://go.example.com/other/')), null);
        assert.equal(safeRedirect(encodeURIComponent('javascript:alert(1)')), null);
        assert.equal(safeRedirect('%E0%A4%A'), null) // malformed escape
    })
});
