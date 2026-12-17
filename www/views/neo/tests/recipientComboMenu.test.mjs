// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.form.RecipientCombo: suggestions in a GO.menu.List, keyboard pick
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: MenuList}       = await import('../src/menu/List.mjs'),
      {default: RecipientCombo} = await import('../src/form/RecipientCombo.mjs'),
      {default: client}         = await import('../src/jmap/Client.mjs');

describe('GO.form.RecipientCombo suggestions', () => {
    let showAt, shown;

    beforeEach(() => {
        showAt = MenuList.showAt;
        shown  = [];
        MenuList.showAt = config => {
            const menu = {id: 'menu-' + shown.length, config, isDestroyed: false, hidden: false, mounted: true,
                containsFocus: false, focused: 0, focusOnArrival() {this.focused++}};
            shown.push(menu);
            return menu
        }
    });

    afterEach(() => MenuList.showAt = showAt);

    function field() {
        const f = Neo.create(RecipientCombo, {appName: 'test', name: 'to'});
        f.focus = () => {};
        f.suggest = async () => [
            {name: 'Ann', email: 'ann@example.com', entity: 'User'},
            {name: '', email: 'bob@example.com', entity: 'Contact'}
        ];
        return f
    }

    it('shows them in a menu below the box; ArrowDown moves the focus into it, a click picks one', async () => {
        const f = field();

        f.inputText = 'a';
        await f.loadSuggestions();

        assert.equal(shown.length, 1);
        assert.equal(shown[0].config.target, f.id);
        assert.equal(shown[0].config.focusOnMount, false, 'typing goes on in the input');
        assert.deepEqual(shown[0].config.items.map(({text, detail, icon}) => [text, detail, icon]),
            [['Ann', 'ann@example.com', 'person'], ['bob@example.com', undefined, 'contact_mail']]);
        assert.equal(f.inputNode['aria-expanded'], 'true');
        assert.equal(f.inputNode['aria-controls'], 'menu-0');

        f.onKeyDown({key: 'ArrowDown'});
        assert.equal(shown[0].focused, 1);

        shown[0].config.items[1].handler();
        assert.deepEqual(f.value, [{name: '', email: 'bob@example.com'}]);
        assert.equal(shown[0].hidden, true, 'a pick closes the menu');
        assert.equal(f.inputNode['aria-expanded'], 'false');
        f.destroy()
    });

    it('Enter picks the first suggestion of the typed text, Escape closes them', async () => {
        const f = field();

        f.inputText = 'a';
        await f.loadSuggestions();
        f.onKeyDown({key: 'Escape'});
        assert.equal(shown[0].hidden, true);

        // Escape in the list itself closes (destroys) it: Tab then picks nothing
        await f.loadSuggestions();
        shown[1].isDestroyed = true;
        f.onKeyDown({key: 'Tab'});
        assert.ok(!(f.value || []).some(v => v.email === 'ann@example.com'), 'not the dismissed suggestion');
        f.inputText = 'a';

        await f.loadSuggestions();
        f.onKeyDown({key: 'Enter'});
        assert.ok(f.value.some(v => v.email === 'ann@example.com'), 'Enter picked the first suggestion');
        f.destroy()
    })

    it('suggests from Search/email: every address of a contact, in the server order, the department and photo', async () => {
        const call = client.call, calls = [];

        // Search/email answers in its order (users first unless sorted by the last mail); a duplicate keeps the first
        client.call = async (method, args) => {
            calls.push([method, args]);
            return {list: [
                {entityId: 1, entity: 'User', email: 'ann@example.com', name: 'Ann', photoBlobId: 'b1', extra: 'Sales'},
                {entityId: 7, entity: 'Contact', email: 'ANN@example.com', name: 'Ann', photoBlobId: null, extra: 'Sales'},
                {entityId: 8, entity: 'Contact', email: 'carl@work.example', name: 'Carl', photoBlobId: null, extra: null},
                {entityId: 8, entity: 'Contact', email: 'carl@home.example', name: 'Carl', photoBlobId: null, extra: null},
                {entityId: 9, entity: 'Contact', email: 'dora@example.com', name: null, photoBlobId: null, extra: 'Support'}
            ]}
        };

        try {
            const f = Neo.create(RecipientCombo, {appName: 'test', name: 'to', limit: 2});
            f.focus = () => {};

            const list = await f.suggest('a');

            assert.deepEqual(calls, [['Search/email', {filter: {text: 'a'}}]]);
            assert.deepEqual(list.map(s => s.email), ['ann@example.com', 'carl@work.example'],
                "the user's own contact address is left out, limit cuts the rest");

            f.limit = 10;
            f.inputText = 'a';
            await f.loadSuggestions();
            const items = shown.at(-1).config.items;

            assert.deepEqual(items.map(i => [i.text, i.detail]), [
                ['Ann', 'ann@example.com (Sales)'],
                ['Carl', 'carl@work.example'],
                ['Carl', 'carl@home.example'],
                ['dora@example.com', '(Support)']
            ], 'both addresses of Carl, the department after the address, also without a name');
            assert.match(items[0].image, /b1/, 'the photo');
            assert.equal(items[1].image, undefined);
            assert.equal(items[2].icon, 'contact_mail');
            f.destroy()
        } finally {
            client.call = call
        }
    })
});
