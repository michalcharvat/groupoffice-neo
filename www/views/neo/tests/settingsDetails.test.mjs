// Run from www/views/neo: ../../node_modules/.bin/mocha tests/settingsDetails.test.mjs
// Settings details of the core member diff (docs/neo-core-member-diff.md): capital after punctuation in the
// HTML editor, the PDF font and translation spreadsheet of System settings → General, the hint of
// "Show confirmation dialog on move" and the debug mode warning on the login screen.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {punctuationKey}             = await import('../src/main/htmlEditorKeys.mjs'),
      {default: client}            = await import('../src/jmap/Client.mjs'),
      {default: GeneralPanel, PDF_FONTS} = await import('../src/systemsettings/GeneralPanel.mjs');

/**
 * Types keys into a fresh punctuationKey() state
 * @returns {String} the text as the editor ends up with it (Enter as "\n")
 */
function type(keys, state = {capNext: true, lastKey: null}) {
    return keys.map(key => typeof key === 'string' ? {key} : key).map(e => {
        const capital = punctuationKey(state, e);
        return e.key === 'Shift' ? '' : capital ?? (e.key === 'Enter' ? '\n' : e.key)
    }).join('')
}

describe('punctuationKey() (user setting "Capital after punctuation")', () => {
    it('capitalizes the first letter, after ". ", "! ", "? " and after Enter', () => {
        assert.equal(type([...'hi. yes! ok? no']), 'Hi. Yes! Ok? No');
        assert.equal(type(['a', 'Enter', 'b']), 'A\nB');
    });

    it('leaves letters after a comma, a dot without space and in the middle of words', () => {
        assert.equal(type([...'hi, there.com x']), 'Hi, there.com x');
    });

    it('lets shortcuts pass and ignores Shift', () => {
        const state = {capNext: true, lastKey: null};

        assert.equal(punctuationKey(state, {key: 'a', ctrlKey: true}), null);
        assert.equal(state.capNext, true, 'a shortcut changes nothing');
        assert.equal(type([...'a. ', 'Shift', 'B'], state), 'A. B');
        // Ctrl+Enter saves, it adds no line: the next letter stays small
        const typed = {capNext: false, lastKey: 'x'};
        punctuationKey(typed, {key: 'Enter', ctrlKey: true});
        assert.equal(punctuationKey(typed, {key: 'y'}), null);
    });
});

describe('System settings → General', () => {
    let session, domEvents;

    before(() => {
        session   = client.session;
        domEvents = Neo.main.DomEvents;
        Neo.main.DomEvents = {registerDisabledInputChars: () => {}, unregisterDisabledInputChars: () => {}}
    });
    after(() => {
        client.session     = session;
        Neo.main.DomEvents = domEvents
    });

    it('offers the PDF fonts of core Settings::$pdfFont, Automatic first', () => {
        const panel = Neo.create(GeneralPanel, {appName: 'test'});

        try {
            const field = panel.down({name: 'settings.pdfFont'});

            assert.ok(field, 'pdfFont field');
            assert.deepEqual(field.store.items.map(r => r.id), PDF_FONTS().map(([id]) => id));
            assert.equal(PDF_FONTS()[0][0], '');
            assert.ok(PDF_FONTS().some(([id]) => id === 'kozgopromedium'));
        } finally {
            panel.destroy()
        }
    });

    it('shows the translation spreadsheet button only with the dev module', () => {
        client.session = {capabilities: {}};
        let panel = Neo.create(GeneralPanel, {appName: 'test'});
        assert.equal(panel.getReference('exportLanguage').hidden, true);
        panel.destroy();

        client.session = {capabilities: {'go:community:dev': {}}};
        panel = Neo.create(GeneralPanel, {appName: 'test'});
        assert.equal(panel.getReference('exportLanguage').hidden, false);
        panel.destroy();
    });

    it('exports the chosen language and downloads the blob', async () => {
        const panel = Neo.create(GeneralPanel, {appName: 'test', windowId: 'w1'}),
              calls = [], downloads = [],
              call  = client.call,
              Main  = Neo.Main;

        client.call = async (method, params) => (calls.push([method, params]), {blobId: 'blob 1'});
        Neo.Main = {...Main, importAddon: async () => {}};
        const addon    = Neo.ns('GO.main.addon.Download', true),
              download = addon.download;

        addon.download = data => downloads.push(data);
        panel.getSetting = async key => key === 'language' ? 'nl' : null;

        try {
            await panel.exportLanguage();

            assert.deepEqual(calls, [['community/dev/Language/export', {language: 'nl'}]]);
            assert.equal(downloads.length, 1);
            assert.match(downloads[0].url, /download\.php\?blob=blob%201$/);
            assert.equal(panel.isLoading, false);
        } finally {
            client.call    = call;
            Neo.Main       = Main;
            addon.download = download;
            panel.destroy()
        }
    });
});

describe('My account → Look & feel', () => {
    it('explains "Show confirmation dialog on move" with a hint below it', async () => {
        const {default: LookAndFeelPanel} = await import('../src/usersettings/LookAndFeelPanel.mjs'),
              domEvents = Neo.main.DomEvents;

        Neo.main.DomEvents = {registerDisabledInputChars: () => {}, unregisterDisabledInputChars: () => {}};

        const panel = Neo.create(LookAndFeelPanel, {appName: 'test'});

        try {
            const check = panel.down({name: 'confirmOnMove'}),
                  items = Neo.getComponent(check.parentId).items,
                  next  = items[items.indexOf(check) + 1];

            assert.ok(next.cls.includes('go-field-hint'));
            assert.equal(next.text, 'When this is on and items are moved by dragging, confirmation is requested');
        } finally {
            panel.destroy();
            Neo.main.DomEvents = domEvents
        }
    });
});

describe('Login screen', () => {
    it('warns once with a toast when debug mode is on', async () => {
        const {default: LoginView} = await import('../apps/go/view/LoginView.mjs'),
              toast  = Neo.toast,
              shown  = [];

        Neo.toast        = cfg => shown.push(cfg);
        Neo.config.goDebug = true;

        try {
            const view = Neo.create(LoginView, {appName: 'test'});

            view.afterSetMounted(true, false);
            view.afterSetMounted(false, true);
            view.afterSetMounted(true, false);

            assert.equal(shown.length, 1);
            assert.equal(shown[0].title, 'Warning! Debug mode enabled');

            Neo.config.goDebug = false;
            Neo.create(LoginView, {appName: 'test'}).afterSetMounted(true, false);
            assert.equal(shown.length, 1);
        } finally {
            Neo.toast = toast;
            delete Neo.config.goDebug
        }
    });
});
