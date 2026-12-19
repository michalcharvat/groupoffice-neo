import Gesture from '../../node_modules/neo.mjs/src/main/addon/Gesture.mjs';

/**
 * neo 14.2 bug, iOS Safari (no `touch-action: pan-down`): a list with Neo.list.plugin.PullToRefresh claims each touch
 * that starts while it is scrolled to the top as a downward pull only, and drops the claim on the first sideways
 * move. The claim pins the pan family of the touch, so no other pan listener (GO.list.plugin.SwipeActions on the
 * list or its parent) gets the swipe: on a phone no row of a list at its top swipes. Here a sideways first move keeps
 * the claim as an ordinary pan of the list, which PullToRefresh ignores (it starts only downwards) and the swipe takes.
 */

/**
 * @summary What to do with a pull-only claim that neo cancels on a touchmove: `'sideways'` keeps it as an ordinary pan,
 * `'wait'` keeps waiting for the direction (the touch moved less than the pan slop and not downwards), `null` cancels.
 * Leaves neo's cancels for a second contact, another touch, an owned or native pull and a scrolled list as they are.
 * @param {Object} claim the pan claim of the scroll host (`scrollPull` set while it waits for the direction)
 * @param {TouchEvent} event the touchmove
 * @param {Number} slop px a touch moves before it pans (Gesture `panDistance`)
 * @returns {String|null}
 */
export const sidewaysPull = (claim, event, slop) => {
    const pull  = claim?.scrollPull,
          point = event?.touches?.[0];

    if (!pull || pull.owned || event.touches.length !== 1 || point.identifier !== pull.id ||
        claim.node.scrollTop > 0 || claim.sequence.nativeScrollPull?.started) {
        return null
    }

    const dx = Math.abs(point.clientX - pull.x),
          dy = point.clientY - pull.y;

    if (Math.hypot(dx, dy) < slop) {
        // too short to tell the direction: wait for the next move, unless the browser has taken the touch
        return event.cancelable ? 'wait' : null
    }

    return dx > Math.abs(dy) ? 'sideways' : null
};

const proto = Gesture.prototype,
      {cancelClaim, onPanScrollTouchMove} = proto;

/** @type {TouchEvent|null} the touchmove onPanScrollTouchMove() handles: cancelClaim() gets no event */
let moving = null;

proto.onPanScrollTouchMove = function(event) {
    moving = event;

    try {
        return onPanScrollTouchMove.call(this, event)
    } finally {
        moving = null
    }
};

proto.cancelClaim = function(claim, ...args) {
    const decision = moving && sidewaysPull(claim, moving, this.panDistance ?? 8);

    if (!decision) {
        return cancelClaim.call(this, claim, ...args)
    }

    if (decision === 'sideways') {
        // an ordinary claim from now on: onTouch() samples its next moves, this one is sampled here (onTouch()
        // skipped it); neo's watch of a native pull stays, as after its own cancel
        delete claim.scrollPull;
        this.sample(claim.sequence, 'move', moving.touches, moving.changedTouches, moving.timeStamp, claim)
    }
};

export default Gesture;
