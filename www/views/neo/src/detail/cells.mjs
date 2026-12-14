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
 *         ['s12 pad', t('Lines'), {html: tableHtml(heads, rows), block: true}],  // block content: a <div> cell
 *         {heading: t('Checklist')},                         // a sub-heading row (classic .display-panel-heading)
 *         ['s12 pad', null, step.title, {id: step.id, action: {icon: 'play_arrow', title: t('Play'), name: 'play'}}]
 *     ]))
 *
 * Cell classes besides s1–s12 and pad: `go-row-start` (classic `clear: left`) and `go-stack` (the cell
 * takes the full width when its card is narrower than 480px; classic details keep their % widths, so
 * only where the module wants it), `go-cols-5` / `-7` … `-11` (one of n equal columns, the widths the 12
 * classes can't express: `'s1 pad go-cols-5'`). Card cls `go-detail-stack` stacks every cell of the card
 * (go-cols too) under 480px (classic forms went one column on phones).
 *
 * A clickable cell (tours steps): the 4th entry `{id, action: {icon, title, name}}` gives the cell
 * `data-id`, a hover background and a trailing icon button (`data-action`, shown on hover and focus,
 * reachable by Tab). The cell itself is reachable by Tab too. The module listens on its card with
 * clickableCellListeners(), which also opens a focused cell by Enter:
 *
 *     card.addDomListeners(clickableCellListeners(({id, action}) => action === 'play' ? play(id) : open(id)))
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
 * @param {Object} [options] {id, action: {icon, title, name}}: a clickable cell with a trailing action button
 * @returns {String} HTML
 */
export function cellHtml(cls, label, value, {id = null, action = null} = {}) {
    // a <p> can't hold block markup (a table, a list) or a button: the browser would close it early
    const clickable = id != null,
          tag       = value?.block || action ? 'div' : 'p',
          button    = action ? `<button type="button" class="go-cell-action" data-action="${escapeHtml(action.name ?? '')}"`
              + ` title="${escapeHtml(action.title ?? '')}" aria-label="${escapeHtml(action.title ?? '')}"><i class="go-icon" aria-hidden="true">${escapeHtml(action.icon)}</i></button>` : '';

    // focusable for the keyboard; a cell with its own action button is no button itself (no nested controls)
    return `<${tag} class="${escapeHtml(cls)}${clickable ? ' go-cell-clickable' : ''}"${clickable ? ` data-id="${escapeHtml(id)}" tabindex="0"${action ? '' : ' role="button"'}` : ''}>`
        + (label ? `<label>${toHtml(label)}</label>` : '')
        + (tag === 'p' || action ? `<span>${toHtml(value)}</span>` : toHtml(value))
        + button
        + `</${tag}>`
}

/**
 * @summary DOM listeners of a component holding clickable cells (cellHtml() with `id`): a click on a cell, or
 * Enter on a focused one (not Space: it scrolls the detail, as on GridPanel group headers), calls `handler({id, action, event})`; `action` is the `name` of the cell's
 * action button when that was clicked, else null.
 * @param {Function} handler ({id: String, action: String|null, event: Object}) => void
 * @returns {Object[]} for addDomListeners()
 */
export function clickableCellListeners(handler) {
    const cellOf = path => path?.find(node => node.cls?.includes('go-cell-clickable'));

    return [{
        click: event => {
            const cell   = cellOf(event.path),
                  button = event.path?.find(node => node.cls?.includes('go-cell-action'));

            cell && handler({id: cell.data?.id ?? null, action: button ? button.data?.action ?? '' : null, event})
        },
        delegate: '.go-cell-clickable'
    }, {
        keydown: event => {
            const cell = cellOf(event.path);

            // only the focused cell itself (the cells have no DOM id): Enter on its action button clicks the button
            if (cell && event.path[0] === cell && event.key === 'Enter') {
                handler({id: cell.data?.id ?? null, action: null, event})
            }
        },
        delegate: '.go-cell-clickable'
    }]
}

/**
 * @summary A sub-heading between cells (classic `.display-panel-heading`: crew certificate categories,
 * pms checklist names); it starts a new row. In cellsHtml(): `{heading: text}`.
 * @param {String|{html: String}} text
 * @returns {String} HTML
 */
export function headingHtml(text) {
    return `<h4 class="go-detail-heading">${toHtml(text)}</h4>`
}

/**
 * @summary A list of icon rows (classic `<div class="icons">` of detail templates: contact e-mail addresses and
 * phones, invoice payments): the icon in a column of its own, the value and a label line under it. A row without an
 * icon leaves the column empty (classic shows a list's icon on its first row only); falsy rows are left out.
 *
 *     iconListHtml(payments.map(p => ({icon: 'payment', value: money(p.amount), label: p.method,
 *         title: p.note, data: {allocationId: p.allocationId}})))
 * @param {Object[]} rows {icon, avatar, value, label, title, cls, data}: value and label are text (escaped) or {html}
 *     (trusted markup, e.g. a route link); avatar is trusted markup (avatarHtml()) in place of the icon, at the
 *     classic avatar size (the Info card); data `{name: value}` become data-name attributes (a click handler's
 *     target), a null value none
 * @returns {String} HTML, '' without rows
 */
export function iconListHtml(rows) {
    const attr  = name => name.replace(/[A-Z]/g, c => '-' + c.toLowerCase()).replace(/[^a-z0-9-]/g, ''),
          items = (rows || []).filter(Boolean).map(({icon = '', avatar = '', value = '', label = '', title = '', cls = '', data = {}}) => {
              const extra = Object.entries(data || {}).filter(([, v]) => v != null)
                  .map(([name, v]) => ` data-${attr(name)}="${escapeHtml(v)}"`).join('');

              return `<div class="go-detail-icon-row${avatar ? ' go-detail-avatar-row' : ''}${cls ? ' ' + escapeHtml(cls) : ''}"${title ? ` title="${escapeHtml(title)}"` : ''}${extra}>`
                  + (avatar || `<i class="go-icon" aria-hidden="true">${escapeHtml(icon)}</i>`)
                  + `<span>${toHtml(value)}</span>`
                  + (label ? `<label>${toHtml(label)}</label>` : '')
                  + '</div>'
          });

    return items.length ? `<div class="go-detail-icons">${items.join('')}</div>` : ''
}

// nameHeaderHtml() subtitle: a text one carries its full text as tooltip (it ellipsizes)
const subtitleHtml = subtitle => typeof subtitle === 'object'
    ? `<h4>${toHtml(subtitle)}</h4>`
    : `<h4 title="${escapeHtml(subtitle)}">${escapeHtml(subtitle)}</h4>`;

/**
 * @summary The name header of a detail (classic `go-detail-view-avatar` / address book name panel):
 * a large avatar, the title and a subtitle line, optional content on the right (buttons, links).
 * Put it first in the first card: `card.setHtml(nameHeaderHtml({...}) + cellsHtml(cells))`.
 *
 *     nameHeaderHtml({avatar: avatarHtml(name, ['go-avatar-large']), title: name, subtitle: rank})
 *
 * @param {Object} config {title, subtitle, avatar, aside}: title and subtitle text (escaped) or
 * {html}; avatar and aside trusted HTML. The subtitle stays on one line and ellipsizes (an email
 * does not break inside), a text one shows the full text as its tooltip
 * @returns {String} HTML
 */
export function nameHeaderHtml({title = '', subtitle = null, avatar = '', aside = ''} = {}) {
    return '<div class="go-detail-name">' + (avatar || '')
        + `<div class="go-detail-name-text"><h3>${toHtml(title)}</h3>${subtitle != null && subtitle !== '' ? subtitleHtml(subtitle) : ''}</div>`
        + (aside ? `<div class="go-detail-name-aside">${aside}</div>` : '')
        + '</div>'
}

/**
 * @summary The cells of a list, in order; falsy entries (a classic `<tpl if>`) are left out.
 * @param {Array<Array|Object>} cells [cls, label, value, options] each (cellHtml()), or {heading}
 * @returns {String} HTML
 */
export function cellsHtml(cells) {
    return (cells || []).filter(Boolean)
        .map(cell => Array.isArray(cell) ? cellHtml(...cell) : 'heading' in cell ? headingHtml(cell.heading) : '')
        .join('')
}

/**
 * @summary A classic detail table (`table.display-panel` of go.detail.Panel templates): data heads,
 * dp(8) cells with dp(16) at the outer ones, a divider below each row. Put it into a PropertyList with
 * setHtml() (the card then drops its body padding, as for cells) or into a block cell.
 *
 *     card.setHtml(tableHtml([t('Date'), {text: t('Amount'), cls: 'r'}],
 *         lines.map(l => [l.date, {text: l.amount, cls: 'r'}]), {cls: 'labels'}))
 *
 * A head or cell is text (escaped), {html} (trusted) or {text|html, cls, colspan} (`r` right aligns). A row is an
 * array of cells or `{cells, cls}` (row classes; `go-row-success|warning|danger|info` tint the row as GridPanel rowCls does:
 * a discrepancy row). A note row is one cell with `colspan`. Options:
 * `cls` on the table (`labels`: a dp(200) first column for label/value rows), `lines: false` leaves
 * out the row dividers (the head keeps its own, classic data head), `totals` a last row in bold below a stronger line (classic bold-line),
 * `scroll: true` keeps the columns as wide as their content and scrolls the table sideways when it is wider
 * than its card (a yearly summary of 19 columns) instead of breaking the texts.
 *
 * A timetable (sf/bakalari week) is a table too: the periods as rows, the days as columns, so a period lines up
 * across the days (classic CSS subgrid); a lesson is `{html: cellHtml('pad', null, subject, {id: lesson.id})}`,
 * opened by mouse and keyboard through clickableCellListeners().
 * @param {Array|null} heads column heads; null or [] for none
 * @param {Array<Array|Object>} rows cells per row, or {cells, cls}
 * @param {Object} [options] {cls, lines = true, totals, scroll = false}
 * @returns {String} HTML
 */
export function tableHtml(heads, rows, {cls = '', lines = true, totals = null, scroll = false} = {}) {
    const cell = (tag, value) => {
        const {cls: own = '', colspan = null} = value && typeof value === 'object' ? value : {},
              // {text} is always escaped, even an object; only {html} is trusted markup
              content         = value && typeof value === 'object' && 'text' in value ? escapeHtml(value.text) : toHtml(value);

        return `<${tag}${own ? ` class="${escapeHtml(own)}"` : ''}${colspan > 1 ? ` colspan="${parseInt(colspan, 10)}"` : ''}>${content}</${tag}>`
    };
    const row = (cells, tag, rowCls) => {
        // a row is [cells] or {cells, cls}
        const {cells: own = cells, cls: extra = ''} = Array.isArray(cells) ? {} : cells || {},
              classes = [rowCls, extra].filter(Boolean).join(' ');

        return `<tr${classes ? ` class="${escapeHtml(classes)}"` : ''}>${(own || []).map(c => cell(tag, c)).join('')}</tr>`
    };

    const table = `<table class="${escapeHtml(['go-detail-table', cls].filter(Boolean).join(' '))}">`
        + (heads?.length ? `<thead>${row(heads, 'th', 'line')}</thead>` : '')
        + `<tbody>${(rows || []).map(r => row(r, 'td', lines ? 'line' : '')).join('')}`
        + (totals ? row(totals, 'td', 'go-totals') : '')
        + '</tbody></table>';

    return scroll ? `<div class="go-detail-table-scroll">${table}</div>` : table
}
