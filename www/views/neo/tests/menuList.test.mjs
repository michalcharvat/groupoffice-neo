// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import SelectionModel from '../node_modules/neo.mjs/src/selection/Model.mjs';
import DomEvent from '../node_modules/neo.mjs/src/manager/DomEvent.mjs';

setup({appConfig: {name: 'test'}});

const {default: MenuList} = await import('../src/menu/List.mjs');
const {default: UploadButton} = await import('../src/component/UploadButton.mjs');
const {default: uploader} = await import('../src/jmap/Uploader.mjs');

describe('GO.menu.List outside pointer', () => {
    const body      = {id: 'document.body', tagName: 'body', cls: []},
          mousedown = id => DomEvent.fire({eventName: 'mousedown', data: {path: [{id, tagName: 'div', cls: []}, body]}});

    let menu, unmounts, getComponent;

    beforeEach(() => {
        // other test files stub Neo.getComponent, DomEvent.fire looks the menu up through it
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);

        // the menu's own selection model needs a rendered view
        menu = Neo.create(MenuList, {appName: 'test', floating: true, items: [{text: 'One'}], align: {target: 'trigger-node'},
            selectionModel: {module: SelectionModel}});
        unmounts = 0;
        menu.unmount = () => {unmounts++; menu._mounted = false};
        menu._mounted = true;
        menu.syncOutsidePointerListener(true)
    });

    afterEach(() => {
        menu.syncOutsidePointerListener(false);
        menu.destroy();
        Neo.getComponent = getComponent
    });

    it('a mousedown outside the main view (a dialog) closes the menu once', () => {
        mousedown('dialog-west-node');
        mousedown('dialog-west-node');
        assert.equal(unmounts, 1)
    });

    it('a mousedown on the trigger or in the menu keeps it open', () => {
        mousedown('trigger-node');
        mousedown(menu.id);
        assert.equal(unmounts, 0)
    });

    it('drops the body listener once closed', () => {
        menu.syncOutsidePointerListener(false);
        mousedown('dialog-west-node');
        assert.equal(unmounts, 0);
        assert.equal(menu.bodyPointerListener, null)
    });
});

describe('GO.menu.List focus move between its items', () => {
    const FocusManager = Neo.manager.Focus,
          item         = (menu, i) => ({id: menu.id + '__' + i, tagName: 'li', cls: []}),
          event        = (menu, from, to) => ({path: [item(menu, from), {id: menu.id, tagName: 'ul', cls: []}], relatedTarget: to == null ? null : item(menu, to)});

    let menu, unmounts, getComponent;

    beforeEach(() => {
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);

        menu = Neo.create(MenuList, {appName: 'test', floating: true, items: [{text: 'One'}, {text: 'Two'}], align: {target: 'trigger-node'},
            selectionModel: {module: SelectionModel}});
        unmounts = 0;
        menu.unmount = () => {unmounts++; menu._mounted = false};
        menu._mounted = true;
        FocusManager.onFocusin({windowId: 'w1', componentPath: [menu.id], data: event(menu, 0, null)})
    });

    afterEach(() => {
        FocusManager.removeWindow('w1');
        menu.destroy();
        Neo.getComponent = getComponent
    });

    it('keeps the menu open when the focusin of a move to another item comes after the focus manager gap', async () => {
        // a busy App worker: the focusout's leave comes due before its focusin is handled
        FocusManager.onFocusout({windowId: 'w1', componentPath: [menu.id], data: event(menu, 0, 1)});
        await new Promise(resolve => setTimeout(resolve, FocusManager.maxFocusInOutGap + 30));
        FocusManager.onFocusin({windowId: 'w1', componentPath: [menu.id], data: event(menu, 1, 0)});

        assert.equal(unmounts, 0);
        assert.equal(menu.menuFocus, true)
    });

    it('still closes when the focus leaves the menu', async () => {
        FocusManager.onFocusout({windowId: 'w1', componentPath: [menu.id], data: event(menu, 0, null)});
        await new Promise(resolve => setTimeout(resolve, FocusManager.maxFocusInOutGap + 30));

        assert.equal(unmounts, 1)
    });

    it('still closes on a paired move out of the menu (the focusin\'s data: oldPath the destination)', () => {
        FocusManager.onFocusout({windowId: 'w1', componentPath: [menu.id], data: event(menu, 0, null)});
        // Tab to a field: the focusin comes in time, focusMove() hands its data to the leave
        FocusManager.onFocusin({windowId: 'w1', componentPath: ['other-field'],
            data: {path: [{id: 'other-field', tagName: 'input', cls: []}], relatedTarget: item(menu, 0)}});

        assert.equal(unmounts, 1)
    });

    it('still closes when the focus moves to the field that opened it', async () => {
        FocusManager.onFocusout({windowId: 'w1', componentPath: [menu.id],
            data: {...event(menu, 0, null), relatedTarget: {id: 'trigger-node', tagName: 'button', cls: []}}});
        await new Promise(resolve => setTimeout(resolve, FocusManager.maxFocusInOutGap + 30));

        assert.equal(unmounts, 1)
    });
});

describe('GO.menu.List item text', () => {
    it('puts the item text into a vdom text node, which neo escapes: no escapeHtml() by the caller', () => {
        const menu    = Neo.create(MenuList, {appName: 'test', items: [{text: 'Jane <jane@example.org> R&D'}], selectionModel: {module: SelectionModel}}),
              content = menu.createItemContent(menu.store.getAt(0), 0);

        assert.equal(content.find(node => node.cls?.includes('neo-content')).text, 'Jane <jane@example.org> R&D');
        assert.ok(!content.some(node => 'html' in node));
        menu.destroy()
    });
});

describe('GO.menu.List icon colour', () => {
    it('iconColor adds the hue class to the icon, items without one keep the plain icon', () => {
        const menu = Neo.create(MenuList, {appName: 'test', items: [{text: 'PDF', icon: 'picture_as_pdf', iconColor: 'red'}, {text: 'Edit', icon: 'edit'}],
                  selectionModel: {module: SelectionModel}}),
              icon = i => menu.createItemContent(menu.store.getAt(i), i).find(node => node.tag === 'i');

        assert.deepEqual(icon(0).cls, ['neo-menu-icon', 'go-icon', 'go-hue-red']);
        assert.deepEqual(icon(1).cls, ['neo-menu-icon', 'go-icon']);
        menu.destroy()
    });
});

describe('GO.menu.List upload items', () => {
    let initVnode;

    // no main thread here: the hidden upload buttons are not mounted
    beforeEach(() => {
        initVnode = UploadButton.prototype.initVnode;
        UploadButton.prototype.initVnode = () => {}
    });

    afterEach(() => {
        UploadButton.prototype.initVnode = initVnode
    });

    it('renders a label for a hidden input and calls the handler with the chosen files, not on the click', () => {
        const calls = [],
              menu  = Neo.create(MenuList, {appName: 'test', selectionModel: {module: SelectionModel}, items: [
                  {text: 'Upload', upload: {accept: '.docx', multiple: false}, handler: data => calls.push(data)},
                  {text: 'Plain'}
              ]}),
              content = menu.createItemContent(menu.store.getAt(0), 0),
              button  = menu.itemUploads[0];

        assert.equal(menu.store.getAt(0).handler, null);
        assert.equal(content[0].tag, 'label');
        assert.equal(content[0].for, button.getInputId());
        assert.equal(button.accept, '.docx');
        assert.equal(button.multiple, false);
        assert.ok(Array.isArray(menu.createItemContent(menu.store.getAt(1), 1)));
        assert.equal(menu.itemUploads[1], undefined);

        button.fire('files', {files: ['a.docx']});
        assert.deepEqual(calls.map(c => c.files), [['a.docx']]);

        menu.destroy();
        assert.ok(button.isDestroyed)
    });

    it('with autoUpload uploads the files and calls the handler with the blobs', async () => {
        const calls      = [],
              uploadMany = uploader.uploadMany,
              menu       = Neo.create(MenuList, {appName: 'test', selectionModel: {module: SelectionModel}, items: [
                  {text: 'Upload', upload: {autoUpload: true}, handler: data => calls.push(data)}
              ]});

        uploader.uploadMany = async files => files.map(name => ({blobId: 'id-' + name}));

        try {
            menu.createItemContent(menu.store.getAt(0), 0);
            await menu.onUploadFiles(menu.itemUploads[0], menu.itemUploadConfigs[0], ['a.txt']);
            assert.deepEqual(calls.map(c => c.blobs), [[{blobId: 'id-a.txt'}]])
        } finally {
            uploader.uploadMany = uploadMany;
            menu.destroy()
        }
    });

    it('keeps the input of an open chooser after the menu is destroyed (showAt) until files are chosen', () => {
        const calls = [],
              menu  = Neo.create(MenuList, {appName: 'test', selectionModel: {module: SelectionModel}, items: [
                  {text: 'Upload', upload: {}, handler: data => calls.push(data)},
                  {text: 'Other', upload: {}}
              ]});

        menu.createItemContent(menu.store.getAt(0), 0);
        menu.createItemContent(menu.store.getAt(1), 1);

        const [open, other] = menu.itemUploads;

        open.choosing = true; // onItemClick() of its item
        menu.destroy();
        assert.ok(other.isDestroyed);
        assert.ok(!open.isDestroyed);

        open.fire('files', {files: ['a.txt']});
        assert.deepEqual(calls.map(c => c.files), [['a.txt']]);
        assert.ok(open.isDestroyed)
    });
});

describe('GO.menu.List copyValue items', () => {
    let writer, origImport, origRegister, origWrite, origToast, registered, toasts;

    beforeEach(() => {
        // other test files put the real addon at this namespace
        writer = Neo.ns('GO.main.addon.ClipboardWriter', true);
        origImport = Neo.Main.importAddon;
        origRegister = writer.register;
        origWrite = writer.writeText;
        origToast = Neo.toast;
        registered = new Map();
        toasts = [];
        Neo.Main.importAddon = async () => {};
        writer.register = async ({id, text}) => text === null ? registered.delete(id) : registered.set(id, text);
        writer.writeText = async ({text}) => text === 'refused' ? false : true;
        Neo.toast = args => toasts.push(args.msg)
    });

    afterEach(() => {
        Neo.Main.importAddon = origImport;
        writer.register = origRegister;
        writer.writeText = origWrite;
        Neo.toast = origToast
    });

    const settle = () => new Promise(r => setTimeout(r, 10));

    it('registers the item elements with their text while shown, the default handler reports the copy', async () => {
        const own  = [],
              menu = Neo.create(MenuList, {appName: 'test', windowId: 1, selectionModel: {module: SelectionModel}, items: [
                  {text: 'Copy command', copyValue: 'ssh web@host'},
                  {text: 'Plain'},
                  {text: 'Own', copyValue: 'refused', handler: () => own.push('own')}
              ]}),
              idOf = index => menu.getItemId(menu.store.getAt(index));

        menu.registerCopyValues(true);
        await settle();
        assert.deepEqual([...registered], [[idOf(0), 'ssh web@host'], [idOf(2), 'refused']]);

        await menu.store.getAt(0).handler();
        menu.store.getAt(2).handler();
        assert.deepEqual(toasts, ['Value copied to clipboard']);
        assert.deepEqual(own, ['own']);

        menu.registerCopyValues(false);
        await settle();
        assert.equal(registered.size, 0);
        menu.destroy()
    });

    it('a refused copy says so', async () => {
        const menu = Neo.create(MenuList, {appName: 'test', windowId: 1, selectionModel: {module: SelectionModel}, items: [{text: 'Copy', copyValue: 'refused'}]});

        await menu.store.getAt(0).handler();
        assert.deepEqual(toasts, ['Sorry, the text could not be copied to the clipboard']);
        menu.destroy()
    });

    it('items replaced while shown (loadMoreMenu() after "Loading...") register the new values only', async () => {
        const menu = Neo.create(MenuList, {appName: 'test', windowId: 1, selectionModel: {module: SelectionModel}, items: [{text: 'Loading...'}]});

        menu._mounted = true;
        menu.items = [{id: 'copyCommand', text: 'Copy', copyValue: 'one'}];
        await settle();
        assert.deepEqual([...registered.values()], ['one']);

        menu.items = [{id: 'copyCommand2', text: 'Copy', copyValue: 'two'}];
        await settle();
        assert.deepEqual([...registered.values()], ['two']);

        menu.destroy();
        await settle();
        assert.equal(registered.size, 0)
    });
});

describe('GO.menu.List focus on open', () => {
    const addon = Neo.ns('Neo.main.addon', true),
          dom   = Neo.ns('Neo.main.DomAccess', true);

    let origModality, origNavigator, origFocus, calls, menu;

    beforeEach(() => {
        origModality  = addon.InputModality;
        origNavigator = addon.Navigator;
        origFocus     = dom.focus;
        calls = [];
        addon.Navigator = {...origNavigator, navigateTo: ({target}) => calls.push(['item', target])};
        dom.focus = ({id, modality}) => calls.push(['menu', id, modality]);
        menu = Neo.create(MenuList, {appName: 'test', windowId: 1, selectionModel: {module: SelectionModel}, items: [{text: 'One'}, {text: 'Two'}]});
        menu._mounted = true
    });

    afterEach(() => {
        addon.InputModality = origModality;
        addon.Navigator     = origNavigator;
        dom.focus           = origFocus;
        menu._mounted = false;
        menu.destroy()
    });

    it('the menu root is focusable', () => {
        assert.equal(menu.vdom.tabIndex, -1)
    });

    it('opened with the pointer, the menu itself takes the focus: no item is active', async () => {
        addon.InputModality = {getModality: async () => 'pointer'};
        await menu.focusOnArrival();
        assert.deepEqual(calls, [['menu', menu.id, 'pointer']])
    });

    it('opened with the keyboard, the first item takes the focus', async () => {
        addon.InputModality = {getModality: async () => 'keyboard'};
        await menu.focusOnArrival();
        assert.deepEqual(calls, [['item', 0]])
    });

    it('without the InputModality addon, the first item takes the focus (neo default)', async () => {
        addon.InputModality = undefined;
        await menu.focusOnArrival();
        assert.deepEqual(calls, [['item', 0]])
    });

    it('focus() on the menu (neo enters a submenu preview so) goes to the first item, an item id to that item', () => {
        menu.focus();
        menu.focus('item-node');
        assert.deepEqual(calls, [['item', 0], ['item', 'item-node']])
    });

    it('a menu without an enabled item ("Loading...") keeps the focus on its root', () => {
        menu.items = [{text: 'Loading...', disabled: true}];
        menu.focus();
        assert.deepEqual(calls, [['menu', menu.id, undefined]])
    });

    it('the focus moving onto the menu itself (a click on its padding) forgets the active item', () => {
        const subscribed = [];

        addon.Navigator.subscribe = data => subscribed.push(data);
        menu.hasNavigator = true;
        const node = (id, cls = []) => ({id, cls});

        menu.onFocusMove({path: [node(menu.id)], oldPath: [node(menu.id + '__1', ['neo-list-item']), node(menu.id)]});
        menu.onFocusMove({path: [node(menu.id + '__2', ['neo-list-item']), node(menu.id)], oldPath: [node(menu.id)]});
        assert.deepEqual(subscribed, [menu.navigator]);
        menu.hasNavigator = false
    });

    it('closed before the modality answer arrived: nothing takes the focus', async () => {
        addon.InputModality = {getModality: async () => {menu._mounted = false; return 'pointer'}};
        await menu.focusOnArrival();
        assert.deepEqual(calls, [])
    });
});

describe('GO.menu.List check items', () => {
    it('shows the check box icon and leaves the state to the handler, not neo 14.2\'s checkable command', () => {
        const menu = Neo.create(MenuList, {appName: 'test', selectionModel: {module: SelectionModel}, items: [
            {text: 'Show archived', checked: true, handler: () => {}},
            {text: 'Show hidden', checked: false}
        ]});

        assert.deepEqual(menu.itemIcons, ['check_box', 'check_box_outline_blank']);
        // no boolean checked on the records: neo would toggle it, keep the menu open and add its own tick
        menu.store.items.forEach(record => assert.notEqual(typeof record.checked, 'boolean'));
        assert.equal(menu.isCheckableCommand(menu.store.items[0]), false);
        menu.destroy()
    });

    it('shows a radio button icon for an item with a group', () => {
        const menu = Neo.create(MenuList, {appName: 'test', selectionModel: {module: SelectionModel}, items: [
            {text: 'High', group: 'priority', checked: true},
            {text: 'Low', group: 'priority', checked: false}
        ]});

        assert.deepEqual(menu.itemIcons, ['radio_button_checked', 'radio_button_unchecked']);
        menu.destroy()
    })
});
