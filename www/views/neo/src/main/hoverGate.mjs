/**
 * @summary Holds back the mouseenter that a still pointer gets: a layout moving an element under it (a maximized
 * dialog, a dialog opening where the pointer rests, a closed menu), a scroll. The browser dispatches those as if the
 * user had hovered, so neo's tooltip showed on its own. A held enter goes out at the pointer's next real move, if
 * that move is still inside the element; the leave of an enter that never went out is dropped with it.
 * @description A real move dispatches its enters before its mousemove, so an enter at the coordinates of the last
 * mousemove (or before any) came from no movement. A mousemove at unchanged coordinates (a browser's synthetic
 * move after a layout) is no movement either. An enter with a mouse button held (a drag) always goes out: drag and
 * drop follows the pointer's boundary events, and a tooltip ignores it anyway (src/tooltip.mjs).
 * @returns {{enter: function(MouseEvent, function): Boolean, leave: function(MouseEvent): Boolean, move: function(MouseEvent): void}}
 */
export function createHoverGate() {
    let last = null,
        held = [];

    return {
        /**
         * @param {MouseEvent} event a mouseenter
         * @param {Function} send forwards the enter to the app; a held one gets the mousemove that releases it
         * @returns {Boolean} true when the enter is held back
         */
        enter(event, send) {
            if (!event.buttons && (!last || (event.clientX === last.x && event.clientY === last.y))) {
                // an element replaced under the resting pointer gets no leave: let go of it here
                held = held.filter(h => h.el.isConnected !== false);
                held.push({el: event.target, send});
                return true
            }

            send();
            return false
        },

        /**
         * @param {MouseEvent} event a mouseleave
         * @returns {Boolean} true when it leaves an element whose enter was held back (drop the leave too)
         */
        leave(event) {
            const i = event.target ? held.findIndex(h => h.el === event.target) : -1;

            i > -1 && held.splice(i, 1);
            return i > -1
        },

        /**
         * @param {MouseEvent} event a mousemove
         */
        move(event) {
            const {clientX: x, clientY: y} = event;

            if (last && x === last.x && y === last.y) {
                return
            }

            last = {x, y};

            const pending = held,
                  // not el.contains(): a form's field named "contains" shadows it
                  path    = pending.length ? event.composedPath() : [];

            held = [];
            // outer elements first, as they were entered
            pending.forEach(h => path.includes(h.el) && h.send(event))
        }
    }
}
