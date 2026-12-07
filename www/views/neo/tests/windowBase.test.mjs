// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Window, mergeKeys} = await import('../src/Window.mjs');
const {default: Container}         = await import('../node_modules/neo.mjs/src/container/Base.mjs');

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
