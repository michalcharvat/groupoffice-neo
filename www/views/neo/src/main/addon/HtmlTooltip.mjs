import Base from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';

/** The gap between the element and its tooltip, px */
const GAP = 8;

/**
 * @summary Main thread side of htmlTooltips() (src/tooltip.mjs): tooltips of markup inside a component's `html` (a
 * renderer string, a detail table). Hovering an element with `data-tooltip` shows that text, one with
 * `data-tooltip-html` that HTML, in a bubble like neo's tooltip.
 *
 * neo's own tooltips (`tooltip` config, `data-neo-tooltip`) reach only nodes of a component's vdom: its delegated
 * mouseenter looks the target up there, so a node inside an html string never matches.
 *
 * Only elements inside a component the App worker registered show one: `data-tooltip-html` is set as innerHTML, and
 * HTML a user wrote (a mail, a note) may carry the attribute.
 *
 * Loaded per window: await Neo.Main.importAddon({name: 'WS/HtmlTooltip', windowId})
 * @class GO.main.addon.HtmlTooltip
 * @extends Neo.main.addon.Base
 */
class HtmlTooltip extends Base {
    static config = {
        className: 'GO.main.addon.HtmlTooltip',
        // no library files to load
        preloadFilesDelay: false,
        remote: {
            app: ['register']
        },
        /**
         * The delay in ms before a tooltip shows (neo's showDelay)
         * @member {Number} showDelay=200
         */
        showDelay: 200,
        /**
         * For this long in ms after a tooltip hid, the next one shows without the delay (neo's warmWindow)
         * @member {Number} warmWindow=300
         */
        warmWindow: 300
    }

    /**
     * The tooltip element, created on the first show
     * @member {HTMLElement|null} el=null
     */
    el = null
    /**
     * When the last tooltip hid (ms)
     * @member {Number} hiddenAt=0
     */
    hiddenAt = 0
    /**
     * The elements whose descendants may show a tooltip: the elements themselves, not their ids, so that markup a user
     * wrote can't claim a host by copying its id, and a removed host lets go
     * @member {WeakSet<Element>} hosts
     */
    hosts = new WeakSet()
    /**
     * The hovered element with a tooltip
     * @member {HTMLElement|null} target=null
     */
    target = null
    /**
     * The pending show
     * @member {Number|null} timer=null
     */
    timer = null

    /**
     * @summary Follows the pointer on the whole document; leaving the document, scrolling the target, a mousedown and
     * Escape hide the tooltip.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        document.addEventListener('mouseover', e => me.onMouseOver(e));
        // into the browser's chrome or an iframe: no mouseover follows in this document
        document.addEventListener('mouseout', e => e.relatedTarget || me.hide());
        // only a scroll that moves the target: other containers scroll on their own (an overflowing toolbar)
        document.addEventListener('scroll', e => me.target && (e.target === document || e.target.contains?.(me.target)) && me.hide(), {capture: true, passive: true});
        document.addEventListener('mousedown', () => me.hide(), true);
        document.addEventListener('keydown', e => e.key === 'Escape' && me.hide(), true)
    }

    /**
     * @summary Lets the descendants of a mounted component's element show their tooltips, or stops it. An id that
     * more than one element carries is refused: markup a user wrote may copy it.
     * @param {Object} data
     * @param {String} data.id the component id
     * @param {Boolean} [data.enabled=true]
     * @returns {Boolean} whether the element was found once
     */
    register({id, enabled = true}) {
        const els = document.querySelectorAll(Neo.config.useDomIds ? `[id="${CSS.escape(id)}"]` : `[data-neo-id="${CSS.escape(id)}"]`);

        if (els.length !== 1) {
            els.forEach(el => this.hosts.delete(el));
            return false
        }

        enabled ? this.hosts.add(els[0]) : this.hosts.delete(els[0]);
        return true
    }

    /**
     * @summary The element with a tooltip at the pointer, inside a registered element.
     * @param {Element|null} node
     * @returns {HTMLElement|null}
     */
    findTarget(node) {
        let target = node?.closest?.('[data-tooltip], [data-tooltip-html]');

        for (let el = target; el; el = el.parentElement) {
            if (this.hosts.has(el)) {
                return target
            }
        }

        return null
    }

    /**
     * @summary Shows the tooltip of the element the pointer entered, or hides the shown one when the pointer left it.
     * @param {MouseEvent} e
     */
    onMouseOver(e) {
        let me     = this,
            target = me.findTarget(e.target);

        if (target === me.target) {
            return
        }

        me.hide();

        if (target) {
            me.target = target;

            if (Date.now() - me.hiddenAt < me.warmWindow) {
                me.show()
            } else {
                me.timer = setTimeout(() => me.show(), me.showDelay)
            }
        }
    }

    /**
     * @summary Hides the tooltip and forgets its element.
     */
    hide() {
        let me = this;

        clearTimeout(me.timer);
        me.timer  = null;
        me.target = null;

        if (me.el?.isConnected) {
            me.el.remove();
            me.hiddenAt = Date.now()
        }
    }

    /**
     * @summary Shows the tooltip of the hovered element below it, or above it when there is no room below.
     */
    show() {
        let me       = this,
            {target} = me,
            html     = target?.dataset.tooltipHtml,
            text     = target?.dataset.tooltip;

        me.timer = null;

        if (!target?.isConnected || !(html || text)) {
            return
        }

        let el = me.el ||= document.createElement('div');

        el.className = 'go-html-tooltip';
        el.setAttribute('role', 'tooltip');
        // HTML only from registered hosts, see the class comment
        html ? el.innerHTML = html : el.textContent = text;

        // the tooltip lives under the body, outside the themed root that sets the colours
        let theme = [...target.closest('[class*="neo-theme-"]')?.classList || []].find(cls => cls.startsWith('neo-theme-'));

        theme && el.classList.add(theme);
        el.style.visibility = 'hidden';
        document.body.appendChild(el);

        let rect = target.getBoundingClientRect(),
            box  = el.getBoundingClientRect(),
            top  = rect.bottom + GAP + box.height <= innerHeight ? rect.bottom + GAP : rect.top - GAP - box.height,
            left = rect.left + (rect.width - box.width) / 2;

        el.style.left       = Math.max(GAP, Math.min(left, innerWidth - box.width - GAP)) + 'px';
        el.style.top        = Math.max(GAP, top) + 'px';
        el.style.visibility = ''
    }
}

export default Neo.setupClass(HtmlTooltip);
