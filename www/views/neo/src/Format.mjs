/**
 * Formatting helpers for GO values. Date and time follow the user's GO settings
 * (User.dateFormat / timeFormat, PHP date() letters) like GOUI's Format.
 */
import {lookup, t} from './Translate.mjs';
import {parseYmd, toIsoAt, toUserTime, userNow} from './DateUtil.mjs';
// a cycle (Client imports userFormat), safe: both only use each other inside functions
import client from './jmap/Client.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
      DAYS   = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// GO's language files: full_months is {1: …, 12: …}, full_days an array from Sunday.
// Looked up per call: the JMAP client imports this module before the translations load.
const monthName = i => lookup('full_months')?.[i + 1] || MONTHS[i],
      dayName   = i => lookup('full_days')?.[i] || DAYS[i];

/**
 * The user's formats; the JMAP client sets them after login
 */
export const userFormat = {
    dateFormat        : 'd-m-Y',
    timeFormat        : 'G:i',
    decimalSeparator  : '.',
    thousandsSeparator: ',',
    firstWeekday      : 1,
    currency          : '€',
    shortDateInList   : true
}

/**
 * A number in the user's decimal and thousand separators (legacy GO.util.numberFormat,
 * go.util.Format.number()). 1234.5 → "1.234,50" for decimal ",".
 * @param {Number|String|null} value
 * @param {Number} [decimals=2] fixed decimals
 * @param {Boolean} [thousands=true] false: no thousand separators (a year, an id)
 * @returns {String} '' for null or not a number
 */
export function formatNumber(value, decimals=2, thousands=true) {
    const number = value === null || value === undefined || value === '' ? NaN : Number(value);

    if (!isFinite(number)) {
        return ''
    }

    const [int, frac] = Math.abs(number).toFixed(decimals).split('.'),
          sign        = number < 0 && /[1-9]/.test(int + (frac || '')) ? '-' : '';

    return sign + (thousands ? int.replace(/\B(?=(\d{3})+(?!\d))/g, userFormat.thousandsSeparator) : int) + (frac ? userFormat.decimalSeparator + frac : '')
}

/**
 * Text in the user's separators → number (legacy GO.util.unlocalizeNumber). A '.' is taken
 * as the decimal point too when it cannot be a thousand separator, so "1.5" works for a
 * user with decimal ",".
 * @param {String|Number|null} text
 * @returns {Number|null} null for empty or not a number
 */
export function parseNumber(text) {
    if (typeof text === 'number') {
        return isFinite(text) ? text : null
    }

    let value = String(text ?? '').trim().replace(/\s/g, '');

    if (!value) {
        return null
    }

    const {decimalSeparator: dec, thousandsSeparator: thousands} = userFormat;

    if (thousands && (thousands !== '.' || value.includes(dec) || /\.\d{3}(\D|$)/.test(value))) {
        const int = value.split(dec)[0];

        // "12,34" with thousands ",": a typo, not 1234
        if (int.includes(thousands) && !new RegExp('^[-+]?\\d{1,3}(' + thousands.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\d{3})+$').test(int)) {
            return null
        }

        value = value.split(thousands).join('')
    }

    value = value.replace(dec, '.');

    return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(value) ? Number(value) : null
}

const pad = n => String(n).padStart(2, '0');

/**
 * Subset of PHP's date() used by GO's date and time formats
 * @param {Date} date
 * @param {String} format
 * @returns {String}
 */
export function formatDate(date, format) {
    let out = '';

    for (const c of format) {
        const h = date.getHours();

        switch (c) {
            case 'd': out += pad(date.getDate()); break;
            case 'j': out += date.getDate(); break;
            case 'm': out += pad(date.getMonth() + 1); break;
            case 'n': out += date.getMonth() + 1; break;
            case 'M': out += lookup('short_months')?.[date.getMonth() + 1] || MONTHS[date.getMonth()].slice(0, 3); break;
            case 'F': out += monthName(date.getMonth()); break;
            case 'Y': out += date.getFullYear(); break;
            case 'y': out += String(date.getFullYear()).slice(-2); break;
            case 'l': out += dayName(date.getDay()); break;
            case 'D': out += lookup('short_days')?.[date.getDay()] || DAYS[date.getDay()].slice(0, 3); break;
            case 'H': out += pad(h); break;
            case 'G': out += h; break;
            case 'h': out += pad(h % 12 || 12); break;
            case 'g': out += h % 12 || 12; break;
            case 'i': out += pad(date.getMinutes()); break;
            case 's': out += pad(date.getSeconds()); break;
            case 'a': out += h < 12 ? 'am' : 'pm'; break;
            case 'A': out += h < 12 ? 'AM' : 'PM'; break;
            default : out += c
        }
    }

    return out
}

/**
 * A value to format → the user's wall time (see DateUtil.mjs)
 * @param {String|Number|Date|null} value a Date is a wall time already; a number (ms) or a
 *     string with an offset or Z is an instant, shown in the user's time zone; "Y-m-d" and
 *     "Y-m-d H:i:s" without an offset are shown as they are
 * @param {String|null} [timeZone] IANA name: an instant is shown in that zone instead
 * @returns {Date|null}
 */
function toDate(value, timeZone=null) {
    if (!value) {
        return null
    }

    if (value instanceof Date) {
        return isNaN(value) ? null : value
    }

    if (typeof value === 'string' && !/(Z|[+-]\d{2}:?\d{2})$/i.test(value.trim())) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return parseYmd(value)
        }

        // no offset: a floating time
        const date = new Date(value);
        return isNaN(date) ? null : date
    }

    return toUserTime(value, timeZone)
}

/**
 * Like toDate(), but an instant comes back as a Date-like whose getters read the UTC fields of its wall time: a
 * local Date cannot hold a wall time in the browser's own DST gap (see DateUtil.mjs)
 * @param {String|Number|Date|null} value see toDate()
 * @param {String|null} [timeZone]
 * @returns {Date|Object|null} getFullYear(), getMonth(), getDate(), getDay(), getHours(), getMinutes(), getSeconds()
 */
function toWall(value, timeZone=null) {
    if (!value) {
        return null
    }

    const ms = typeof value === 'number' ? value
        : typeof value === 'string' && /(Z|[+-]\d{2}:?\d{2})$/i.test(value.trim()) ? Date.parse(value) : null;

    // a floating "Y-m-d H:i[:s]" is shown as it is
    const floating = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(value.trim());

    if (!floating && (ms === null || isNaN(ms))) {
        return ms === null ? toDate(value, timeZone) : null
    }

    const w = new Date((floating ? value.trim().replace(' ', 'T') : toIsoAt(ms, timeZone).substring(0, 19)) + 'Z');

    if (isNaN(w)) {
        return null
    }

    return {
        getFullYear: () => w.getUTCFullYear(), getMonth  : () => w.getUTCMonth(),   getDate   : () => w.getUTCDate(),
        getDay     : () => w.getUTCDay(),      getHours  : () => w.getUTCHours(),   getMinutes: () => w.getUTCMinutes(),
        getSeconds : () => w.getUTCSeconds()
    }
}

// formats the wall time from toDate() as UTC: shows its fields as they are
const dateTime = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'});

/**
 * Medium date and short time in the browser's locale
 * @param {String|Number|Date|null} value see toDate()
 * @param {String|null} [timeZone] IANA name: an instant is shown in that zone (e.g. a vessel's), null: the user's
 * @returns {String}
 */
export function formatDateTime(value, timeZone=null) {
    const date = toWall(value, timeZone);
    return date ? dateTime.format(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes())) : ''
}

/**
 * @summary Full date and time in the user's format (GOUI: the cell's title), or one part of it: `part` 'date' or
 * 'time' gives the date or the time of the same wall time, e.g. a list with a Date and a Time column.
 * @param {String|Number|Date|null} value see toDate()
 * @param {String|null} [timeZone] IANA name: an instant is shown in that zone, null: the user's
 * @param {String|null} [part] 'date', 'time' or null for both
 * @returns {String}
 */
export function formatUserDateTime(value, timeZone=null, part=null) {
    const date                     = toWall(value, timeZone),
          {dateFormat, timeFormat} = userFormat;

    return date ? formatDate(date, part === 'date' ? dateFormat : part === 'time' ? timeFormat : dateFormat + ' ' + timeFormat) : ''
}

/**
 * GOUI Format.smartDateTime(): today only the time, yesterday/tomorrow by name,
 * the surrounding week by weekday, this year without the year.
 * @param {String|Date} value
 * @param {Boolean} showTime=true
 * @returns {String}
 */
export function smartDateTime(value, showTime=true) {
    const date = toWall(value);

    if (!date) {
        return ''
    }

    const {dateFormat, timeFormat} = userFormat,
          now      = userNow(),
          day      = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000,
          diffDays = day(date) - day(now),
          time     = formatDate(date, timeFormat);

    switch (diffDays) {
        case 0 : return showTime ? time : t('Today');
        case -1: return showTime ? `${t('Yesterday')} ${t('at')} ${time}` : t('Yesterday');
        case 1 : return showTime ? `${t('Tomorrow')} ${t('at')} ${time}` : t('Tomorrow');
    }

    let format = dateFormat;

    if (diffDays > -6 && diffDays < 6) {
        format = 'l'
    } else if (now.getFullYear() === date.getFullYear()) {
        format = dayMonthFormat(dateFormat)
    }

    return formatDate(date, showTime ? format + ' ' + timeFormat : format)
}

/**
 * @param {String} dateFormat the user's date format
 * @returns {String} day and short month in the order of the user's format: 'j M' or 'M j'
 */
function dayMonthFormat(dateFormat) {
    let dayIndex = dateFormat.indexOf('d');

    dayIndex === -1 && (dayIndex = dateFormat.indexOf('j'));
    return dayIndex > dateFormat.indexOf('m') ? 'M j' : 'j M'
}

/**
 * @summary A short date for the trailing text of a list row (mail-app style): today the time, this year day and
 * month, else the date.
 * @param {String|Date|null} value
 * @returns {String}
 */
export function shortDate(value) {
    const date = toWall(value);

    if (!date) {
        return ''
    }

    const {dateFormat, timeFormat} = userFormat,
          now = userNow();

    if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) {
        return formatDate(date, timeFormat)
    }

    return formatDate(date, now.getFullYear() === date.getFullYear() ? dayMonthFormat(dateFormat) : dateFormat)
}

export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c])
}

// shortcut: the basic five and the typographic entities editors write; the full HTML table when a list shows others
const NAMED_ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00A0', shy: '\u00AD', copy: '\u00A9', reg: '\u00AE',
    trade: '\u2122', euro: '\u20AC', pound: '\u00A3', yen: '\u00A5', cent: '\u00A2', sect: '\u00A7', deg: '\u00B0',
    middot: '\u00B7', bull: '\u2022', hellip: '\u2026', ndash: '\u2013', mdash: '\u2014', lsquo: '\u2018',
    rsquo: '\u2019', sbquo: '\u201A', ldquo: '\u201C', rdquo: '\u201D', bdquo: '\u201E', laquo: '\u00AB',
    raquo: '\u00BB', times: '\u00D7', divide: '\u00F7', plusmn: '\u00B1', frac12: '\u00BD', iexcl: '\u00A1',
    iquest: '\u00BF'
};

/**
 * Text of a legacy controller value: their stores and display actions send formatted
 * attributes with HTML entities (htmlspecialchars / htmlentities)
 * @param {String} value
 * @returns {String}
 */
export function decodeEntities(value) {
    // one pass, so "&amp;lt;" stays "&lt;"; an unknown name stays as it is
    return String(value ?? '').replace(/&(#x[\da-f]+|#\d+|[a-z][a-z\d]*);/gi, (m, ref) => {
        if (ref[0] !== '#') {
            return Object.hasOwn(NAMED_ENTITIES, ref) ? NAMED_ENTITIES[ref] : m
        }

        const code = ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.substring(2), 16) : +ref.substring(1);

        return code <= 0x10FFFF ? String.fromCodePoint(code) : '\uFFFD'
    })
}

/**
 * GOUI Format.fileSize(): 1536 → "1.50 kB", 0 / empty → ''
 * @param {Number} bytes
 * @returns {String}
 */
export function fileSize(bytes) {
    if (!bytes) {
        return ''
    }

    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 4);
    return (bytes / Math.pow(1024, i)).toFixed(i ? 2 : 0) + ' ' + ['B', 'kB', 'MB', 'GB', 'TB'][i]
}

/**
 * GO's initials for an avatar (go.util.initials): first and last word, skipping characters
 * that are no letter or digit
 */
export function initials(name) {
    // the first letter or digit of each word: "Neo Admin (test)" gives "NT", not "N("
    let parts = String(name || '').trim().split(/\s+/)
        .map(word => word.match(/[\p{L}\p{N}]/u)?.[0])
        .filter(Boolean);

    if (parts.length > 2) {
        parts = [parts[0], parts[parts.length - 1]]
    }

    return parts.join('').toUpperCase()
}

// go.Colors without GO's default header colour (0277BD)
const AVATAR_COLORS = ['C62828', 'AD1457', '6A1B9A', '4527A0', '283593', '1565C0', '00838F',
                       '00695C', '2E7D32', '558B2F', '9E9D24', 'F9A825', 'FF8F00', 'EF6C00', '424242'];

/**
 * GO avatar colour (go.util.avatar): derived from the name
 * @param {String} name
 * @returns {String} e.g. "#C62828"
 */
export function avatarColor(name) {
    let sum = 0;

    name = String(name || '');

    for (let i = 0; i < name.length; i++) {
        sum += name.charCodeAt(i)
    }

    return '#' + AVATAR_COLORS[sum % AVATAR_COLORS.length]
}

/**
 * @summary Whether text on this background colour should be dark (GOUI CheckboxField color:
 * brightness above 125 of 255).
 * @param {String} hex e.g. "ffeb3b", "#FFEB3B" or "fff"
 * @returns {Boolean}
 */
export function isLightColor(hex) {
    let h = String(hex || '').replace('#', '');

    h.length === 3 && (h = h.replace(/./g, '$&$&')); // "fff" → "ffffff"

    const n = parseInt(h, 16) || 0;

    return ((n >> 16 & 255) * 299 + (n >> 8 & 255) * 587 + (n & 255) * 114) / 1000 > 125
}

/**
 * @summary URL of a blob (api/download.php), the one place that builds it: the id is encoded here, so module
 * routes such as "core/moduleIcon/x/y" work as well. `inline` shows it in the browser instead of downloading it;
 * `name` puts the file name in the path (download.php/<name>?blob=…), for viewers and players that go by it.
 *
 *     blobUrl(blobId)                                      // download
 *     blobUrl(blobId, {inline: true, name: 'photo.jpg'})   // <img src>, a preview
 * @param {String} blobId
 * @param {Object} [options] {inline = false, name}
 * @returns {String|null} null without a blob id
 */
export function blobUrl(blobId, {inline = false, name = null} = {}) {
    if (!blobId) {
        return null
    }

    // "." and ".." would leave download.php as path segments
    const path = name && name !== '.' && name !== '..' ? '/' + encodeURIComponent(name) : '';

    return client.apiUrl + 'download.php' + path + '?blob='
        + encodeURIComponent(blobId) + (inline ? '&inline=1' : '')
}

/**
 * @summary URL of a thumbnail of a blob (api/thumb.php): square and cropped to fill by default, or with a height of
 * its own. `crop` false (zc=0) resizes to exactly w × h, so the aspect changes; height 0 with it keeps the aspect at
 * width w: `thumbUrl(blobId, 200, 0, false)`.
 * @param {String} blobId
 * @param {Number} [size=64] width px
 * @param {Number} [height=size] px; 0 (with crop false): from the aspect
 * @param {Boolean|Number} [crop=true] crop to fill w × h (zc=1)
 * @returns {String}
 */
export function thumbUrl(blobId, size = 64, height = size, crop = true) {
    return client.baseUrl + 'api/thumb.php?blob=' + encodeURIComponent(blobId) + `&w=${size}&h=${height}&zc=${crop ? 1 : 0}`
}

/**
 * @summary GO avatar as VDOM (go.util.avatar, GOUI Avatar): the photo when there is one, else an
 * icon (e.g. 'business' for an organization) or the initials of the name, on a colour derived
 * from the name or the given one.
 *
 *     avatarVdom(user.displayName, {blobId: user.avatarId, cls: ['go-avatar-small']})
 * @param {String} name tooltip, initials and colour
 * @param {Object} [options] {blobId, size = 64 (thumbnail px), color (hex, with or without '#';
 * anything else falls back to the name colour), icon (go-icon ligature instead of the initials), cls}
 * @returns {Object} vdom
 */
export function avatarVdom(name, {blobId = null, size = 64, color = null, icon = null, cls = []} = {}) {
    name = String(name ?? '');

    const base = {cls: ['go-avatar', ...cls], title: name};

    if (blobId) {
        return {...base, tag: 'img', alt: '', src: thumbUrl(blobId, size)}
    }

    const hex = hexColor(color);

    return {
        ...base,
        tag  : 'span',
        style: {backgroundColor: hex ? '#' + hex : avatarColor(name)},
        ...(icon ? {cn: [{tag: 'i', cls: ['go-icon'], text: icon}]} : {text: initials(name)})
    }
}

/**
 * @summary GO avatar as HTML: avatarVdom() for grid renderers and template strings
 *
 *     avatarHtml(name, ['go-avatar-small'], {blobId: principal.avatarId})
 * @param {String} name
 * @param {String[]} [cls] extra classes
 * @param {Object} [options] as avatarVdom(): {blobId, size, color, icon}
 * @returns {String} HTML
 */
export function avatarHtml(name, cls = [], options = {}) {
    const v     = avatarVdom(name, {...options, cls}),
          attrs = `class="${escapeHtml(v.cls.join(' '))}" title="${escapeHtml(v.title)}"`;

    return v.tag === 'img'
        ? `<img ${attrs} alt="" src="${escapeHtml(v.src)}">`
        : `<span ${attrs} style="background-color:${v.style.backgroundColor}">${v.cn ? `<i class="go-icon">${escapeHtml(v.cn[0].text)}</i>` : escapeHtml(v.text)}</span>`
}

const SAFE_TAGS = new Set(['a', 'b', 'blockquote', 'br', 'code', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
                           'del', 'hr', 'i', 'img', 'li', 'ol', 'p', 'pre', 's', 'small', 'span', 'strike', 'strong',
                           'sub', 'sup', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul']),
      VOID_TAGS = new Set(['br', 'hr', 'img']),
      // style declarations kept (HtmlEditor alignment and colours): fixed keywords, hex or rgb() values only
      SAFE_STYLE = /^(text-align\s*:\s*(left|center|right|justify)|(background-)?color\s*:\s*(#[0-9a-f]{3,8}|rgba?\([\d.,%\s]+\)))$/i,
      // relative URLs (GO's api/download.php?blob=...), http(s) and mailto only
      SAFE_URL  = /^(https?:|mailto:|[^:]*$)/i,
      // inline raster images (mammoth's docx images); no SVG
      SAFE_IMG  = /^data:image\/(png|jpeg|gif|webp|bmp);base64,[a-z0-9+/=]*$/i;

const statusTones = ['success', 'warning', 'danger', 'info', 'neutral'];

/**
 * @summary Class of a status tone (go/shared/_text.scss); an unknown tone is neutral.
 * @param {String} tone success, warning, danger, info or neutral
 * @returns {String}
 */
const toneCls = tone => statusTones.includes(tone) && tone !== 'neutral' ? `go-${tone}` : 'go-status-neutral';

/**
 * @summary A status word for a grid or detail cell: coloured text by its tone, in a thin chip with
 * `chip: true` (classic status chips of mcp and openvpn). For a status as a hue fill see the tasks module.
 *
 *     statusHtml(t('Expired'), 'danger')
 *     statusHtml(t('Read-only'), 'neutral', {chip: true})
 * @param {String} text shown, escaped
 * @param {String} tone success, warning, danger, info or neutral
 * @param {Object} [options] {chip}
 * @returns {String} HTML
 */
export function statusHtml(text, tone, {chip = false} = {}) {
    return `<span class="${chip ? 'go-status ' : ''}${toneCls(tone)}">${escapeHtml(text)}</span>`
}

/**
 * @summary A fill bar (a tank's filling, a quota) with an optional limit mark: a thin vertical line at `limit` percent
 * (classic tanks' sounding card). `tone` colours the fill (success, warning, danger, info; none: the primary colour).
 * A meter for assistive technology; `title` names it. `label` is a short text on the bar's line, after it
 * (classic dmarcreport progress-label: the bar and its "97%" side by side).
 *
 *     fillBarHtml(pct, {limit: tank.maxFillingPercent, tone: pct > limit ? 'danger' : null, title: t('% full')})
 *     fillBarHtml(rate, {tone, label: rate + '%'})
 * @param {Number|null} percent 0–100, clamped; null shows an empty bar
 * @param {Object} [options] {limit, tone, title, label}
 * @returns {String} HTML
 */
export function fillBarHtml(percent, {limit = null, tone = null, title = '', label = ''} = {}) {
    const clamp = value => Math.max(0, Math.min(100, Number(value) || 0)),
          value = clamp(percent),
          cls   = statusTones.includes(tone) && tone !== 'neutral' ? ` go-${tone}` : '',
          name  = title ? ` title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}"` : '',
          mark  = limit === null || limit === undefined || limit === '' ? '' : `<span class="go-fill-bar-limit" style="left:${clamp(limit)}%"></span>`,
          bar   = `<span class="go-fill-bar${cls}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}"${name}>`
              + `<span class="go-fill-bar-value" style="width:${value}%"></span>${mark}</span>`;

    return label === '' || label === null || label === undefined ? bar
        : `<span class="go-fill-bar-line">${bar}<span class="go-fill-bar-label">${escapeHtml(label)}</span></span>`
}

/**
 * @summary A stat tile (a KPI): a large value over its label, on a tinted block (classic dmarcreport dashboard cards).
 * `tone` colours the value (success, warning, danger, info). Composes into detail cells, one tile per cell:
 *
 *     cellsHtml([['s4 pad', null, {html: statHtml(formatCount(n), t('Messages'))}], ...])
 *     statHtml('42', t('Open tickets'), {unit: 'h', note: '+12 %', noteTone: 'success', noteIcon: 'trending_up'})
 *     card.setHtml(statHtml(value, '', {fill: true}))   // a KPI widget: the tile fills and centres in its body
 *
 * `unit` follows the value in secondary text, `note` is a line under the label (a trend, a delta) coloured by
 * `noteTone` with an optional Material `noteIcon`; `fill` drops the tint and centres the tile in its host's height.
 * An empty label leaves its line out. Several tiles in a wrapping row: statsHtml().
 * @param {String|Number} value shown, escaped
 * @param {String} label shown, escaped
 * @param {Object} [options] {tone, unit, note, noteTone, noteIcon, fill}
 * @returns {String} HTML
 */
export function statHtml(value, label, {tone = null, unit = '', note = '', noteTone = null, noteIcon = '', fill = false} = {}) {
    const cls     = tone => statusTones.includes(tone) && tone !== 'neutral' ? ` go-${tone}` : '',
          has     = text => text !== null && text !== undefined && text !== '',
          icon    = noteIcon ? `<i class="go-icon" aria-hidden="true">${escapeHtml(noteIcon)}</i>` : '';

    return `<span class="go-stat${fill ? ' go-stat-fill' : ''}"><span class="go-stat-value${cls(tone)}">${escapeHtml(value ?? '')}`
        + (has(unit) ? `<span class="go-stat-unit">${escapeHtml(unit)}</span>` : '') + '</span>'
        + (has(label) ? `<span class="go-stat-label">${escapeHtml(label)}</span>` : '')
        + (has(note) || icon ? `<span class="go-stat-note${cls(noteTone)}">${icon}${escapeHtml(note ?? '')}</span>` : '')
        + '</span>'
}

/**
 * @summary Stat tiles in a row that wraps (tiles at least 14rem wide, equal widths): the KPI tiles of a report.
 *
 *     statsHtml([{value: '12', label: t('Open')}, {value: '3', label: t('Overdue'), tone: 'danger'}])
 * @param {Object[]} tiles {value, label, ...statHtml() options}; falsy tiles are left out
 * @returns {String} HTML, '' without tiles
 */
export function statsHtml(tiles) {
    const html = (tiles || []).filter(Boolean).map(({value, label, ...options}) => statHtml(value, label, options)).join('');

    return html ? `<div class="go-stat-row">${html}</div>` : ''
}

/**
 * @summary A status dot (classic openvpn / wireguard grid column); the tooltip names the status for
 * users who don't see the colour.
 * @param {String} tone success, warning, danger, info or neutral
 * @param {String} [title] tooltip and accessible name
 * @returns {String} HTML
 */
export function dotHtml(tone, title = '') {
    const cls = toneCls(tone) === 'go-status-neutral' ? '' : ' ' + toneCls(tone);

    return `<span class="go-dot${cls}"${title ? ` title="${escapeHtml(title)}" role="img" aria-label="${escapeHtml(title)}"` : ''}></span>`
}

/**
 * @summary A hex colour of the data, with or without '#'.
 * @param {*} color
 * @returns {String|null} the hex digits, null for anything that is no hex colour
 */
export const hexColor = color => /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(color ?? '').trim())?.[1] ?? null;

/**
 * @summary A colour of the data (a job status, a tag colour) as a 16px square; `round: true` for a
 * circle. Takes a hex colour with or without '#' (GO stores it without); anything else leaves the
 * swatch empty, so user data never reaches the style attribute.
 * @param {String} color e.g. 'E53935' or '#e53935'
 * @param {Object} [options] {round, title}
 * @returns {String} HTML
 */
export function swatchHtml(color, {round = false, title = ''} = {}) {
    const hex   = hexColor(color),
          style = hex ? ` style="background-color:#${hex}"` : '';

    return `<span class="go-swatch${round ? ' go-swatch-round' : ''}"${style}${title ? ` title="${escapeHtml(title)}"` : ''}></span>`
}

/**
 * @summary A read-only tag chip (diary tags and locations; the chips of GO.form.ChipsField without the
 * remove button): the name on its colour with readable text, a neutral chip without a hex colour.
 * @param {String} name
 * @param {String} [color] hex, with or without '#'
 * @returns {String} HTML
 */
export function tagHtml(name, color = null) {
    // without alpha: the text colour is chosen for an opaque background
    const hex   = hexColor(color)?.slice(0, 6),
          style = hex ? ` style="background-color:#${hex};color:${isLightColor(hex) ? '#000' : '#fff'}"` : '';

    return `<span class="go-tag"${style}>${escapeHtml(name)}</span>`
}

/**
 * Allowlist HTML sanitiser for HTML from other users (comments), defence in depth on
 * top of the server's XSS check. Runs in the worker (no DOM): the output is rebuilt
 * from tokens, so nothing of the input passes unescaped. Keeps formatting tags, drops
 * every attribute except a[href] and img[src] with a safe URL (img also a base64 raster
 * data URL) and img[alt], drops <script>/<style> with their content and escapes everything else.
 * @param {String} html
 * @returns {String}
 */
export function sanitizeHtml(html) {
    // keep existing entities, escape the rest of the text
    const text = s => s.replace(/&(?!(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
          // invalid code points become U+FFFD like in a browser (fromCodePoint() would throw)
          codePoint = n => String.fromCodePoint(n > 0 && n <= 0x10FFFF && !(n >= 0xD800 && n <= 0xDFFF) ? n : 0xFFFD),
          // decoded attribute value: what a browser decodes in an attribute ("javascript&colon;", "&#58;")
          rawAttr = (attrs, name) => {
              const m = attrs.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
              return m ? (m[2] ?? m[3] ?? m[4] ?? '')
                  .replace(/&#x([0-9a-f]+);?/gi, (x, h) => codePoint(parseInt(h, 16)))
                  .replace(/&#(\d+);?/g, (x, d) => codePoint(Number(d)))
                  .replace(/&(colon|tab|newline|amp|quot|lt|gt);?/gi, (x, n) => ({colon: ':', tab: '\t', newline: '\n', amp: '&', quot: '"', lt: '<', gt: '>'})[n.toLowerCase()]) : null
          },
          // URL attribute: also drop control characters and whitespace, the URL check sees the real value
          attr = (attrs, name) => rawAttr(attrs, name)?.replace(/[\u0000-\u0020]/g, '') ?? null;

    let out = '';

    String(html || '')
        .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .split(/(<\/?[a-zA-Z][^>]*>)/)
        .forEach(part => {
            const tag = part.match(/^<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>$/);

            if (!tag) {
                out += text(part);
                return
            }

            const [, close, rawName, attrs] = tag,
                  name = rawName.toLowerCase();

            if (!SAFE_TAGS.has(name)) {
                return
            }

            if (close) {
                VOID_TAGS.has(name) || (out += `</${name}>`);
                return
            }

            if (name === 'a') {
                const href = attr(attrs, 'href');
                out += href && SAFE_URL.test(href)
                    ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">`
                    : '<a>'
            } else if (name === 'img') {
                const src = attr(attrs, 'src');
                src && (SAFE_URL.test(src) || SAFE_IMG.test(src)) && (out += `<img src="${escapeHtml(src)}" alt="${escapeHtml(rawAttr(attrs, 'alt') || '')}">`)
            } else {
                const style = (rawAttr(attrs, 'style') || '').split(';').map(d => d.trim()).filter(d => SAFE_STYLE.test(d));

                out += style.length ? `<${name} style="${escapeHtml(style.join('; '))}">` : `<${name}>`
            }
        });

    return out
}

/**
 * go.util.Format.valuta(): the user's currency and the number, joined by a no-break space (plain text)
 * @param {Number|String} amount
 * @param {Number} [decimals=2]
 * @returns {String} '' for null or not a number
 */
export function valuta(amount, decimals=2) {
    const text = formatNumber(amount, decimals);

    return text && userFormat.currency + '\u00a0' + text
}

/**
 * go.util.Format.durationSplit()
 * @param {Number} seconds
 * @returns {{hours: Number, minutes: Number, seconds: Number}}
 */
export function durationSplit(seconds) {
    seconds = parseInt(seconds, 10) || 0;

    // like ExtJS: whole hours first, so -60 is -1 h 59 min
    const hours = Math.floor(seconds / 3600),
          rest  = seconds - hours * 3600;

    return {hours, minutes: Math.floor(rest / 60), seconds: rest % 60}
}

/**
 * go.util.Format.duration(): 5400 → "1:30"
 * @param {Number} seconds
 * @param {Boolean} [padHours=false] "01:30"
 * @param {Boolean} [showSeconds=false] "1:30:00"
 * @returns {String}
 */
export function duration(seconds, padHours=false, showSeconds=false) {
    const d = durationSplit(seconds),
          h = padHours ? pad(d.hours) : d.hours;

    return h + ':' + pad(d.minutes) + (showSeconds ? ':' + pad(d.seconds) : '')
}

/**
 * go.util.Format.timeRemaining(): "1:05h", "5m" or "30s"
 * @param {Number} seconds
 * @returns {String}
 */
export function timeRemaining(seconds) {
    const d = durationSplit(seconds);
    return d.hours ? d.hours + ':' + pad(d.minutes) + 'h' : d.minutes ? d.minutes + 'm' : d.seconds + 's'
}

/**
 * go.util.Format.minutes(): "2:04" → 124
 * @param {String} time "H:i"
 * @returns {Number}
 */
export function minutes(time) {
    const [h, m] = String(time).split(':');
    return parseInt(h, 10) * 60 + (parseInt(m, 10) || 0)
}

/**
 * go.util.Format.age(): whole years since the birthday, "-" without one
 * @param {String|Date|null} birthday "Y-m-d" or a Date
 * @returns {Number|String}
 */
export function age(birthday) {
    const date = parseYmd(birthday);

    if (!date) {
        return '-'
    }

    const now  = userNow(),
          gone = now.getMonth() > date.getMonth() || now.getMonth() === date.getMonth() && now.getDate() >= date.getDate();

    return now.getFullYear() - date.getFullYear() - (gone ? 0 : 1)
}

// URLs (with a scheme or www.) and e-mail addresses; trailing punctuation is no part of a link
const OPEN  = {')': '(', ']': '[', '}': '{'},
      // open minus closed brackets of the kind that closes with c
      count = (text, c) => text.split(OPEN[c]).length - text.split(c).length;

const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"']+|\b[\w.%+-]+@[\w-]+(?:\.[\w-]+)+/gi;

/**
 * go.util.textToHtml(): plain text as HTML, escaped, with its links and e-mail addresses clickable
 * (Autolinker in ExtJS) and its line breaks as <br>
 * @param {String|null} text
 * @returns {String}
 */
export function textToHtml(text) {
    if (!text) {
        return text ?? ''
    }

    let html = '', last = 0;

    for (const m of String(text).matchAll(LINK)) {
        let link  = m[0];
        let end = link.match(/[.,;:!?)\]}]+$/)?.[0] || '';

        // a closing bracket the link opened stays: https://en.wikipedia.org/wiki/Foo_(bar)
        while (end && /[)\]}]/.test(end[0]) && count(link.slice(0, link.length - end.length), end[0]) > 0) {
            end = end.slice(1)
        }

        link = link.slice(0, link.length - end.length);

        const href = link.includes('@') && !/^(https?:\/\/|www\.)/i.test(link) ? 'mailto:' + link :
                     /^www\./i.test(link) ? 'http://' + link : link;

        html += escapeHtml(text.slice(last, m.index)) +
            `<a class="normal-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link)}</a>`;
        last  = m.index + link.length
    }

    return (html + escapeHtml(text.slice(last))).replace(/\r?\n/g, '<br>')
}

/**
 * @summary Plain text of HTML or Markdown content on one line (PHP Note::getSearchDescription()): tags and Markdown
 * marks stripped, entities decoded, whitespace collapsed. String work only, so it runs in the App worker.
 * @param {String|null} content
 * @param {String} [type='html'] 'html', 'markdown' or 'text'
 * @returns {String}
 */
export function plainText(content, type = 'html') {
    let text = String(content ?? '');

    if (type === 'markdown') {
        // shortcut: the common marks only (headings, quotes, lists, emphasis, code, links, images); a full Markdown
        // parse when a list shows Markdown tables or footnotes
        text = text
            .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/^\s{0,3}(#{1,6}|>+|[-*+]|\d+[.)])\s+/gm, '')
            // one pass: a code span keeps its text as it is; underscores mark emphasis only at word edges
            // (some_file_name, é_x_é stay)
            .replace(/(`+)(.+?)\1|(\*\*|\*|~~)(\S(?:.*?\S)?)\3|(^|[^\p{L}\p{N}_])(__?)(\S(?:.*?\S)?)\6(?![\p{L}\p{N}_])/gu,
                (m, tick, code, mark, em, before, under, text) => tick ? code : mark ? em : before + text)
    } else if (type !== 'text') {
        // a space after each tag: words of adjacent blocks don't stick together
        text = decodeEntities(text.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, ' ').replace(/&nbsp;/gi, ' '))
    }

    return text.replace(/\s+/g, ' ').trim()
}

// monthName(month 0-11): the month's name in the user's language (GOUI DateTime.monthNames)
export {monthName};

/**
 * Weekday names in the user's language from the first weekday on (GOUI DateTime.dayNames)
 * @param {Boolean} [short=false] the language's short names ("Mo")
 * @param {Number} [firstWeekday=userFormat.firstWeekday] 0 = Sunday, 1 = Monday
 * @returns {String[]}
 */
export function dayNames(short=false, firstWeekday=userFormat.firstWeekday) {
    const names = (short && lookup('short_days')) || Array.from({length: 7}, (_, i) => short ? dayName(i).substring(0, 2) : dayName(i));

    return Array.from({length: 7}, (_, i) => names[(i + Number(firstWeekday)) % 7])
}
