import ComboBox from '../../node_modules/neo.mjs/src/form/field/ComboBox.mjs';
import DateField from '../../node_modules/neo.mjs/src/form/field/Date.mjs';

/**
 * A pick from a field's picker is a user change. neo sets `value` from a date field's calendar and from a combo's list
 * and fires `change` only, which also fires on a form load or reset: `userChange` listeners (a value that seeds
 * others, a filter applied on input) missed every pick and saw typing only. Both picks now fire `userChange` too, when
 * the value changed; `change` and the combo's `select` stay as they were. Loaded by `apps/go/app.mjs`.
 */
const onDatePickerChange = DateField.prototype.onDatePickerChange;

DateField.prototype.onDatePickerChange = function(opts) {
    const oldValue = this.value;

    onDatePickerChange.call(this, opts);

    !this.isDestroyed && !Neo.isEqual(this.value, oldValue) && this.fireUserChangeEvent(this.value, oldValue)
};

const onListItemSelectionChange = ComboBox.prototype.onListItemSelectionChange;

ComboBox.prototype.onListItemSelectionChange = async function(data) {
    const oldValue = this.value;

    await onListItemSelectionChange.call(this, data);

    !this.isDestroyed && this.value !== oldValue && this.fireUserChangeEvent(this.value, oldValue)
};
