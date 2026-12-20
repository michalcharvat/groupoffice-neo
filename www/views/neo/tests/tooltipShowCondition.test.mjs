// Run from www/views/neo: ../../node_modules/.bin/mocha tests/tooltipShowCondition.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import {createHoverGate} from '../src/main/hoverGate.mjs';

setup({appConfig: {name: 'test'}});

const {showsFor}       = await import('../src/tooltip.mjs');
const {default: Tooltip} = await import('../node_modules/neo.mjs/src/tooltip/Base.mjs');

// an element tree: contains() as in the DOM
const el = parent => ({parent, contains(node) {for (; node; node = node.parent) if (node === this) return true; return false}});
const at = (x, y, target, buttons = 0) => ({clientX: x, clientY: y, target, buttons, composedPath() {
    const path = [];
    for (let node = target; node; node = node.parent) path.push(node);
    return path
}});

describe('tooltip: an enter of a still pointer (hoverGate)', () => {
    let gate, sent, button, icon, other;

    beforeEach(() => {
        gate   = createHoverGate();
        sent   = [];
        button = el(null);
        button.isConnected = true;
        icon   = el(button);
        other  = el(null);
    });

    it('holds back an enter before any move (a dialog opened under the resting pointer)', () => {
        assert.equal(gate.enter(at(10, 10, button), () => sent.push('button')), true);
        assert.deepEqual(sent, [])
    });

    it('holds back an enter at the last move position (a maximize moved a tool under the pointer)', () => {
        gate.move(at(10, 10, other));
        assert.equal(gate.enter(at(10, 10, button), () => sent.push('button')), true);
        // a synthetic mousemove after the layout, same coordinates: still no movement
        gate.move(at(10, 10, icon));
        assert.deepEqual(sent, [])
    });

    it('sends a held enter, outer first, at the next real move inside the element', () => {
        gate.enter(at(10, 10, button), () => sent.push('button'));
        gate.enter(at(10, 10, icon), () => sent.push('icon'));
        gate.move(at(11, 10, icon));
        assert.deepEqual(sent, ['button', 'icon']);
        // sent once
        gate.move(at(12, 10, icon));
        assert.deepEqual(sent, ['button', 'icon'])
    });

    it('drops a held enter when the real move is outside, and drops its leave', () => {
        gate.enter(at(10, 10, button), () => sent.push('button'));
        assert.equal(gate.leave(at(10, 10, button)), true);
        assert.equal(gate.leave(at(10, 10, button)), false, 'a second leave goes out');
        gate.enter(at(10, 10, icon), () => sent.push('icon'));
        gate.move(at(50, 50, other));
        assert.deepEqual(sent, [])
    });

    it('sends an enter at once while a button is held (drag and drop follows the pointer)', () => {
        assert.equal(gate.enter(at(10, 10, button, 1), () => sent.push('button')), false);
        assert.deepEqual(sent, ['button'])
    });

    it('gives a held enter the move that sends it (a button pressed meanwhile)', () => {
        let move;

        gate.enter(at(10, 10, button), m => move = m);
        gate.move(at(11, 10, button, 1));
        assert.equal(move.buttons, 1)
    });

    it('lets go of an element removed under the resting pointer', () => {
        const row = el(null);

        gate.enter(at(10, 10, row), () => sent.push('old row'));
        row.isConnected = false;
        gate.enter(at(10, 10, button), () => sent.push('button'));
        assert.equal(gate.leave(at(10, 10, row)), false, 'no longer held');
        gate.move(at(11, 10, button));
        assert.deepEqual(sent, ['button'])
    });

    it('sends an enter of a moving pointer at once (normal hover)', () => {
        gate.move(at(5, 10, other));
        assert.equal(gate.enter(at(9, 10, button), () => sent.push('button')), false);
        assert.deepEqual(sent, ['button']);
        assert.equal(gate.leave(at(20, 10, button)), false)
    });
});

describe('tooltip: show condition', () => {
    it('shows on keyboard focus only', () => {
        assert.equal(showsFor({type: 'focusin', focusVisible: true}), true);
        assert.equal(showsFor({type: 'focusin', focusVisible: false}), false);
        // the focusin neo synthesizes when its window gets the focus back
        assert.equal(showsFor({type: 'focusin'}), false)
    });

    it('shows on hover, not while a mouse button is held (a drag or resize)', () => {
        assert.equal(showsFor({type: 'mouseenter', buttons: 0}), true);
        assert.equal(showsFor({type: 'mouseenter', buttons: 1}), false)
    });

    it('is wired into Neo.tooltip.Base', () => {
        const calls = [],
              tip   = Object.create(Tooltip.prototype);

        tip.getTargetId = () => 'btn';
        // the patched handlers call neo's own, which ends in getTargetId / fire: stop at the first call
        Object.defineProperty(tip, 'activeTargetId', {get: () => {calls.push('shown'); return 'btn'}});

        tip.onTargetFocusIn({type: 'focusin', focusVisible: false, path: []});
        tip.onDelegateMouseEnter({type: 'mouseenter', buttons: 1, currentTarget: 'btn'});
        assert.deepEqual(calls, []);

        tip.onDelegateMouseEnter({type: 'mouseenter', buttons: 0, currentTarget: 'btn'});
        assert.deepEqual(calls, ['shown'])
    });
});
