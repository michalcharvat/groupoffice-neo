import RecordFactory from '../../node_modules/neo.mjs/src/data/RecordFactory.mjs';

/**
 * neo's `String` field type deletes everything between `<` and `>` from a value (RecordFactory.parseRecordValue()):
 * "R&D <Test>" showed "R&D", "Jane <jane@example.org>" showed "Jane". It is no sanitizer either. GO values are text,
 * and GO escapes them where they become HTML (GO.grid.Column, GO.grid.TreeColumn, GO.list.TextList, escapeHtml() in
 * renderers), so a `String` field keeps its value as it is, as neo's `Html` type does. Applies to every model:
 * JmapStore, JsonStore, model classes, the default store of a neo ComboBox.
 */
const {parseRecordValue, isCanonicalFieldValue} = RecordFactory,
      htmlTwins = new WeakMap();

/**
 * @param {Object} field model field
 * @returns {Object} the field, or for a `String` field a copy of type `Html` (a `convert` callback gets the copy as `this`)
 */
function keepTags(field) {
    // a calculated value is never stripped: calculate() keeps its own field
    if (field?.type?.toLowerCase() !== 'string' || field.calculate) {
        return field
    }

    let twin = htmlTwins.get(field);
    twin || htmlTwins.set(field, twin = {...field, type: 'Html'});
    return twin
}

RecordFactory.parseRecordValue = function(data) {
    const field = keepTags(data.field);
    return parseRecordValue.call(this, field === data.field ? data : {...data, field})
};

RecordFactory.isCanonicalFieldValue = function(field, value) {
    return isCanonicalFieldValue.call(this, keepTags(field), value)
};
