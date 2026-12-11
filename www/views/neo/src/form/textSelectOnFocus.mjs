import Text from '../../node_modules/neo.mjs/src/form/field/Text.mjs';

/**
 * @summary `selectOnFocus: true` on any text field (ComboBox, NumberField … too) selects the input's text when the
 * field gets the focus, so typing replaces it (classic Ext.form.TextField selectOnFocus). Off by default; a read-only
 * or disabled field selects nothing.
 *
 *     {module: ComboBox, name: 'currencyId', entity: 'AmdCatalogCurrency', selectOnFocus: true}
 */
Text.prototype.selectOnFocus = false;

const {onFocusEnter} = Text.prototype;

Text.prototype.onFocusEnter = function(data) {
    const me = this;

    onFocusEnter.call(me, data);

    me.selectOnFocus && !me.readOnly && !me.disabled && me.selectText()
};
