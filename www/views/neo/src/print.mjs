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

const ADDON     = 'WS/Print',
      VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/**
 * Grids print as a table of all loaded rows (gridHtml()): a buffered grid renders only the rows in view. The table
 * replaces only the rows and their header (ariaWrapper): a search toolbar or footer text of the grid stays.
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
              .map(grid => ({id: grid.ariaWrapper?.id ?? grid.id, html: gridHtml(grid)}));

    return Neo.ns('GO.main.addon.Print').print({grids, id, title, windowId})
}

/**
 * @summary A grid as a plain table: the shown columns over every loaded record of its store, cells by the
 * column renderers. GO.grid.GridPanel groups: a group start gets its header row, the rows of a collapsed group
 * are left out (hiddenRows, collapsedStarts), summary lines (summaryRows) follow their row. A column whose cellCls
 * is go-print-hide is left out whole (header, cells, summary); a cell hidden per row keeps its place (PRINT_CSS), so
 * the other values stay under their heading.
 * @param {Neo.grid.Container} grid
 * @returns {String} HTML
 */
export function gridHtml(grid) {
    const columns = [...grid.lockedStartColumns || [], ...grid.centerColumns || [], ...grid.lockedEndColumns || []]
              .filter(column => column.dataField && !(typeof column.cellCls !== 'function' && [].concat(column.cellCls).join(' ').split(/\s+/).includes('go-print-hide'))),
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
            rows.push('<tr>' + columns.map(column => cellHtml(grid, column, record, rowIndex)).join('') + '</tr>')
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
 * @param {String} [css] more style, a renderer's: after the alignment, so it wins like on screen
 * @returns {String} the style attribute of a center or right aligned column or with css
 */
function alignOf(column, css = '') {
    css = (column.cellAlign && column.cellAlign !== 'left' ? `text-align:${column.cellAlign};` : '') + css;

    return css ? ` style="${escapeHtml(css)}"` : ''
}

/**
 * @summary A cell like Neo.grid.Row#applyRendererOutput() renders it: vdom output and a component (its vdom) print
 * as their markup (vdomHtml()); column.cellCls, the renderer's cls and style stay (go-print-hide, display: none).
 * Like Neo.grid.Row, the renderer gets the row of the column's body and the column's index in its region.
 * @returns {String} the td
 */
function cellHtml(grid, column, record, rowIndex) {
    const value   = column.getRecordValue ? column.getRecordValue(record) : record[column.dataField],
          scope   = column.rendererScope === 'me' || column.rendererScope === 'this' ? column : column.rendererScope || grid,
          locked  = column.locked === 'start' ? 'Start' : column.locked === 'end' ? 'End' : '',
          body    = locked ? grid.view?.['body' + locked] : grid.body,
          // a row out of view is not rendered: another row of the body carrying this record and row index, so
          // row.record, row.getCellId() and row.theme still work; a component column's cellRenderer creates its
          // component under it (parentComponent, theme)
          // getRow() also answers for the index just past the mounted rows, with a row of another record
          mounted = body?.getRow?.(record),
          // Neo picks the pooled row by rowIndex % pool size, so getCellId() gives the id the screen would
          pooled  = body?.items?.length ? body.items[rowIndex % body.items.length] : null,
          row     = mounted?.record === record ? mounted : pooled ? Object.create(pooled, {record: {value: record}, rowIndex: {value: rowIndex}}) : body,
          columns = (locked ? grid['locked' + locked + 'Columns'] : grid.centerColumns) || [],
          config  = {column, columnIndex: columns.indexOf(column), dataField: column.dataField, gridContainer: grid, record, row, rowIndex, store: grid.store, value: value ?? ''},
          cls     = [];
    let style = '';
    const td = html => `<td${cls.length ? ` class="${escapeHtml(cls.join(' '))}"` : ''}${alignOf(column, style)}>${html}</td>`;

    // every path keeps the column's classes: a go-print-hide cell stays hidden also when its renderer fails
    try {
        const extraCls = typeof column.cellCls === 'function' ? column.cellCls.call(scope, config) : column.cellCls;

        extraCls && cls.push(...[].concat(extraCls))
    } catch (e) {}

    if (typeof column.renderer !== 'function') {
        return td(escapeHtml(value))
    }

    // components registered from here on were created by the renderer for this print
    const registered = ComponentManager.items.length;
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

    // a component (a component column, a renderer that builds one) prints as it renders
    if (typeof out.createVdomReference === 'function') {
        const html = vdomHtml(out.vdom);

        // a component the app owns (a rendered cell, a cached one) stays; shortcut: a renderer that first creates and
        // caches a component during the print loses it, check the renderer's cache here if one appears
        ComponentManager.items.indexOf(out) >= registered && out.destroy?.();

        return td(html)
    }

    // like the grid: an object with html or text is the cell, any other vdom goes into it
    if (Array.isArray(out) || !(out.html || out.text)) {
        return td(vdomHtml(out))
    }

    out.cls && cls.push(...[].concat(out.cls));

    // a td keeps display: table-cell; a cell the renderer hides keeps its slot empty, so the next values stay under
    // their headings whatever else the style says (visibility: visible)
    const {hidden, rest} = displayOf(out.style);

    style = rest;

    return td(hidden ? '' : out.html ? String(out.html) : escapeHtml(out.text))
}

/**
 * @summary The effective display of a vdom style: the last display declaration, an !important one before it wins.
 * @param {Object|String} [style]
 * @returns {{hidden: Boolean, rest: String}} hidden for display: none, rest the other declarations
 */
function displayOf(style) {
    if (!style) {
        return {hidden: false, rest: ''}
    }

    // shortcut: a plain declaration split, no CSS parser (quoted ';', escapes, var(), invalid values); use the
    // browser's CSSStyleDeclaration in the main thread if a renderer ever returns such a style string
    const decls   = (typeof style === 'string' ? style : Neo.createStyles(style)).replace(/\/\*[\s\S]*?\*\//g, '').split(';'),
          display = decls.filter(decl => /^\s*display\s*:/i.test(decl)),
          last    = display.findLast(decl => /!\s*important/i.test(decl)) ?? display.at(-1);

    return {hidden: /:\s*none\b/i.test(last ?? ''), rest: decls.filter(decl => !display.includes(decl)).join(';')}
}

/**
 * @summary Renderer vdom as HTML: tags, classes, title, alt, value and max of a progress or meter, an image's src, html and
 * escaped text, child components by their vdom; a node hidden by display: none prints nothing; no other attributes (no handlers, no styles).
 * @param {Object|Object[]|String} node
 * @returns {String}
 */
export function vdomHtml(node) {
    if (node == null || typeof node === 'boolean') {
        return ''
    }

    if (Array.isArray(node)) {
        return node.map(vdomHtml).join('')
    }

    if (typeof node !== 'object') {
        return escapeHtml(node)
    }

    if (node.removeDom) {
        return ''
    }

    // a child component of a container: its own vdom
    if (node.componentId) {
        return vdomHtml(ComponentManager.get(node.componentId)?.vdom)
    }

    const inner = node.html != null ? String(node.html) : node.text != null ? escapeHtml(node.text) : vdomHtml(node.cn || node.children);

    // a text node and a fragment have no element of their own: their style hides nothing
    if (node.vtype === 'text' || node.tag === 'fragment') {
        return inner
    }

    // like on screen: an element the style hides prints nothing, with its children
    if (displayOf(node.style).hidden) {
        return ''
    }

    const tag = /^[a-z][a-z0-9-]*$/i.test(node.tag || '') ? node.tag : 'div',
          cls   = [].concat(node.cls || node.className || []).join(' '),
          gauge = /^(progress|meter)$/i.test(tag),
          attrs = {class: cls, title: node.title, alt: node.alt, value: gauge ? node.value : null, max: gauge ? node.max : null, src: tag.toLowerCase() === 'img' && !/^\s*javascript:/i.test(node.src || '') ? node.src : null};

    const open = `<${tag}${Object.entries(attrs).map(([name, value]) => value || value === 0 ? ` ${name}="${escapeHtml(value)}"` : '').join('')}>`;

    // a closing tag of a void element parses as another one (</br> is a second <br>)
    return VOID_TAGS.has(tag.toLowerCase()) ? open : `${open}${inner}</${tag}>`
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
