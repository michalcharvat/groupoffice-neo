import Base      from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';
import DomEvents from '../../../node_modules/neo.mjs/src/main/DomEvents.mjs';

/**
 * @summary Main thread side of the toolbar overflow menu (src/toolbar/overflow.mjs): measures a toolbar and its
 * items and sends the App worker the DOM event `goToolbarOverflow` {width, gap, items: [{id, width, grow}]} whenever
 * those numbers change. The worker decides which items go to the ⋮ menu (computeOverflow()).
 *
 * An item the worker moved to the menu (class `go-tb-overflowed`, display: none) keeps the width it had while shown:
 * the decision needs the natural widths, not the ones of a layout with items missing.
 * shortcut: a moved button relabelled shorter keeps its old width until it shows again (a wider toolbar); measure a
 * hidden clone if that matters.
 * A toolbar that wraps its items or lays them out top to bottom never overflows sideways: it reports nothing.
 *
 * Measured in the main thread: the App worker would need a round trip per resize and per changed item.
 *
 * Loaded per window: await Neo.Main.importAddon({name: 'WS/ToolbarOverflow', windowId})
 * @class GO.main.addon.ToolbarOverflow
 * @extends Neo.main.addon.Base
 */
class ToolbarOverflow extends Base {
    static config = {
        /**
         * @member {String} className='GO.main.addon.ToolbarOverflow'
         * @protected
         */
        className: 'GO.main.addon.ToolbarOverflow',
        // no library files to load
        preloadFilesDelay: false,
        remote: {
            app: ['register', 'unregister']
        }
    }

    /**
     * State per toolbar id: {el, widths, sent, frame, resize, mutation}
     * @member {Map} toolbars=new Map()
     * @protected
     */
    toolbars = new Map()

    /**
     * @summary Starts measuring the toolbar `id`.
     * @param {Object} data
     * @param {String} data.id
     * @returns {Boolean} false when the toolbar is not in the DOM
     */
    register({id}) {
        this.unregister({id});

        const el = document.getElementById(id);

        if (!el) {
            return false
        }

        const state    = {el, widths: new Map(), sent: null, frame: 0},
              schedule = () => {
                  cancelAnimationFrame(state.frame);
                  state.frame = requestAnimationFrame(() => this.measure(state))
              };

        state.resize   = new ResizeObserver(schedule);
        // items added, shown, hidden, relabelled (the text of a button) or restyled
        state.mutation = new MutationObserver(schedule);
        state.resize.observe(el);
        state.mutation.observe(el, {attributes: true, attributeFilter: ['class', 'style'], characterData: true, childList: true, subtree: true});

        this.toolbars.set(id, state);
        this.measure(state);
        // labels in a web font that loads later get wider without a resize or mutation
        document.fonts?.ready.then(() => this.toolbars.get(id) === state && schedule());
        return true
    }

    /**
     * @summary Stops measuring the toolbar `id`.
     * @param {Object} data
     * @param {String} data.id
     */
    unregister({id}) {
        const state = this.toolbars.get(id);

        if (state) {
            cancelAnimationFrame(state.frame);
            state.resize.disconnect();
            state.mutation.disconnect();
            this.toolbars.delete(id)
        }
    }

    /**
     * @summary Measures the toolbar and sends the numbers when they changed.
     * @param {Object} state
     * @protected
     */
    measure(state) {
        const {el, widths} = state,
              style = getComputedStyle(el),
              width = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);

        // not shown (a hidden card): measured when it shows
        if (!el.isConnected || el.clientWidth === 0) {
            return
        }

        // room for every item another way (wrapping, top to bottom): no item may stay in the menu
        const fits  = style.flexDirection.startsWith('column') || style.flexWrap !== 'nowrap',
              items = [];

        for (const child of fits ? [] : el.children) {
            const overflowed = child.classList.contains('go-tb-overflowed'),
                  childStyle = getComputedStyle(child);

            if (!overflowed && (childStyle.display === 'none' || childStyle.position === 'absolute' || childStyle.position === 'fixed')) {
                continue
            }

            const grow = parseFloat(childStyle.flexGrow) > 0;

            if (!overflowed) {
                // a growing item (the '->' spacer, a search field) takes the room that is left: it needs only its
                // minimum. Others by their content (scrollWidth), not their box: a title that shrinks while buttons
                // are shown would otherwise measure narrower and the buttons would move back and forth
                const box = grow ? parseFloat(childStyle.minWidth) || 0 : Math.max(child.getBoundingClientRect().width, child.scrollWidth);

                widths.set(child.id, Math.round((box + parseFloat(childStyle.marginLeft) + parseFloat(childStyle.marginRight)) * 10) / 10)
            }

            items.push({id: child.id, width: widths.get(child.id) ?? 0, grow})
        }

        const data = {width: fits ? 0 : Math.round(width * 10) / 10, gap: parseFloat(style.columnGap) || 0, items},
              key  = JSON.stringify(data);

        if (key !== state.sent) {
            state.sent = key;
            DomEvents.sendMessageToApp({
                ...data,
                id  : el.id,
                path: DomEvents.getPathFromElement(el).map(node => DomEvents.getTargetData(node)),
                type: 'goToolbarOverflow'
            })
        }
    }
}

export default Neo.setupClass(ToolbarOverflow);
