/**
 * @summary go.grid.ColumnRenderers and the legacy GO.grid.ColumnRenderers (a subset): cell renderers for
 * GO.grid.GridPanel columns, `{dataField: 'enabled', renderer: ColumnRenderers.yesNo}`.
 * @description neo renderers get `{value, record, column}` and return HTML, so each escapes the value. The ExtJS
 * meta.style colours are the classes go-yes / go-no / go-other (go/shared/_text.scss). `Text` reads maxLength,
 * cutWholeWords and showTooltip from its column, where ExtJS read them from the grid.
 * Not ported: avatarFn (GO.grid.GridPanel avatar columns use avatarHtml() from Format.mjs).
 */
import {duration as formatDuration, escapeHtml, userFormat} from '../Format.mjs';
import {lookup, t} from '../Translate.mjs';
import {routeLink} from '../links/routeLink.mjs';

const yesNoText = value => value == 1 ? t('Yes') : value == 0 ? t('No') : value;

export default {
    /**
     * @returns {String} a check icon for a truthy value (give the column cellAlign: 'center')
     */
    check({value}) {
        return value ? '<i class="go-icon">check</i>' : ''
    },

    /**
     * @summary An icon before the text (ExtJS icon + text cells): the column's `icon`, a Material
     * Symbols name or (record) => name. `{dataField: 'name', icon: r => r.isFolder ? 'folder' : 'description', renderer: ColumnRenderers.iconText}`
     * @returns {String}
     */
    iconText({value, record, column}) {
        const icon = typeof column?.icon === 'function' ? column.icon(record) : column?.icon;

        return `<span class="go-icon-text">${icon ? `<i class="go-icon" aria-hidden="true">${escapeHtml(icon)}</i>` : ''}<span>${escapeHtml(value ?? '')}</span></span>`
    },

    /**
     * @summary The value as a link: the column's `route(record)` opens a record of this client
     * (routeLink(), e.g. 'suppliers/supplier/5'), `href(record)` an http(s) or mailto URL in a new tab;
     * other targets and none leave plain text.
     * `{dataField: 'number', route: r => 'suppliers/supplier/' + r.id, renderer: ColumnRenderers.link}`
     * @returns {String}
     */
    link({value, record, column}) {
        const route = column?.route?.(record),
              href  = String(column?.href?.(record) ?? ''),
              text  = escapeHtml(value ?? '');

        if (route) {
            return routeLink(route, text)
        }

        return /^(https?:|mailto:)/i.test(href)
            ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`
            : text
    },

    /**
     * @returns {String} the user's currency before the value, "-" for null
     */
    currency({value}) {
        return value == null ? '-' : escapeHtml(userFormat.currency + value)
    },

    /**
     * @returns {String} "Yes" for 1, "No" for 0, any other value as it is
     */
    yesNo({value}) {
        return escapeHtml(yesNoText(value))
    },

    /**
     * @returns {String} yesNo() in green, red, or blue for another value
     */
    coloredYesNo({value}) {
        const cls = value == 1 ? 'go-yes' : value == 0 ? 'go-no' : 'go-other';
        return `<span class="${cls}">${escapeHtml(yesNoText(value))}</span>`
    },

    /**
     * @returns {String} a red "No" when the date (ISO string, or a unix timestamp in seconds) has passed
     */
    dateExpired({value}) {
        if (value == null || value === '') {
            return ''
        }

        const ms = typeof value === 'string' ? new Date(value).getTime() : value * 1000;
        return ms < Date.now() ? `<span class="go-no">${escapeHtml(t('No'))}</span>` : ''
    },

    /**
     * @returns {String} minutes as "H:i"
     */
    duration({value}) {
        return value == null || value === '' ? '' : escapeHtml(formatDuration(value * 60))
    },

    /**
     * @returns {String} the country's name for its ISO code, the code when unknown
     */
    countryCode({value}) {
        if (!value) {
            return ''
        }

        return escapeHtml(lookup('countries')?.[String(value).toUpperCase()] || value)
    },

    /**
     * @summary The text cut to the column's maxLength (10) with " ...", at the last space when cutWholeWords (true),
     * with the full text as title when showTooltip (true).
     * @returns {String}
     */
    Text({value, column}) {
        if (!value) {
            return ''
        }

        const text          = String(value),
              maxLength     = column?.maxLength || 10,
              cutWholeWords = column?.cutWholeWords ?? true,
              showTooltip   = column?.showTooltip ?? true;
        let short = text;

        if (text.length > maxLength) {
            short = text.substring(0, maxLength);

            const space = short.lastIndexOf(' ');
            cutWholeWords && space > 0 && (short = short.substring(0, space));
            short += ' ...'
        }

        return showTooltip ? `<span title="${escapeHtml(text)}">${escapeHtml(short)}</span>` : escapeHtml(short)
    }
}
