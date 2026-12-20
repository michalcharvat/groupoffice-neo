// Run from www/views/neo: ../../node_modules/.bin/mocha tests/toolbarOverflow.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {computeOverflow, menuButton, movable, takesPart} = await import('../src/toolbar/overflow.mjs');
const {default: Button}           = await import('../src/button/Button.mjs');
const {default: Toolbar}          = await import('../node_modules/neo.mjs/src/toolbar/Base.mjs');
const {default: UploadButton}     = await import('../src/component/UploadButton.mjs');
const {default: DetailPanel}      = await import('../src/detail/Panel.mjs');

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

describe('overflow host (src/toolbar/overflow.mjs)', () => {
    it("a detail panel's toolbar takes part and its own ⋮ (More) takes the moved buttons, no second ⋮", () => {
        const detail  = Neo.create({module: DetailPanel}),
              toolbar = detail.getReference('toolbar'),
              more    = detail.getReference('moreButton');

        assert.equal(takesPart(toolbar), true);
        assert.equal(menuButton(toolbar), more);

        // a detail that hides its ⋮ (esbjobs VesselDetail): overflow.mjs adds its own
        more.hidden = true;
        assert.equal(menuButton(toolbar), null);
        detail.destroy()
    });

    it("neo's own toolbar subclasses and panel headers stay out", () => {
        class Tabs extends Toolbar {static config = {className: 'Test.Tabs'}}
        Neo.setupClass(Tabs);

        assert.equal(takesPart(Neo.create({module: Tabs})), false);
        assert.equal(takesPart(Neo.create({module: Toolbar, cls: ['neo-header-toolbar']})), false);
        assert.equal(takesPart(Neo.create({module: Toolbar, overflowMenu: false})), false)
    });

    it('syncOverflowMenu() puts the moved buttons above the menu and takes them out again, keeping disabled items', async () => {
        const toolbar = Neo.create({module: Toolbar, items: [
                  {module: Button, icon: 'gpp_good', tooltip: 'Add Certificate', reference: 'add'},
                  {module: Button, icon: 'more_vert', reference: 'more', isOverflowMenu: true, menu: [
                      {id: 'print', text: 'Print'}, {id: 'delete', text: 'Delete'}
                  ]}
              ]}),
              add  = toolbar.getReference('add'),
              more = toolbar.getReference('more');

        await more.menuListReady;
        await more.setMenuItemDisabled('delete', true);

        add.addCls('go-tb-overflowed');
        toolbar.syncOverflowMenu(more);
        assert.deepEqual(more.menuList.items.map(item => item.text ?? 'separator'), ['Add Certificate', 'separator', 'Print', 'Delete']);
        assert.equal(more.menuList.store.get('delete').disabled, true);

        // opened again: still one copy
        toolbar.syncOverflowMenu(more);
        assert.equal(more.menuList.items.filter(item => item.text === 'Add Certificate').length, 1);

        // everything fits again
        add.removeCls('go-tb-overflowed');
        toolbar.syncOverflowMenu(more);
        assert.deepEqual(more.menuList.items.map(item => item.text), ['Print', 'Delete']);
        assert.equal(more.menuList.store.get('delete').disabled, true)
    });

    it('a menu replaced while ⋮ opens still gets the moved buttons (GO.button.Button toggleMenu())', async () => {
        const toolbar = Neo.create({module: Toolbar, items: [
                  {module: Button, icon: 'edit', tooltip: 'Edit', reference: 'edit', cls: ['go-tb-overflowed']},
                  {module: Button, icon: 'more_vert', reference: 'more', isOverflowMenu: true, menu: [{id: 'print', text: 'Print'}]}
              ]}),
              more    = toolbar.getReference('more'),
              opening = more.toggleMenu();

        more.menu = [{id: 'cv', text: 'Download CV'}];
        await opening;
        assert.deepEqual(more.menuList.items.map(item => item.text ?? 'separator'), ['Edit', 'separator', 'Download CV'])
    });

    it('a moved upload button becomes an upload item of the menu: its files go through the button', () => {
        const toolbar = Neo.create({module: Toolbar, items: [
                  {module: UploadButton, buttonText: '', tooltip: 'Add from file', accept: '.pdf', multiple: false, reference: 'upload'}
              ]}),
              upload = toolbar.getReference('upload'),
              fired  = [];

        upload.on('files', ({files}) => fired.push(files));
        upload.addCls('go-tb-overflowed');

        const [item] = toolbar.overflowMenuItems();

        assert.deepEqual(item.upload, {multiple: false, directory: false, accept: '.pdf'});
        assert.equal(item.text, 'Add from file');
        item.handler({files: ['a.pdf']});
        assert.deepEqual(fired, [['a.pdf']])
    })
});
