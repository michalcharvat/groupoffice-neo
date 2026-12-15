/**
 * Rules of the marketplace server views that need no neo: labels, the customer status, branch lists, the release
 * title and the Stripe webhook data. Tested by tests/marketplaceserverRules.test.mjs.
 */

/**
 * Product types (classic ProductGrid TYPE_LABELS)
 * @type {String[][]} [value, English label]
 */
export const PRODUCT_TYPES = [['module', 'Module'], ['collection', 'Collection']];

/**
 * Activity types in the classic side panel order (ActivityGrid typeLabel())
 * @type {String[][]} [value, English label]
 */
export const ACTIVITY_TYPES = [
    ['download', 'Download'],
    ['purchase', 'Purchase'],
    ['refund', 'Refund'],
    ['chargeback', 'Chargeback'],
    ['subscription_canceled', 'Subscription canceled'],
    ['register', 'Registration'],
    ['verify', 'Verification'],
    ['grant', 'Grant'],
    ['revoke', 'Revoke'],
    ['restore', 'Restore']
];

/**
 * Every Stripe event StripeGateway::mapEvent() acts on (classic SettingsPanel stripeEvents())
 * @type {String[]}
 */
export const STRIPE_EVENTS = [
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded',
    'charge.refunded',
    'charge.dispute.closed',
    'customer.subscription.deleted'
];

/**
 * @summary The label of a code from a [value, label] list, translated; an unknown code as stored.
 * @param {String[][]} list
 * @param {String|null} value
 * @param {Function} t
 * @returns {String}
 */
export function labelOf(list, value, t) {
    const entry = list.find(([v]) => v === value);
    return entry ? t(entry[1]) : (value ?? '')
}

/**
 * @summary A customer's account state (classic CustomerGrid Status column): active while the user is enabled,
 * pending without a verification, disabled otherwise.
 * @param {Object} customer {enabled, verifiedAt}
 * @returns {{text: String, tone: String}} English text, statusHtml() tone
 */
export function customerStatus(customer) {
    if (customer?.enabled) {
        return {text: 'Active', tone: 'success'}
    }

    return customer?.verifiedAt ? {text: 'Disabled', tone: 'danger'} : {text: 'Pending verification', tone: 'warning'}
}

/**
 * @summary The name of a customer: company, else the server's displayName (the user), else "#id".
 * @param {Object|null} customer {id, companyName, displayName}
 * @returns {String}
 */
export function customerName(customer) {
    if (!customer) {
        return '-'
    }

    return customer.companyName || customer.displayName || ('#' + customer.id)
}

/**
 * @summary The branch list of the comma-separated setting, trimmed, without empty entries and duplicates.
 * @param {String|null} value e.g. "6.8, 25,26"
 * @returns {String[]}
 */
export function parseBranches(value) {
    return [...new Set(String(value ?? '').split(',').map(s => s.trim()).filter(Boolean))]
}

/**
 * @summary The release dialog title (classic ReleaseDialog updateTitle()): "Release: [branch] Module version", the
 * plain label while nothing is set.
 * @param {String} label translated "Release"
 * @param {Object} parts {branch, module, version}
 * @returns {String}
 */
export function releaseTitle(label, {branch, module, version} = {}) {
    const parts = [branch ? '[' + branch + ']' : null, module || null, version || null].filter(Boolean);
    return parts.length ? label + ': ' + parts.join(' ') : label
}

/**
 * @summary Whether a product's "available until" day is over (classic ProductGrid: the end of that day passed).
 * @param {String|null} availableUntil the server's date or date time text
 * @param {Date} now
 * @returns {Boolean}
 */
export function isRetired(availableUntil, now) {
    if (!availableUntil) {
        return false
    }

    const day = new Date(String(availableUntil).slice(0, 10) + 'T00:00:00');
    return !isNaN(day) && day.getTime() + 86400000 <= now.getTime()
}

/**
 * @summary An activity amount (stored in cents) with its currency, '' without an amount.
 * @param {Number|String|null} cents
 * @param {String|null} currency
 * @returns {String}
 */
export function amountText(cents, currency) {
    if (cents === null || cents === undefined || cents === '') {
        return ''
    }

    return (Number(cents) / 100).toFixed(2) + ' ' + (currency || '')
}

/**
 * @summary The public Stripe webhook endpoint of this installation (classic webhookUrl()).
 * @param {String} baseUrl the installation's absolute URL (with any subdirectory)
 * @returns {String}
 */
export function webhookUrl(baseUrl) {
    const base = String(baseUrl).endsWith('/') ? baseUrl : baseUrl + '/';
    return base + 'api/page.php/community/marketplaceserver/paymentWebhook/stripe'
}

/**
 * @summary Whether a dropped or chosen file is a ZIP package (classic ReleaseDialog drop check).
 * @param {Object} file {name, type}
 * @returns {Boolean}
 */
export function isZip(file) {
    return String(file?.name || '').toLowerCase().endsWith('.zip') ||
        ['application/zip', 'application/x-zip-compressed'].includes(file?.type)
}

/**
 * @summary An active / inactive flag as the classic check or close icon.
 * @param {*} value
 * @returns {String} HTML
 */
export function flagHtml(value) {
    return `<i class="go-icon">${value ? 'check' : 'close'}</i>`
}
