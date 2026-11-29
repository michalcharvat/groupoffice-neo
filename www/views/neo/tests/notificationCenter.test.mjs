// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: notificationCenter} = await import('../src/alerts/NotificationCenter.mjs');

describe('GO notificationCenter.show()', () => {
    afterEach(() => ['w1', 'w2', 'w3'].forEach(id => notificationCenter.detach(id)));

    it('opens the area of the main view that attached last', () => {
        const opened = [];

        notificationCenter.attach('w1', () => opened.push('w1'));
        notificationCenter.attach('w2', () => opened.push('w2'));
        assert.equal(notificationCenter.show(), true);
        assert.deepEqual(opened, ['w2']);

        notificationCenter.detach('w2');
        notificationCenter.show();
        assert.deepEqual(opened, ['w2', 'w1'])
    });

    it('returns false without a main view that can open it', () => {
        assert.equal(notificationCenter.show(), false);
        notificationCenter.attach('w3');
        assert.equal(notificationCenter.show(), false)
    })
});
