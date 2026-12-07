// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Window, mergeKeys} = await import('../src/Window.mjs');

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
