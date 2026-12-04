// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs');
const {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs');
const {default: MenuList}       = await import('../src/menu/List.mjs');
const {phoneClick, phoneDigits, phoneMenuItems} = await import('../src/phoneMenu.mjs');
const {notify}                  = await import('../src/Notify.mjs');

describe('GO phone number menu (phoneActions)', () => {
    const owner = {appName: 'test', windowId: 1};
    let opened, shown, origOpen, origShowAt, origSession;

    beforeEach(() => {
        opened      = [];
        shown       = null;
        origOpen    = Neo.Main.windowOpen;
        origShowAt  = MenuList.showAt;
        origSession = client.session;
        Neo.Main.windowOpen = async args => {opened.push(args.url); return true};
        MenuList.showAt     = config => (shown = {...config, align: {...config.align, target: config.target}});
        client.session      = {userId: 1, capabilities: {'go:sf:demo': {mayRead: true}}}
    });

    afterEach(() => {
        Neo.Main.windowOpen = origOpen;
        MenuList.showAt     = origShowAt;
        client.session      = origSession;
        ModuleRegistry.unregister('demo');
        ModuleRegistry.unregister('secret')
    });

    it('strips the number to digits and +', () => {
        assert.equal(phoneDigits('+31 (6) 1234-5678'), '+31612345678');
        assert.equal(phoneDigits(null), '')
    });

    it('calls the number without module actions', async () => {
        assert.equal(phoneClick(owner, {target: 'x', entity: 'Contact', id: 5, number: '+31 6 12', name: 'Jane'}) instanceof Promise, true);
        await Promise.resolve();
        assert.deepEqual(opened, ['tel:+31612']);
        assert.equal(shown, null)
    });

    it('shows Call, Copy and the module items of accessible modules, handlers get the stripped number and the owner', async () => {
        const got = [];

        ModuleRegistry.register({package: 'sf', name: 'demo', capability: 'go:sf:demo',
            phoneActions: [{text: 'Demo', icon: 'star', handler: (args, o) => got.push(args, o)}]});
        ModuleRegistry.register({package: 'sf', name: 'secret', capability: 'go:sf:secret',
            phoneActions: [{text: 'Hidden', handler: () => {}}]});

        phoneClick(owner, {target: 'link-1', entity: 'Contact', id: 5, number: '+31 6 12', name: 'Jane'});

        assert.equal(shown.target, 'link-1');
        assert.deepEqual(shown.items.map(i => i.text), ['Call', 'Copy to clipboard', 'Demo']);
        shown.items[2].handler({});
        assert.deepEqual(got, [{entity: 'Contact', id: 5, number: '+31612', name: 'Jane'}, owner]);
        assert.equal(got[1], owner);
        shown.items[0].handler();
        await Promise.resolve();
        assert.deepEqual(opened, ['tel:+31612'])
    });

    it('a second click on the same link closes the menu, a failing action shows an error', async () => {
        const toasts = [], origToast = Neo.toast, owner = {appName: 'test', windowId: 1};

        Neo.toast = args => toasts.push(args.msg);
        ModuleRegistry.register({package: 'sf', name: 'demo', capability: 'go:sf:demo',
            phoneActions: [{text: 'Demo', handler: async () => {throw new Error('no topic')}}]});

        try {
            const first = phoneClick(owner, {target: 'link-1', number: '1'});
            assert.equal(phoneClick(owner, {target: 'link-1', number: '1'}), null);
            assert.equal(first.hidden, true);

            await phoneClick(owner, {target: 'link-1', number: '1'}).items[2].handler();
            assert.deepEqual(toasts, ['no topic'])
        } finally {
            Neo.toast = origToast
        }
    });

    it('a handler toasts through the owner it gets', async () => {
        const toasts = [], origToast = Neo.toast;

        Neo.toast = args => toasts.push(args);

        try {
            const items = phoneMenuItems(owner, {number: '1'}, [{text: 'Send', handler: async (args, o) => {
                await Promise.resolve();
                o.isDestroyed || notify(o, 'Sent to your phone')
            }}]);

            await items[2].handler();
            assert.deepEqual(toasts.map(t => [t.msg, t.appName, t.windowId]), [['Sent to your phone', 'test', 1]])
        } finally {
            Neo.toast = origToast
        }
    });

    it('no error toast when the owner was destroyed before the action failed', async () => {
        const toasts = [], origToast = Neo.toast, owner = {appName: 'test', windowId: 1};
        let reject;

        Neo.toast = args => toasts.push(args.msg);

        try {
            const pending = phoneMenuItems(owner, {number: '1'}, [{text: 'Send', handler: () => new Promise((_, r) => reject = r)}])[2].handler();

            owner.isDestroyed = true;
            reject(new Error('no topic'));
            await pending;
            assert.deepEqual(toasts, [])
        } finally {
            Neo.toast = origToast
        }
    });

    for (const copied of [true, false]) {
        it(`no copy toast when the owner was destroyed before the clipboard answered (${copied})`, async () => {
            const toasts = [], origToast = Neo.toast, origImport = Neo.Main.importAddon,
                  writer = Neo.ns('GO.main.addon.ClipboardWriter', true), origWrite = writer.writeText,
                  owner = {appName: 'test', windowId: 1};
            let resolve;

            Neo.toast            = args => toasts.push(args.msg);
            Neo.Main.importAddon = async () => {};
            writer.writeText     = () => new Promise(r => resolve = r);

            try {
                const pending = phoneMenuItems(owner, {number: '1'}, [])[1].handler();

                await new Promise(r => setTimeout(r));
                owner.isDestroyed = true;
                resolve(copied);
                await pending;
                assert.deepEqual(toasts, [])
            } finally {
                Neo.toast = origToast;
                Neo.Main.importAddon = origImport;
                writer.writeText = origWrite
            }
        })
    }
});
