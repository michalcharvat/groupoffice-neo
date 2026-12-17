import {notifyError} from './Notify.mjs';
import {fmt, t}      from './Translate.mjs';
import {previewKindOf} from './preview/previewKinds.mjs';

/**
 * Links out of GroupOffice (ExtJS go.util.callto(), streetAddress(), viewFile()).
 *
 * The App worker can't follow a link itself, and a tel:, maps: or geo: link clicked or set as
 * location.href in this window fires beforeunload, which disconnects the window from the shared
 * worker (see src/Mail.mjs mailto()): the links open in a new window target instead.
 *
 *     callto(this, '+31 6 1234 5678')
 *     streetAddress(this, {address: 'Main street 1', zipCode: '1234 AB', city: 'Den Bosch', country: 'NL'})
 *     viewFile(this, url)
 *
 * The *Url() functions give the link for an href (rendered HTML).
 */

/**
 * @summary The tel: URL of a phone number: digits and "+" only.
 * @param {String} number
 * @returns {String}
 */
export function telUrl(number) {
    return 'tel:' + String(number ?? '').replace(/[^0-9+]/g, '')
}

/**
 * @summary The map URL of an address, by platform like ExtJS: Apple Maps on macOS, OpenStreetMap on
 * Windows, a geo: URI (the system's map app) elsewhere.
 * @param {Object} address {address, zipCode, city, state, country}
 * @param {String} [platform] navigator.userAgent, for tests
 * @returns {String}
 */
export function streetAddressUrl({address, zipCode, city, state, country}, platform = globalThis.navigator?.userAgent || '') {
    const windows = /Windows/i.test(platform),
          mac     = !windows && /Mac OS X|Macintosh/i.test(platform);

    // all parts: an address may be no more than a city (ExtJS left the city out outside Windows)
    const query = [address, zipCode && String(zipCode).replace(/ /g, ''), city, state, country]
        .filter(Boolean).join(', ');

    // https://en.wikipedia.org/wiki/Geo_URI_scheme
    const proto = windows ? 'https://www.openstreetmap.org/search?query=' : mac ? 'maps:q=' : 'geo:0,0?q=';

    return proto + encodeURIComponent(query).replace(/%20/g, '+')
}

/**
 * @summary Opens a URL in a new window target; a blocked popup shows the ExtJS popup blocker message.
 * @param {Object} owner {windowId} and a component for the message
 * @param {String} url
 * @param {String} [windowName='_blank']
 * @returns {Promise<Boolean>} opened
 */
async function open(owner, url, windowName = '_blank') {
    const opened = !!await Neo.Main.windowOpen({url, windowId: owner.windowId, windowName});

    opened || notifyError(owner, new Error(fmt(t('Your browser is blocking a popup from {product_name}. Please disable the popup blocker for this site'),
        {product_name: Neo.config.goProductName || 'GroupOffice'})));

    return opened
}

/**
 * @summary Calls a phone number with the system's phone app (tel:).
 * @param {Object} owner {windowId}
 * @param {String} number
 * @returns {Promise<Boolean>}
 */
export function callto(owner, number) {
    return open(owner, telUrl(number), 'go-callto')
}

/**
 * @summary Shows an address on a map, see streetAddressUrl().
 * @param {Object} owner {windowId}
 * @param {Object} address {address, zipCode, city, country}
 * @returns {Promise<Boolean>}
 */
export function streetAddress(owner, address) {
    const url = streetAddressUrl(address);

    return open(owner, url, url.startsWith('https:') ? '_blank' : 'go-maps')
}

/**
 * @summary Whether a file plays as audio or video (GOUI mediaKind()), by its name or content type.
 * @param {String} [name]
 * @param {String} [type] content type like "audio/mpeg"
 * @returns {Boolean}
 */
export function isMedia(name, type) {
    return ['audio', 'video'].includes(previewKindOf({name, type}))
}

/**
 * @summary Opens a file URL (download.php inline, a preview) in a new browser tab; audio and video play in a
 * GO.preview.FilePreviewWindow of this page instead (GOUI viewFile() / MediaWindow).
 *
 * Safari fetches a media URL opened in its own tab with AppleCoreMedia, which doesn't send the login cookie.
 * @param {Object} owner {appName, windowId}
 * @param {String} url
 * @param {String} [name] file name, the window title and to detect audio and video
 * @param {String} [type] content type like "audio/mpeg"
 * @returns {Promise<Boolean>}
 */
export async function viewFile(owner, url, name, type) {
    if (isMedia(name, type)) {
        const {default: FilePreviewWindow} = await import('./preview/FilePreviewWindow.mjs');

        FilePreviewWindow.show({appName: owner.appName, windowId: owner.windowId, files: [{src: url, name, contentType: type}]});
        return true
    }

    return open(owner, url)
}
