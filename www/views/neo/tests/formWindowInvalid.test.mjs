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

    it('unfolds a folded fieldset around the first invalid field before focusing it', async () => {
        const cardContainer = {id: 'cc', items: [], promiseUpdate: async () => {}},
              tab           = {id: 't1', parentId: 'cc'},
              set           = Neo.create(Fieldset, {appName: 'test', windowId: 1, parentId: 't1', title: 'Group', collapsible: true, collapsed: true}),
              focused       = [],
              field         = {id: 'f', parentId: set.id, focus: id => focused.push([id, set.collapsed])},
              getComponent  = Neo.getComponent;

        cardContainer.items.push(tab);

        const win = {
            cards            : {activeIndex: 0, getCardContainer: () => cardContainer},
            form             : {findFirstInvalid: async () => field},
            focusFirstInvalid: proto.focusFirstInvalid
        };

        Neo.getComponent = id => ({t1: tab, cc: cardContainer, [set.id]: set})[id];

        try {
            await win.focusFirstInvalid();
        } finally {
            Neo.getComponent = getComponent;
            set.destroy()
        }

        assert.deepEqual(focused, [['f', false]]);
    });
});
