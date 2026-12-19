import Base from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';

/**
 * @summary Main thread side of a tab strip that scrolls sideways when its tabs don't fit: the module tabs of
 * GO.view.MainView's top bar (classic MainLayout.js tab panel, enableTabScroll) and every top or bottom tab bar of a
 * tab container (src/tab/tabScroll.mjs).
 *
 * - The owner (the bar around the strip) has the class `go-tabs-overflow` while the tabs don't fit, and
 *   `go-tabs-at-start` / `go-tabs-at-end` while the strip is scrolled to that end: the scroll arrows show and
 *   disable by them (MainView.scss).
 * - A tab that gets pressed (the module that shows) scrolls into view.
 * - The mouse wheel scrolls the strip sideways. Touch and trackpads scroll it natively, and the browser scrolls
 *   a tab that gets the keyboard focus into view.
 * - A long touch press on a tab opens its context menu (iOS Safari fires no `contextmenu` for it): the tabs
 *   close only from that menu. `longPress: false` leaves it out (tab bars of tab containers, src/tab/tabScroll.mjs).
 *
 * Measured in the main thread: the App worker would need a round trip per scroll and resize.
 *
 * Loaded per window: await Neo.Main.importAddon({name: 'WS/TabScroll', windowId})
 * @class GO.main.addon.TabScroll
 * @extends Neo.main.addon.Base
 */
class TabScroll extends Base {
    /** events of a long touch press (onPress) */
    static pressEvents = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'contextmenu', 'click']
    /** ms a touch press is held before the tab's context menu opens */
    static longPressDelay = 500

    static config = {
        /**
         * @member {String} className='GO.main.addon.TabScroll'
         * @protected
         */
        className: 'GO.main.addon.TabScroll',
        // no library files to load
        preloadFilesDelay: false,
        remote: {
            app: ['register', 'scroll', 'unregister']
        }
    }

    /**
     * State per strip id: {el, owner, onScroll, onWheel, onPress, resize, mutation, press}
     * @member {Map} strips=new Map()
     * @protected
     */
    strips = new Map()

    /**
     * @summary Starts handling the strip `id`; the pressed tab scrolls into view.
     * @param {Object} data
     * @param {String} data.id      the scrolling element, its tabs are its children
     * @param {String} data.ownerId the element that gets the overflow classes
     * @param {Boolean} [data.longPress=true] a long touch press opens the tab's context menu
     * @returns {Boolean} false when the elements are not in the DOM
     */
    register({id, ownerId, longPress = true}) {
        this.unregister({id});

        const el    = document.getElementById(id),
              owner = document.getElementById(ownerId);

        if (!el || !owner) {
            return false
        }

        const state = {el, owner, longPress};

        state.onScroll = () => this.update(state);
        state.onWheel  = e => this.onWheel(state, e);
        state.onPress  = e => this.onPress(state, e);
        state.resize   = new ResizeObserver(state.onScroll);
        state.mutation = new MutationObserver(records => this.onMutation(state, records));

        el.addEventListener('scroll', state.onScroll, {passive: true});
        // not passive: a vertical wheel turn scrolls the strip instead of the page
        el.addEventListener('wheel', state.onWheel, {passive: false});
        longPress && TabScroll.pressEvents.forEach(name => el.addEventListener(name, state.onPress, {capture: true}));
        state.resize.observe(el);
        // tabs added, shown, hidden or pressed (neo sets class and style); not the text inside them
        state.mutation.observe(el, {attributes: true, attributeFilter: ['class', 'style'], attributeOldValue: true, childList: true, subtree: true});

        this.strips.set(id, state);
        this.update(state);
        // labels in a web font that loads later get wider without a resize or mutation
        document.fonts?.ready.then(() => this.strips.get(id) === state && this.update(state));

        const pressed = [...el.children].find(tab => tab.classList.contains('pressed'));

        pressed && this.showTab(state, pressed, 'instant');
        return true
    }

    /**
     * @summary Stops handling the strip `id`.
     * @param {Object} data
     * @param {String} data.id
     */
    unregister({id}) {
        const state = this.strips.get(id);

        if (state) {
            state.resize.disconnect();
            state.mutation.disconnect();
            state.el.removeEventListener('scroll', state.onScroll);
            state.el.removeEventListener('wheel', state.onWheel);
            state.longPress && TabScroll.pressEvents.forEach(name => state.el.removeEventListener(name, state.onPress, {capture: true}));
            clearTimeout(state.press?.timer);
            state.owner.classList.remove('go-tabs-overflow', 'go-tabs-at-start', 'go-tabs-at-end');
            this.strips.delete(id)
        }
    }

    /**
     * @summary Scrolls the strip by most of its visible width (the scroll arrows).
     * @param {Object} data
     * @param {String} data.id
     * @param {Number} data.direction -1 towards the start, 1 towards the end
     */
    scroll({id, direction}) {
        const state = this.strips.get(id);

        state?.el.scrollBy({left: direction * state.el.clientWidth * .8, behavior: 'smooth'})
    }

    /**
     * @summary Sets the overflow classes of the owner.
     * @param {Object} state
     * @protected
     */
    update({el, owner}) {
        const max = el.scrollWidth - el.clientWidth,
              // shown arrows take room the strip gets back when they hide: the tabs fit when they fit without
              arrows = !owner.classList.contains('go-tabs-overflow') ? 0 : [...owner.children]
                  .filter(item => item.classList.contains('go-tabs-scroll'))
                  .reduce((width, item) => {
                      const style = getComputedStyle(item);

                      return width + item.offsetWidth + parseFloat(style.marginLeft) + parseFloat(style.marginRight)
                  }, 0);

        // a pixel of rounding is no overflow
        owner.classList.toggle('go-tabs-overflow', max - arrows > 1);
        owner.classList.toggle('go-tabs-at-start', el.scrollLeft <= 1);
        owner.classList.toggle('go-tabs-at-end', el.scrollLeft >= max - 1)
    }

    /**
     * @summary The tabs changed: the overflow classes follow, a tab that was just pressed (or added pressed, a
     * module opened again) scrolls into view.
     * @param {Object} state
     * @param {MutationRecord[]} records
     * @protected
     */
    onMutation(state, records) {
        this.update(state);

        const pressed = records.flatMap(({addedNodes, attributeName, oldValue, target, type}) => type === 'childList'
            ? [...addedNodes]
            : attributeName === 'class' && !(oldValue || '').split(' ').includes('pressed') ? [target] : []
        ).find(node => node.parentElement === state.el && node.classList?.contains('pressed'));

        pressed && this.showTab(state, pressed)
    }

    /**
     * @summary Scrolls the strip, not its ancestors, until the tab is in view (its start when it doesn't fit).
     * @param {Object} state
     * @param {HTMLElement} tab
     * @param {String} [behavior='smooth']
     * @protected
     */
    showTab({el}, tab, behavior = 'smooth') {
        const box   = el.getBoundingClientRect(),
              left  = tab.getBoundingClientRect().left - box.left,
              right = tab.getBoundingClientRect().right - box.left;

        let delta = right > el.clientWidth ? right - el.clientWidth : 0;

        if (left - delta < 0) {
            delta = left
        }

        delta && el.scrollBy({left: delta, behavior})
    }

    /**
     * @summary Long touch press: held still for `longPressDelay` ms on a tab, it gets a `contextmenu` event (the
     * App worker's listener opens the tab's menu). The press's own native `contextmenu` (Android) and the click
     * after it are swallowed, so the menu opens once and the tab doesn't switch.
     * @param {Object} state
     * @param {Event} e
     * @protected
     */
    onPress(state, e) {
        const {press} = state,
              // another finger's events leave this press alone
              own = press && (e.pointerId === undefined || e.pointerId === press.id);

        switch (e.type) {
            case 'pointerdown': {
                clearTimeout(press?.timer);
                state.press = null;

                const tab = [...state.el.children].find(child => child.contains(e.target));

                if (e.pointerType === 'touch' && tab) {
                    const {clientX, clientY} = e,
                          next = {id: e.pointerId, x: clientX, y: clientY, fired: false};

                    next.timer = setTimeout(() => {
                        next.fired = true;
                        tab.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true, clientX, clientY}))
                    }, TabScroll.longPressDelay);

                    state.press = next
                }
                break
            }
            case 'pointermove':
                // a swipe scrolls the strip
                own && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10 && clearTimeout(press.timer);
                break
            case 'pointerup':
            case 'pointercancel':
                if (own) {
                    clearTimeout(press.timer);
                    // the click comes right after the release: a later click (Enter on a tab) goes through
                    press.fired && setTimeout(() => state.press === press && (state.press = null), 400)
                }
                break
            case 'contextmenu':
                if (e.isTrusted && press) {
                    clearTimeout(press.timer);
                    // ours fired already: one menu
                    if (press.fired) {
                        e.stopPropagation();
                        // neo's listener, which cancels the browser's menu, doesn't get it
                        e.preventDefault()
                    } else {
                        state.press = null
                    }
                }
                break
            case 'click':
                if (press?.fired) {
                    e.stopPropagation();
                    e.preventDefault();
                    state.press = null
                }
        }
    }

    /**
     * @summary A vertical wheel turn over overflowing tabs scrolls them sideways (horizontal ones scroll natively;
     * Ctrl + wheel zooms).
     * @param {Object} state
     * @param {WheelEvent} e
     * @protected
     */
    onWheel({el}, e) {
        if (e.ctrlKey || el.scrollWidth - el.clientWidth <= 1 || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) {
            return
        }

        // DOM_DELTA_LINE (Firefox with a mouse), DOM_DELTA_PAGE or pixels
        el.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1);
        e.preventDefault()
    }
}

export default Neo.setupClass(TabScroll);
