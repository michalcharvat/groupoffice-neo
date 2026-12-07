// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: AutocompleteChips} = await import('../src/form/Chips.mjs'),
      {default: ChipsField}        = await import('../src/form/ChipsField.mjs'),
      {default: MenuList}          = await import('../src/menu/List.mjs'),
      {default: DataSourceForm}    = await import('../src/form/EntityPanel.mjs'),
      {default: FormWindow}        = await import('../src/form/Dialog.mjs');

describe('AutocompleteChips.showMenu()', () => {
    const showAt = MenuList.showAt;
    let shown;

    beforeEach(() => { MenuList.showAt = config => (shown = config) });
    afterEach(() => { MenuList.showAt = showAt; shown = null });

    function fakeChips(config = {}) {
        return {
            ...config,
            queryGeneration: 0,
            inputText      : '',
            displayField   : 'name',
            chipTexts      : new Map(),
            chipColors     : new Map(),
            value          : [],
            query          : async () => [{id: 1, name: 'Intermesh'}, {id: 2, name: 'Smartflows'}],
            // a field 400px down a 700px high page: 266px below, 396px above
            getDomRect     : async () => [{top: 400, bottom: 430}, {top: 0, bottom: 700}],
            closeMenu() {},
            valueKey       : AutocompleteChips.prototype.valueKey,
            recordToValue  : AutocompleteChips.prototype.recordToValue,
            rememberRecord : AutocompleteChips.prototype.rememberRecord,
            setChip        : AutocompleteChips.prototype.setChip,
            recordText     : AutocompleteChips.prototype.recordText
        }
    }

    it('opens the menu without recordDetails', async () => {
        await AutocompleteChips.prototype.showMenu.call(fakeChips());

        assert.deepEqual(shown.items.map(i => [i.text, i.detail]), [['Intermesh', null], ['Smartflows', null]]);
    });

    it('labels the entries and chips with displayRenderer', async () => {
        const chips = fakeChips({displayRenderer: r => 'AMD › ' + r.name});
        await AutocompleteChips.prototype.showMenu.call(chips);

        assert.deepEqual(shown.items.map(i => i.text), ['AMD › Intermesh', 'AMD › Smartflows']);
        assert.equal(chips.chipTexts.get('1'), 'AMD › Intermesh');
    });

    it('keeps the menu attached: flips above or shrinks to the larger side, never beside the field', async () => {
        await AutocompleteChips.prototype.showMenu.call(fakeChips());

        assert.deepEqual(shown.align, {edgeAlign: 't0-b0', axisLock: true});
        assert.equal(shown.maxHeight, 396);

        // not measured (no view): no maxHeight, the CSS limit applies
        shown = null;
        const unmeasured = fakeChips();
        unmeasured.getDomRect = async () => { throw new Error('gone') };
        await AutocompleteChips.prototype.showMenu.call(unmeasured);
        assert.equal(shown.maxHeight, undefined);
    });

    it('MenuList.dropDownMaxHeight(): the larger of the space below and above, minus the margin', () => {
        assert.equal(MenuList.dropDownMaxHeight({top: 380, bottom: 416}, {top: 0, bottom: 800}), 380);
        assert.equal(MenuList.dropDownMaxHeight({top: 100, bottom: 136}, {top: 0, bottom: 800}), 660);
        assert.equal(MenuList.dropDownMaxHeight({top: 0, bottom: 900}, {top: 0, bottom: 800}), 0);
    });

    it('passes queryArgs to Entity/query', async () => {
        const {default: client} = await import('../src/jmap/Client.mjs'),
              queryGet = client.queryGet;
        let args;

        client.queryGet = async (entity, a) => { args = a; return {list: []} };
        try {
            await AutocompleteChips.prototype.query.call({jmapFilter: {}, jmapSort: [], queryArgs: {viewType: 'combo'}, getProperties: () => ['id']}, 'x', 5);
        } finally {
            client.queryGet = queryGet
        }
        assert.deepEqual(args.queryArgs, {viewType: 'combo'});
        assert.deepEqual(args.filter, {operator: 'AND', conditions: [{}, {text: 'x'}]});
    });

    it('shows the details recordDetails gives, and the menu when it fails', async () => {
        await AutocompleteChips.prototype.showMenu.call(fakeChips({recordDetails: async () => ['Customers']}));
        assert.deepEqual(shown.items.map(i => i.detail), ['Customers', null]);

        const error = console.error;
        console.error = () => {};
        shown = null;
        try {
            await AutocompleteChips.prototype.showMenu.call(fakeChips({recordDetails: () => { throw new Error('no') }}));
        } finally {
            console.error = error
        }
        assert.deepEqual(shown.items.map(i => i.detail), [null, null]);
    });
});

describe('DataSourceForm.isSameValue()', () => {
    const same = DataSourceForm.isSameValue;

    it('takes stored rows as unchanged: keys without a field, ids as strings', () => {
        const stored  = [{id: 7, memberId: 3, countryId: 1, street: 'Main', latitude: null}],
              current = [{id: 7, countryId: '1', street: 'Main'}];

        assert.equal(same(current, stored), true);
    });

    it('sees a changed, cleared, added or removed row', () => {
        const stored = [{id: 7, countryId: 1, street: 'Main'}];

        assert.equal(same([{id: 7, countryId: '2', street: 'Main'}], stored), false);
        assert.equal(same([{id: 7, countryId: null, street: 'Main'}], stored), false);
        assert.equal(same([{id: 7, countryId: 1, street: 'Main'}, {street: ''}], stored), false);
        assert.equal(same([], stored), false);
    });

    it('keeps comparing maps both ways, a null entry is not set', () => {
        assert.equal(same({1: 10, 2: null}, {1: 10}), true);
        assert.equal(same({1: 10}, {1: 10, 2: 30}), false);
        assert.equal(same({1: 10, 2: 30}, {1: 10}), false);
        assert.equal(same({1: '10'}, {1: 10}), true);
        assert.equal(same({newKey: ''}, {oldKey: 'value'}), false);
        assert.equal(same([{primary: 1}], [{primary: 1, backup: 2}]), true, 'a row: only its own keys');
    });

    it('keeps scalars and empties', () => {
        assert.equal(same('65', 65), true);
        assert.equal(same('', null), true);
        assert.equal(same(true, false), false);
        assert.equal(same(['1', '2'], [1, 2]), true);
        assert.equal(same([1, 2], [2, 1]), false);
        assert.equal(same([, 'B'], ['A', 'B']), false, 'a hole is a cleared value');
    });
});

describe('EntityPanel field comparison (isSameFieldValue)', () => {
    // a login row: null removes the stored secret, an absent key keeps it (sf/instances)
    const secretAware = {
              name: 'logins',
              isSameValue: (value, original) => !value.some(row => row.password === null) && DataSourceForm.isSameValue(value, original)
          },
          plain    = {name: 'name'},
          stored   = [{id: 1, username: 'root'}],
          form     = (values, original) => ({
              originalValues: original,
              getFields     : async () => [secretAware, plain, {name: ''}].map(f => f.name ? {...f, getSubmitValue: () => values[f.name]} : f),
              getFieldPath  : field => field.name
          });

    it('uses the field\'s own isSameValue(), else EntityPanel.isSameValue()', () => {
        const cleared = [{id: 1, username: 'root', password: null}];

        assert.equal(DataSourceForm.isSameValue(cleared, stored), true, 'the default takes null as "not set"');
        assert.equal(DataSourceForm.isSameFieldValue(secretAware, cleared, stored), false);
        assert.equal(DataSourceForm.isSameFieldValue(secretAware, stored, stored), true);
        assert.equal(DataSourceForm.isSameFieldValue(plain, '65', 65), true);
        assert.equal(DataSourceForm.isSameFieldValue(null, '', null), true, 'a path without a field');
    });

    it('puts a change only the field sees into the update patch and the dirty check', async () => {
        const cleared = form({logins: [{id: 1, username: 'root', password: null}], name: 'a'}, {logins: stored, name: 'a'}),
              same    = form({logins: [{id: 1, username: 'root'}], name: 'a'}, {logins: stored, name: 'a'});

        assert.deepEqual(await DataSourceForm.prototype.getModified.call(cleared), {logins: [{id: 1, username: 'root', password: null}]});
        assert.deepEqual(await DataSourceForm.prototype.getModified.call(same), {});
    });
});

describe('DataSourceForm.showServerErrors()', () => {
    it('marks the dotted field of a nested has-one error, keeps the rest unmapped', async () => {
        const field = {name: 'topic', path: 'ntfySettings.topic', value: 'x', validator: null, validate() {}},
              other = {name: 'name', path: 'name', value: 'n', validator: null, validate() {}},
              form  = {getFields: async () => [field, other], getFieldPath: f => f.path};

        const unmapped = await DataSourceForm.prototype.showServerErrors.call(form, {
            name        : {code: 1, description: 'Required'},
            ntfySettings: {code: 7, description: 'Relational', index: null, validationErrors: {
                topic : {code: 4, description: 'Invalid topic'},
                server: {code: 4, description: 'Bad server'}
            }}
        });

        assert.equal(field.validator(field), 'Invalid topic');
        assert.equal(other.validator(other), 'Required');
        assert.deepEqual(unmapped, ['ntfySettings.server: Bad server']);
        assert.deepEqual(form.serverErrorFields, [other, field]);
    });
});

describe('DataSourceForm.showServerErrors() on an empty field', () => {
    it('marks an empty, not required text field (neo skips the validator without a value), clears it again', async () => {
        const {default: TextField} = await import('../node_modules/neo.mjs/src/form/field/Text.mjs'),
              field = Neo.create(TextField, {appName: 'test', name: 'password', value: null}),
              form  = {getFields: async () => [field], getFieldPath: f => f.name};

        await DataSourceForm.prototype.showServerErrors.call(form, {password: {code: 1, description: 'Enter a password'}});
        assert.equal(field.isValid(), false);
        assert.equal(field.error, 'Enter a password');

        await DataSourceForm.prototype.clearServerErrors.call(form);
        assert.equal(field.isValid(), true);

        // a new value clears it too
        await DataSourceForm.prototype.showServerErrors.call(form, {password: {code: 1, description: 'Enter a password'}});
        field.value = 'secret';
        assert.equal(field.isValid(), true);
        field.destroy()
    });
});

describe('FormWindow.setCardDisabled() / setCardHidden()', () => {
    function fakeWindow() {
        const items = [{id: 'general'}, {id: 'voyages'}],
              tabs  = items.map(() => ({disabled: false, hidden: false})),
              cards = {activeIndex: 1, getCardContainer: () => ({items}), getTabAtIndex: i => tabs[i]};

        return {
            cards, tabs, items,
            getReference : ref => items.find(i => i.id === ref) || null,
            updateCardTab: FormWindow.prototype.updateCardTab
        }
    }

    it('turns the tab of a card off and on, the first card takes over', () => {
        const win = fakeWindow();

        FormWindow.prototype.setCardDisabled.call(win, win.items[1], true);
        assert.equal(win.tabs[1].disabled, true);
        assert.equal(win.cards.activeIndex, 0);

        FormWindow.prototype.setCardDisabled.call(win, 'voyages', false);
        assert.equal(win.tabs[1].disabled, false);
    });

    it('hides and shows a tab by reference, an unknown card does nothing', () => {
        const win = fakeWindow();

        FormWindow.prototype.setCardHidden.call(win, 'voyages', true);
        assert.equal(win.tabs[1].hidden, true);
        assert.equal(win.cards.activeIndex, 0);

        FormWindow.prototype.setCardHidden.call(win, 'voyages', false);
        FormWindow.prototype.setCardHidden.call(win, 'nope', true);
        assert.deepEqual(win.tabs.map(t => t.hidden), [false, false]);
    });

    it('the next available card takes over from a hidden first card', () => {
        const win = fakeWindow();

        win.cards.activeIndex = 0;
        FormWindow.prototype.setCardHidden.call(win, 'general', true);
        assert.equal(win.cards.activeIndex, 1);

        FormWindow.prototype.setCardDisabled.call(win, 'voyages', true);
        assert.equal(win.cards.activeIndex, 1, 'no other card is available');
    });
});
