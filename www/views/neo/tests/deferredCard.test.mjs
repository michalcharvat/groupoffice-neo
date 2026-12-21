// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Component}     = await import('../node_modules/neo.mjs/src/component/Base.mjs'),
      {default: DeferredCard}  = await import('../src/tab/DeferredCard.mjs'),
      {default: SettingsCards} = await import('../src/tab/SettingsCards.mjs'),
      {default: Dialog}        = await import('../src/systemsettings/Dialog.mjs');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

// components a test made, destroyed after it
const roots = [];

/**
 * A deferred card config whose panel counts its imports and loads
 * @param {String} text
 * @param {Object} counts {imports, loads} per text
 */
function card(text, counts) {
    counts[text] = {imports: 0, loads: 0};

    return {
        module : DeferredCard,
        header : {text},
        load   : async () => (counts[text].imports++, {default: Component, config: {text}}),
        prepare: async () => counts[text].loads++
    }
}

describe('GO.tab.DeferredCard and GO.tab.SettingsCards (deferred render)', () => {
    let getComponent;

    // the test setup has no Neo.getComponent of its own, neo's tab strip needs one (as tests/formWindowCards.test.mjs)
    before(() => {getComponent = Neo.getComponent; Neo.getComponent = id => Neo.manager.Component.get(id)});
    after(() => Neo.getComponent = getComponent);
    afterEach(() => roots.splice(0).forEach(cmp => cmp.destroy()));

    it('creates its panel only on materialise(), once, and runs prepare() before it is ready', async () => {
        const counts = {},
              cmp    = Neo.create({...card('A', counts)});

        roots.push(cmp);
        await tick();
        assert.equal(cmp.items.length, 0, 'empty until it materialises');
        assert.equal(counts.A.imports, 0);

        const [first, second] = await Promise.all([cmp.materialise(), cmp.materialise()]);

        assert.equal(first, second);
        assert.equal(cmp.panel, first);
        assert.equal(first.text, 'A', 'the config the import returned');
        assert.deepEqual(counts.A, {imports: 1, loads: 1});
        assert.equal(cmp.isLoading, false, 'the mask is gone');
    });

    it('may retry a failed import', async () => {
        let calls = 0;
        const cmp = Neo.create(DeferredCard, {load: async () => {if (!calls++) throw new Error('offline'); return {default: Component}}});

        roots.push(cmp);
        await assert.rejects(cmp.materialise(), /offline/);
        assert.equal(cmp.panel, null);
        assert.ok(await cmp.materialise());
        assert.equal(calls, 2);
    });

    it('SettingsCards materialises only the card that shows', async () => {
        const counts = {},
              cards  = Neo.create(SettingsCards, {items: []});

        roots.push(cards);
        ['A', 'B', 'C'].forEach(text => cards.add(card(text, counts)));
        await cards.materialiseCard(cards.activeIndex);

        assert.deepEqual(Object.values(counts).map(c => c.imports), [1, 0, 0]);

        // the activation alone loads it
        cards.showCardAt(2);
        for (let i = 0; i < 50 && !counts.C.loads; i++) await tick();
        assert.deepEqual(Object.values(counts).map(c => c.imports), [1, 0, 1]);
        assert.equal(counts.C.loads, 1);

        // back to a card that was opened: no second load
        cards.showCardAt(0);
        await tick();
        assert.deepEqual(Object.values(counts).map(c => c.loads), [1, 0, 1]);
    });

    it('SettingsCards fires cardError when the import fails', async () => {
        const cards  = Neo.create(SettingsCards, {items: []}),
              errors = [];

        roots.push(cards);
        cards.on('cardError', ({index, error}) => errors.push([index, error.message]));
        cards.add({module: DeferredCard, header: {text: 'X'}, load: async () => {throw new Error('gone')}});

        // two callers of one attempt: reported once
        const [a, b] = await Promise.all([cards.materialiseCard(0), cards.materialiseCard(0)]);

        assert.equal(a, null);
        assert.equal(b, null);
        assert.deepEqual(errors, [[0, 'gone']]);
    });

    it('System settings validates and saves only the cards that were opened', async () => {
        const counts = {},
              cards  = Neo.create(SettingsCards, {items: []}),
              calls  = [];

        roots.push(cards);
        ['A', 'B', 'C'].forEach(text => cards.add({
            ...card(text, counts),
            load: async () => ({default: Component, config: {
                text,
                validate: async () => (calls.push('validate ' + text), true),
                save    : async () => (calls.push('save ' + text), true)
            }})
        }));

        await cards.materialiseCard(0);
        cards.showCardAt(2);
        await cards.materialiseCard(2);

        const refs = {},
              win  = {
                  cards, isDestroyed: false, isLoading: false,
                  getReference: name => refs[name] ??= {disabled: false},
                  showError() {}, fire() {}, close() {}
              };

        Object.defineProperty(win, 'panels', Object.getOwnPropertyDescriptor(Dialog.prototype, 'panels'));
        win.indexOfPanel = Dialog.prototype.indexOfPanel;

        assert.equal(await Dialog.prototype.submit.call(win), true);
        assert.deepEqual(calls, ['validate A', 'validate C', 'save A', 'save C']);
    });

    it('System settings marks the opened card that failed to save at its own index', async () => {
        const cards = Neo.create(SettingsCards, {items: []});

        roots.push(cards);
        ['A', 'B', 'C'].forEach(text => cards.add({
            module: DeferredCard, header: {text},
            load  : async () => ({default: Component, config: {save: async () => text !== 'C'}})
        }));

        await cards.materialiseCard(0);
        cards.showCardAt(2);
        await cards.materialiseCard(2);
        cards.showCardAt(0);

        let marked;
        const win = {
            cards: Object.assign(Object.create(cards), {markInvalid: indexes => marked = indexes, showCardAt: index => cards.showCardAt(index)}),
            isDestroyed: false, getReference: () => ({disabled: false}), showError() {}, fire() {}, close() {}
        };

        Object.defineProperty(win, 'panels', {get: () => Dialog.prototype.__lookupGetter__('panels').call({cards})});
        win.indexOfPanel = panel => Dialog.prototype.indexOfPanel.call({cards}, panel);

        assert.equal(await Dialog.prototype.submit.call(win), false);
        assert.deepEqual(marked, [2]);
        assert.equal(cards.activeIndex, 2);
    });
});
