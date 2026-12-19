// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Window, mergeKeys} = await import('../src/Window.mjs');
const {default: Container}         = await import('../node_modules/neo.mjs/src/container/Base.mjs');
const {default: DialogResizable}   = await import('../src/plugin/DialogResizable.mjs');
const {default: Resizable}         = await import('../node_modules/neo.mjs/src/plugin/Resizable.mjs');

class EnterWindow extends Window {
    static config = {className: 'Test.EnterWindow', keys: {Enter: 'onEnter'}}
}
EnterWindow = Neo.setupClass(EnterWindow);

class NoEnterWindow extends EnterWindow {
    static config = {className: 'Test.NoEnterWindow', keys: {Enter: null}}
}
NoEnterWindow = Neo.setupClass(NoEnterWindow);

const create = (cls, config = {}) => Neo.create(cls, {appName: 'test', windowId: 1, modal: false, ...config});

// KeyNavigation keeps the bindings as [{key, fn, scope}]
const bindings = win => Object.fromEntries((win.keys?.keys || []).map(({key, fn}) => [key, fn]));

describe('GO.Window keys', () => {
    it('mergeKeys() adds own keys, drops null ones, keeps a non-object as given', () => {
        assert.deepEqual(mergeKeys({Escape: 'a'}, {Enter: 'b'}), {Escape: 'a', Enter: 'b'});
        assert.deepEqual(mergeKeys({Escape: 'a', Enter: 'b'}, {Enter: null}), {Escape: 'a'});
        assert.deepEqual(mergeKeys({Escape: 'a'}, {Escape: 'c'}), {Escape: 'c'});
        assert.equal(mergeKeys({Escape: 'a'}, null), null);
        // neo matches names case-insensitively: no second binding of the same key
        assert.deepEqual(mergeKeys({Escape: 'a'}, {ESCAPE: 'c'}), {ESCAPE: 'c'})
    });

    it('a subclass that binds Enter keeps the inherited Escape', () => {
        const win = create(EnterWindow);

        assert.deepEqual(bindings(win), {Escape: 'onEscape', Enter: 'onEnter'});
        win.destroy()
    });

    it('a subclass drops an inherited binding with null', () => {
        const win = create(NoEnterWindow);

        assert.deepEqual(bindings(win), {Escape: 'onEscape'});
        win.destroy()
    });

    it('instance keys merge too', () => {
        const win = create(Window, {keys: {Left: 'onLeft'}});

        assert.deepEqual(bindings(win), {Escape: 'onEscape', Left: 'onLeft'});
        win.destroy()
    });
});

describe('GO.Window first-open position', () => {
    // initVnode() without rendering: only its position decision
    async function position(config) {
        const win    = create(Window, config),
              proto  = Object.getPrototypeOf(Window.prototype);
        const render = proto.initVnode;

        proto.initVnode = async () => {};
        try {
            await win.initVnode(false)
        } finally {
            proto.initVnode = render
        }

        const result = {centred: win.centred, wrapperStyle: {...win.wrapperStyle}};
        win.destroy();
        return result
    }

    it('centres a dialog without a position', async () => {
        const {centred, wrapperStyle} = await position({wrapperStyle: {width: '400px'}});

        assert.equal(centred, true);
        assert.deepEqual(wrapperStyle, {width: '400px', left: '50%', top: '50%', transform: 'translate(-50%, -50%)'})
    });

    it('keeps an anchor (left or top in wrapperStyle or style)', async () => {
        for (const config of [{wrapperStyle: {left: '10px'}}, {wrapperStyle: {top: '10vh'}}, {style: {left: '5px'}}, {style: {left: 0}}]) {
            const {centred, wrapperStyle} = await position(config);

            assert.equal(centred, false, JSON.stringify(config));
            assert.ok(!wrapperStyle.transform)
        }
    });

    it('leaves a dialog with an animateTarget to neo (it grows from the target to the centre)', async () => {
        const {centred} = await position({animateTargetId: 'go-test-target', autoShow: false});

        assert.equal(centred, false)
    });
});

describe('GO.plugin.DialogResizable', () => {
    it('the resize proxy clone drops the centring transform, the dialog keeps it', () => {
        const start = Resizable.prototype.onDragStart,
              owner = {vdom: {style: {left: '50%', transform: 'translate(-50%, -50%)'}}},
              self  = {owner};

        // neo clones the owner's vdom into the drag zone (its proxy is built after an await)
        Resizable.prototype.onDragStart = function() {this.dragZone = {dragElement: Neo.clone(owner.vdom, true)}};
        try {
            DialogResizable.prototype.onDragStart.call(self, {})
        } finally {
            Resizable.prototype.onDragStart = start
        }

        assert.equal(self.dragZone.dragElement.style.transform, 'none');
        assert.equal(owner.vdom.style.transform, 'translate(-50%, -50%)')
    });
});

describe('GO.Window ownerComponent', () => {
    it('destroying the owner closes its open dialogs', () => {
        const owner = Neo.create(Container, {appName: 'test'}),
              a     = create(Window, {ownerComponent: owner}),
              b     = create(Window, {ownerComponent: owner});

        owner.destroy();
        assert.equal(a.isDestroyed, true);
        assert.equal(b.isDestroyed, true)
    });

    it('a dialog closed first leaves its owner, the owner still closes the others', () => {
        const owner  = Neo.create(Container, {appName: 'test'}),
              first  = create(Window, {ownerComponent: owner}),
              second = create(Window, {ownerComponent: owner});
        let closes = 0;

        first.close();
        assert.equal(first.isDestroyed, true);

        const close = first.close;
        first.close = (...args) => {closes++; close.apply(first, args)};

        owner.destroy();
        assert.equal(closes, 0, 'not closed again');
        assert.equal(second.isDestroyed, true)
    });

    it('an owner destroyed before the dialog registers closes it at once', async () => {
        const owner = Neo.create(Container, {appName: 'test'});

        owner.destroy();

        const win = create(Window, {ownerComponent: owner});

        await Promise.resolve();
        assert.equal(win.isDestroyed, true)
    });

    it('a dialog re-owned before the close of a destroyed owner runs stays open', async () => {
        const gone  = Neo.create(Container, {appName: 'test'}),
              live  = Neo.create(Container, {appName: 'test'});

        gone.destroy();

        const win = create(Window, {ownerComponent: gone});

        win.registerOwner(live);
        await Promise.resolve();
        assert.ok(!win.isDestroyed);
        live.destroy();
        assert.equal(win.isDestroyed, true)
    });

    it('registerOwner() after creation, also for a second owner', () => {
        const first  = Neo.create(Container, {appName: 'test'}),
              second = Neo.create(Container, {appName: 'test'}),
              win    = create(Window);

        assert.equal(win.registerOwner(first), win);
        win.registerOwner(second);
        first.destroy();
        assert.ok(!win.isDestroyed, 'the first owner gave it up');
        second.destroy();
        assert.equal(win.isDestroyed, true)
    });

    it('without an owner a dialog stays open when another component goes', () => {
        const other = Neo.create(Container, {appName: 'test'}),
              win   = create(Window);

        other.destroy();
        assert.ok(!win.isDestroyed);
        win.destroy()
    });
});

describe('GO.Window Escape while a sub-dialog opens', () => {
    // own window: dialogs other tests leave unmounted stay out of it
    const inWindow = (config = {}) => create(Window, {windowId: 'escape-test', modal: true, ...config});
    const base = Object.getPrototypeOf(Window.prototype);
    const dom  = Neo.main.DomAccess;
    let mounted, syncModalMask;

    // neo's dialog mount (focus trap, modal mask) calls the main thread, which the test has not: only GO.Window's part
    before(() => {
        mounted               = base.afterSetMounted;
        syncModalMask         = dom.syncModalMask;
        base.afterSetMounted  = () => {};
        dom.syncModalMask     = () => Promise.resolve()
    });
    after(() => {
        base.afterSetMounted = mounted;
        dom.syncModalMask    = syncModalMask
    });

    it('the outer dialog ignores Escape while a newer modal one opens or is open, then closes again', () => {
        const outer = inWindow();
        let closes = 0;

        outer.mounted = true;
        outer.onKeyDownEscape = () => closes++;

        const inner = inWindow();

        outer.onEscape({});
        assert.equal(closes, 0, 'the sub-dialog is still opening');

        inner.mounted = true;
        outer.onEscape({});
        assert.equal(closes, 0, 'mounted above it (the focus may still be in the outer one)');

        inner.destroy();
        outer.onEscape({});
        assert.equal(closes, 1, 'the sub-dialog is gone');
        outer.destroy()
    });

    it('a hidden, destroyed, non-modal, autoShow false or other-window dialog does not hold it back', () => {
        const outer = inWindow();
        let closes = 0;

        outer.mounted = true;
        outer.onKeyDownEscape = () => closes++;

        const hidden = inWindow({hidden: true}),
              other  = create(Window, {windowId: 'escape-test-other', modal: true}),
              plain  = inWindow({modal: false}),
              later  = inWindow({autoShow: false});

        inWindow().destroy();
        outer.onEscape({});
        assert.equal(closes, 1);

        [hidden, other, plain, later, outer].forEach(dialog => dialog.destroy())
    });
});
