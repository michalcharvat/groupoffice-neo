// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {t} = await import('../src/Translate.mjs');

describe('GO product name ($config product_name) in t()', () => {
    afterEach(() => {delete Neo.config.goProductName});

    it('replaces GroupOffice, Group-Office and {product_name}, like the classic t()', () => {
        Neo.config.goProductName = 'Acme Office';
        assert.equal(t('About GroupOffice'), 'About Acme Office');
        assert.equal(t('outside Group-Office.'), 'outside Acme Office.');
        assert.equal(t('a popup from {product_name}.'), 'a popup from Acme Office.')
    });

    it('takes a "$" in the name literally', () => {
        Neo.config.goProductName = 'A$$B';
        assert.equal(t('About GroupOffice'), 'About A$$B')
    });

    it('keeps the text without a product name', () => {
        assert.equal(t('About GroupOffice'), 'About GroupOffice')
    })
});
