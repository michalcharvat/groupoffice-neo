import Text    from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Trigger from '../../node_modules/neo.mjs/src/form/field/trigger/Base.mjs';
import VDomUtil from '../../node_modules/neo.mjs/src/util/VDom.mjs';

/**
 * @summary Triggers of a text field can change at any time, on a text area too (classic: a trigger on any
 * Ext.form.TextField, e.g. sf/aiassistant's dictation mic on text areas).
 *
 * neo 14.1 `Text.afterSetTriggers()` takes a field box that is not a bare `<input>` for the trigger wrapper: a
 * `<textarea>` became its own child (a cyclic vdom, "Maximum call stack size exceeded" on every update), and the
 * wrapper of a type-ahead combo lost the hint around its input. Here the wrapper is known by its id and keeps
 * the node that holds the input (the input, the textarea, the type-ahead hint or the chip flow around the input);
 * what a subclass adds beside it (Country's flag) it adds again after the call, as in neo.
 *
 * Its `updateTriggerVnodes()` then handed each trigger the field's vnode of it, which since neo 14 is a reference
 * (`{componentId}`): after a triggers change on a rendered field (or one made in `onTextField`, before the render)
 * every update of a trigger failed with "createDeltas() must be called for the same node". The triggers are child
 * components and get their own vnodes from the field's render (`syncVnodeTree()`), so it is left out.
 *
 *     field.triggers = [...field.triggers || [], MicTrigger]
 */
Text.prototype.afterSetTriggers = function(value, oldValue) {
    const me        = this,
          {vdom}    = me,
          el        = vdom.cn[2], // the input (textarea) or the trigger wrapper around it
          wrapperId = me.getInputWrapperId(),
          isWrapper = el.id === wrapperId,
          // the wrapper's child that holds the input: the input, or the type-ahead span / chip flow around it
          input     = isWrapper ? el.cn.find(child => child.flag === 'neo-real-input' || VDomUtil.find(child, {flag: 'neo-real-input'}, false)) : el,
          refs      = align => value
              .filter(item => (item.align === 'start') === (align === 'start'))
              .sort((a, b) => align === 'start' ? a.weight - b.weight : b.weight - a.weight)
              .map(trigger => trigger.createVdomReference());

    if (value.length > 0) {
        if (isWrapper) {
            el.cn = [...refs('start'), input, ...refs('end')]
        } else {
            vdom.cn[2] = {cls: ['neo-input-wrapper'], cn: [...refs('start'), el, ...refs('end')], id: wrapperId, width: el.width};
            delete el.width
        }
    } else if (isWrapper) {
        // back to the bare input, which keeps the wrapper's width
        vdom.cn[2]       = input;
        vdom.cn[2].width = el.width
    }

    // after the rebuild: a removed trigger's destroy() searches the field's vdom, which must not name the others
    oldValue?.forEach(item => {
        !me.getTrigger(item.type) && item.destroy()
    });

    me.update()
};

/**
 * @summary A trigger shown again by `set({hidden: false})` reaches the DOM.
 *
 * neo 14.1 `set()` shows a component that was hidden by `show()` in place of an update; `Component.show()` works by
 * `removeDom` and, for a mounted trigger (rooted at `document.body`), updates nothing. A trigger hides by its style or
 * a class (`afterSetHidden()`: Base `display`, Clear `neo-is-hidden`), so that stayed in its vdom (`needsVdomUpdate`)
 * until the field rendered again. `trigger.hidden = false` was not affected.
 */
Trigger.prototype.show = function() {
    this.hidden = false;
    this.update()
};

/**
 * @summary Hides by the trigger's style as `hidden: true` does, not by `removeDom` (which the field's mount state
 * would no longer reach, `Text.afterSetMounted()`); a `timeout` in ms delays it, as `Component.hide()`.
 * @param {Number} [timeout]
 */
Trigger.prototype.hide = function(timeout) {
    timeout ? this.timeout(timeout).then(() => this.hidden = true) : this.hidden = true
};
