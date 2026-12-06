import {escapeHtml} from '../Format.mjs';

/**
 * Cells of the classic 12-column detail grid (go.detail.Panel templates): `<p class="s6 pad">
 * <label>Term</label><span>value</span></p>`. Styled in detail scrollers and detail cards
 * (resources/scss/go/shared/_detail-grid.scss), so a module detail writes the same classes and
 * order as its classic `views/extjs3/*Detail.js` and puts the HTML into a GO.detail.PropertyList
 * with setHtml().
 *
 *     card.setHtml(cellsHtml([
 *         ['s6 pad', t('Vessel'), vessel.name],
 *         ['s6 pad', t('Member'), {html: entityLink('AmdCrewMember', id, name)}],
 *         notes && ['s12 pad', t('Notes'), notes],         // false / null entries are left out
 *         ['s6 pad go-row-start', t('Port'), port],         // starts a new row below the tallest cell above
 *         ['s12 pad', t('Lines'), {html: tableHtml(heads, rows), block: true}]   // block content: a <div> cell
 *     ]))
 *
 * Cell classes besides s1–s12 and pad: `go-row-start` (classic `clear: left`) and `go-stack` (the cell
 * takes the full width when its card is narrower than 480px; classic details keep their % widths, so
 * only where the module wants it).
 */

/**
 * @summary Text escaped, {html} as trusted markup.
 * @param {String|Number|{html: String}|null} value
 * @returns {String} HTML
 */
const toHtml = value => value && typeof value === 'object' ? String(value.html ?? '') : escapeHtml(value);

/**
 * @summary One cell: label and value; text is escaped, {html} is trusted markup. An empty label
 * leaves the label out; `{html: '&nbsp;'}` keeps an empty one, so the value lines up with the
 * cells next to it (classic `<label>&nbsp;</label>`).
 * @param {String} cls grid classes, e.g. 's6 pad'
 * @param {String|{html: String}} label
 * @param {String|Number|{html: String, block: Boolean}|null} value `block: true` for block markup (a `<div>` cell)
 * @returns {String} HTML
 */
export function cellHtml(cls, label, value) {
    // a <p> can't hold block markup (a table, a list): the browser would close it early
    const tag = value?.block ? 'div' : 'p';

    return `<${tag} class="${escapeHtml(cls)}">`
        + (label ? `<label>${toHtml(label)}</label>` : '')
        + (tag === 'p' ? `<span>${toHtml(value)}</span>` : toHtml(value))
        + `</${tag}>`
}

/**
 * @summary The cells of a list, in order; falsy entries (a classic `<tpl if>`) are left out.
 * @param {Array[]} cells [cls, label, value] each
 * @returns {String} HTML
 */
export function cellsHtml(cells) {
    return (cells || []).filter(Boolean).map(([cls, label, value]) => cellHtml(cls, label, value)).join('')
}

/**
 * @summary A classic detail table (`table.display-panel` of go.detail.Panel templates): data heads,
 * dp(8) cells with dp(16) at the outer ones, a divider below each row. Put it into a PropertyList with
 * setHtml() (the card then drops its body padding, as for cells) or into a block cell.
 *
 *     card.setHtml(tableHtml([t('Date'), {text: t('Amount'), cls: 'r'}],
 *         lines.map(l => [l.date, {text: l.amount, cls: 'r'}]), {cls: 'labels'}))
 *
 * A head or cell is text (escaped), {html} (trusted) or {text|html, cls} (`r` right aligns). Options:
 * `cls` on the table (`labels`: a dp(200) first column for label/value rows), `lines: false` leaves
 * out the row dividers (the head keeps its own, classic data head), `totals` a last row in bold below a stronger line (classic bold-line).
 * @param {Array|null} heads column heads; null or [] for none
 * @param {Array[]} rows cells per row
 * @param {Object} [options] {cls, lines = true, totals}
 * @returns {String} HTML
 */
export function tableHtml(heads, rows, {cls = '', lines = true, totals = null} = {}) {
    const cell = (tag, value) => {
        const {cls: own = ''} = value && typeof value === 'object' ? value : {},
              // {text} is always escaped, even an object; only {html} is trusted markup
              content         = value && typeof value === 'object' && 'text' in value ? escapeHtml(value.text) : toHtml(value);

        return `<${tag}${own ? ` class="${escapeHtml(own)}"` : ''}>${content}</${tag}>`
    };
    const row = (cells, tag, rowCls) => `<tr${rowCls ? ` class="${rowCls}"` : ''}>${(cells || []).map(c => cell(tag, c)).join('')}</tr>`;

    return `<table class="${escapeHtml(['go-detail-table', cls].filter(Boolean).join(' '))}">`
        + (heads?.length ? `<thead>${row(heads, 'th', 'line')}</thead>` : '')
        + `<tbody>${(rows || []).map(r => row(r, 'td', lines ? 'line' : '')).join('')}`
        + (totals ? row(totals, 'td', 'go-totals') : '')
        + '</tbody></table>'
}
