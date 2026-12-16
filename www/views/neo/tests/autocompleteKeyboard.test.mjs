// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.form.AutocompleteField keyboard pick, late answers, maxLength (gaps of the sf/drivelog neo port).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: MenuList}          = await import('../src/menu/List.mjs'),
      {default: AutocompleteField} = await import('../src/form/AutocompleteField.mjs');

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

describe('GO.form.AutocompleteField keyboard, late answers, maxLength', () => {
    let showAt, shown;

    beforeEach(() => {
        showAt = MenuList.showAt;
        shown  = [];
        MenuList.showAt = config => {
            const menu = {config, isDestroyed: false, hidden: false, mounted: true, containsFocus: false, focused: 0, focusOnArrival() {this.focused++}};
            shown.push(menu);
            return menu
        }
    });

    afterEach(() => MenuList.showAt = showAt);

    function field(config, records = [{text: 'Praha'}, {text: 'Brno'}]) {
        const f = Neo.create(AutocompleteField, {appName: 'test', name: 'origin', displayField: 'text', valueProperty: 'text', forceSelection: false, ...config});
        f.syncInputValue = () => {};
        f.focus = data => f.focusedId = Neo.isObject(data) ? data.id : data;
        // the keydowns come from the input
        f.containsFocus = true;
        f.query = async () => records;
        return f
    }

    it('ArrowDown opens the suggestions with the focus, or moves it into suggestions already shown', async () => {
        const f = field();

        f.onKeyDown({key: 'ArrowDown'});
        await tick();
        assert.equal(shown.length, 1);
        assert.equal(shown[0].config.focusOnMount, true);

        f.onInput({value: 'Pr'});
        await tick(350);
        assert.equal(shown.length, 2);
        assert.equal(shown[1].config.focusOnMount, false, 'typing keeps the focus in the input');

        f.onKeyDown({key: 'ArrowDown'});
        assert.equal(shown[1].focused, 1);
        assert.equal(shown.length, 2);
        f.destroy()
    });

    it('Escape that closes the suggestions is the field\'s: the dialog stays open (ownsEscapeKey())', async () => {
        const f = field();

        f.onInput({value: 'Pr'});
        await tick(350);
        assert.equal(f.ownsEscapeKey({timeStamp: 5}), true, 'open suggestions: before the field closes them');

        f.onKeyDown({key: 'Escape', timeStamp: 5});
        assert.equal(shown[0].hidden, true);
        assert.equal(f.ownsEscapeKey({timeStamp: 5}), true, 'the same key, after the field closed them');
        assert.equal(f.ownsEscapeKey({timeStamp: 6}), false, 'a next Escape closes the dialog');

        f.onKeyDown({key: 'Escape', timeStamp: 6});
        assert.equal(f.ownsEscapeKey({timeStamp: 6}), false);
        f.destroy()
    });

    it('a keyboard pick in the suggestions sets the value and gives the focus back to the input', async () => {
        const f = field();

        f.onKeyDown({key: 'ArrowDown'});
        await tick();
        shown[0].containsFocus = true;
        // neo's menu navigator turns Enter on the item into its handler
        shown[0].config.items[1].handler();

        assert.equal(f.value, 'Brno');
        assert.equal(f.inputText, 'Brno');
        assert.equal(f.focusedId, f.id + '__input');
        assert.equal(shown[0].hidden, true);
        f.destroy()
    });

    it('a lookup still running when the focus leaves does not open the suggestions afterwards', async () => {
        let answer;
        const f = field({}, null);

        f.query = () => new Promise(resolve => answer = resolve);
        f.onInput({value: 'Pr'});
        await tick(350);
        f.containsFocus = false;
        f.onFocusLeave({});
        await tick(250);
        answer([{text: 'Praha'}]);
        await tick();

        assert.equal(shown.length, 0);
        f.destroy()
    });

    it('the focus in the suggestions keeps them and their lookup', async () => {
        const f = field();

        f.onKeyDown({key: 'ArrowDown'});
        await tick();
        shown[0].containsFocus = true;
        f.onFocusLeave({});
        await tick(250);
        assert.equal(shown[0].hidden, false);
        f.destroy()
    });

    it('maxLength goes to the input, 0 included', () => {
        const f = field({maxLength: 3}),
              g = field(),
              h = field({maxLength: 0});

        assert.equal(f.createControl()[0].maxLength, 3);
        assert.equal(g.createControl()[0].maxLength, null);
        assert.equal(h.createControl()[0].maxLength, 0);
        [f, g, h].forEach(x => x.destroy())
    });

    it('ArrowDown before the suggestions of newer text arrived fetches them instead of focusing the old ones', async () => {
        const f = field();

        f.onInput({value: 'Pa'});
        await tick(350);
        f.onInput({value: 'Par'});
        f.onKeyDown({key: 'ArrowDown'});
        await tick();

        assert.equal(shown[0].focused, 0);
        assert.equal(shown.length, 2);
        assert.equal(shown[1].config.focusOnMount, true);
        f.destroy()
    });

    it('suggestions not mounted yet take the focus as they mount', async () => {
        const f = field();

        f.onInput({value: 'Pa'});
        await tick(350);
        shown[0].mounted = false;
        f.onKeyDown({key: 'ArrowDown'});

        assert.equal(shown[0].focusOnMount, true);
        assert.equal(shown[0].focused, 0);
        f.destroy()
    });

    it('an ArrowDown answer after the focus left opens nothing (Tab before the answer)', async () => {
        let answer;
        const f = field();

        f.query = () => new Promise(resolve => answer = resolve);
        f.onKeyDown({key: 'ArrowDown'});
        f.containsFocus = false;
        answer([{text: 'Praha'}]);
        await tick();

        assert.equal(shown.length, 0);
        f.destroy()
    });

    it('Escape in the suggestions hands the focus back to the input', async () => {
        const f = field();

        f.onKeyDown({key: 'ArrowDown'});
        await tick();
        shown[0].getFocusReturnTarget().focus({modality: 'keyboard', restoreFrom: 'menu-1'});

        assert.equal(f.focusedId, f.id + '__input');
        f.destroy()
    });
});
