import {decodeEntities, plainText, shortDate} from '../Format.mjs';

// a GO avatar of avatarHtml(): an <img>, or a <span> with initials or an icon
const AVATAR_RE = /<img\b[^>]*\bclass="[^"]*\bgo-avatar\b[^>]*>|<span\b[^>]*\bclass="[^"]*\bgo-avatar\b[^>]*>(?:<i\b[^>]*>[^<]*<\/i>|[^<]*)<\/span>/,
      // Material Symbols ligatures are pictures, not text
      ICON_RE   = /<i\b[^>]*\bclass="[^"]*\bgo-icon\b[^>]*>[^<]*<\/i>/g,
      // a date or date-time value of a column with its own date renderer
      ISO_RE    = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}|$)/;

/**
 * @summary The avatar of a cell rendered by avatarHtml() as a GO.list.ListTile `leading` {name, blobId, color, icon}.
 * @param {String} html
 * @returns {Object|null} null when the cell holds no GO avatar
 */
export function avatarFromHtml(html) {
    const avatar = AVATAR_RE.exec(String(html ?? ''))?.[0];

    if (!avatar) {
        return null
    }

    const tag  = /^<[^>]*>/.exec(avatar)[0],
          attr = name => decodeEntities(new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? ''),
          blob = /[?&]blob=([^&"]*)/.exec(attr('src'))?.[1] ?? '';
    let blobId = null;

    try {
        blobId = decodeURIComponent(blob) || null
    } catch (e) {
        blobId = blob || null
    }

    return {
        name  : attr('title'),
        blobId,
        color : /background-color:\s*(#[\da-f]{3,8})/i.exec(attr('style'))?.[1] ?? null,
        icon  : /<i\b[^>]*>([^<]*)<\/i>/.exec(avatar)?.[1] ?? null
    }
}

/**
 * @summary Whether a grid column belongs in a derived tile: not hidden, with a dataField, no check box, action button
 * or ⋮ column.
 * @param {Object} column
 * @returns {Boolean}
 */
const usable = column => !column.hidden && !!column.dataField && !column.selection && !column.goActionHandler &&
    column.dataField !== 'rowMenu' && column.type !== 'check' && column.module?.prototype?.className !== 'GO.grid.CheckColumn';

const isDateColumn = column => column.type === 'datecolumn' || column.module?.prototype?.className === 'GO.grid.DateColumn';

/**
 * @summary The cell's HTML as the grid renders it: through the grid's neo column (its class renderer: number, valuta,
 * escaping), else the config's renderer; without either the raw value (unit tests, a grid without the column).
 * @returns {*}
 */
function renderCell(column, record, value, {gridContainer = null, store = null} = {}) {
    const instance = gridContainer?.columns?.get?.(column.dataField),
          config   = {dataField: column.dataField, gridContainer, record, store, value: value ?? '',
                      rowIndex: store?.indexOf?.(record) ?? -1};

    try {
        if (typeof instance?.renderer === 'function') {
            return {html: instance.renderer.call(instance.rendererScope || gridContainer, {...config, column: instance})}
        }

        if (typeof column.renderer === 'function') {
            return {html: column.renderer({...config, column})}
        }
    } catch (e) {
        // a renderer that needs more of the real grid row: the raw value
        return {text: value}
    }

    return {text: value}
}

/**
 * @summary A GO.list.ListTile row made from grid columns, for a grid without `phoneList.tile`: title and subtitle the
 * first two columns with a header text and a non-empty value, trailing the first date column (or ISO date value) with
 * a value (shortDate()), leading the first GO avatar a renderer draws (avatarHtml()). Texts are the rendered cells as
 * plain text, without avatars and icons.
 * @param {Object[]} columns the grid's columns (allColumns), in their order
 * @param {Object} record
 * @param {Object} [context] {gridContainer, store}: the grid, to render through its columns
 * @returns {Object} {title, subtitle, trailing, leading}
 */
export function columnTile(columns, record, context = {}) {
    const texts = [];
    let trailing = '',
        leading  = null;

    for (const column of columns) {
        if (texts.length > 1 && trailing && leading) {
            break
        }

        if (!usable(column)) {
            continue
        }

        const value = typeof record?.get === 'function' ? record.get(column.dataField)
            : column.dataField.split('.').reduce((v, key) => v?.[key], record);

        if (isDateColumn(column) || (typeof value === 'string' && ISO_RE.test(value))) {
            trailing ||= shortDate(value);
            continue
        }

        const {html, text: raw} = renderCell(column, record, value, context);
        let text;

        if (html !== undefined) {
            if (typeof html !== 'string' && typeof html !== 'number') {
                continue
            }

            const avatar = AVATAR_RE.exec(String(html))?.[0];

            avatar && !leading && (leading = avatarFromHtml(avatar));
            text = plainText(String(html).replace(AVATAR_RE, ' ').replace(ICON_RE, ' '))
        } else {
            text = typeof raw === 'string' || typeof raw === 'number' ? String(raw).replace(/\s+/g, ' ').trim() : ''
        }

        column.text && text && texts.length < 2 && texts.push(text)
    }

    return {title: texts[0] ?? '', subtitle: texts[1] ?? '', trailing, leading}
}
