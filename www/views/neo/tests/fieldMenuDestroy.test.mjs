// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import SelectionModel from '../node_modules/neo.mjs/src/selection/Model.mjs';

setup({appConfig: {name: 'test'}});

const {default: MenuList}       = await import('../src/menu/List.mjs'),
      {default: SelectField}    = await import('../src/form/SelectField.mjs'),
      {default: DateRangeField} = await import('../src/form/DateRangeField.mjs'),
      {default: RecurrenceField} = await import('../src/form/RecurrenceField.mjs');

// a menu that needs no rendered view, as showAt() would return it
const createMenu = () => Neo.create(MenuList, {appName: 'test', items: [{text: 'One'}], selectionModel: {module: SelectionModel}});

describe('GO.menu.List destroy event', () => {
    it('fires destroy once, before the listeners are gone', () => {
        const menu = createMenu();
        let fired = 0;

        menu.on('destroy', () => fired++);
        menu.destroy();
        menu.destroy();
        assert.equal(fired, 1)
    });
});

describe('Field menus let go of a destroyed menu', () => {
    const showAt = MenuList.showAt;
    let menu;

    beforeEach(() => { MenuList.showAt = () => (menu = createMenu()) });
    afterEach(() => { MenuList.showAt = showAt; menu && !menu.isDestroyed && menu.destroy(); menu = null });

    it('SelectField forgets the menu and renders its control closed', async () => {
        const field = Neo.create(SelectField, {appName: 'test', options: [{value: 1, text: 'One'}]});
        field.getDomRect = async () => ({width: 100});

        await field.showMenu();
        assert.equal(field.menu, menu);

        let renders = 0;
        field.renderControl = () => renders++;
        menu.destroy();

        assert.equal(field.menu, null);
        assert.equal(renders, 1);
        field.destroy()
    });

    it('DateRangeField forgets the menu', () => {
        const field = Neo.create(DateRangeField, {appName: 'test'});

        field.showMenu();
        assert.equal(field.menu, menu);
        menu.destroy();
        assert.equal(field.menu, null);
        field.destroy()
    });

    it('RecurrenceField forgets the menu', () => {
        const field = Neo.create(RecurrenceField, {appName: 'test'});

        field.showMenu();
        assert.equal(field.menu, menu);
        menu.destroy();
        assert.equal(field.menu, null);
        field.destroy()
    });
});

describe('GO.menu.List destroy while shown', () => {
    const applyDeltas = Neo.applyDeltas;
    let removed;

    beforeEach(() => { removed = []; Neo.applyDeltas = (windowId, delta) => removed.push(delta) });
    afterEach(() => { Neo.applyDeltas = applyDeltas });

    const floatingMenu = () => Neo.create(MenuList, {appName: 'test', floating: true, items: [{text: 'One'}], selectionModel: {module: SelectionModel}});

    it('removes the DOM of a mounted floating menu (a SelectField getting new options)', () => {
        const menu = floatingMenu(),
              id   = menu.vdom.id;

        menu._mounted = true;
        menu.destroy();
        assert.deepEqual(removed, [{action: 'removeNode', id}])
    });

    it('removes it once a mount flight in progress landed', async () => {
        const menu = floatingMenu(),
              id   = menu.vdom.id;
        let land;

        menu.mountFlight = new Promise(resolve => land = resolve);
        menu.destroy();
        assert.deepEqual(removed, []);

        land();
        await menu.mountFlight;
        await null;
        assert.deepEqual(removed, [{action: 'removeNode', id}])
    });

    it('leaves the removal to neo on destroy(true) (a button replacing its menu)', () => {
        const menu = floatingMenu(),
              id   = menu.vdom.id;

        menu._mounted = true;
        menu.destroy(true, false);
        assert.deepEqual(removed, [{action: 'removeNode', id}], 'only neo\'s own removal')
    });

    it('removes it again once a mount flight landed after destroy(true) (a button replacing a menu still mounting)', async () => {
        const menu = floatingMenu(),
              id   = menu.vdom.id;
        let land;

        menu.parentId    = 'document.body';
        menu.mountFlight = new Promise(resolve => land = resolve);
        menu.destroy(true, false);
        assert.deepEqual(removed, [{action: 'removeNode', id}], 'neo\'s own removal, before the insert lands');

        land();
        await menu.mountFlight;
        await null;
        assert.deepEqual(removed, [{action: 'removeNode', id}, {action: 'removeNode', id}])
    });

    it('removes nothing for a menu that is not shown', () => {
        floatingMenu().destroy();
        createMenu().destroy();
        assert.deepEqual(removed, [])
    });
});
