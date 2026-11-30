/**
 * @summary clear() of a neo.mjs ComboBox that stays cleared: the trigger (×) of GO.form.ComboBox and GO.form.LocalCombo
 * neo.mjs Text.clear() only sets the value. The typeahead state it keeps is what ComboBox.onFocusLeave() turns back into
 * the cleared record under forceSelection, and a clear while typing over a record (value already silently null) neither
 * empties the input nor fires the change of that record.
 * @param {Neo.form.field.ComboBox} field
 * @param {Function} superClear the clear() of the field's parent class
 */
export default function clearCombo(field, superClear) {
    // only a value emptied by typing still owes the change of its record; a set value fires its own on clear
    const before = !field.value && field.valueBeforeInput;

    Object.assign(field, {activeRecord: null, activeRecordId: null, lastManualInput: null, valueBeforeInput: null});
    superClear();
    field.updateTypeAheadValue(null);

    if (!field.value) {
        field.programmaticValueChange = true;
        field.updateInputValueFromValue(null);
        field.programmaticValueChange = false;
        before && field.fireChangeEvent(null, before)
    }
}
