// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.view.MainView gaps of ExtJS MainLayout.js: Ctrl/Cmd+Shift+N / M with their tooltip hint, the offline dialog,
// the "Success" toast after a quick add.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: MainView, shortcutHint} = await import('../apps/go/view/MainView.mjs');

describe('GO.view.MainView Ctrl+Shift+N / M', () => {
    const hotKeysOf = async view => {
        const importAddon = Neo.Main.importAddon;
        Neo.Main.importAddon = async () => {};
        try {
            await MainView.prototype.initHotKeys.call(view)
        } finally {
            Neo.Main.importAddon = importAddon
        }
        return view.hotKeys
    };

    it('registers both combos with Ctrl and Cmd', async () => {
        let add = 0, menu = 0;
        const keys = await hotKeysOf({hotKeys: {}, callExtensions: () => [], addDomListeners() {}, isDestroyed: true,
            openAddMenu: () => add++, openMainMenuByKey: () => menu++});

        keys['Ctrl+Shift+KeyN']();
        keys['Shift+Meta+KeyN']();
        keys['Ctrl+Shift+KeyM']();
        keys['Shift+Meta+KeyM']();
        assert.deepEqual([add, menu], [2, 2])
    });

    it('opens the "+" menu only when it is shown and closed', () => {
        let toggled = 0;
        const button = {hidden: false, menuList: null, toggleMenu: () => toggled++},
              view   = {getReference: () => button};

        MainView.prototype.openAddMenu.call(view);
        assert.equal(toggled, 1);
        button.menuList = {hidden: false};           // open: a second press does not close it
        MainView.prototype.openAddMenu.call(view);
        button.menuList = {hidden: true};
        button.hidden   = true;                      // no module with quickAdd
        MainView.prototype.openAddMenu.call(view);
        assert.equal(toggled, 1)
    });

    it('opens the main menu by the keyboard unless the launcher or the list is open', () => {
        const calls = [],
              view  = {launcherOpen: false, mainMenuList: null, openMainMenu: data => calls.push(data),
                       getReference() {return {isOpen: () => view.launcherOpen}}};

        MainView.prototype.openMainMenuByKey.call(view);
        assert.deepEqual(calls, [{detail: 0}]);
        view.mainMenuList = {hidden: false};
        MainView.prototype.openMainMenuByKey.call(view);
        view.mainMenuList = null;
        view.launcherOpen = true;
        MainView.prototype.openMainMenuByKey.call(view);
        assert.equal(calls.length, 1);
        // a list closed by Escape is dropped first: openMainMenu() would only drop it and open nothing
        view.launcherOpen = false;
        view.mainMenuList = {hidden: true};
        MainView.prototype.openMainMenuByKey.call(view);
        assert.equal(view.mainMenuList, null);
        assert.equal(calls.length, 2)
    });

    it('writes the hint as ExtJS did, ⌘ on a Mac', () => {
        assert.equal(shortcutHint('N', 'MacIntel'), ' (⌘ + ⇧ + N)');
        assert.equal(shortcutHint('M', 'Win32'), ' (CTRL + SHIFT + M)')
    });
});

describe('GO.view.MainView offline dialog', () => {
    const tick = () => new Promise(resolve => setTimeout(resolve, 0));

    // runs initOfflineDialog() with the addon stubbed: register() answers `online`, `onRegister` runs meanwhile
    const init = async (view, {online = true, onRegister = () => {}} = {}) => {
        const calls = [],
              addon = Neo.ns('GO.main.addon.OnlineState', true),
              saved = [Neo.Main.importAddon, addon.register, addon.unregister];

        Neo.Main.importAddon = async o => calls.push(o.name);
        addon.register   = async o => {calls.push('register ' + o.id); onRegister(); return online};
        addon.unregister = o => calls.push('unregister ' + o.id);
        try {
            await MainView.prototype.initOfflineDialog.call(view)
        } finally {
            [Neo.Main.importAddon, addon.register, addon.unregister] = saved
        }
        return calls
    };
    const viewOf = () => ({appName: 'test', windowId: null, id: 'main-1', isDestroyed: false, offlineDialog: null, destroy() {},
                           showOffline: MainView.prototype.showOffline, addDomListeners(l) {this.domListeners = l}});

    it('shows one modal, not closable dialog on offline and closes it on online (WS/OnlineState)', async () => {
        const view = viewOf();

        assert.deepEqual(await init(view), ['WS/OnlineState', 'register main-1']);
        assert.equal(view.onlineStateReady, true);
        assert.equal(view.offlineDialog, null);

        const onlineState = online => view.domListeners.goOnlineState.call(view, {online});

        onlineState(false);
        const dialog = view.offlineDialog;
        onlineState(false);
        assert.equal(view.offlineDialog, dialog, 'one dialog');
        assert.equal(dialog.className, 'GO.WaitDialog');
        assert.equal(dialog.title, 'Browser is offline');
        assert.equal(dialog.getReference('status').text, 'Waiting for connection to return...');
        assert.equal(dialog.modal, true);
        dialog.onEscape({});
        assert.ok(!dialog.isDestroyed, 'Escape does not close it');

        // the header shortcuts do nothing behind it
        let opened = 0;
        const shell = {offlineDialog: dialog, getReference: () => ({hidden: false, menuList: null, toggleMenu: () => opened++, isOpen: () => false}),
                       openMainMenu: () => opened++};
        MainView.prototype.openAddMenu.call(shell);
        MainView.prototype.openMainMenuByKey.call(shell);
        assert.equal(opened, 0);

        onlineState(true);
        assert.equal(view.offlineDialog, null);
        await tick();
        assert.ok(dialog.isDestroyed || dialog.closing || dialog.hidden, 'closed');
        dialog.isDestroyed || dialog.destroy()
    });

    it('shows the dialog at once when the browser starts offline', async () => {
        const view = viewOf();

        await init(view, {online: false});
        assert.equal(view.offlineDialog?.className, 'GO.WaitDialog');
        view.offlineDialog.destroy()
    });

    it('unregisters when the view went while it registered', async () => {
        const view = viewOf();

        assert.deepEqual(await init(view, {onRegister: () => view.isDestroyed = true}), ['WS/OnlineState', 'register main-1', 'unregister main-1']);
        assert.equal(view.onlineStateReady, undefined)
    });
});

describe('GO.view.MainView quick add', () => {
    const quickAdd = async dialog => {
        const texts = [],
              view  = {navCount: 0, activeHash: 'notes', isDestroyed: false, isSingleInstance: () => false,
                       showModule: async () => ({onQuickAdd: async () => dialog}), callExtensions: () => [],
                       standaloneRoute: () => 'notes', notifySuccess: text => texts.push(text)};

        await MainView.prototype.quickAdd.call(view, {name: 'notes'});
        return texts
    };

    it('says "Success" once the dialog onQuickAdd() returned saves a new item, not on a draft', async () => {
        const dialog = {on(listeners) {this.listeners = listeners}},
              texts  = await quickAdd(dialog);

        dialog.listeners.save({response: {}}); // the composer's draft first
        dialog.listeners.save({isNew: true});
        assert.deepEqual(texts, ['The data was saved successfully'])
    });

    it('says it once: a dialog that fires save and saved (notes), the composer on send', async () => {
        const note  = {on(listeners) {this.listeners = listeners}},
              texts = await quickAdd(note);

        note.listeners.save({isNew: true, data: {id: 1}});
        note.listeners.saved({id: 1});
        assert.deepEqual(texts, ['The data was saved successfully']);

        const composer = {on(listeners) {this.listeners = listeners}},
              sent     = await quickAdd(composer);

        composer.listeners.send({response: {}});
        assert.deepEqual(sent, ['Your message was sent successfully'])
    });

    it('the calendar event editor: saved {isNew}', async () => {
        const editor = {on(listeners) {this.listeners = listeners}},
              texts  = await quickAdd(editor);

        editor.listeners.saved({isNew: true});
        assert.deepEqual(texts, ['The data was saved successfully'])
    });

    it('needs no dialog back', async () => {
        assert.deepEqual(await quickAdd(undefined), [])
    });
});
