import {parseYmd}   from '../DateUtil.mjs';
import {escapeHtml, formatDate, formatNumber, formatUserDateTime, userFormat} from '../Format.mjs';
import {t}          from '../Translate.mjs';
import {resolveFields} from '../ViewLayout.mjs';
import {cellHtml}   from './cells.mjs';

/**
 * Rendering of declared fields (ModuleRegistry `detailFields`) into a field card: the cells (`look: 'cells'`) or the
 * lines (`look: 'lines'`) of GO.detail.PropertyList. GO.detail.Panel uses it for its field cards; fieldCardHtml() and
 * fieldCardLines() render declared fields with the default layout without a detail panel (a product's card inside
 * another entity's detail, tests):
 *
 *     card.setHtml(await fieldCardHtml(PRODUCT_FIELDS, {columns: 2, fields: ['name', 'price']}, product, panel))
 *
 * @module GO.detail.fieldCards
 */

/**
 * Formats of a declared field's raw value by its `type` (ModuleRegistry `detailFields`)
 * @type {Object<String, Function>}
 */
const FIELD_FORMATS = {
    date    : v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? formatDate(parseYmd(v), userFormat.dateFormat) : formatUserDateTime(v, null, 'date'),
    datetime: v => formatUserDateTime(v),
    number  : v => formatNumber(v, Number.isInteger(v) ? 0 : 2),
    boolean : v => v ? t('Yes') : t('No')
};

/**
 * @summary The HTML of one of a declared field's values: text escaped, {html} as it is, {email} its address.
 * @param {String|Number|Object} value
 * @returns {String}
 */
const valueHtml = value => typeof value === 'object' ? ('html' in value ? String(value.html ?? '') : escapeHtml(String(value.email ?? '')))
    : escapeHtml(String(value));

/**
 * @summary Whether a declared field's value shows no cell: nothing, '', false or {html: ''}.
 * @param {*} value
 * @returns {Boolean}
 */
const isEmptyValue = value => value == null || value === '' || value === false
    || (typeof value === 'object' && 'html' in value && !value.html);

/**
 * @summary The value of a declared field for a record, formatted by its `type`: text, {html} (trusted) or an array
 * of them (several values: in the lines look one label with each value, GO.component.DescriptionList); null when
 * it shows nothing (show() false, an empty value; '' for an empty value of a `keepEmpty` field).
 * @param {Object} field a declared field (ModuleRegistry `detailFields`)
 * @param {Object} record
 * @param {Object} [context] passed to the field's show() and value() as their `panel` argument
 * @returns {Promise<String|Object|Array|null>}
 */
export async function fieldValue(field, record, context = {}) {
    if (field.show && !field.show(record, context)) {
        return null
    }

    const format = FIELD_FORMATS[field.type],
          value  = await field.value?.(record, context),
          // several values (one line, a value each in the lines look); empty ones are left out
          values = Array.isArray(value) ? value.filter(v => field.type === 'boolean' ? v != null : !isEmptyValue(v)) : null;

    if (values ? !values.length : field.type === 'boolean' ? value == null : isEmptyValue(value)) {
        // keepEmpty: the classic template showed the cell with an empty value
        return field.keepEmpty ? '' : null
    }

    const formatted = v => format && !(typeof v === 'object' && 'html' in v) ? format(v) : v;

    return values ? values.map(formatted) : formatted(value)
}

/**
 * @summary The resolved fields of a field card that have a value, in the layout's order.
 * @param {String} cardKey
 * @param {Object} record
 * @param {Map<String, Object>} catalogue the declared fields by key
 * @param {Object} [options]
 * @param {Object} [options.layout] the view layout (GO.ViewLayout), {} for the default one
 * @param {Object} [options.defaults] {cardKey: {columns, fields}} of the field cards
 * @param {Boolean} [options.editing] the layout is edited: removed fields come along, `hidden`
 * @param {Function} [options.register] (key, label, cardKey) for every resolved field (the layout editor)
 * @param {Function} [options.value] (field, record) => value; fieldValue() with `context` by default
 * @param {Object} [options.context] the `panel` argument of the fields' show() and value()
 * @returns {Promise<Object[]>} {key, field, label, span, rowStart, hidden, value}
 */
export async function fieldCardValues(cardKey, record, catalogue, {layout = {}, defaults = {}, editing = false, register = null,
    context = {}, value = (field, rec) => fieldValue(field, rec, context)} = {}) {
    const fields = resolveFields(cardKey, layout, {defaults, known: key => catalogue.has(key), editing});

    const values = await Promise.all(fields.map(async entry => {
        const field = catalogue.get(entry.key),
              label = typeof field.label === 'function' ? field.label() : field.label || entry.key;

        register?.(entry.key, label, cardKey);

        try {
            const v = await value(field, record);
            return v === null ? null : {...entry, field, label, value: v}
        } catch (e) {
            console.error('detailFields', entry.key, e);
            return null
        }
    }));

    return values.filter(Boolean)
}

/**
 * @summary The cells of resolved field values (fieldCardValues()): grid cells (`s<span> pad`, `go-row-start`, the
 * field's `cls`; its `cellLabel` in place of `label`, none when false) or, for a field with `cell: false`, its
 * value's HTML as it is (an icon list, a name header).
 * @param {Object[]} values
 * @returns {String} HTML
 */
export function valuesHtml(values) {
    return values.map(({key, field, label, value, span, rowStart, hidden}) => {
        try {
            if (field.cell === false) {
                const html = typeof value === 'object' ? String(value.html ?? '') : escapeHtml(value);
                return hidden ? `<div class="go-layout-hidden">${html}</div>` : html
            }

            const cls = `s${span} pad${rowStart ? ' go-row-start' : ''}${field.cls ? ' ' + field.cls : ''}${hidden ? ' go-layout-hidden' : ''}`;

            // cellLabel: the cell's own label (false: none, {html: '&nbsp;'}: a blank one); `label` still names the field
            const cellLabel = typeof field.cellLabel === 'function' ? field.cellLabel() : field.cellLabel;

            // several values (a field of the lines look moved here): a line each, an {email} as its text
            return cellHtml(cls, cellLabel === false ? null : cellLabel ?? label, Array.isArray(value) ? {html: value.map(valueHtml).join('<br>')} : value)
        } catch (e) {
            // a bad value leaves out its own cell, not the card
            console.error('detailFields', key, e);
            return ''
        }
    }).join('')
}

/**
 * @summary The lines of resolved field values (fieldCardValues()) for GO.detail.PropertyList setLines(). A removed
 * field is left out also while the layout is edited (a line has no dimmed look; the editor shows it).
 * @param {Object[]} values
 * @returns {Array[]} [label, ...values]: a value each, several for an array value
 */
export function valuesLines(values) {
    return values.filter(v => !v.hidden).map(v => [v.label, ...[].concat(v.value)])
}

/**
 * @summary Resolved values of declared fields with the default layout of one card.
 * @param {Object[]} fields
 * @param {{fields: Array, columns?: Number}} card
 * @param {Object} record
 * @param {Object} context
 * @returns {Promise<Object[]>}
 */
const defaultCardValues = (fields, card, record, context) => fieldCardValues('card', record, new Map(fields.map(field => [field.key, field])),
    {defaults: {card: {columns: card.columns ?? 2, fields: card.fields}}, context});

/**
 * @summary The cells of a field card for `record` without a detail panel: declared fields with the default layout.
 * @param {Object[]} fields the declarations (ModuleRegistry `detailFields`)
 * @param {{fields: Array, columns?: Number}} card the card's fields (keys or {key, span}) and columns (2 by default)
 * @param {Object} record
 * @param {Object} [context] the `panel` argument of the fields' show() and value()
 * @returns {Promise<String>} HTML
 */
export async function fieldCardHtml(fields, card, record, context = {}) {
    return valuesHtml(await defaultCardValues(fields, card, record, context))
}

/**
 * @summary The lines of a field card in the lines look for `record` without a detail panel (see fieldCardHtml()).
 * @param {Object[]} fields the declarations (ModuleRegistry `detailFields`)
 * @param {{fields: Array, columns?: Number}} card
 * @param {Object} record
 * @param {Object} [context] the `panel` argument of the fields' show() and value()
 * @returns {Promise<Array[]>} [label, ...values]
 */
export async function fieldCardLines(fields, card, record, context = {}) {
    return valuesLines(await defaultCardValues(fields, card, record, context))
}
