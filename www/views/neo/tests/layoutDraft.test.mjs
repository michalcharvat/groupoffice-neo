// Run from www/views/neo: ../../node_modules/.bin/mocha tests/layoutDraft.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {canvasFields, cardOf, columnsOf, moveCard, moveCardBy, moveFieldBy, placeField, removeField, restoreField,
       setColumns, setSpan, toggleCard} = await import('../src/detail/layoutDraft.mjs');

const DEFAULTS = {
          contactCard: {columns: 1, fields: ['name', 'emailAddresses', 'phoneNumbers']},
          companyCard: {columns: 2, fields: ['IBAN', 'BIC', {key: 'notes', span: 12}]}
      },
      CARDS = ['contactCard', 'companyCard'],
      keys  = (layout, card) => canvasFields(layout, DEFAULTS, card).map(f => f.key);

describe('GO.detail.layoutDraft', () => {
    it('removes a field to hiddenFields and restores it in its place', () => {
        const removed = removeField({}, 'BIC');

        assert.deepEqual(removed, {hiddenFields: ['BIC']});
        assert.deepEqual(keys(removed, 'companyCard'), ['IBAN', 'notes']);
        assert.deepEqual(removeField(removed, 'BIC'), removed, 'twice: once');
        assert.deepEqual(restoreField(removed, 'BIC'), {});
        assert.deepEqual(keys(restoreField(removed, 'BIC'), 'companyCard'), ['IBAN', 'BIC', 'notes'])
    });

    it('adds a removed or unplaced field at the end of a card and shows it', () => {
        const added = placeField({hiddenFields: ['BIC']}, DEFAULTS, 'BIC', 'contactCard');

        assert.deepEqual(keys(added, 'contactCard'), ['name', 'emailAddresses', 'phoneNumbers', 'BIC']);
        assert.deepEqual(keys(added, 'companyCard'), ['IBAN', 'notes'], 'it left its default card');
        assert.equal(added.hiddenFields, undefined);

        // declared, in no card yet
        assert.deepEqual(keys(placeField({}, DEFAULTS, 'birthday', 'companyCard'), 'companyCard'), ['IBAN', 'BIC', 'notes', 'birthday'])
    });

    it('drops a field before or after another one, in its own card or another', () => {
        assert.deepEqual(keys(placeField({}, DEFAULTS, 'notes', 'companyCard', {before: 'IBAN'}), 'companyCard'), ['notes', 'IBAN', 'BIC']);
        assert.deepEqual(keys(placeField({}, DEFAULTS, 'IBAN', 'companyCard', {after: 'BIC'}), 'companyCard'), ['BIC', 'IBAN', 'notes']);

        const moved = placeField({}, DEFAULTS, 'IBAN', 'contactCard', {after: 'name'});

        assert.deepEqual(keys(moved, 'contactCard'), ['name', 'IBAN', 'emailAddresses', 'phoneNumbers']);
        assert.deepEqual(keys(moved, 'companyCard'), ['BIC', 'notes']);
        assert.deepEqual(moved.cards, {contactCard: {fields: ['name', 'IBAN', 'emailAddresses', 'phoneNumbers']}}, 'only the target card is stored');

        // moved again: out of the stored list it was in, with its own width
        const back = placeField(setSpan(moved, DEFAULTS, 'contactCard', 'IBAN', 4), DEFAULTS, 'IBAN', 'companyCard');

        assert.deepEqual(keys(back, 'contactCard'), ['name', 'emailAddresses', 'phoneNumbers']);
        assert.deepEqual(back.cards.companyCard.fields.at(-1), {key: 'IBAN', span: 4})
    });

    it('moves a field by keyboard within its card and across cards', () => {
        let step = moveFieldBy({}, DEFAULTS, CARDS, 'BIC', -1);

        assert.deepEqual(keys(step.layout, 'companyCard'), ['BIC', 'IBAN', 'notes']);
        assert.deepEqual([step.cardKey, step.index], ['companyCard', 0]);

        // past the first place: the end of the previous field card
        step = moveFieldBy(step.layout, DEFAULTS, CARDS, 'BIC', -1);
        assert.deepEqual(keys(step.layout, 'contactCard'), ['name', 'emailAddresses', 'phoneNumbers', 'BIC']);
        assert.deepEqual([step.cardKey, step.index], ['contactCard', 3]);

        // past the last place: the start of the next one
        step = moveFieldBy(step.layout, DEFAULTS, CARDS, 'BIC', 1);
        assert.deepEqual(keys(step.layout, 'companyCard'), ['BIC', 'IBAN', 'notes']);
        assert.deepEqual([step.cardKey, step.index], ['companyCard', 0]);

        assert.equal(moveFieldBy({}, DEFAULTS, CARDS, 'name', -1), null, 'the first field of the first card');
        assert.equal(moveFieldBy({}, DEFAULTS, CARDS, 'notes', 1), null, 'the last field of the last card');
        assert.equal(moveFieldBy({}, DEFAULTS, CARDS, 'unknown', 1), null)
    });

    it('skips removed fields when moving by keyboard', () => {
        const step = moveFieldBy({hiddenFields: ['BIC']}, DEFAULTS, CARDS, 'notes', -1);

        assert.deepEqual(keys(step.layout, 'companyCard'), ['notes', 'IBAN']);
        assert.deepEqual(step.layout.hiddenFields, ['BIC'], 'the removed field stays removed')
    });

    it('sets and clears the width of a field, keeping its row start', () => {
        let draft = setSpan({}, DEFAULTS, 'companyCard', 'IBAN', 12);

        // a default stays a plain key: it keeps the span its card's default gives it
        assert.deepEqual(draft.cards.companyCard.fields, [{key: 'IBAN', span: 12}, 'BIC', 'notes']);
        assert.deepEqual(canvasFields(draft, DEFAULTS, 'companyCard').map(f => f.span), [12, 6, 12]);

        draft = setSpan(draft, DEFAULTS, 'companyCard', 'IBAN', null);
        assert.equal(draft.cards.companyCard.fields[0], 'IBAN');
        assert.equal(canvasFields(draft, DEFAULTS, 'companyCard')[0].span, 6);

        const rowStart = setSpan({cards: {companyCard: {fields: [{key: 'IBAN', span: 4, rowStart: true}]}}}, DEFAULTS, 'companyCard', 'IBAN', null);

        assert.deepEqual(rowStart.cards.companyCard.fields[0], {key: 'IBAN', rowStart: true})
    });

    it('adds and removes a column: ordinary fields follow, own widths stay', () => {
        let draft = setColumns({}, 'companyCard', columnsOf({}, DEFAULTS, 'companyCard') + 1);

        assert.deepEqual(draft, {cards: {companyCard: {columns: 3}}});
        assert.deepEqual(canvasFields(draft, DEFAULTS, 'companyCard').map(f => f.span), [4, 4, 12]);

        draft = setColumns(draft, 'companyCard', 1);
        assert.deepEqual(canvasFields(draft, DEFAULTS, 'companyCard').map(f => f.span), [12, 12, 12]);

        assert.equal(setColumns({}, 'companyCard', 9).cards.companyCard.columns, 4);
        assert.equal(setColumns({}, 'companyCard', 0).cards.companyCard.columns, 1);

        // a card with stored fields keeps them
        const fields = setColumns(placeField({}, DEFAULTS, 'notes', 'companyCard', {before: 'IBAN'}), 'companyCard', 2);

        assert.deepEqual(keys(fields, 'companyCard'), ['notes', 'IBAN', 'BIC'])
    });

    it('keeps placements of fields the editing user does not have (a module they lack)', () => {
        // `secret` comes from a module this manager has no access to: still in the stored layout
        const stored = {cards: {companyCard: {fields: ['IBAN', {key: 'secret', span: 12}, 'BIC', 'notes']}}};

        assert.deepEqual(keys(stored, 'companyCard'), ['IBAN', 'secret', 'BIC', 'notes'], 'the canvas shows it (dimmed)');

        let draft = placeField(stored, DEFAULTS, 'BIC', 'companyCard', {before: 'IBAN'});
        assert.deepEqual(draft.cards.companyCard.fields, ['BIC', 'IBAN', {key: 'secret', span: 12}, 'notes']);

        draft = setSpan(draft, DEFAULTS, 'companyCard', 'IBAN', 12);
        draft = setColumns(removeField(draft, 'notes'), 'companyCard', 3);
        assert.deepEqual(draft.cards.companyCard.fields.find(f => f.key === 'secret'), {key: 'secret', span: 12});

        // an unrelated change in another card leaves it alone
        assert.deepEqual(placeField(stored, DEFAULTS, 'name', 'contactCard', {after: 'phoneNumbers'}).cards.companyCard, stored.cards.companyCard)
    });

    it('keeps a removed field in its stored place when another moves', () => {
        const draft = placeField({hiddenFields: ['BIC']}, DEFAULTS, 'notes', 'companyCard', {before: 'IBAN'});

        // the moved default carries its default width
        assert.deepEqual(draft.cards.companyCard.fields, [{key: 'notes', span: 12}, 'IBAN', 'BIC']);
        assert.deepEqual(keys(restoreField(draft, 'BIC'), 'companyCard'), ['notes', 'IBAN', 'BIC'])
    });

    it('finds the card of a field', () => {
        assert.equal(cardOf({}, DEFAULTS, CARDS, 'BIC'), 'companyCard');
        assert.equal(cardOf({hiddenFields: ['BIC']}, DEFAULTS, CARDS, 'BIC'), 'companyCard', 'removed: still its card');
        assert.equal(cardOf({}, DEFAULTS, CARDS, 'birthday'), null)
    });

    it('moves, shows and hides cards', () => {
        const all = ['contactCard', 'companyCard', 'comments'];

        assert.deepEqual(moveCard({}, all, 'comments', 'contactCard', 'before').order, ['comments', 'contactCard', 'companyCard']);
        assert.deepEqual(moveCard({}, all, 'contactCard', 'comments', 'after').order, ['companyCard', 'comments', 'contactCard']);
        assert.equal(moveCard({}, all, 'contactCard', 'contactCard', 'after'), null);
        assert.deepEqual(moveCardBy({}, all, 'companyCard', -1).order, ['companyCard', 'contactCard', 'comments']);
        assert.equal(moveCardBy({}, all, 'contactCard', -1), null);
        assert.deepEqual(toggleCard({}, 'comments'), {hidden: ['comments']});
        assert.deepEqual(toggleCard({hidden: ['comments']}, 'comments'), {hidden: []})
    });

    it('never changes the layout it was given', () => {
        const stored = {hiddenFields: ['BIC'], cards: {companyCard: {columns: 2, fields: ['IBAN', 'BIC']}}},
              copy   = structuredClone(stored);

        placeField(stored, DEFAULTS, 'notes', 'companyCard', {before: 'IBAN'});
        setSpan(stored, DEFAULTS, 'companyCard', 'IBAN', 12);
        setColumns(stored, 'companyCard', 3);
        removeField(stored, 'IBAN');
        restoreField(stored, 'BIC');
        moveFieldBy(stored, DEFAULTS, CARDS, 'IBAN', -1);
        assert.deepEqual(stored, copy)
    })
});

describe('GO.detail.layoutDraft (review fixes)', () => {
    it('keeps the stored order of cards this detail does not have', () => {
        const moved = moveCard({order: ['main', 'plugin', 'other']}, ['main', 'other'], 'other', 'main', 'before');

        assert.deepEqual(moved.order, ['other', 'main', 'plugin'])
    });

    it('moves a default field to another card with its default width and row start', () => {
        const defaults = {a: {columns: 2, fields: [{key: 'c', span: 12, rowStart: true}]}, b: {columns: 2, fields: ['x']}},
              moved    = placeField({}, defaults, 'c', 'b');

        assert.deepEqual(canvasFields(moved, defaults, 'b').find(f => f.key === 'c'), {key: 'c', span: 12, rowStart: true, hidden: false})
    });
});
