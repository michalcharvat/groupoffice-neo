// Run from www/views/neo: ../../node_modules/.bin/mocha tests/gestureSidewaysPull.test.mjs
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});
// The addon imports DomAccess and DomEvents: their namespaces hold the App worker's remote proxies (set aside while
// they load), and they listen on the document and the window when created (a jsdom one), as canvasJsTheme.test.mjs
const proxies    = {DomAccess: Neo.main?.DomAccess, DomEvents: Neo.main?.DomEvents},
      bootWindow = new JSDOM('').window,
      hadWindow  = 'window' in globalThis,
      hadDoc     = 'document' in globalThis;
Object.keys(proxies).forEach(name => delete Neo.main?.[name]);
hadDoc || (globalThis.document = bootWindow.document);
hadWindow || (globalThis.window = bootWindow);

const {default: NeoGesture} = await import('../node_modules/neo.mjs/src/main/addon/Gesture.mjs'),
      proto = NeoGesture.prototype,
      {cancelClaim, onPanScrollTouchMove} = proto,
      calls = [];

// stand-ins for neo's methods on this suite's claims (neo's read private fields): the original touchmove handler
// cancels the pull claim on any move that is no downward pull, as neo 14.2 does; the patch wraps both. Other claims
// and events go to neo's own methods.
proto.onPanScrollTouchMove = function(event) {
    const {claim} = event;

    if (!claim?.test) return onPanScrollTouchMove.call(this, event);

    const {x, y} = claim.scrollPull || {},
          point  = event.touches[0];

    claim.scrollPull && (point.clientX !== x || point.clientY !== y) && !(point.clientY - y > Math.abs(point.clientX - x)) &&
        this.cancelClaim(claim, undefined, event.timeStamp)
};
proto.cancelClaim = function(claim, ...args) {
    if (!claim.test) return cancelClaim.call(this, claim, ...args);
    calls.push(['cancel', claim])
};

const {sidewaysPull} = await import('../src/main/Gesture.mjs');

hadWindow || delete globalThis.window;
hadDoc    || delete globalThis.document;
Object.entries(proxies).forEach(([name, proxy]) => proxy ? (Neo.main[name] = proxy) : delete Neo.main[name]);

const claimAt = (scrollTop=0, pull={}) => ({
          test: true, node: {scrollTop}, sequence: {nativeScrollPull: null}, scrollPull: {id: 1, x: 100, y: 100, owned: false, ...pull}
      }),
      move = (dx, dy, more={}) => ({cancelable: true, timeStamp: 5, touches: [{identifier: 1, clientX: 100 + dx, clientY: 100 + dy}],
          changedTouches: [], ...more});

describe('src/main/Gesture.mjs: a sideways swipe on a list at its top (iOS PullToRefresh fallback)', () => {
    it('sidewaysPull(): a mostly horizontal move of the one touch at the top past the slop keeps the claim', () => {
        assert.equal(sidewaysPull(claimAt(), move(-20, 3), 8), 'sideways');
        assert.equal(sidewaysPull(claimAt(), move(20, -3), 8), 'sideways');
        // the browser may have the touch by now (no cancelable move): its pointercancel ends the pan
        assert.equal(sidewaysPull(claimAt(), move(-20, 0, {cancelable: false}), 8), 'sideways');
        // a scroll up: neo's decision stays
        assert.equal(sidewaysPull(claimAt(), move(3, -20), 8), null);
        assert.equal(sidewaysPull(claimAt(5), move(-20, 0), 8), null);
        assert.equal(sidewaysPull(claimAt(0, {owned: true}), move(-20, 0), 8), null);
        assert.equal(sidewaysPull(claimAt(0, {id: 2}), move(-20, 0), 8), null);
        assert.equal(sidewaysPull(claimAt(), move(-20, 0, {touches: [{identifier: 1, clientX: 80, clientY: 100}, {identifier: 2}]}), 8), null);
        assert.equal(sidewaysPull({...claimAt(), sequence: {nativeScrollPull: {started: true}}}, move(-20, 0), 8), null);
        assert.equal(sidewaysPull({...claimAt(), scrollPull: undefined}, move(-20, 0), 8), null)
    });

    it('sidewaysPull(): a move within the slop waits for the direction, unless the browser took the touch', () => {
        assert.equal(sidewaysPull(claimAt(), move(0, -1), 8), 'wait');
        assert.equal(sidewaysPull(claimAt(), move(-3, 1), 8), 'wait');
        assert.equal(sidewaysPull(claimAt(), move(0, -1, {cancelable: false}), 8), null)
    });

    const gesture = () => {
        const g = Object.create(proto);
        g.sample = (...args) => calls.push(['sample', ...args]);
        return g
    };

    beforeEach(() => calls.length = 0);

    it('a sideways move keeps the claim as an ordinary pan and samples the move', () => {
        const claim = claimAt(),
              event = {...move(-20, 2), claim};

        gesture().onPanScrollTouchMove(event);

        assert.equal(claim.scrollPull, undefined);
        assert.deepEqual(calls.map(c => c[0]), ['sample']);
        assert.deepEqual(calls[0].slice(1), [claim.sequence, 'move', event.touches, event.changedTouches, 5, claim])
    });

    it('any other cancel still cancels: a vertical move, or one outside the touchmove handler', () => {
        const claim = claimAt(),
              g     = gesture();

        g.onPanScrollTouchMove({...move(2, -20), claim});
        g.cancelClaim(claimAt());

        assert.deepEqual(calls.map(c => c[0]), ['cancel', 'cancel']);
        assert.ok(claim.scrollPull)
    });

    it('an upward drift within the slop keeps the claim, the swipe that follows takes it', () => {
        const claim = claimAt(),
              g     = gesture();

        g.onPanScrollTouchMove({...move(0, -1), claim});
        assert.deepEqual(calls, []);
        assert.ok(claim.scrollPull);

        g.onPanScrollTouchMove({...move(-30, -2), claim});
        assert.deepEqual(calls.map(c => c[0]), ['sample']);
        assert.equal(claim.scrollPull, undefined)
    })
});
