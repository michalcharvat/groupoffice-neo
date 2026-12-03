import Text      from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import VNodeUtil from '../../node_modules/neo.mjs/src/util/VNode.mjs';

/**
 * neo trims a text field's value while typing and on focus leave. `trim: false` keeps the value exactly as typed
 * (' kg' stays ' kg'), also in the input after a blur or a reset. The default (true) runs neo's own handlers
 * unchanged; the trim: false branches are neo 14.1's handlers without the trimming, recheck them after an upgrade.
 */
const {getInputElValue, onFocusLeave, onInputValueChange} = Text.prototype,
      fieldOnFocusLeave = Object.getPrototypeOf(Text.prototype).onFocusLeave;

Text.prototype.trim = true;

Text.prototype.getInputElValue = function(value) {
    if (this.trim !== false) {
        return getInputElValue.call(this, value)
    }

    // no "report trims to the value" case: value and input are the same string
    const renderedValue = this.containsFocus ? value : this.inputValueRenderer(value);

    return value === null && renderedValue === null && this.reportedInputValue === '' ? '' : renderedValue
};

Text.prototype.onFocusLeave = function(data) {
    const me = this;

    if (me.trim !== false) {
        return onFocusLeave.call(me, data)
    }

    if (!me.readOnly) {
        me.validate(false);
        me.removeCls('neo-focus')
    }

    me.showCharacterCount && me.syncCharacterCount();
    me.update();

    fieldOnFocusLeave.call(me, data)
};

Text.prototype.onInputValueChange = function(data) {
    const me = this;

    if (me.trim !== false) {
        return onInputValueChange.call(me, data)
    }

    const oldValue      = me.value,
          {value}       = data,
          {vnode}       = VNodeUtil.find(me.vnode, me.getInputElId()) || {};

    // the DOM has the typed value already: keep the vnode in step so the next diff doesn't write it back
    if (vnode) {
        vnode.attributes.value = value;
        me.reportedInputValue  = value
    }

    me.clean      = false;
    me.inputValue = me.inputValueAdjustor(value); // updates this.value

    me.getInputEl().value = me.getInputElValue(me.inputValue);

    if (me.showCharacterCount) {
        me.syncCharacterCount();
        me.update()
    }

    me.fireUserChangeEvent(me.value, oldValue)
};
