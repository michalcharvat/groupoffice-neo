// Run from www/views/neo: ../../node_modules/.bin/mocha tests/toolbarOverflow.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {computeOverflow, movable} = await import('../src/toolbar/overflow.mjs');
const {default: Button}           = await import('../src/button/Button.mjs');

// the Sync card's module packages toolbar on a 390px phone (widths measured there)
const sync = [
    {id: 'newVersion', width: 115},
    {id: 'rebuildAll', width: 104},
    {id: 'archive',    width: 161},
    {id: 'spacer',     width: 0, grow: true},
    {id: 'search',     width: 48, movable: false},
    {id: 'add',        width: 119}
];

describe('computeOverflow (src/toolbar/overflow.mjs)', () => {
    it('moves nothing while everything fits', () => {
        assert.deepEqual(computeOverflow({items: sync, width: 700, gap: 4, menuWidth: 48}), [])
    });

    it('moves the buttons left of the spacer from the last on, keeping search and Add', () => {
        assert.deepEqual(computeOverflow({items: sync, width: 354, gap: 4, menuWidth: 48}), ['archive', 'rebuildAll'])
    });

    it('takes the buttons right of the spacer from the first on only when the left ones are gone', () => {
        assert.deepEqual(computeOverflow({items: sync, width: 150, gap: 4, menuWidth: 48}), ['archive', 'rebuildAll', 'newVersion', 'add'])
    });

    it('reserves room for the ⋮ button only when it is not there anyway', () => {
        const items = [{id: 'a', width: 100}, {id: 'b', width: 100}, {id: 'c', width: 100}];

        // 300 do not fit in 240: without ⋮'s width one button is enough, with it two
        assert.deepEqual(computeOverflow({items, width: 240, menuWidth: 0}), ['c']);
        assert.deepEqual(computeOverflow({items, width: 240, menuWidth: 48}), ['c', 'b'])
    });

    it('without a spacer moves from the end (System task scheduler: title, Add, Delete, Refresh)', () => {
        const items = [{id: 'title', width: 183, movable: false}, {id: 'add', width: 66}, {id: 'delete', width: 81},
            {id: 'refresh', width: 86}, {id: 'spacer', width: 0, grow: true}];

        assert.deepEqual(computeOverflow({items, width: 354, gap: 4, menuWidth: 48}), ['refresh', 'delete'])
    });

    it('never moves an item that has to stay, even when it still does not fit', () => {
        assert.deepEqual(computeOverflow({items: [{id: 'field', width: 500, movable: false}], width: 300, menuWidth: 48}), [])
    });

    it('leaves the items it was given in their order', () => {
        const items = sync.map(item => ({...item}));

        computeOverflow({items, width: 150, gap: 4, menuWidth: 48});
        assert.deepEqual(items.map(item => item.id), sync.map(item => item.id))
    })
});

describe('movable (src/toolbar/overflow.mjs)', () => {
    const button = config => Neo.create({module: Button, ...config});

    it('pins the phone navigation: the detail back button and the sidebar button', () => {
        assert.equal(movable(button({icon: 'chevron_left', cls: ['small', 'go-for-small-device', 'go-show-center']})), false);
        assert.equal(movable(button({icon: 'menu', cls: ['small', 'go-show-west']})), false);
        assert.equal(movable(button({icon: 'chevron_left', cls: ['small', 'go-hide-west']})), false)
    });

    it('lets a plain action go', () => {
        assert.equal(movable(button({text: 'Edit', icon: 'edit'})), true)
    });

    it('keeps the back button when the detail toolbar is too narrow (sf instances on a 390px phone)', () => {
        // InstanceDetail: back, a wide title, actions, no spacer; without the pin the back button would go last
        const items = [
            {id: 'back',   width: 36, movable: movable(button({cls: ['go-show-center']}))},
            {id: 'title',  width: 300, movable: false},
            {id: 'edit',   width: 48},
            {id: 'delete', width: 48}
        ];

        assert.deepEqual(computeOverflow({items, width: 354, gap: 4, menuWidth: 48}), ['delete', 'edit'])
    })
});
