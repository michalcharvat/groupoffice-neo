import '../../node_modules/neo.mjs/src/Neo.mjs';
import '../../node_modules/neo.mjs/src/core/_export.mjs';
import DomEvents from '../../node_modules/neo.mjs/src/main/DomEvents.mjs';
import {createHoverGate} from './hoverGate.mjs';

const isForm = node => !!(globalThis.HTMLFormElement && node instanceof HTMLFormElement);

/** views made by unshadowed(): their getters need the real node as `this` */
const views = new WeakSet();

/**
 * @summary A view of a node whose properties come from its prototype: a `<form>` exposes its
 * named fields as properties, so `form.id` of a form with a field named "id" (also "name",
 * "hidden", "style", "getAttribute", ...) is that field's element. Other nodes are returned as they are.
 * @param {Node} node
 * @returns {Node}
 */
export const unshadowed = node => {
    if (views.has(node) || !isForm(node)) {
        return node
    }
    const view = new Proxy(node, {
        get(target, name) {
            const value = Reflect.get(Object.getPrototypeOf(target), name, target);
            return typeof value === 'function' ? value.bind(target) : value
        }
    });
    views.add(view);
    return view
};

/**
 * @summary The id of an element as DomEvents sends it to the app: the DOM id, or data-neo-id
 * without `Neo.config.useDomIds`.
 * @param {HTMLElement} el
 * @returns {String}
 */
export const idOf = el => {
    el = unshadowed(el);
    return (Neo.config.useDomIds ? el.id : el.dataset?.neoId) || ''
};

const {getSelectionPath, getTargetData} = DomEvents;

// every event path, target and relatedTarget goes through it: an element in the data fails postMessage
DomEvents.getTargetData = function(node, ...args) {
    return getTargetData.call(this, unshadowed(node), ...args)
};

// reads target.id and recurses with target.parentNode, each step through this patched method
DomEvents.getSelectionPath = function(path, target, ...args) {
    return getSelectionPath.call(this, path, unshadowed(target), ...args)
};

// neo's walk follows element.parentNode, which a field named "parentNode" turns into a loop
DomEvents.getPathFromElement = function(element) {
    const path = [];

    for (; element; element = unshadowed(element).parentNode) {
        path.push(element)
    }

    return path
};

/**
 * @summary The event itself unless its target / fromElement / toElement is a form: then a view that
 * reads those through unshadowed(). Other events keep their identity (the Clipboard addon tracks events it handled).
 * @param {Event} event
 * @returns {Event}
 */
const eventView = event => ![event.target, event.fromElement, event.toElement].some(isForm) ? event : new Proxy(event, {
    get(target, name) {
        const value = Reflect.get(target, name);
        return typeof value === 'function' ? value.bind(target) :
            name === 'target' || name === 'fromElement' || name === 'toElement' ? value && unshadowed(value) : value
    }
});

// these read target.id / fromElement.id / toElement.id themselves; patched before neo's Main binds them
for (const name of ['domEventListener', 'onMouseEnter', 'onMouseLeave']) {
    const handler = DomEvents[name];
    DomEvents[name] = function(event) {
        return handler.call(this, eventView(event))
    }
}

// an enter of a still pointer reaches the app only once the pointer moves (hoverGate.mjs): no tooltip, no hover,
// because a layout moved a button under the resting pointer
const hover = createHoverGate(),
      {onMouseEnter, onMouseLeave} = DomEvents;

DomEvents.onMouseEnter = function(event) {
    // composedPath() is empty once the dispatch ends: a held enter keeps the path it had
    const path = event.composedPath();

    hover.enter(event, move => onMouseEnter.call(this, move ? new Proxy(event, {
        get(target, name) {
            // the buttons of the move that sends it: a button pressed meanwhile is a drag, no hover
            const value = name === 'composedPath' ? () => path : name === 'buttons' ? move.buttons : Reflect.get(target, name);
            return typeof value === 'function' ? value.bind(target) : value
        }
    }) : event))
};

DomEvents.onMouseLeave = function(event) {
    hover.leave(event) || onMouseLeave.call(this, event)
};

globalThis.document?.addEventListener('mousemove', event => hover.move(event), {capture: true, passive: true});

// neo's onFocusIn plus focusVisible: the tooltip shows on keyboard focus only, not on focus moved by code
DomEvents.onFocusIn = function(event) {
    this.sendMessageToApp({...this.getEventData(event), focusVisible: !!unshadowed(event.target).matches?.(':focus-visible')})
};

export default DomEvents;
