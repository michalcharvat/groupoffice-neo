// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: FormWindow} = await import('../src/form/Dialog.mjs'),
      {default: Fieldset}   = await import('../src/form/fieldset.mjs');

const proto = FormWindow.prototype;

describe('GO.form.Dialog refused save', () => {
    it('says why, shows the card of the first invalid field and focuses it', async () => {
        let rendered;
        const cardContainer = {id: 'cc', items: [], promiseUpdate: () => new Promise(r => rendered = r)},
              tab1          = {id: 't1', parentId: 'cc'},
              tab2          = {id: 't2', parentId: 'cc'},
              wrapper       = {id: 'w', parentId: 't2'},
              focused       = [],
              field         = {id: 'f', parentId: 'w', getInputElId: () => 'f__input', focus: id => focused.push(id)},
              getComponent  = Neo.getComponent;

        cardContainer.items.push(tab1, tab2);

        const win = {
            error            : null,
            cards            : {activeIndex: 0, getCardContainer: () => cardContainer},
            form             : {findFirstInvalid: async () => field},
            showError        : text => win.error = text,
            onInvalid        : proto.onInvalid,
            focusFirstInvalid: proto.focusFirstInvalid
        };

        Neo.getComponent = id => ({t1: tab1, t2: tab2, w: wrapper, cc: cardContainer})[id];

        try {
            const done = win.onInvalid();

            await new Promise(r => setTimeout(r, 5));
            // a hidden card's field cannot take focus: nothing before the switched card is rendered
            assert.equal(win.cards.activeIndex, 1);
            assert.deepEqual(focused, []);

            rendered();
            await done;
        } finally {
            Neo.getComponent = getComponent
        }

        assert.equal(win.error, 'You have errors in your form. The invalid fields are marked.');
        assert.equal(win.cards.activeIndex, 1);
        assert.deepEqual(focused, ['f__input']);
    });

    it('unfolds a folded fieldset on an inactive card, focuses after the card switch and the fieldset update', async () => {
        let cardRendered, setRendered;
        const cardContainer = {id: 'cc', items: [], promiseUpdate: () => new Promise(r => cardRendered = r)},
              tab1          = {id: 't1', parentId: 'cc'},
              tab2          = {id: 't2', parentId: 'cc'},
              set           = Neo.create(Fieldset, {appName: 'test', windowId: 1, parentId: 't2', title: 'Group', collapsible: true, collapsed: true}),
              focused       = [],
              field         = {id: 'f', parentId: set.id, focus: id => focused.push([id, set.collapsed])},
              getComponent  = Neo.getComponent,
              tick          = () => new Promise(r => setTimeout(r, 5));

        cardContainer.items.push(tab1, tab2);
        set.promiseUpdate = () => new Promise(r => setRendered = r);

        const win = {
            cards            : {activeIndex: 0, getCardContainer: () => cardContainer},
            form             : {findFirstInvalid: async () => field},
            focusFirstInvalid: proto.focusFirstInvalid
        };

        Neo.getComponent = id => ({t1: tab1, t2: tab2, cc: cardContainer, [set.id]: set})[id];

        try {
            const done = win.focusFirstInvalid();

            await tick();
            assert.equal(win.cards.activeIndex, 1);
            assert.equal(set.collapsed, false);
            assert.equal(setRendered, undefined, 'the fieldset update waits for the card switch');
            assert.deepEqual(focused, []);

            cardRendered();
            await tick();
            assert.ok(setRendered, 'the fieldset update is awaited once the card is rendered');
            assert.deepEqual(focused, [], 'no focus before the unfolded fieldset is rendered');

            setRendered();
            await done;
        } finally {
            Neo.getComponent = getComponent;
            set.destroy()
        }

        assert.deepEqual(focused, [['f', false]]);
    });
});
