import Base                                 from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';
import {fetchArrayBuffer, loadScript}       from '../loadScript.mjs';
import {escapeHtml, renderSheet, visibleSheets} from '../excelJsSheet.mjs';
import {firstSheetRows}                     from './SheetJs.mjs';

/** Workbooks kept for their sheet tabs; an older one's tabs then do nothing */
const KEEP_WORKBOOKS = 3;

/**
 * Main thread side of the formatted .xlsx preview (src/preview/officePreviews.mjs): ExcelJS (the patched build
 * of the sf/exceljs module) reads the workbook, src/main/excelJsSheet.mjs draws a sheet with its formatting, and
 * the tabs of the visible sheets switch sheets here on the main thread, from the workbook kept for them.
 *
 * A file bigger than maxBytes (ExcelJS reads every sheet into objects: 11 MB of numbers took ~800 MB heap) or one
 * ExcelJS cannot read gets the first sheet's cells from SheetJS instead (GO.main.addon.SheetJs firstSheetRows()),
 * from the same download.
 *
 * Loaded per window: await Neo.Main.importAddon({name: 'WS/ExcelJs', windowId})
 * @summary Reads an xlsx file with ExcelJS and draws its sheets formatted, with tabs.
 * @class GO.main.addon.ExcelJs
 * @extends Neo.main.addon.Base
 */
class ExcelJs extends Base {
    static config = {
        /**
         * @member {String} className='GO.main.addon.ExcelJs'
         * @protected
         */
        className: 'GO.main.addon.ExcelJs',
        // the libraries are loaded on the first readWorkbook()
        preloadFilesDelay: false,
        remote: {
            app: ['readWorkbook']
        }
    }

    /** element id → {workbook, sheets, options} of the previews shown last */
    #workbooks = new Map()
    #nextId    = 0

    /**
     * @summary Listens to clicks on sheet tabs in the whole document.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        document.addEventListener('click', e => this.onTabClick(e))
    }

    /**
     * @summary The workbook as formatted HTML with tabs for its visible sheets, or the first sheet's cells when
     * it is too big or ExcelJS cannot read it.
     * @param {Object} data
     * @param {String} data.url            absolute same-origin URL of the file
     * @param {String} data.scriptUrl      absolute URL of the ExcelJS bundle
     * @param {String} data.xlsxScriptUrl  absolute URL of xlsx.full.min.js (number formats, fallback)
     * @param {Number} data.maxBytes       bigger files get the fallback
     * @param {Number} data.maxRows
     * @param {Number} data.maxColumns
     * @param {Object} data.texts          translated notes: {rows, columns, empty}; rows and columns hold {count}
     * @returns {Promise<Object>} {html} or the fallback {sheet: what GO.main.addon.SheetJs readFirstSheet() returns}
     */
    async readWorkbook({url, scriptUrl, xlsxScriptUrl, maxBytes, maxRows, maxColumns, texts}) {
        const [buffer] = await Promise.all([fetchArrayBuffer(url), loadScript(xlsxScriptUrl)]);

        if (buffer.byteLength <= maxBytes) {
            try {
                await loadScript(scriptUrl);

                const workbook = new globalThis.ExcelJS.Workbook();

                await workbook.xlsx.load(buffer);

                return {html: this.workbookHtml(workbook, {maxRows, maxColumns, texts})}
            } catch (e) {
                // not readable for ExcelJS (or the bundle did not load): the plain table still works
                console.warn('ExcelJS preview failed, showing the plain table', e)
            }
        }

        return {sheet: firstSheetRows(globalThis.XLSX, buffer, maxRows, maxColumns)}
    }

    /**
     * @summary The tabs and the active sheet of a workbook; keeps the workbook for the tabs.
     * @param {Object} workbook ExcelJS Workbook
     * @param {Object} options {maxRows, maxColumns, texts}
     * @returns {String} HTML
     * @protected
     */
    workbookHtml(workbook, options) {
        const {sheets, active} = visibleSheets(workbook);

        if (!sheets.length) {
            return `<p class="go-empty">${escapeHtml(options.texts.empty)}</p>`
        }

        const id    = 'go-xl-' + ++this.#nextId,
              entry = {workbook, sheets, options};

        // only tabs need the workbook again; shortcut: a superseded load still takes a place here and may push out
        // the shown workbook (its tabs then do nothing), fine while one preview per window loads at a time
        if (sheets.length > 1) {
            this.#workbooks.set(id, entry);
            this.#workbooks.size > KEEP_WORKBOOKS && this.#workbooks.delete(this.#workbooks.keys().next().value)
        }

        const tabs = sheets.length < 2 ? '' : '<div class="go-xl-tabs" role="tablist">' + sheets.map((ws, i) =>
            `<button type="button" role="tab" class="go-xl-tab" data-sheet="${i}" aria-selected="${i === active}">${escapeHtml(ws.name)}</button>`
        ).join('') + '</div>';

        return `<div class="go-xl" id="${id}">${tabs}<div class="go-xl-body">${this.sheetHtml(entry, active, id)}</div></div>`
    }

    /**
     * @summary One sheet: notes when rows or columns were cut, and the table on white paper.
     * @param {Object} entry {workbook, sheets, options}
     * @param {Number} index into entry.sheets
     * @param {String} id of the go-xl element (scopes the sheet's CSS)
     * @returns {String} HTML
     * @protected
     */
    sheetHtml({workbook, sheets, options}, index, id) {
        const {maxRows, maxColumns, texts} = options,
              {html, rowsCut, columnsCut}  = renderSheet(workbook, sheets[index], id, {SSF: globalThis.XLSX?.SSF, maxRows, maxColumns}),
              note = (text, count) => `<p class="go-xl-note">${escapeHtml(text.replace('{count}', count))}</p>`;

        if (!html) {
            return `<p class="go-empty">${escapeHtml(texts.empty)}</p>`
        }

        return (rowsCut ? note(texts.rows, maxRows) : '') + (columnsCut ? note(texts.columns, maxColumns) : '') +
            `<div class="go-xl-paper">${html}</div>`
    }

    /**
     * @summary Shows the sheet of a clicked tab of a kept workbook.
     * @param {MouseEvent} e
     */
    onTabClick(e) {
        const tab   = e.target?.closest?.('.go-xl-tab'),
              root  = tab?.closest('.go-xl'),
              entry = root && this.#workbooks.get(root.id),
              index = Number(tab?.dataset.sheet);

        // a preview copied into an editor keeps its id: never write a sheet into editable content
        if (!entry?.sheets[index] || root.closest('[contenteditable]')) {
            return
        }

        // inside the html of a neo component: neo replaces it as a whole, so changing it here is safe
        root.querySelector('.go-xl-body').innerHTML = this.sheetHtml(entry, index, root.id);
        root.querySelectorAll('.go-xl-tab').forEach(el => el.setAttribute('aria-selected', String(el === tab)));
        root.parentElement?.scrollTo?.(0, 0)
    }
}

export default Neo.setupClass(ExcelJs);
