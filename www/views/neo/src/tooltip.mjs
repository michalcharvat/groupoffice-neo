import Tooltip from '../node_modules/neo.mjs/src/tooltip/Base.mjs';

/**
 * Focus that code moves (a dialog opening, an overlay giving focus back) is not the user
 * pointing at a button. neo's shared tooltip shows on every focusin of a target, so the
 * header's "Close" tool of a dialog without fields, or the button an overlay returns focus to,
 * would show its tooltip as if hovered.
 */

const {construct, onDelegateMouseEnter, onTargetFocusIn} = Tooltip.prototype;

/**
 * @summary When a tooltip may show for an enter or a focus of its target: not while a mouse button is held (a
 * dialog dragged or resized over buttons), and on focus only when it is keyboard focus (`focusVisible`, sent by
 * main/DomEvents.mjs): focus moved by code after a click (maximize, a dialog opening, a menu closing) shows none.
 * An enter of a still pointer never reaches the app (main/hoverGate.mjs).
 * @param {Object} data the mouseenter or focusin data
 * @returns {Boolean}
 */
export const showsFor = data => data.type === 'focusin' ? !!data.focusVisible : !data.buttons;

// a press hides it, also one still waiting for its delay: a click or a drag is no longer pointing at the target
Tooltip.prototype.construct = function(config) {
    construct.call(this, config);

    const me = this;

    me.addDomListeners([{mousedown: () => (me.activeTargetId || me.mounted) && me.hide(), scope: me, vnodeId: 'document.body'}])
};

Tooltip.prototype.onDelegateMouseEnter = function(data) {
    showsFor(data) && onDelegateMouseEnter.call(this, data)
};

Tooltip.prototype.onTargetFocusIn = function(data) {
    showsFor(data) && onTargetFocusIn.call(this, data)
};

/**
 * Moves the focus like Neo.main.DomAccess.focus() and hides the tooltip that the focus is
 * about to show. The focusin reaches the App worker before the focus call answers, so the
 * tooltip's pending show is cancelled (or the shown tooltip hidden) right after it.
 * @param {Neo.component.Base} component a component of the window, for its windowId
 * @param {Object} options DomAccess.focus() options: id, children, …
 * @returns {Promise<void>}
 */
export async function focusWithoutTooltip(component, options) {
    const {windowId} = component;

    await Neo.main.DomAccess.focus({...options, windowId}).catch(() => {});

    // Neo.apps is keyed by window id; the window's shared tooltip exists once a component of it used one
    const app = Neo.apps?.[windowId];

    if (!component.isDestroyed && app && Neo.tooltip?.Base) {
        const tooltip = Neo.tooltip.Base.createSingleton(app, windowId);

        // only the tooltip of the node focused here: the user may have moved on meanwhile
        isWithin(tooltip.activeTargetId, options.id) && tooltip.hide()
    }
}

/**
 * Hides the window's shared tooltip, whatever its target. For a native drag and drop (a launcher tile
 * dragged into the workspace dock): the pointer leaves the target without a mouseleave, and the
 * mousedown focused the dragged button, so its tooltip ("Close") would stay after the drop.
 * @param {Neo.component.Base} component a component of the window, for its windowId
 */
export function hideTooltip(component) {
    const {windowId} = component,
          app        = Neo.apps?.[windowId];

    if (app && Neo.tooltip?.Base) {
        Neo.tooltip.Base.createSingleton(app, windowId).hide()
    }
}

/**
 * @param {String|null} targetId the tooltip's target, a component id
 * @param {String} id the focused node, or the component whose first focusable node got the focus
 * @returns {Boolean}
 */
function isWithin(targetId, id) {
    for (let cmp = targetId && Neo.getComponent(targetId); cmp; cmp = cmp.parentId && Neo.getComponent(cmp.parentId)) {
        if (cmp.id === id) {
            return true
        }
    }

    return false
}

/**
 * @summary Tooltips for markup inside a component's `html` (a renderer string, a detail table), which neo's own
 * `tooltip` config and `data-neo-tooltip` don't reach: an element with `data-tooltip="text"` shows that text, one
 * with `data-tooltip-html="<b>HTML</b>"` that HTML (main thread addon WS/HtmlTooltip).
 * `data-tooltip-interactive` beside it lets the pointer move onto the tooltip to click its links.
 * @description Only the component's own descendants show them: `data-tooltip-html` becomes innerHTML, so escape
 * what goes into it (`escapeHtml(escapeHtml(name))`: the attribute decodes once) and never register a component
 * that shows HTML a user wrote. The addon keeps the component's element, not its id, so a removed element lets go
 * and a copy of the id gives nothing; it registers again at every mount, which also follows a dialog popped out to
 * another browser window (a remount may bring a new element).
 *
 *     onConstructed() {super.onConstructed(); htmlTooltips(this)}
 *     html: `<span data-tooltip="${escapeHtml(note)}">${escapeHtml(name)}</span>`
 * @param {Neo.component.Base} component
 */
export function htmlTooltips(component) {
    const register = () => {
        const {id, windowId} = component;

        // the component may have left or moved to another window while the addon loaded
        windowId && !component.isDestroyed && Neo.Main.importAddon({name: 'WS/HtmlTooltip', windowId})
            .then(() => component.mounted && component.windowId === windowId &&
                Neo.ns('GO.main.addon.HtmlTooltip').register({id, windowId}))
            .catch(e => console.error('HTML tooltips', e))
    };

    component.on('mounted', register);
    component.mounted && register()
}
