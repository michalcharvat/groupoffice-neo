// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.search.SearchField keys (ExtJS go.search.SearchField / go.search.Panel) and the Ctrl+Shift+F hot key of GO.view.MainView.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

const {default: SearchField} = await import('../src/search/SearchField.mjs'),
      {default: MainView}    = await import('../apps/go/view/MainView.mjs'),
      Translate              = await import('../src/Translate.mjs');

describe('GO.search.SearchField keys', () => {
    let field, calls, saved;

    beforeEach(() => {
        calls = [];
        saved = [Neo.main.DomAccess, Neo.main.DomEvents, Neo.Main.setRoute];
        Neo.main.DomAccess = {focus: async o => calls.push(['focus', o.id]), scrollIntoView: async o => calls.push(['scroll', o.id])};
        Neo.main.DomEvents = {registerPreventDefaultKeys: async o => calls.push(['prevent', o.keys.join()]), unregisterPreventDefaultKeys: async () => {}};
        Neo.Main.setRoute  = o => calls.push(['route', o.value]);
        field = Neo.create(SearchField, {appName: 'test', resolveRoute: (entity, id) => entity === 'Note' ? `notes/${id}` : null});
        field.getReference('field').focus = () => calls.push(['field focus']);
        field.getReference('results').update = () => {};
        field.hidden = false
    });

    afterEach(() => {
        field.destroy();
        [Neo.main.DomAccess, Neo.main.DomEvents, Neo.Main.setRoute] = saved
    });

    const show = () => field.showResults([{entity: 'Note', entityId: 1, name: 'One'}, {entity: 'Note', entityId: 2, name: 'Two'}, {entity: 'Foo', entityId: 3, name: 'Three'}]);
    const panelHidden = () => field.getReference('resultsPanel').hidden;

    it('Escape in the field closes the search (ExtJS: the collapsed panel hides the search)', async () => {
        show();
        field.getReference('field').keys.keys.find(k => k.key === 'Escape').fn({}, field.getReference('field'));
        assert.equal(panelHidden(), true);
        await tick();
        assert.equal(field.hidden, true)
    });

    it('keys in an empty result list (reached by Tab) open nothing and set no cursor', () => {
        field.showResults([]);
        field.onResultKeyDown({key: 'ArrowDown'});
        field.onResultKeyDown({key: 'Enter'});
        assert.equal(field.cursor, -1);
        assert.match(field.getReference('results').html, /go-empty/);
        field.onResultKeyDown({key: 'Escape'});
        assert.deepEqual(calls, [['field focus']])
    });

    it('new results drop the cursor row of the old ones', () => {
        show();
        field.focusResults();
        field.onResultKeyDown({key: 'ArrowDown'});
        assert.equal(field.getReference('results').vdom['aria-activedescendant'], `${field.id}__row-1`);
        show();
        assert.equal(field.getReference('results').vdom['aria-activedescendant'], undefined)
    });

    it('close() empties the field before it hides; an open() meanwhile keeps it open', async () => {
        field.getReference('field').value = 'abc';
        field.close();
        assert.ok(!field.getReference('field').value);
        field.open();
        await tick();
        assert.equal(field.hidden, false)
    });

    it('open() focuses the field as it mounts, also when a hide on its way remounts it; close() stops that', () => {
        const text  = field.getReference('field'),
              focus = () => calls.filter(c => c[0] === 'field focus').length;

        // not in the DOM yet: no focus until it mounts
        field.hidden = true;
        text.mounted = false;
        field.open();
        assert.equal(focus(), 0);
        text.mounted = true;
        assert.equal(focus(), 1);

        // already open: focus now, a later remount takes no focus
        field.open();
        text.mounted = false;
        text.mounted = true;
        assert.equal(focus(), 2);

        // still mounted (the previous close's hide not in the DOM yet): focus now and at the remount
        field.hidden = true;
        calls.length = 0;
        field.open();
        assert.equal(focus(), 1);
        text.mounted = false;
        text.mounted = true;
        assert.equal(focus(), 2);

        // closed: a later mount focuses nothing
        field.hidden = true;
        field.open();
        field.close();
        text.mounted = false;
        text.mounted = true;
        assert.equal(focus(), 3)
    });

    it('binds Escape and ArrowDown on the text field', () => {
        const keys = field.getReference('field').keys.keys.map(k => k.key);
        assert.deepEqual(['Enter', 'Escape', 'Down'].filter(k => keys.includes(k)), ['Enter', 'Escape', 'Down'])
    });

    it('ArrowDown moves the focus into the results, the first row the cursor; nothing without results', () => {
        field.focusResults();
        assert.equal(calls.length, 0);

        show();
        field.focusResults();
        const id = field.getReference('results').id;
        assert.deepEqual(calls.find(c => c[0] === 'focus'), ['focus', id]);
        assert.equal(field.cursor, 0);
        assert.match(field.getReference('results').html, new RegExp(`id="${field.id}__row-0"[^>]*go-cursor`))
    });

    it('↑ ↓ move the cursor, ↑ on the first row and Escape go back to the field', () => {
        show();
        field.focusResults();
        field.onResultKeyDown({key: 'ArrowDown'});
        field.onResultKeyDown({key: 'ArrowDown'});
        field.onResultKeyDown({key: 'ArrowDown'});
        assert.equal(field.cursor, 2, 'stops on the last row');
        field.onResultKeyDown({key: 'ArrowUp'});
        field.onResultKeyDown({key: 'ArrowUp'});
        assert.equal(field.cursor, 0);
        field.onResultKeyDown({key: 'ArrowUp'});
        field.onResultKeyDown({key: 'Escape'});
        assert.equal(calls.filter(c => c[0] === 'field focus').length, 2)
    });

    it('Enter and Space open the cursor row; a row without a route opens nothing', async () => {
        show();
        field.focusResults();
        field.onResultKeyDown({key: 'Enter'});
        assert.deepEqual(calls.at(-1), ['route', 'notes/1']);
        await tick();
        assert.equal(field.hidden, true, 'opening closes the search');

        field.hidden = false;
        show();
        field.focusResults();
        field.onResultKeyDown({key: 'ArrowDown'});
        field.onResultKeyDown({key: ' '});
        assert.deepEqual(calls.at(-1), ['route', 'notes/2']);

        field.hidden = false;
        show();
        field.cursor = 2;
        const before = calls.length;
        field.onResultKeyDown({key: 'Enter'});
        assert.equal(calls.length, before)
    });

    it('translates the empty-result text', async () => {
        const fetch = globalThis.fetch,
              lang  = json => async () => ({ok: true, json: async () => json});
        // load() resolves the url against the page
        const noLocation = !globalThis.location;
        noLocation && (globalThis.location = {href: 'http://localhost/'});
        try {
            globalThis.fetch = lang({core: {core: {'No items found': 'Nebyly nalezeny žádné položky'}}});
            await Translate.load('http://localhost/lang');
            field.showResults([]);
            assert.match(field.getReference('results').html, /Nebyly nalezeny žádné položky/)
        } finally {
            globalThis.fetch = lang({});
            await Translate.load('http://localhost/lang');
            globalThis.fetch = fetch;
            noLocation && delete globalThis.location
        }
    });
});

describe('GO.view.MainView Ctrl+Shift+F', () => {
    it('opens the header search with Ctrl or Cmd + Shift + F', async () => {
        let opened = 0;
        const view = {hotKeys: {}, callExtensions: () => [], addDomListeners() {}, getReference: ref => ref === 'search' ? {open: () => opened++} : null, isDestroyed: true};
        const importAddon = Neo.Main.importAddon;
        Neo.Main.importAddon = async () => {};
        try {
            await MainView.prototype.initHotKeys.call(view)
        } finally {
            Neo.Main.importAddon = importAddon
        }
        view.hotKeys['Ctrl+Shift+KeyF']();
        // the combo as GO.main.addon.HotKeys.comboOf() writes it: Ctrl, Alt, Shift, Meta, code
        view.hotKeys['Shift+Meta+KeyF']();
        assert.equal(opened, 2)
    });
});
