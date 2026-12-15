import {escapeHtml, formatUserDateTime, statusHtml} from '../../../../../../views/neo/src/Format.mjs';
import {fmt, translator} from '../../../../../../views/neo/src/Translate.mjs';
import {compareVersions, isCurrentBranch} from './catalog.mjs';

const t = translator('community', 'marketplace');

/** a license expiring within this time shows in the warning colour */
const SOON_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * @summary The cells of a catalogue row that the table (CatalogGrid) and the cards (CatalogCards) share, as HTML with
 * core status chips (classic CatalogGrid.js priceHtml(), licenseHtml(), availabilityChipsHtml() and the installed
 * cell). Every text from the server is escaped.
 */

/**
 * @summary "Module" or "Collection".
 * @param {Object} row
 * @returns {String} plain text
 */
export function typeLabel(row) {
    return row.type === 'collection' ? t('Collection') : t('Module')
}

/**
 * @summary A version or "-".
 * @param {String|null} version
 * @returns {String} HTML
 */
export function versionHtml(version) {
    return version ? escapeHtml(version) : statusHtml('-', 'neutral')
}

/**
 * @summary The installed version, in the warning colour when the latest is newer; "-" when not downloaded.
 * @param {Object} row
 * @returns {String} HTML
 */
export function installedHtml(row) {
    const v = row.installedVersion;

    if (!v) {
        return statusHtml('-', 'neutral')
    }

    return row.latestVersion && compareVersions(row.latestVersion, v) > 0
        ? `<span title="${escapeHtml(t('Update available'))}">${statusHtml(v, 'warning')}</span>`
        : escapeHtml(v)
}

/**
 * @summary The price: "Free", the amount with its currency, or "-" for a buyable product without a price.
 * @param {Object} row
 * @returns {String} HTML
 */
export function priceHtml(row) {
    if (row.free) {
        return statusHtml(t('Free'), 'success')
    }

    const price = row.price;

    if (price === null || price === undefined || price === '') {
        return statusHtml('-', 'neutral')
    }

    return escapeHtml(`${Number(price).toFixed(2)} ${row.currency || ''}`.trim())
}

/**
 * @summary A date of the marketplace server (Unix seconds) in the user's date format.
 * @param {Number} seconds
 * @returns {String} plain text
 */
export function dateText(seconds) {
    // a number is an instant: shown on the user's day, not the browser's
    return formatUserDateTime(seconds * 1000, null, 'date')
}

/**
 * @summary The license expiry: expired (danger), expiring within 30 days (warning), a later date, or nothing for a
 * product without a dated license.
 * @param {Object} row {licenseExpired, licenseExpiresAt}
 * @returns {String} HTML
 */
export function licenseHtml(row) {
    if (row.licenseExpired) {
        return statusHtml(t('License expired') + (row.licenseExpiresAt ? ' — ' + dateText(row.licenseExpiresAt) : ''), 'danger')
    }

    if (row.licenseExpiresAt) {
        const soon = row.licenseExpiresAt * 1000 - Date.now() < SOON_MS;   // two instants: no time zone involved
        return statusHtml(t('Expires') + ' ' + dateText(row.licenseExpiresAt), soon ? 'warning' : 'neutral')
    }

    return ''
}

/**
 * @summary One chip per published GO branch: success with the version in its tooltip when the module has a build for
 * it, neutral when not; the branch of this instance is bold. Collections show "-".
 * @param {Object} row {availability, moduleName}
 * @param {String[]} branches every branch the server publishes for
 * @param {String|null} goVersion this instance's branch
 * @returns {String} HTML
 */
export function availabilityHtml(row, branches, goVersion) {
    const av   = row.availability || {},
          list = branches?.length ? branches : Object.keys(av);

    if (!row.moduleName || !list.length) {
        return statusHtml('-', 'neutral')
    }

    return list.map(branch => {
        const version = av[branch],
              title   = version ? `${branch} – ${version}` : fmt(t('No build for Group-Office {branch} yet'), {branch}),
              chip    = statusHtml(branch, version ? 'success' : 'neutral', {chip: true});

        return `<span title="${escapeHtml(title)}">${isCurrentBranch(goVersion, branch) ? `<b>${chip}</b>` : chip}</span> `
    }).join('')
}
