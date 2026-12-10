/**
 * One worksheet of an ExcelJS workbook (sf/exceljs) as an HTML table with the sheet's own formatting: column
 * widths, row heights, hidden rows and columns, merged cells, fonts, fills, borders, alignment, number and date
 * formats, rich text and links. Used by the main thread addon GO.main.addon.ExcelJs (the classic client has the
 * same renderer in amd/dms ExcelJsSheetRenderer.js).
 *
 * Everything taken from the file is HTML-escaped (text) or rebuilt from checked parts (colours as 6 hex digits,
 * numbers clamped, font names reduced to safe characters) before it goes into the markup or the generated CSS.
 * Number formats use SheetJS' SSF (XLSX.SSF of views/neo/lib/xlsx).
 *
 *     const {sheets, active} = visibleSheets(workbook);
 *     const {html, rowsCut, columnsCut} = renderSheet(workbook, sheets[active], 'go-xl-1', {SSF: XLSX.SSF});
 */

/** At most this many rows and columns of a sheet are shown */
export const MAX_ROWS = 1000,
             MAX_COLS = 100;

/** Office 2013+ default theme, used when the workbook has none */
const DEFAULT_THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '0563C1', '954F72'];

/** The legacy indexed palette (indexed 0-63; 64/65 are system fore/background) */
const INDEXED = [
    '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF',
    '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF',
    '800000', '008000', '000080', '808000', '800080', '008080', 'C0C0C0', '808080',
    '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF',
    '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF',
    '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99', '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99',
    '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696',
    '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333',
    '000000', 'FFFFFF'
];

const BORDER_STYLES = {
    thin: '1px solid', hair: '1px solid', medium: '2px solid', thick: '3px solid',
    dashed: '1px dashed', mediumDashed: '2px dashed', dotted: '1px dotted',
    dashDot: '1px dashed', mediumDashDot: '2px dashed', dashDotDot: '1px dotted',
    mediumDashDotDot: '2px dotted', slantDashDot: '2px dashed', double: '3px double'
};

const H_ALIGN = {left: 'left', center: 'center', centerContinuous: 'center', right: 'right', justify: 'justify', distributed: 'justify', fill: 'left'},
      V_ALIGN = {top: 'top', middle: 'middle', justify: 'middle', distributed: 'middle'};

/**
 * @summary Text escaped for HTML content and attribute values.
 * @param {*} value
 * @returns {String}
 */
export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c])
}

/** map[key] only for the map's own keys: a file may say vertical="constructor" */
function own(map, key) {
    return typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : undefined
}

function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v))
}

/**
 * @summary The sheets to offer as tabs: the visible ones, in workbook order, and the one the workbook opens with.
 * @param {Object} workbook ExcelJS Workbook
 * @returns {Object} {sheets: Object[], active: Number} active is an index into sheets
 */
export function visibleSheets(workbook) {
    const all    = workbook.worksheets,
          sheets = all.filter(ws => ws.state !== 'hidden' && ws.state !== 'veryHidden'),
          wanted = all[workbook.views?.[0]?.activeTab];

    return {sheets, active: Math.max(0, sheets.indexOf(wanted))}
}

/**
 * @summary One worksheet as a formatted table, its CSS in a style element scoped to the element with scopeId.
 * @param {Object} workbook ExcelJS Workbook
 * @param {Object} worksheet one of its worksheets
 * @param {String} scopeId id of the element the HTML goes into
 * @param {Object} [options]
 * @param {Object} [options.SSF] SheetJS' number formatter; without it numbers show unformatted
 * @param {Number} [options.maxRows=MAX_ROWS]
 * @param {Number} [options.maxColumns=MAX_COLS]
 * @returns {Object} {html, rowsCut, columnsCut}; html is '' for an empty sheet
 */
export function renderSheet(workbook, worksheet, scopeId, {SSF = null, maxRows = MAX_ROWS, maxColumns = MAX_COLS} = {}) {
    const ctx = {
              theme   : themeColors(workbook),
              date1904: !!workbook.properties?.date1904,
              SSF,
              classes : {},
              css     : []
          },
          box = usedBox(worksheet, maxRows, maxColumns);

    if (!box) {
        return {html: '', rowsCut: false, columnsCut: false}
    }

    const rows = [], cols = [];

    for (let r = box.top; r <= box.bottom; r++) {
        const row = worksheet.findRow(r);

        (!row || !row.hidden) && rows.push(r)
    }

    for (let c = box.left; c <= box.right; c++) {
        !worksheet.getColumn(c).hidden && cols.push(c)
    }

    const spans            = mergeSpans(worksheet, rows, cols),
          props            = worksheet.properties || {},
          defaultColWidth  = props.defaultColWidth || 8.43,
          defaultRowHeight = props.defaultRowHeight || 15,
          gridLines        = worksheet.views?.[0]?.showGridLines !== false,
          widths           = cols.map(c => clamp(Math.round((worksheet.getColumn(c).width || defaultColWidth) * 7 + 5), 2, 2000)),
          // prefix[k]: width of the first k shown columns
          prefix           = [0];

    widths.forEach((w, i) => prefix[i + 1] = prefix[i] + w);

    let html = `<table class="go-xl-sheet${gridLines ? ' go-xl-grid' : ''}" style="width:${40 + prefix[cols.length]}px">` +
        '<colgroup><col style="width:40px">' + widths.map(w => `<col style="width:${w}px">`).join('') + '</colgroup>' +
        '<thead><tr><th class="go-xl-corner"></th>' + cols.map(c => `<th>${columnName(c)}</th>`).join('') + '</tr></thead><tbody>';

    for (const r of rows) {
        const row    = worksheet.findRow(r),
              height = clamp(Math.round((row?.height || defaultRowHeight) * 96 / 72), 2, 2000),
              // next[i]: the first shown column right of i that holds something (or a merge), found in one
              // right-to-left pass; scanning ahead from every cell took millions of lookups on a wide sparse sheet
              next   = new Array(cols.length);

        for (let j = cols.length - 1, filled = cols.length; j >= 0; j--) {
            const key = r + ':' + cols[j];

            next[j] = filled;

            if (spans.covered[key] || spans.anchors[key] || !isEmpty(worksheet.findCell(r, cols[j]))) {
                filled = j
            }
        }

        html += `<tr style="height:${height}px"><th>${r}</th>`;

        cols.forEach((c, i) => {
            const key = r + ':' + c;

            if (spans.covered[key]) {
                return
            }

            const anchor = spans.anchors[key],
                  // a merge shows the value and style of its top-left cell, also when that cell is hidden and the
                  // anchor is the first visible one
                  cell   = anchor ? anchor.master : worksheet.findCell(r, c),
                  // like Excel, text may run on into the following empty cells (up to the next one that holds
                  // something; past the last column: 600px)
                  room   = anchor ? 0 : prefix[next[i]] - prefix[i] + (next[i] === cols.length ? 600 : 0);

            html += renderCell(cell, anchor, ctx, room > widths[i] ? room : 0)
        });

        html += '</tr>'
    }

    html += '</tbody></table>';

    const css = ctx.css.map(rule => `#${scopeId} ${rule}`).join('\n');

    return {html: `<style>${css}</style>${html}`, rowsCut: box.rowsCut, columnsCut: box.columnsCut}
}

/**
 * @summary The block to show: from A1 (unless the data starts far away) to the last cell that holds something,
 * capped at maxRows x maxColumns. The sheet's declared dimension is not used: LibreOffice may declare
 * A1:XFD1048576.
 * @param {Object} worksheet
 * @param {Number} maxRows
 * @param {Number} maxColumns
 * @returns {Object|null} {top, bottom, left, right, rowsCut, columnsCut}, null for an empty sheet
 */
export function usedBox(worksheet, maxRows, maxColumns) {
    let top = null, bottom = -1, left = Infinity, right = -1, lastShownRow = Infinity, rowsCut = false, columnsCut = false;

    // rows come in ascending order: once past the cap, nothing more is collected
    worksheet.eachRow({includeEmpty: false}, (row, r) => {
        if (r > lastShownRow) {
            rowsCut = true;
            return
        }

        row.eachCell({includeEmpty: false}, (cell, c) => {
            if (top === null) {
                top          = r <= 20 ? 1 : r;
                lastShownRow = top + maxRows - 1
            }

            bottom = Math.max(bottom, r);
            left   = Math.min(left, c);
            right  = Math.max(right, c)
        })
    });

    if (top === null) {
        return null
    }

    left = left <= 10 ? 1 : left;

    if (right > left + maxColumns - 1) {
        right      = left + maxColumns - 1;
        columnsCut = true
    }

    return {top, bottom, left, right, rowsCut, columnsCut}
}

/**
 * @summary The merges inside the shown block. Each is drawn from its first shown cell (the anchor): the top-left
 * one, or the first visible one when that is hidden or above / left of the block. Spans count shown rows and
 * columns.
 * @param {Object} worksheet
 * @param {Number[]} rows shown row numbers
 * @param {Number[]} cols shown column numbers
 * @returns {Object} {anchors: {'r:c': {rowspan, colspan, master, rightCell, bottomCell}}, covered: {'r:c': true}}
 */
function mergeSpans(worksheet, rows, cols) {
    const anchors = {}, covered = {}, byMaster = {};

    rows.forEach((r, ri) => cols.forEach((c, ci) => {
        const cell = worksheet.findCell(r, c);

        if (!cell?.isMerged || !cell.master) {
            return
        }

        const m      = cell.master,
              mkey   = m.row + ':' + m.col,
              anchor = byMaster[mkey];

        if (!anchor) {
            // rows and columns are walked in order, so the first shown cell of a merge is its top-left shown cell
            const span = byMaster[mkey] = anchors[r + ':' + c] = {rowspan: 1, colspan: 1, master: m, ri, ci},
                  // Excel stores a merge's right and bottom border on its edge cells, not on the master: take them
                  // from the merge's real bounds, which may lie in a hidden row or column or past the shown block
                  range = worksheet._merges?.[m.address];

            if (range && range.right !== undefined && range.bottom !== undefined) {
                span.rightCell  = worksheet.findCell(range.top, range.right);
                span.bottomCell = worksheet.findCell(range.bottom, range.left)
            }

            return
        }

        anchor.rowspan = Math.max(anchor.rowspan, ri - anchor.ri + 1);
        anchor.colspan = Math.max(anchor.colspan, ci - anchor.ci + 1);
        covered[r + ':' + c] = true
    }));

    return {anchors, covered}
}

/** Whether a cell holds nothing to show */
function isEmpty(cell) {
    return !cell || cell.value === null || cell.value === undefined || cell.value === ''
}

/**
 * @summary One td: the cell's value formatted, its style as a generated class.
 * @param {Object|undefined} cell
 * @param {Object|undefined} span the merge anchored here
 * @param {Object} ctx
 * @param {Number} overflowWidth when > 0, text may run on to this width (px)
 * @returns {String}
 */
function renderCell(cell, span, ctx, overflowWidth) {
    const attrs = (span?.rowspan > 1 ? ` rowspan="${span.rowspan}"` : '') + (span?.colspan > 1 ? ` colspan="${span.colspan}"` : '');

    if (!cell) {
        return `<td${attrs}></td>`
    }

    const style = cell.style || {},
          a     = style.alignment || {},
          decl  = [];
    let raw = cell.value;

    // the fork leaves a cached result of 0 or FALSE out of cell.value; cell.result keeps it
    if (raw && typeof raw === 'object' && ('formula' in raw || 'sharedFormula' in raw) && raw.result == null && cell.result != null) {
        raw = {...raw, result: cell.result}
    }

    const value  = plainValue(raw),
          isText = typeof value === 'string' || (raw && typeof raw === 'object' && (raw.richText || 'hyperlink' in raw));

    fontCss(style.font, ctx, decl);
    fillCss(style.fill, ctx, decl);
    borderCss(mergeBorder(style.border, span), ctx, decl);
    alignmentCss(a, value, decl);

    let content = valueHtml(raw, cell.numFmt, ctx);

    if (overflowWidth > 0 && content && isText && !a.wrapText && (!a.horizontal || a.horizontal === 'left' || a.horizontal === 'general')) {
        decl.push('overflow:visible');
        // clipped where the next filled cell starts
        content = `<div class="go-xl-run" style="width:${Math.round(overflowWidth)}px">${content}</div>`
    }

    const cls = classFor(decl, ctx);

    return `<td${attrs}${cls ? ` class="${cls}"` : ''}>${content}</td>`
}

/**
 * @summary The border of a cell, for a merge completed by the right and bottom border of its edge cells (when the
 * master has none on that side).
 * @param {Object|undefined} border
 * @param {Object|undefined} span
 * @returns {Object|undefined}
 */
function mergeBorder(border, span) {
    if (!span || (!span.rightCell && !span.bottomCell)) {
        return border
    }

    const merged = {...border},
          edge   = (b, side) => b?.[side]?.style ? b[side] : null,
          right  = edge(span.rightCell?.style?.border, 'right'),
          bottom = edge(span.bottomCell?.style?.border, 'bottom');

    right  && !edge(merged, 'right')  && (merged.right = right);
    bottom && !edge(merged, 'bottom') && (merged.bottom = bottom);

    return merged
}

/** The value a formula, link or rich text stands for, for alignment */
function plainValue(value) {
    if (value && typeof value === 'object' && !(value instanceof Date)) {
        if ('result' in value) {
            return value.result
        }

        if (value.richText || value.text !== undefined) {
            return ''
        }
    }

    return value
}

/**
 * @summary A cell value as escaped HTML: numbers and dates in the cell's number format, rich text runs with their
 * fonts, http(s) and mailto links.
 * @param {*} value
 * @param {String} numFmt
 * @param {Object} ctx
 * @returns {String}
 */
function valueHtml(value, numFmt, ctx) {
    if (value === null || value === undefined) {
        return ''
    }

    if (value instanceof Date || typeof value === 'number') {
        return escapeHtml(formatNumber(value, numFmt, ctx))
    }

    if (typeof value === 'boolean') {
        return value ? 'TRUE' : 'FALSE'
    }

    if (typeof value === 'string') {
        return escapeHtml(formatText(value, numFmt))
    }

    if (Array.isArray(value.richText)) {
        return value.richText.map(run => {
            const decl = [];

            fontCss(run.font, ctx, decl);

            const cls  = classFor(decl, ctx),
                  text = escapeHtml(run.text);

            return cls ? `<span class="${cls}">${text}</span>` : text
        }).join('')
    }

    if (value.error) {
        return escapeHtml(value.error)
    }

    if ('hyperlink' in value) {
        const text = valueHtml(value.text, numFmt, ctx),
              url  = String(value.hyperlink || '');

        return /^(https?:|mailto:)/i.test(url) ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text
    }

    if ('formula' in value || 'sharedFormula' in value || 'result' in value) {
        return valueHtml(value.result, numFmt, ctx)
    }

    return ''
}

/**
 * @summary Text shown with the text section of the cell's number format, as Excel would: the 4th section when
 * there is one (an empty one hides the text), else a single section holding an unquoted @; otherwise the text as
 * is. Rendered here, not by SSF (which returns #NUM! for some of them); the caller escapes the result.
 * @param {String} value
 * @param {String} numFmt
 * @returns {String}
 */
export function formatText(value, numFmt) {
    if (!numFmt || numFmt === 'General' || numFmt === '@') {
        return value
    }

    const sections = formatSections(numFmt);
    let section;

    if (sections.length >= 4) {
        section = sections[3]
    } else if (sections.length === 1 && hasTextPlaceholder(sections[0])) {
        section = sections[0]
    } else {
        return value
    }

    let out = '';

    for (let i = 0; i < section.length; i++) {
        const ch = section.charAt(i);

        if (ch === '"') {
            const end = section.indexOf('"', i + 1);

            out += section.substring(i + 1, end === -1 ? section.length : end);
            i = end === -1 ? section.length : end
        } else if (ch === '\\') {
            out += section.charAt(++i)
        } else if (ch === '[') {
            // colour or condition
            const end = section.indexOf(']', i + 1);

            i = end === -1 ? section.length : end
        } else if (ch === '_') {
            // space as wide as the next character
            out += ' ';
            i++
        } else if (ch === '*') {
            // repeat the next character to fill the cell: left out
            i++
        } else {
            out += ch === '@' ? value : ch
        }
    }

    return out
}

/** The sections of a number format, split at semicolons outside quotes, escapes and brackets */
function formatSections(fmt) {
    const sections = [];
    let current = '', quoted = false, bracket = false;

    for (let i = 0; i < fmt.length; i++) {
        const ch = fmt.charAt(i);

        if (ch === '\\' && !quoted) {
            current += ch + fmt.charAt(++i);
            continue
        }

        if (ch === '"' && !bracket) {
            quoted = !quoted
        } else if (!quoted && ch === '[') {
            bracket = true
        } else if (!quoted && ch === ']') {
            bracket = false
        } else if (!quoted && !bracket && ch === ';') {
            sections.push(current);
            current = '';
            continue
        }

        current += ch
    }

    sections.push(current);

    return sections
}

/** Whether a format section holds @ outside quotes and escapes */
function hasTextPlaceholder(section) {
    return section.replace(/"[^"]*"?|\\./g, '').includes('@')
}

/**
 * @summary A number or date shown with the cell's number format, as Excel would.
 * @param {Number|Date} value
 * @param {String} numFmt
 * @param {Object} ctx {SSF, date1904}
 * @returns {String}
 */
export function formatNumber(value, numFmt, ctx) {
    let serial = value,
        fmt    = numFmt || 'General';

    if (value instanceof Date) {
        // ExcelJS reads serials as UTC dates, so this is the exact inverse
        serial = value.getTime() / 86400000 + 25569 - (ctx.date1904 ? 1462 : 0);
        numFmt || (fmt = 'yyyy-mm-dd')
    }

    if (ctx.SSF) {
        // SSF rejects a bare dot in a date ("dd.mm.yyyy", common in cs/de files: "bad second format"), so on failure
        // retry with the dots escaped; a dot before 0 is the decimal of seconds ("ss.000") and stays
        for (const attempt of [fmt, fmt.replace(/\\?\.(?!0)/g, '\\.')]) {
            try {
                return ctx.SSF.format(attempt, serial, {date1904: ctx.date1904})
            } catch (e) {
                // next attempt, then the plain value
            }
        }
    }

    return value instanceof Date ? value.toISOString().substring(0, 10) : String(value)
}

function fontCss(font, ctx, decl) {
    if (!font) {
        return
    }

    const name  = font.name ? String(font.name).replace(/[^A-Za-z0-9 _-]/g, '').substring(0, 64) : '',
          lines = [],
          color = colorOf(font.color, ctx);

    name           && decl.push(`font-family:"${name}",Calibri,Arial,sans-serif`);
    font.size      && decl.push(`font-size:${clamp(Number(font.size) || 11, 1, 409)}pt`);
    font.bold      && decl.push('font-weight:bold');
    font.italic    && decl.push('font-style:italic');
    font.underline && font.underline !== 'none' && lines.push('underline');
    font.strike    && lines.push('line-through');
    lines.length   && decl.push('text-decoration:' + lines.join(' '));

    if (font.vertAlign === 'superscript' || font.vertAlign === 'subscript') {
        decl.push('vertical-align:' + (font.vertAlign === 'superscript' ? 'super' : 'sub'))
    }

    color && decl.push('color:#' + color)
}

function fillCss(fill, ctx, decl) {
    let color = null;

    if (fill?.type === 'pattern' && fill.pattern && fill.pattern !== 'none') {
        color = colorOf(fill.fgColor, ctx) || colorOf(fill.bgColor, ctx)
    } else if (fill?.type === 'gradient' && fill.stops?.length) {
        color = colorOf(fill.stops[0].color, ctx)
    }

    color && decl.push('background-color:#' + color)
}

function borderCss(border, ctx, decl) {
    border && ['top', 'right', 'bottom', 'left'].forEach(side => {
        const b   = border[side],
              css = b && own(BORDER_STYLES, b.style);

        css && decl.push(`border-${side}:${css} #${colorOf(b.color, ctx) || '000000'}`)
    })
}

function alignmentCss(a, value, decl) {
    let h = a.horizontal;

    if (!h || h === 'general') {
        if (typeof value === 'number' || value instanceof Date) {
            h = 'right'
        } else if (typeof value === 'boolean' || value?.error) {
            h = 'center'
        }
    }

    own(H_ALIGN, h) && decl.push('text-align:' + H_ALIGN[h]);
    own(V_ALIGN, a.vertical) && decl.push('vertical-align:' + V_ALIGN[a.vertical]);
    a.wrapText && decl.push('white-space:pre-wrap', 'overflow-wrap:anywhere');
    a.indent && decl.push(`padding-left:${clamp(parseInt(a.indent, 10) || 0, 0, 250) * 9 + 2}px`)
}

/** One generated class per distinct set of declarations */
function classFor(decl, ctx) {
    if (!decl.length) {
        return ''
    }

    const body = decl.join(';');

    if (!ctx.classes[body]) {
        ctx.classes[body] = 'go-xl-s' + ctx.css.length;
        ctx.css.push(`.${ctx.classes[body]}{${body}}`)
    }

    return ctx.classes[body]
}

/**
 * @summary An ExcelJS colour ({argb}, {theme, tint} or {indexed}) as 6 hex digits.
 * @param {Object} c
 * @param {Object} ctx {theme}
 * @returns {String|null}
 */
export function colorOf(c, ctx) {
    let hex = null;

    if (typeof c?.argb === 'string') {
        hex = /^(?:[0-9A-F]{2})?([0-9A-F]{6})$/i.exec(c.argb)?.[1].toUpperCase() || null
    } else if (typeof c?.theme === 'number') {
        hex = ctx.theme[c.theme] || null
    } else if (typeof c?.indexed === 'number') {
        hex = INDEXED[c.indexed] || null
    }

    return hex && typeof c.tint === 'number' && c.tint ? applyTint(hex, c.tint) : hex
}

/**
 * @summary The workbook theme's 12 colours in Excel's theme-index order (lt1, dk1, lt2, dk2, accent1-6, hlink,
 * folHlink).
 * @param {Object} workbook
 * @returns {String[]}
 */
function themeColors(workbook) {
    const xml = workbook._themes?.theme1;

    if (!xml || typeof DOMParser === 'undefined') {
        return DEFAULT_THEME
    }

    try {
        const scheme = new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagNameNS('*', 'clrScheme')[0],
              byName = {};

        if (!scheme) {
            return DEFAULT_THEME
        }

        for (const el of scheme.children) {
            const def = el.firstElementChild,
                  val = def && (def.getAttribute('lastClr') || def.getAttribute('val'));

            if (val && /^[0-9A-F]{6}$/i.test(val)) {
                byName[el.localName] = val.toUpperCase()
            }
        }

        return ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink']
            .map((name, i) => byName[name] || DEFAULT_THEME[i])
    } catch (e) {
        return DEFAULT_THEME
    }
}

/**
 * @summary Excel's tint: lighten (tint > 0) or darken (tint < 0) the HSL luminance.
 * @param {String} hex 6 hex digits
 * @param {Number} tint -1 … 1
 * @returns {String}
 */
export function applyTint(hex, tint) {
    const rgb = [0, 2, 4].map(i => parseInt(hex.substr(i, 2), 16) / 255),
          max = Math.max(...rgb),
          min = Math.min(...rgb);
    let h = 0, s = 0, l = (max + min) / 2;

    if (max !== min) {
        const d = max - min;

        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

        if (max === rgb[0]) {
            h = (rgb[1] - rgb[2]) / d + (rgb[1] < rgb[2] ? 6 : 0)
        } else if (max === rgb[1]) {
            h = (rgb[2] - rgb[0]) / d + 2
        } else {
            h = (rgb[0] - rgb[1]) / d + 4
        }

        h /= 6
    }

    l = clamp(tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint, 0, 1);

    const hue2rgb = (p, q, t) => {
        t < 0 && (t += 1);
        t > 1 && (t -= 1);

        if (t < 1 / 6) {
            return p + (q - p) * 6 * t
        }

        if (t < 1 / 2) {
            return q
        }

        return t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p
    };

    let out = [l, l, l];

    if (s !== 0) {
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s,
              p = 2 * l - q;

        out = [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)]
    }

    return out.map(v => ('0' + Math.round(v * 255).toString(16)).slice(-2)).join('').toUpperCase()
}

/**
 * @summary A column's letters: 1 -> A, 27 -> AA.
 * @param {Number} c
 * @returns {String}
 */
export function columnName(c) {
    let name = '';

    while (c > 0) {
        name = String.fromCharCode(65 + (c - 1) % 26) + name;
        c    = Math.floor((c - 1) / 26)
    }

    return name
}
