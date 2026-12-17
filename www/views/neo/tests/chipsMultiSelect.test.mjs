// Run from www/views/neo: ../../node_modules/.bin/mocha tests/chipsMultiSelect.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Chips}          = await import('../src/form/Chips.mjs'),
      {default: MenuList}       = await import('../src/menu/List.mjs'),
      {default: SelectionModel} = await import('../node_modules/neo.mjs/src/selection/ListModel.mjs'),
      {default: client}         = await import('../src/jmap/Client.mjs');

const CATS = [{id: 1, name: 'Home'}, {id: 2, name: 'Work'}, {id: 3, name: 'Sport'}];

describe('GO.menu.List keepOpen check items (Chips multiSelect)', () => {
    it('keeps checked on the record: neo toggles it and the menu stays open; the icon follows the state', () => {
        const menu = Neo.create(MenuList, {appName: 'test', selectionModel: {module: SelectionModel}, items: [
            {text: 'Home', checked: true, keepOpen: true},
            {text: 'Work', checked: false, keepOpen: true}
        ]});
        let unmounted = false;

        menu.unmount = () => { unmounted = true };
        const [home, work] = menu.store.items,
              icon = record => menu.createItemContent(record, menu.store.indexOf(record))[0].text;

        assert.equal(menu.isCheckableCommand(home), true);
        assert.equal(icon(home), 'check_box');
        assert.equal(icon(work), 'check_box_outline_blank');
        // GO's icon, not neo's own tick
        assert.ok(!menu.createItemContent(home, 0).some(node => node.cls?.includes('neo-menu-check')));

        menu.onKeyDownEnter(menu.getItemId(work));
        assert.equal(work.checked, true);
        assert.equal(icon(work), 'check_box');
        assert.equal(unmounted, false, 'the menu stays open');
        menu.destroy()
    })
});

describe('Chips multiSelect (GOUI rowSelectionConfig multiSelect)', () => {
    const {queryGet, get} = client,
          showAt          = MenuList.showAt;
    let shown, menu;

    beforeEach(() => {
        shown = null;
        client.queryGet = async (entity, {limit}) => ({list: CATS.slice(0, limit)});
        client.get = async (entity, ids) => ids.map(id => CATS.find(r => String(r.id) === id));
        // a real menu, so the ticks live on its records as in the browser
        MenuList.showAt = config => (shown = config, menu = Neo.create(MenuList, {appName: 'test', selectionModel: {module: SelectionModel}, items: config.items}));
    });
    afterEach(() => { Object.assign(client, {queryGet, get}); MenuList.showAt = showAt; menu?.destroy() });

    const tick = record => menu.onKeyDownEnter(menu.getItemId(record));

    it('lists the chosen ones ticked, keeps the menu open, applies ticks and unticks on close', async () => {
        const field = Neo.create(Chips, {appName: 'test', entity: 'Cat', multiSelect: true, value: [1, 99]});

        await field.showMenu();
        assert.deepEqual(shown.items.map(i => [i.text, i.checked, i.keepOpen]), [['Home', true, true], ['Work', false, true], ['Sport', false, true]]);

        const [home, work, sport] = menu.store.items;
        tick(work); tick(sport); tick(home);
        // nothing applied while the menu is open
        assert.deepEqual(field.value, [1, 99]);

        menu.onClose();
        // 99 was not in the menu: it stays
        assert.deepEqual(field.value, [99, 2, 3]);
    });

    it('changes nothing when the ticks are as they were, but uses up the search text', async () => {
        const field = Neo.create(Chips, {appName: 'test', entity: 'Cat', multiSelect: true, value: [2]});
        let changes = 0;

        field.userChange = () => changes++;
        field.inputText = 'Home';
        await field.showMenu();
        tick(menu.store.items[0]); tick(menu.store.items[0]);
        menu.onClose();
        assert.equal(changes, 0);
        // a later flush() must not add "Home"
        assert.equal(field.inputText, '');
    });

    it('applies only the changed ticks: a chip removed while the menu was open stays removed', async () => {
        const field = Neo.create(Chips, {appName: 'test', entity: 'Cat', multiSelect: true, value: [1, 2]});

        await field.showMenu();
        field.value = [2];
        tick(menu.store.items[2]);
        menu.onClose();
        assert.deepEqual(field.value, [2, 3]);
    });

    it('applies the ticks when the menu is closed by code (setJmapFilter)', async () => {
        const field = Neo.create(Chips, {appName: 'test', entity: 'Cat', multiSelect: true, value: []});

        await field.showMenu();
        tick(menu.store.items[1]);
        field.setJmapFilter({});
        assert.deepEqual(field.value, [2]);
    });

    it('adds a value once when two entries map to it', async () => {
        const field = Neo.create(Chips, {appName: 'test', entity: 'Cat', multiSelect: true, value: [], pickerRecordToValue: () => 7});

        await field.showMenu();
        tick(menu.store.items[0]); tick(menu.store.items[1]);
        menu.onClose();
        assert.deepEqual(field.value, [7]);
    });

    it('without multiSelect one click adds one and the chosen ones are left out (GO 26)', async () => {
        const field = Neo.create(Chips, {appName: 'test', entity: 'Cat', value: [1]});

        await field.showMenu();
        assert.deepEqual(shown.items.map(i => i.text), ['Work', 'Sport']);
        assert.equal(shown.items[0].checked, undefined);
        shown.items[0].handler();
        assert.deepEqual(field.value, [1, 2]);
    });
});
