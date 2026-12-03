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

/**
 * A stand-in for a Dialog around a real neo TabContainer; Permissions holds a SharePanel as its own item
 */
function fakeWindow(names, activeIndex = 0) {
    const cards = Neo.create(TabContainer, {removeInactiveCards: false, items: [{module: Container, header: {text: names[0]}}]}),
          win   = {cards, updateCardMenu() {}, addCard: FormWindow.prototype.addCard};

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

    it('leaves the inserted card active with activateInsertedTabs', () => {
        const win = fakeWindow(['General', 'Permissions'], 1);

        win.cards.activateInsertedTabs = true;
        win.addCard({header: {text: 'Log'}});
        assert.deepEqual(win.names(), ['General', 'Log', 'Permissions']);
        assert.equal(win.cards.activeIndex, 1);
    });

    it('takes only a SharePanel of the card itself, also in a config, as Permissions', () => {
        assert.equal(FormWindow.isPermissionsCard({module: Container, items: [{module: SharePanel}]}), true);
        assert.equal(FormWindow.isPermissionsCard({module: Container, items: [{module: VisibleTo}]}), false);
        assert.equal(FormWindow.isPermissionsCard({header: {text: 'lazy'}, module: () => import('../src/Window.mjs')}), false);
        assert.equal(FormWindow.isPermissionsCard(null), false);
    });
});

describe('GO.form.EntityPanel reset', () => {
    it('sets named fields and leaves unnamed ones (a list search in a card) alone', async () => {
        const reset  = [],
              field  = (name, formGroup) => ({name, formGroup, id: 'id-' + name, reset: value => reset.push([name, value])}),
              search = {id: 'search', reset: () => reset.push(['search'])},
              panel  = {
                  getFields   : async () => [field('name'), field('city', 'address'), search],
                  getFieldPath: EntityPanel.prototype.getFieldPath,
                  reset       : EntityPanel.prototype.reset
              };

        await panel.reset({name: 'Baltic', address: {city: 'Riga'}});
        assert.deepEqual(reset, [['name', 'Baltic'], ['city', 'Riga']]);
    });
});
