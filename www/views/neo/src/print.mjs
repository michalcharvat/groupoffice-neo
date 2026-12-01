/**
 * Prints a rendered component (GOUI Component.print(), ExtJS Ext.Element.print()),
 * see src/main/addon/Print.mjs. Detail panels print their content below the toolbar:
 *
 *     await print(me.getReference('scroller'), {title: note.name})
 *
 * A document by URL (a PDF shown inline):
 *
 *     await printUrl(me.windowId, goUrl(client.apiUrl + 'download.php?blob=' + blobId + '&inline=1'))
 */
import ComponentManager from '../node_modules/neo.mjs/src/manager/Component.mjs';
import {escapeHtml}    from './Format.mjs';

const ADDON = 'WS/Print';

/**
 * Grids print as a table of all loaded rows (gridHtml()): a buffered grid renders only the rows in view.
 * @param {Neo.component.Base} component a mounted component
 * @param {Object} [options]
 * @param {String} [options.title] document title, the file name when saving as PDF
 * @returns {Promise<Boolean>} false when the component is not mounted
 */
export async function print(component, {title} = {}) {
    const {id, windowId} = component;

    if (!component.mounted) {
        return false
    }

    // idempotent; not getAddon(): it caches per windowId, a reloaded tab keeps its id but not its addons
    await Neo.Main.importAddon({name: ADDON, windowId});
    const Grid      = Neo.ns('Neo.grid.Container'),
          // its timeline renders vdom bars, which a table cannot show: it prints its DOM
          Scheduler = Neo.ns('Neo.scheduler.Container'),
          grids     = !Grid ? [] : [component, ...ComponentManager.getChildComponents(component)]
              .filter(item => item instanceof Grid && !(Scheduler && item instanceof Scheduler) && item.mounted && !item.hidden && item.store)
              .map(grid => ({id: grid.id, html: gridHtml(grid)}));

    return Neo.ns('GO.main.addon.Print').print({grids, id, title, windowId})
}

/**
 * @summary A grid as a plain table: the shown columns over every loaded record of its store, cells by the
 * column renderers. GO.grid.GridPanel groups: a group start gets its header row, the rows of a collapsed group
 * are left out (hiddenRows, collapsedStarts), summary lines (summaryRows) follow their row.
 * @param {Neo.grid.Container} grid
 * @returns {String} HTML
 */
export function gridHtml(grid) {
    const columns = [...grid.lockedStartColumns || [], ...grid.centerColumns || [], ...grid.lockedEndColumns || []]
              .filter(column => column.dataField),
          {store} = grid,
          keyOf   = record => String(grid.body ? grid.body.getRecordId(record) : store.getKey(record)),
          rows    = [];

    store.items.forEach((item, rowIndex) => {
        // a record like the grid renders: Turbo mode stores hold raw objects until getAt() hydrates them
        const record = store.getAt?.(rowIndex) ?? item,
              key    = keyOf(record);

        if (grid.groupStarts?.has(key)) {
            rows.push(`<tr class="go-print-group"><th colspan="${columns.length}">${grid.renderGroup(record)}</th></tr>`)
        }

        // the start row of a collapsed group shows only its header
        if (!grid.hiddenRows?.has(key) && !grid.collapsedStarts?.has(key)) {
            rows.push('<tr>' + columns.map((column, columnIndex) => cellHtml(grid, column, record, rowIndex, columnIndex)).join('') + '</tr>')
        }

        grid.summaryRows?.get(key)?.forEach(line => {
            rows.push('<tr class="go-print-summary">' + columns.map(column =>
                `<td${alignOf(column)}>${grid.renderSummary(column, line)}</td>`
            ).join('') + '</tr>')
        })
    });

    const head = columns.map(column => `<th${alignOf(column)}>${escapeHtml(grid.headerWrapper?.getButton(column.dataField)?.text ?? '')}</th>`).join('');

    return `<table class="go-print-grid"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table>`
}

/**
 * @param {Object} column
 * @returns {String} the style attribute of a center or right aligned column
 */
function alignOf(column) {
    return column.cellAlign && column.cellAlign !== 'left' ? ` style="text-align:${column.cellAlign}"` : ''
}

/**
 * @summary A cell like Neo.grid.Row#applyRendererOutput() renders it: renderer output that is not markup
 * (a component, vdom) prints as the escaped value; column.cellCls and the renderer's cls stay (go-print-hide).
 * @returns {String} the td
 */
function cellHtml(grid, column, record, rowIndex, columnIndex) {
    const value  = column.getRecordValue ? column.getRecordValue(record) : record[column.dataField],
          scope  = column.rendererScope === 'me' || column.rendererScope === 'this' ? column : column.rendererScope || grid,
          config = {column, columnIndex, dataField: column.dataField, gridContainer: grid, record, rowIndex, store: grid.store, value: value ?? ''},
          cls    = [],
          td     = html => `<td${cls.length ? ` class="${escapeHtml(cls.join(' '))}"` : ''}${alignOf(column)}>${html}</td>`;

    // every path keeps the column's classes: a go-print-hide cell stays hidden also when its renderer fails
    try {
        const extraCls = typeof column.cellCls === 'function' ? column.cellCls.call(scope, config) : column.cellCls;

        extraCls && cls.push(...[].concat(extraCls))
    } catch (e) {}

    // a component column builds components in its renderer
    if (column.cellDepth || typeof column.renderer !== 'function') {
        return td(escapeHtml(value))
    }

    let out;

    try {
        out = column.renderer.call(scope, config)
    } catch (e) {
        return td(escapeHtml(value))
    }

    if (out == null) {
        return td('')
    }

    if (typeof out === 'string' || typeof out === 'number' || out instanceof Date) {
        return td(String(out))
    }

    if (typeof out !== 'object') {
        return td(escapeHtml(out))
    }

    (out.html || out.text) && out.cls && cls.push(...[].concat(out.cls));

    if ('html' in out) {
        return td(out.html || '')
    }

    return td(escapeHtml('text' in out ? out.text : value))
}

/**
 * @summary Prints a same-origin document by URL, e.g. a PDF shown inline.
 * @param {String} windowId
 * @param {String} url absolute, see goUrl() in src/pdf/PdfViewer.mjs
 * @returns {Promise<Boolean>} false when the URL is not of GO's origin
 */
export async function printUrl(windowId, url) {
    await Neo.Main.importAddon({name: ADDON, windowId});
    return Neo.ns('GO.main.addon.Print').printUrl({url, windowId})
}
