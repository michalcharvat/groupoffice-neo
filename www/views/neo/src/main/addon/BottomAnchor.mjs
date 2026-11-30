import Base from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';

/**
 * @summary Main thread side of GO.list.MessageList: keeps a bottom-anchored list in place while rows are added.
 *
 * A ResizeObserver on the list body corrects the scroll offset in the frame of the change, before it is painted:
 * - after keepPosition() (older rows prepended at the top) the distance from the bottom is restored, so the rows
 *   the user is reading stay where they are;
 * - otherwise, when the user was at the bottom (within `threshold` px), the list sticks to the bottom: appended
 *   rows and images that load late in the newest rows don't push the bottom out of view;
 * - when the user had scrolled up, nothing moves.
 * The scroller is observed too: when it gets smaller, a list at the bottom stays there.
 *
 * Measuring in the App worker and restoring after the update would paint at least one frame at the wrong offset.
 * CSS `overflow-anchor` can't tell "stick to the bottom" from "keep the row in view" and its support differs per
 * browser, so the scroller sets `overflow-anchor: none` and this addon does both.
 *
 * Loaded per window: await Neo.Main.importAddon({name: 'WS/BottomAnchor', windowId})
 * @class GO.main.addon.BottomAnchor
 * @extends Neo.main.addon.Base
 */
class BottomAnchor extends Base {
    static config = {
        /**
         * @member {String} className='GO.main.addon.BottomAnchor'
         * @protected
         */
        className: 'GO.main.addon.BottomAnchor',
        // no library files to load
        preloadFilesDelay: false,
        remote: {
            app: ['keepPosition', 'register', 'scrollToBottom', 'scrollToElement', 'unregister']
        }
    }

    /**
     * Anchor state per scroller id: {el, body, atBottom, fromBottom, keep, threshold, observer, onScroll}
     * @member {Map} lists=new Map()
     * @protected
     */
    lists = new Map()

    /**
     * @summary Starts anchoring the scroller `id` whose rows are in `bodyId`; a new list starts at the bottom.
     * @param {Object} data
     * @param {String} data.id        the scrolling element
     * @param {String} data.bodyId    the element that holds the rows
     * @param {Number} [data.threshold=150] px from the bottom that still count as "at the bottom"
     * @returns {Boolean} false when the elements are not in the DOM
     */
    register({id, bodyId, threshold=150}) {
        this.unregister({id});

        const el   = document.getElementById(id),
              body = document.getElementById(bodyId);

        if (!el || !body) {
            return false
        }

        const state = {el, body, threshold, atBottom: true, fromBottom: 0, keep: false};

        state.onScroll = () => this.record(state);
        state.observer = new ResizeObserver(() => this.adjust(state));
        el.addEventListener('scroll', state.onScroll, {passive: true});
        state.observer.observe(body);
        // the scroller shrinking (a composer growing) must not hide the newest row either
        state.observer.observe(el);
        this.lists.set(id, state);
        return true
    }

    /**
     * @summary Stops anchoring the scroller `id`.
     * @param {Object} data
     * @param {String} data.id
     */
    unregister({id}) {
        const state = this.lists.get(id);

        if (state) {
            state.observer.disconnect();
            state.el.removeEventListener('scroll', state.onScroll);
            this.lists.delete(id)
        }
    }

    /**
     * @summary Call right before rows are prepended: the next resize restores the current distance from the bottom.
     * shortcut: the next resize of any kind consumes it (an image loading in the same frame shifts by its height),
     * upgrade to anchoring a visible row if that shows.
     * @param {Object} data
     * @param {String} data.id
     * @param {Boolean} [data.keep=true] false cancels it (the prepend was dropped)
     */
    keepPosition({id, keep=true}) {
        const state = this.lists.get(id);

        if (state) {
            keep && this.record(state);
            state.keep = keep
        }
    }

    /**
     * @summary Scrolls to the bottom; the list sticks there until the user scrolls up.
     * @param {Object} data
     * @param {String} data.id
     */
    scrollToBottom({id}) {
        const state = this.lists.get(id);

        if (state) {
            state.el.scrollTop = state.el.scrollHeight;
            this.record(state)
        }
    }

    /**
     * @summary Scrolls the element `targetId` to the top of the scroller, without scrolling the scroller's ancestors
     * (as Element.scrollIntoView() would).
     * @param {Object} data
     * @param {String} data.id
     * @param {String} data.targetId
     * @returns {Boolean} false when the target is not in the list
     */
    scrollToElement({id, targetId}) {
        const state  = this.lists.get(id),
              target = document.getElementById(targetId);

        if (!state || !target || !state.el.contains(target)) {
            return false
        }

        state.el.scrollTop += target.getBoundingClientRect().top - state.el.getBoundingClientRect().top;
        this.record(state);
        return true
    }

    /**
     * @summary Remembers the distance from the bottom and whether the user is at the bottom.
     * @param {Object} state
     * @protected
     */
    record(state) {
        const {el} = state;

        state.fromBottom = el.scrollHeight - el.scrollTop;
        state.atBottom   = state.fromBottom - el.clientHeight < state.threshold
    }

    /**
     * @summary The rows changed size: restore the distance from the bottom after keepPosition(), else stick to the
     * bottom when the user was there.
     * @param {Object} state
     * @protected
     */
    adjust(state) {
        const {el} = state;

        if (state.keep) {
            state.keep   = false;
            el.scrollTop = el.scrollHeight - state.fromBottom
        } else if (state.atBottom) {
            el.scrollTop = el.scrollHeight
        }

        this.record(state)
    }
}

export default Neo.setupClass(BottomAnchor);
