// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Popup.mjs: moving a dialog into its own browser window (GO.Window popOut()): open, adopt, timeout, cancel.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {openPopup, adopt, cancelPopup, popupsSupported} = await import('../src/Popup.mjs');

// own property descriptors to put back: an absent one is deleted again
const snapshot = (obj, keys) => keys.map(key => [obj, key, Object.getOwnPropertyDescriptor(obj, key)]),
      restore  = saved => saved.forEach(([obj, key, desc]) => desc ? Object.defineProperty(obj, key, desc) : delete obj[key]);

describe('Popup', () => {
    let saved, calls, allowOpen, timers;

    beforeEach(() => {
        saved     = [...snapshot(Neo, ['Main']), ...snapshot(Neo.config, ['goBaseUrl', 'goBuild']), ...snapshot(globalThis, ['setTimeout', 'clearTimeout', 'location'])];
        // the worker's location: goBaseUrl is resolved against it
        globalThis.location = {href: 'http://go.test/views/neo/apps/go/'};
        calls     = [];
        allowOpen = true;
        timers    = new Map();
        Neo.Main  = {
            getWindowData: async () => ({outerHeight: 900, innerHeight: 800, screenLeft: 100, screenTop: 50}),
            windowOpen   : async cfg => (calls.push(['open', cfg]), allowOpen),
            windowClose  : async cfg => calls.push(['close', cfg])
        };
        Neo.config.goBaseUrl = '/';
        Neo.config.goBuild   = 'b42';
        // the adopt timeout runs when the test says so
        let next = 1;
        globalThis.setTimeout   = fn => (timers.set(next, fn), next++);
        globalThis.clearTimeout = id => timers.delete(id)
    });

    afterEach(() => {
        // a test that failed before its own cleanup leaves no popup pending
        ['p1', 'p2', 'p3', 'p4', 'p5'].forEach(cancelPopup);
        restore(saved)
    });

    const options = (id, extra = {}) => ({id, windowId: 'w1', rect: {x: 10.4, y: 20, width: 600, height: 400}, onAdopt: () => {}, onClose: () => {}, ...extra});

    it('opens the GO page as neoPopup at the dialog\'s screen position, in neo and the running build', async () => {
        const name = await openPopup(options('p1'));
        const [, cfg] = calls[0];

        assert.equal(name, 'go-popup-p1');
        assert.equal(cfg.windowName, 'go-popup-p1');
        assert.equal(cfg.windowId, 'w1');
        assert.equal(cfg.windowFeatures, 'left=110,top=170,width=600,height=400');

        const url = new URL(cfg.url);
        assert.equal(url.origin + url.pathname, 'http://go.test/');
        assert.deepEqual(Object.fromEntries(url.searchParams), {neoPopup: 'p1', webclient: 'neo', neoBuild: 'b42'});
        cancelPopup('p1')
    });

    it('the popup view adopts the component once; a second adopt or an unknown id gets null', async () => {
        const adopted = [];
        await openPopup(options('p2', {onAdopt: view => adopted.push(view)}));

        const entry = adopt('p2', 'popupView');

        assert.deepEqual(adopted, ['popupView']);
        assert.equal(typeof entry.onClose, 'function');
        assert.equal(timers.size, 0);
        assert.equal(adopt('p2', 'again'), null);
        assert.equal(adopt('unknown', 'x'), null)
    });

    it('a popup that does not adopt in time is closed and reported as failed', async () => {
        let failed = 0;
        await openPopup(options('p3', {onFailed: () => failed++}));

        [...timers.values()][0]();

        assert.equal(failed, 1);
        assert.deepEqual(calls.at(-1), ['close', {names: 'go-popup-p3', windowId: 'w1'}]);
        // a window that boots after the timeout shows "no longer in use"
        assert.equal(adopt('p3', 'late'), null)
    });

    it('a blocked popup returns null and leaves nothing pending', async () => {
        allowOpen = false;

        assert.equal(await openPopup(options('p4')), null);
        assert.equal(timers.size, 0);
        assert.equal(adopt('p4', 'x'), null)
    });

    it('cancelPopup() forgets the popup and stops its timeout', async () => {
        let failed = 0;
        await openPopup(options('p5', {onFailed: () => failed++}));

        cancelPopup('p5');

        assert.equal(timers.size, 0);
        assert.equal(adopt('p5', 'x'), null);
        assert.equal(failed, 0)
    });

    it('needs one shared App worker: not supported in a plain (dedicated or main thread) scope', () => {
        assert.equal(popupsSupported(), false)
    });
});
