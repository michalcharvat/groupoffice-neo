// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Window} = await import('../src/Window.mjs');

describe('GO.Window animated close', () => {
    let applyDeltas, domAccess;

    // no DOM in the tests: neo's animateHide() measures and moves the dialog through these
    before(() => {
        applyDeltas = Neo.applyDeltas;
        domAccess   = Neo.main.DomAccess;
        Neo.applyDeltas    = () => Promise.resolve();
        Neo.main.DomAccess = {...domAccess, syncModalMask: () => Promise.resolve()}
    });
    after(() => {Neo.applyDeltas = applyDeltas; Neo.main.DomAccess = domAccess});

    /**
     * A window with an animateTarget whose DOM calls answer at once, or never (rect=null)
     */
    function create(rect = Promise.resolve([{height: 1, left: 0, top: 0, width: 1}, {height: 1, left: 0, top: 0, width: 1}]), config = {}) {
        const win     = Neo.create(Window, {appName: 'test', windowId: 1, modal: false, animateTargetId: 'go-test-target', ...config}),
              destroy = win.destroy,
              state   = {win, closes: 0, destroys: 0};

        state.destroyed = new Promise(resolve => state.done = resolve);
        win.getDomRect  = () => rect;
        win.timeout     = () => Promise.resolve();
        win.revertFocus = () => {};
        win.on('close', () => state.closes++);
        win.destroy = function(...args) {state.destroys++; destroy.apply(this, args); state.done()};

        return state
    }

    it('ends in destroy(), with one close event', async () => {
        const state = create(), {win} = state;

        win.close();
        win.close(); // a second click during the animation changes nothing
        assert.ok(!win.isDestroyed, 'stays while animating');
        assert.equal(state.closes, 0);

        await state.destroyed;
        await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(win.isDestroyed, true);
        assert.deepEqual([state.closes, state.destroys], [1, 1])
    });

    it('closed while it opens, with a missing animation target: still ends in destroy(), with one close event', async () => {
        const state = create(Promise.resolve([{height: 1, left: 0, top: 0, width: 1}, null])), {win} = state;

        win.close();
        await state.destroyed;
        await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(win.isDestroyed, true);
        assert.deepEqual([state.closes, state.destroys], [1, 1])
    });

    it('a disconnect of its window during the animation ends it', () => {
        const {on} = Neo.currentWorker; // the test worker drops listeners: keep the window's own
        let disconnect;
        Neo.currentWorker.on = (name, fn) => {name === 'disconnect' && (disconnect = fn)};

        const state = create(new Promise(() => {})), {win} = state; // the window is gone: the measurement never answers
        Neo.currentWorker.on = on;

        win.close();
        disconnect({windowId: 1});
        assert.equal(win.isDestroyed, true);
        assert.deepEqual([state.closes, state.destroys], [1, 1])
    });

    // the target lives in the opener (1), or is not mounted in a window (null)
    [1, null].forEach(targetWindowId => it(`a target in window ${targetWindowId} (popped-out dialog) closes at once, in its own window`, () => {
        const state = create(new Promise(() => {}), {windowId: 2}), {win} = state; // the measurement never answers
        Object.defineProperty(win, 'animateTarget', {value: {windowId: targetWindowId}});

        win.close();
        assert.equal(win.isDestroyed, true);
        assert.equal(win.windowId, 2);
        assert.deepEqual([state.closes, state.destroys], [1, 1])
    }));

    it('a sheet closes at once, also when a close listener closes it again', () => {
        const state = create(undefined, {presentation: 'sheet'}), {win} = state;

        win.on('close', () => win.close(false));
        win.close();
        assert.deepEqual([state.closes, state.destroys], [1, 1])
    })
});
