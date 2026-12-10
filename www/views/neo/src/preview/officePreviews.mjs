import {escapeHtml, sanitizeHtml} from '../Format.mjs';
import {goUrl}                    from '../pdf/PdfViewer.mjs';
import ModuleRegistry             from '../ModuleRegistry.mjs';
import {fmt, t}                   from '../Translate.mjs';
import {extensionOf, registerPreview} from './previewKinds.mjs';

/**
 * Sheet and docx previews of GO.preview.FilePreview, registered when this module loads (FilePreview imports it).
 * The libraries run on the main thread (src/main/addon/SheetJs.mjs, ExcelJs.mjs, Mammoth.mjs) and load on first
 * use from views/neo/lib (ExcelJS from the sf/exceljs module); the HTML is built or sanitised here, the formatted
 * xlsx preview on the main thread from escaped parts (src/main/excelJsSheet.mjs).
 *
 *     const html = await docxToHtml(downloadUrl, windowId);   // sanitised HTML of a docx, e.g. for an import
 */

/** At most this many rows and columns of a sheet are shown */
export const SHEET_ROW_LIMIT    = 1000,
             SHEET_COLUMN_LIMIT = 100,
             // bigger xlsx files get the plain table: ExcelJS reads every sheet into objects (11 MB: ~800 MB heap)
             FORMATTED_SHEET_MAX_BYTES = 5 * 1024 * 1024;

// vendored copies (views/neo/lib/*/); the version only busts the browser cache
const XLSX_SCRIPT    = 'views/neo/lib/xlsx/xlsx.full.min.js?v=0.20.3',
      MAMMOTH_SCRIPT = 'views/neo/lib/mammoth/mammoth.browser.min.js?v=1.13.0',
      // the sf/exceljs module's patched build; its version as in that module's views/extjs3/Module.js
      EXCELJS_SCRIPT = 'go/modules/sf/exceljs/views/lib/dx-exceljs-fork.min.js?v=6.0.0-sf.1';

/**
 * @summary Loads a main thread addon in the window and returns it.
 * @param {String} name class name below GO.main.addon
 * @param {String} windowId
 * @param {AbortSignal} [signal] stops before the addon is called
 * @returns {Promise<Object>}
 */
async function addon(name, windowId, signal) {
    await Neo.Main.importAddon({name: 'WS/' + name, windowId});
    // shortcut: an abort after this point does not stop the main thread's fetch and parsing; the caller drops the result
    signal?.throwIfAborted();

    return Neo.ns('GO.main.addon.' + name)
}

/**
 * @summary An escaped table of sheet rows, with notes when rows or columns were cut.
 * @param {Object} sheet what GO.main.addon.SheetJs readFirstSheet() returns
 * @param {String[][]} sheet.rows cell texts
 * @param {Boolean} [sheet.header=false] the first row is a header (all its cells are text)
 * @param {Boolean} [sheet.truncated=false] there are more rows than given
 * @param {Boolean} [sheet.columnsCut=false] there are more columns than given
 * @returns {String} HTML
 */
export function sheetRowsToHtml({rows, header = false, truncated = false, columnsCut = false}) {
    if (!rows.length) {
        return `<p class="go-empty">${escapeHtml(t('This sheet is empty.'))}</p>`
    }

    const width    = Math.max(...rows.map(row => row.length)),
          cells    = (row, tag) => Array.from({length: width}, (x, i) => `<${tag}>${escapeHtml(row[i] ?? '')}</${tag}>`).join(''),
          isHeader = header && rows.length > 1,
          body     = (isHeader ? rows.slice(1) : rows).map(row => `<tr>${cells(row, 'td')}</tr>`).join(''),
          note     = text => `<p class="go-empty">${escapeHtml(text)}</p>`;

    return '<table class="go-filepreview-sheet">' +
        (isHeader ? `<thead><tr>${cells(rows[0], 'th')}</tr></thead>` : '') +
        `<tbody>${body}</tbody></table>` +
        (truncated  ? note(fmt(t('Only the first {count} rows are shown.'), {count: rows.length})) : '') +
        (columnsCut ? note(fmt(t('Only the first {count} columns are shown.'), {count: width})) : '')
}

/**
 * @summary An xls / xlsx file as HTML: an xlsx with its formatting and a tab per visible sheet when the sf/exceljs
 * module is available to the user and the file is at most FORMATTED_SHEET_MAX_BYTES, otherwise the first sheet as
 * an escaped table; both at most SHEET_ROW_LIMIT rows and SHEET_COLUMN_LIMIT columns.
 * @param {String} url same-origin URL (relative to GO's root or absolute)
 * @param {String} windowId window whose main thread reads the file
 * @param {AbortSignal} [signal]
 * @param {Boolean} [xlsx=false] the file is an xlsx (ExcelJS reads no xls)
 * @returns {Promise<String>} HTML
 */
export async function sheetToHtml(url, windowId, signal, xlsx = false) {
    const limits = {maxRows: SHEET_ROW_LIMIT, maxColumns: SHEET_COLUMN_LIMIT, windowId};

    if (xlsx && ModuleRegistry.isAvailable('sf', 'exceljs')) {
        const result = await (await addon('ExcelJs', windowId, signal)).readWorkbook({
            ...limits,
            url          : goUrl(url),
            scriptUrl    : goUrl(EXCELJS_SCRIPT),
            xlsxScriptUrl: goUrl(XLSX_SCRIPT),
            maxBytes     : FORMATTED_SHEET_MAX_BYTES,
            texts        : {
                rows   : t('Only the first {count} rows are shown.'),
                columns: t('Only the first {count} columns are shown.'),
                empty  : t('This sheet is empty.')
            }
        });

        return result.html ?? sheetRowsToHtml(result.sheet)
    }

    return sheetRowsToHtml(await (await addon('SheetJs', windowId, signal)).readFirstSheet({
        ...limits,
        url      : goUrl(url),
        scriptUrl: goUrl(XLSX_SCRIPT)
    }))
}

/**
 * @summary A docx file as sanitised HTML (Format.sanitizeHtml(): formatting, tables, links and images).
 * @param {String} url same-origin URL (relative to GO's root or absolute), also a blob: URL of the window
 * @param {String} windowId window whose main thread converts the file
 * @param {AbortSignal} [signal]
 * @returns {Promise<String>} HTML
 */
export async function docxToHtml(url, windowId, signal) {
    const html = await (await addon('Mammoth', windowId, signal)).convertToHtml({
        url      : goUrl(url),
        scriptUrl: goUrl(MAMMOTH_SCRIPT),
        windowId
    });

    return sanitizeHtml(html)
}

registerPreview('sheet', {
    extensions: ['xls', 'xlsx'],
    types     : ['application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    render    : ({src, name, extension, type, windowId, signal}) => {
        // as previewKindOf(): the extension decides, the MIME type only without one
        const ext = extension ? extensionOf('.' + extension) : extensionOf(name);

        return sheetToHtml(src, windowId, signal, ext ? ext === 'xlsx' :
            String(type || '').toLowerCase().split(';')[0].trim() === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    }
});

registerPreview('docx', {
    extensions: ['docx'],
    types     : ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    render    : async ({src, windowId, signal}) => `<div class="go-filepreview-docx">${await docxToHtml(src, windowId, signal)}</div>`
});
