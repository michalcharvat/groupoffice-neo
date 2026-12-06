/**
 * @summary Fields side by side (ExtJS `compositefield` / column layout, GOUI `.flow`) as a container
 * config: equal shares of the row, dp(16) apart; a field that would get narrower than `minItemWidth`
 * wraps to the next line (on a phone usually one per line). The row has no neo layout, so an item's
 * `flex` config does nothing: give it `style: {flex: 'none'}` to keep its own width.
 *
 *     fieldRow([{module: DateField, name: 'start'}, {module: DateField, name: 'due'}])
 *     fieldRow([zip, city], {minItemWidth: '10rem'})
 *
 * @param {Object[]} items field configs
 * @param {Object} [config] extra container config; `minItemWidth` (CSS length, default 16rem)
 * @returns {Object}
 */
export function fieldRow(items, {minItemWidth = null, cls = [], style = {}, ...config} = {}) {
    return {
        ntype : 'container',
        layout: null,   // own flex box (go-field-row): neo's hbox would set no wrap and fixed flex values
        flex  : 'none',
        ...config,
        cls   : ['go-field-row', ...cls],
        style : minItemWidth ? {...style, '--go-field-row-min': minItemWidth} : style,
        items
    }
}
