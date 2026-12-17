// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.toolbar.SearchButton: Escape closes the search bar, filter-name suggestions (ExtJS toolbar/SearchButton.js).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: MenuList}     = await import('../src/menu/List.mjs'),
      {default: SearchButton, filterSuggestions, insertSuggestion} = await import('../src/toolbar/SearchButton.mjs'),
      {toYmd, userNow}        = await import('../src/DateUtil.mjs');

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

const FILTERS = [
    {name: 'text', type: 'string', title: 'Query'},
    {name: 'name', type: 'string', title: 'Name'},
    {name: 'email', type: 'string', title: 'E-mail'},
    {name: 'modifiedSince', type: 'date', title: 'Modified since'}
];

describe('GO.toolbar.SearchButton filter-name suggestions', () => {
    it('suggests "Title" and "Title (-)" for the last word from 2 characters, a date prefilled with >today', () => {
        assert.deepEqual(filterSuggestions('jan na', FILTERS), [
            {text: 'Name', value: 'name:'},
            {text: 'Name (-)', value: '-name:'}
        ]);
        assert.deepEqual(filterSuggestions('Mo', FILTERS).map(s => s.value), ['modifiedSince:>' + toYmd(userNow()), '-modifiedSince:>' + toYmd(userNow())]);
    });

    it('suggests nothing for one character or a word with a colon; the free text filter too, like ExtJS', () => {
        assert.deepEqual(filterSuggestions('n', FILTERS), []);
        assert.deepEqual(filterSuggestions('name:na', FILTERS), []);
        assert.deepEqual(filterSuggestions('Qu', FILTERS).map(s => s.value), ['text:', '-text:']);
        assert.deepEqual(filterSuggestions(null, FILTERS), []);
    });

    it('a pick replaces the last word and adds a space (ExtJS ComboBoxMulti)', () => {
        assert.equal(insertSuggestion('jan na', 'name:'), 'jan name: ');
        assert.equal(insertSuggestion('em', '-email:'), '-email: ');
    });
});

describe('GO.toolbar.SearchButton Escape and the suggestion list', () => {
    let showAt, shown;

    beforeEach(() => {
        showAt = MenuList.showAt;
        shown  = [];
        MenuList.showAt = config => {
            const menu = {config, isDestroyed: false, hidden: false, containsFocus: false, focused: 0, focusOnArrival() {this.focused++}};
            shown.push(menu);
            return menu
        }
    });

    afterEach(() => MenuList.showAt = showAt);

    // a button with an open overlay whose field is a stub: the overlay toolbar is not rendered here
    function button(config) {
        const b     = Neo.create(SearchButton, {appName: 'test', ...config}),
              field = {id: 'f', value: null, containsFocus: true, focus() {this.focused = true}};

        b.overlay = {hidden: false, items: [null, field]};
        return {b, field}
    }

    it('Escape closes the search bar and keeps the searched text on the button', () => {
        const {b} = button();
        let toggled;

        b.on('toggle', ({open}) => toggled = open);
        b.lastText = 'jan';
        b.onEscape();

        assert.equal(b.overlay.hidden, true);
        assert.equal(b.text, 'jan');
        assert.equal(toggled, false);
        b.destroy()
    });

    it('typing shows the suggestions, Escape closes them first, a second Escape the bar', async () => {
        const {b} = button({filters: FILTERS});

        b.onSearchChange('jan na');
        await tick();

        assert.equal(shown.length, 1);
        assert.deepEqual(shown[0].config.items.map(i => i.text), ['Name', 'Name (-)']);
        assert.equal(shown[0].config.focusOnMount, false, 'typing goes on in the field');

        b.focusSuggestions();
        assert.equal(shown[0].focused, 0, 'not mounted yet: focus on mount');
        assert.equal(shown[0].focusOnMount, true);

        b.onEscape();
        assert.equal(shown[0].hidden, true, 'the first Escape closes the suggestions');
        assert.equal(b.overlay.hidden, false, 'and leaves the search bar open');

        b.onEscape();
        assert.equal(b.overlay.hidden, true);
        b.destroy()
    });

    it('a picked suggestion goes into the field, which keeps the focus', async () => {
        const {b, field} = button({filters: FILTERS});

        field.value = 'jan na';
        b.onSearchChange(field.value);
        await tick();
        shown[0].config.items[1].handler();

        assert.equal(field.value, 'jan -name: ');
        assert.equal(field.focused, true);
        assert.equal(shown[0].hidden, true);
        b.destroy()
    });

    it('loads filters given as a function once per open bar, shared by overlapping words, not for short words', async () => {
        let loads = 0;
        const {b} = button({filters: async () => (loads++, await tick(20), FILTERS)});

        b.onSearchChange('j');
        await tick();
        assert.equal(loads, 0);

        // the second word comes while the first load runs
        b.onSearchChange('em');
        b.onSearchChange('na');
        await tick(40);

        assert.equal(loads, 1);
        assert.equal(shown.length, 1, 'only the latest word shows');
        assert.deepEqual(shown[0].config.items.map(i => i.text), ['Name', 'Name (-)']);

        // closed and opened again: read again (the list's entity may be bound by now)
        b.close();
        b.overlay.hidden = false;
        b.onSearchChange('na');
        await tick(40);
        assert.equal(loads, 2);
        b.destroy()
    });

    it('a lookup that ends after the focus left the field shows nothing', async () => {
        const {b, field} = button({filters: async () => (await tick(20), FILTERS)});

        b.onSearchChange('na');
        field.containsFocus = false;
        await tick(40);

        assert.equal(shown.length, 0);
        b.destroy()
    });

    it('Escape drops a search still waiting for its pause: the list stays filtered as the button says', async () => {
        const {b} = button();
        let searched = 0;

        b.on('search', () => searched++);
        b.onSearchChange('abc');
        b.onEscape();
        await tick(350);

        assert.equal(searched, 0);
        b.destroy()
    });

    it('the search field owns its Escape: a dialog around the list stays open (GO.Window onEscape())', () => {
        const field = Neo.create(Neo.ns('GO.toolbar.SearchButtonField'), {appName: 'test'});

        assert.equal(field.ownsEscapeKey(), true);
        field.destroy()
    });
});
