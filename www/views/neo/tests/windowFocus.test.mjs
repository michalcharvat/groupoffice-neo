// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// onWindowFocus(): classic window focus reload for App worker views (gap of the sf/pohoda neo port).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import Observable from '../node_modules/neo.mjs/src/core/Observable.mjs';

setup({appConfig: {name: 'test'}});

const {onWindowFocus} = await import('../src/windowFocus.mjs');

describe('onWindowFocus()', () => {
    let workerBefore;

    beforeEach(() => {
        workerBefore = Neo.currentWorker;
        Neo.currentWorker = Neo.create(Observable)
    });

    afterEach(() => {
        Neo.currentWorker.destroy();
        Neo.currentWorker = workerBefore
    });

    it('runs for the component\'s own window until it is destroyed or switched off', () => {
        const calls = [],
              a     = {windowId: 1, isDestroyed: false},
              b     = {windowId: 1, isDestroyed: false},
              offA  = onWindowFocus(a, () => calls.push('a'));

        onWindowFocus(b, () => calls.push('b'));

        Neo.currentWorker.fire('windowFocus', {windowId: 2});
        Neo.currentWorker.fire('windowFocus', {windowId: 1});
        assert.deepEqual(calls, ['a', 'b']);

        offA();
        b.isDestroyed = true;
        Neo.currentWorker.fire('windowFocus', {windowId: 1});
        Neo.currentWorker.fire('windowFocus', {windowId: 1});
        assert.deepEqual(calls, ['a', 'b']);
    });
});
