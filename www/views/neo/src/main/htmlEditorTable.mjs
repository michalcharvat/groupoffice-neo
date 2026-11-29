/**
 * Tables and the resize handle of GO.main.addon.HtmlEditor (legacy NEWTablePlugin and
 * HtmlEditorImageResize): DOM only, no neo imports, so mocha can test them.
 */

/** smallest width of a resized image or table, px */
export const MIN_RESIZE = 16;

/** limits of the table bar's number inputs */
export const TABLE_LIMITS = {rows: [1, 100], columns: [1, 20], padding: [0, 50], spacing: [0, 50]};

/**
 * @param {*} value
 * @param {String} name key of TABLE_LIMITS
 * @param {Number} [current] the table's current size, allowed above the limit
 * @returns {Number}
 */
function tableNumber(value, name, current = 0) {
    // an existing table may be larger than the limits: never cut it down unasked
    const [min, limit] = TABLE_LIMITS[name],
          max          = Math.max(limit, current),
          number       = parseInt(value, 10);

    return Math.min(max, Math.max(min, isNaN(number) ? min : number))
}

/**
 * @param {HTMLTableRowElement} row
 * @returns {Number} columns the row spans (colspan counted)
 */
function rowWidth(row) {
    return [...row.cells].reduce((sum, cell) => sum + (cell.colSpan || 1), 0)
}

/**
 * @param {HTMLTableCellElement|undefined} cell
 * @returns {Boolean} borders as inline CSS, how the legacy editor made them
 */
function hasCssBorder(cell) {
    const style = cell?.style.borderStyle || '';

    return !!style && !/^(none|hidden)/.test(style)
}

/**
 * Settings of a table, as the table bar shows them (legacy NEWTablePlugin dialog)
 * @param {HTMLTableElement} table
 * @returns {{rows: Number, columns: Number, caption: String, padding: Number, spacing: Number, align: String, borders: Boolean}}
 */
export function readTable(table) {
    const rows  = [...table.rows],
          first = rows[0]?.cells[0];

    return {
        rows   : rows.length,
        columns: Math.max(0, ...rows.map(rowWidth)),
        caption: table.caption?.textContent || '',
        padding: parseInt(table.getAttribute('cellpadding'), 10) || 0,
        spacing: parseInt(table.getAttribute('cellspacing'), 10) || 0,
        align  : ['center', 'right'].includes(first?.style.textAlign) ? first.style.textAlign : 'left',
        borders: !!parseInt(table.getAttribute('border'), 10) || hasCssBorder(first)
    }
}

/**
 * Applies the table bar's settings: adds or removes rows and columns at the end, keeps
 * the content of the cells that stay. Attributes, not CSS, for e-mail clients.
 * shortcut: rowspan is not counted, a row below a tall cell gets cells up to the full width.
 * @param {HTMLTableElement} table
 * @param {Object} config see readTable()
 */
export function applyTable(table, config) {
    const doc     = table.ownerDocument,
          current = readTable(table),
          rows    = tableNumber(config.rows, 'rows', current.rows),
          columns = tableNumber(config.columns, 'columns', current.columns),
          caption = String(config.caption ?? '').trim(),
          spacing = tableNumber(config.spacing, 'spacing'),
          align   = ['center', 'right'].includes(config.align) ? config.align : '';

    table.setAttribute('border', config.borders ? '1' : '0');
    table.setAttribute('cellpadding', String(tableNumber(config.padding, 'padding')));
    table.setAttribute('cellspacing', String(spacing));
    // no double lines between cells
    table.style.borderCollapse = spacing ? '' : 'collapse';
    // the legacy editor's CSS borders would stay visible
    config.borders || (table.style.border = '');

    if (caption) {
        table.createCaption().textContent = caption
    } else {
        table.deleteCaption()
    }

    const body = table.tBodies[table.tBodies.length - 1] || table.createTBody();

    while (table.rows.length < rows) {
        body.insertRow(-1)
    }
    while (table.rows.length > rows) {
        table.rows[table.rows.length - 1].remove()
    }

    [...table.rows].forEach(row => {
        while (rowWidth(row) < columns) {
            const cell = doc.createElement(row.parentElement?.tagName === 'THEAD' ? 'th' : 'td');
            // an empty cell has no height to put the caret in
            cell.append(doc.createElement('br'));
            row.append(cell)
        }
        while (rowWidth(row) > columns && row.cells.length > 1) {
            row.cells[row.cells.length - 1].remove()
        }
        [...row.cells].forEach(cell => {
            cell.style.textAlign = align;
            config.borders || (cell.style.border = '')
        })
    });

    // style="" left by the loops above
    table.querySelectorAll('[style=""]').forEach(el => el.removeAttribute('style'))
}

/**
 * Width (and for an image the height, keeping its proportions) set by the resize handle.
 * Attributes on images, which e-mail clients respect; inline sizes would override them.
 * @param {HTMLElement} target img or table
 * @param {Number} width px
 * @param {Number} [ratio] height / width of an image
 */
export function resizeElement(target, width, ratio = 0) {
    width = Math.max(MIN_RESIZE, Math.round(width));

    if (target.tagName === 'IMG') {
        target.setAttribute('width', String(width));
        target.setAttribute('height', String(Math.max(1, Math.round(width * (ratio || 1)))));
        target.style.removeProperty('width');
        target.style.removeProperty('height');
        target.getAttribute('style') === '' && target.removeAttribute('style')
    } else {
        target.style.width = width + 'px'
    }
}
