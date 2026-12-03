// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: FormWindow}  = await import('../src/form/Dialog.mjs');
const {default: EntityPanel} = await import('../src/form/EntityPanel.mjs');

const {default: SharePanel}   = await import('../src/permissions/SharePanel.mjs');
const {default: Container}    = await import('../node_modules/neo.mjs/src/container/Base.mjs');
const {default: TabContainer} = await import('../node_modules/neo.mjs/src/tab/Container.mjs');
const {default: VisibleTo}    = await import('../src/usersettings/VisibleToPanel.mjs');
const {default: TextField}    = await import('../node_modules/neo.mjs/src/form/field/Text.mjs');

// components a test made, destroyed after it
const roots = [];

/**
 * A stand-in for a Dialog around a real neo TabContainer; Permissions holds a SharePanel as its own item
 */
function fakeWindow(names, activeIndex = 0) {
    const cards = Neo.create(TabContainer, {removeInactiveCards: false, items: [{module: Container, header: {text: names[0]}}]}),
          win   = {cards, updateCardMenu() {}, addCard: FormWindow.prototype.addCard};

    roots.push(cards);
    names.slice(1).forEach(text => win.addCard({header: {text}, ...text === 'Permissions' && {items: [{module: SharePanel}]}}));
    cards.activeIndex = activeIndex;
    win.names = () => cards.getCardContainer().items.map((c, i) => cards.getTabAtIndex(i).text);

    return win
}

describe('GO.form.Dialog addCard', () => {
    let getComponent;

    // the test setup has no Neo.getComponent of its own, neo's tab strip needs one (as tests/fieldset.test.mjs)
    before(() => {getComponent = Neo.getComponent; Neo.getComponent = id => Neo.manager.Component.get(id)});
    after(() => Neo.getComponent = getComponent);
    afterEach(() => roots.splice(0).forEach(cmp => cmp.destroy()));

    it('appends without a Permissions card', () => {
        const win = fakeWindow(['General']);

        win.addCard({header: {text: 'Log'}});
        assert.deepEqual(win.names(), ['General', 'Log']);
    });

    it('keeps the Permissions card last (classic movePermissionsPanelToEnd)', () => {
        const win = fakeWindow(['General', 'Crew', 'Permissions']);

        win.addCard({header: {text: 'Log: Activity'}});
        win.addCard({header: {text: 'Log: Code'}});
        assert.deepEqual(win.names(), ['General', 'Crew', 'Log: Activity', 'Log: Code', 'Permissions']);
        assert.equal(win.cards.activeIndex, 0);
    });

    it('keeps the open Permissions card open', () => {
        const win = fakeWindow(['General', 'Permissions'], 1);

        win.addCard({header: {text: 'Log'}});
        assert.equal(win.names()[win.cards.activeIndex], 'Permissions');
    });

    it('keeps the active index when the card was already added', () => {
        const win  = fakeWindow(['General', 'Permissions']),
              card = win.addCard({header: {text: 'Log'}});

        win.cards.activeIndex = 2;
        win.addCard({id: card.id, header: {text: 'Log'}});
        assert.equal(win.names().length, 3);
        assert.equal(win.names()[win.cards.activeIndex], 'Permissions');
    });

    it('does not take My Account\'s "Visible to" card (VisibleToPanel holds a SharePanel) as Permissions', () => {
        const win = fakeWindow(['General']);

        win.addCard({module: VisibleTo, header: {text: 'Visible to'}});
        win.addCard({header: {text: 'Groups'}});
        assert.deepEqual(win.names(), ['General', 'Visible to', 'Groups']);
    });

    it('leaves the inserted card active with activateInsertedTabs', async () => {
        const win = fakeWindow(['General', 'Permissions'], 1);

        win.cards.activateInsertedTabs = true;
        win.addCard({header: {text: 'Log'}});
        assert.deepEqual(win.names(), ['General', 'Log', 'Permissions']);
        assert.equal(win.cards.activeIndex, 1);
        await new Promise(r => setTimeout(r, 20));
        // only the Log panel is shown (neo leaves the layout alone while the index stays 1)
        assert.deepEqual(win.cards.getCardContainer().items.map(c => c.wrapperCls.includes('neo-active-item')), [false, true, false]);
    });

    it('takes only a SharePanel of the card itself, also in a config, as Permissions', () => {
        assert.equal(FormWindow.isPermissionsCard({module: Container, items: [{module: SharePanel}]}), true);
        assert.equal(FormWindow.isPermissionsCard({module: Container, items: [{module: VisibleTo}]}), false);
        assert.equal(FormWindow.isPermissionsCard({header: {text: 'lazy'}, module: () => import('../src/Window.mjs')}), false);
        assert.equal(FormWindow.isPermissionsCard(null), false);
    });
});

describe('GO.form.EntityPanel values', () => {
    let getComponent;

    before(() => {getComponent = Neo.getComponent; Neo.getComponent = id => Neo.manager.Component.get(id)});
    after(() => Neo.getComponent = getComponent);
    afterEach(() => roots.splice(0).forEach(cmp => cmp.destroy()));

    // a named field, one in a formGroup and an unnamed one with id 'search' (a list's search box in a card)
    async function panel() {
        const form = Neo.create(EntityPanel, {appName: 'test', windowId: 1, items: [
            {module: TextField, name: 'name'},
            {module: Container, formGroup: 'address', items: [{module: TextField, name: 'city'}]},
            {module: TextField, id: 'search', value: 'abc'}
        ]});

        roots.push(form);
        return {form, values: async () => (await form.getFields()).map(f => f.value)}
    }

    it('load / Apply set the named fields and leave unnamed ones alone (classic BasicForm.setValues)', async () => {
        const {form, values} = await panel();

        await form.applyData({name: 'Baltic', address: {city: 'Riga'}});
        assert.deepEqual(await values(), ['Baltic', 'Riga', 'abc']);
    });

    it('reset() keeps the neo contract: it fills and clears unnamed fields too', async () => {
        const {form, values} = await panel();

        await form.reset({search: 'xyz'});
        assert.deepEqual(await values(), [null, null, 'xyz']);
        await form.reset();
        assert.deepEqual(await values(), [null, null, null]);
    });
});
