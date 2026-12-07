// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: LanguageCombo} = await import('../src/form/LanguageCombo.mjs');

describe('GO.form.LanguageCombo', () => {
    let saved;

    beforeEach(() => { saved = Neo.config.goLanguages; Neo.config.goLanguages = [['en', 'English'], ['nl', 'Nederlands']] });
    afterEach(() => { Neo.config.goLanguages = saved });

    it('a known code shows its language and submits the code', () => {
        const combo = Neo.create(LanguageCombo, {appName: 'test'});

        combo.value = 'nl';
        assert.equal(combo.value?.name, 'Nederlands');
        assert.equal(combo.getSubmitValue(), 'nl');
        combo.destroy()
    });

    it('a stored code the list lacks stays the value (classic combo), shown as the code', () => {
        const combo = Neo.create(LanguageCombo, {appName: 'test', name: 'tourLanguage'});

        combo.value = 'cs_CZ';
        assert.equal(combo.getSubmitValue(), 'cs_CZ');
        assert.equal(combo.value?.name, 'cs_CZ');
        // the option it added is selectable again after picking another language
        combo.value = 'en';
        combo.value = 'cs_CZ';
        assert.equal(combo.getSubmitValue(), 'cs_CZ');
        assert.equal(combo.store.items.filter(r => r.id === 'cs_CZ').length, 1);

        combo.value = null;
        assert.equal(combo.getSubmitValue(), null);
        combo.destroy()
    });
});
