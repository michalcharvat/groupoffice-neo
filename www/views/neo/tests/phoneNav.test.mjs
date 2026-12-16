// Run from www/views/neo: ../../node_modules/.bin/mocha tests/phoneNav.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {cleanPhoneNav, MAX_PHONE_NAV} = await import('../src/navigation/phoneNav.mjs');

describe('phone bottom bar modules (src/navigation/phoneNav.mjs)', () => {
    it('keeps names in order, without empty picks and duplicates, at most MAX_PHONE_NAV', () => {
        assert.equal(MAX_PHONE_NAV, 4);
        assert.deepEqual(cleanPhoneNav(['tasks', '', 'email', 'tasks', undefined, 'notes']), ['tasks', 'email', 'notes']);
        assert.deepEqual(cleanPhoneNav(['a', 'b', 'c', 'd', 'e']), ['a', 'b', 'c', 'd']);
        assert.deepEqual(cleanPhoneNav([]), []);
    });

    it('takes nothing stored as no list (the default applies)', () => {
        assert.equal(cleanPhoneNav(undefined), null);
        assert.equal(cleanPhoneNav('email'), null);
    });
});
