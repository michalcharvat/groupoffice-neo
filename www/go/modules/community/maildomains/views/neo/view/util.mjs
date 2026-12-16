import client from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {escapeHtml, fileSize, formatUserDateTime, smartDateTime} from '../../../../../../../views/neo/src/Format.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

export const t = translator('community', 'maildomains');

/** bytes per MB: quotas are bytes on the server, MB in the dialogs (GOUI multiplier) */
export const MB = 1024 * 1024;

/**
 * Status icon (Material) with the GOUI status colour
 * @param {Boolean} ok
 * @returns {String} html
 */
export function statusIcon(ok) {
    return `<i class="go-icon go-md-status ${ok ? 'go-md-success' : 'go-md-danger'}">${ok ? 'check_circle' : 'warning'}</i>`
}

/**
 * GOUI mailDomainStatus(): inactive, or all DNS checks (MX, SPF, DMARC, enabled DKIM keys) fine
 * @param {Object} domain
 * @returns {String} html
 */
export function domainStatusHtml(domain) {
    if (!domain) {
        return ''
    }

    if (!domain.active) {
        return `<i class="go-icon go-md-status go-md-disabled" title="${escapeHtml(t('Inactive'))}">unpublished</i>`
    }

    const dkimOk = Object.values(domain.dkim || {}).every(key => !key.enabled || key.status);

    return statusIcon(!!(domain.mxStatus && domain.dmarcStatus && domain.spfStatus && dkimOk))
}

export const yesNoRenderer = ({value}) => value ? t('Yes') : t('No');

/** GOUI: 0 is unlimited */
export const quotaRenderer = ({value}) => value ? escapeHtml(fileSize(value)) : t('Unlimited');

export const usageRenderer = ({value}) => value > 0 ? escapeHtml(fileSize(value)) : '0 B';

export const dateRenderer = ({value}) => value ? `<span title="${escapeHtml(formatUserDateTime(value))}">${escapeHtml(smartDateTime(value, false))}</span>` : '';

/** Principal id → name, for the owner / created by / modified by columns */
const principalNames = new Map();

export function principalName(id) {
    return id ? principalNames.get(String(id)) ?? '' : ''
}

export const principalRenderer = ({value}) => escapeHtml(principalName(value));

/**
 * Fetches the names of the given principals that are not known yet
 * @param {Array} ids
 * @returns {Promise<Boolean>} true when names were added
 */
export async function loadPrincipalNames(ids) {
    const missing = [...new Set(ids.filter(Boolean).map(String))].filter(id => !principalNames.has(id));

    if (!missing.length) {
        return false
    }

    try {
        (await client.get('Principal', missing, ['id', 'name'])).forEach(p => principalNames.set(String(p.id), p.name))
    } catch (e) {
        return false
    }

    // unknown or deleted users: don't ask again
    missing.forEach(id => principalNames.has(id) || principalNames.set(id, ''));
    return true
}

/**
 * @summary Fetches the names a grid's principal columns show (owner, created by, modified by) and renders the rows
 * again when new ones came in.
 * @param {GO.grid.GridPanel} grid
 * @param {String[]} fields record fields with a principal id
 * @returns {Promise<void>}
 */
export async function renderPrincipalNames(grid, fields) {
    // a store that outlives its grid (destroy clears grid.store)
    if (grid.isDestroyed || !grid.store) {
        return
    }

    if (await loadPrincipalNames(grid.store.items.flatMap(record => fields.map(field => record[field])))) {
        grid.isDestroyed || grid.view?.createViewData(false, true)
    }
}

/**
 * @summary GOUI datecolumn and principal columns: created / modified at and by (MailboxTable, AliasTable).
 * @param {Boolean} hidden the date columns hidden (the "by" columns always are)
 * @returns {Object[]} grid columns
 */
export const auditColumns = hidden => [{
    dataField: 'createdAt',
    text     : t('Created at'),
    cellAlign: 'right',
    width    : 120,
    hidden,
    renderer : dateRenderer
}, {
    dataField: 'createdBy',
    stateKey : 'creator',
    text     : t('Created by'),
    width    : 160,
    hidden   : true,
    sortable : false,
    renderer : principalRenderer
}, {
    dataField: 'modifiedAt',
    text     : t('Modified at'),
    cellAlign: 'right',
    width    : 120,
    hidden,
    renderer : dateRenderer
}, {
    dataField: 'modifiedBy',
    stateKey : 'modifier',
    text     : t('Modified by'),
    width    : 160,
    hidden   : true,
    sortable : false,
    renderer : principalRenderer
}];

/**
 * @summary GOUI: a ⋮ button per row (MailboxTable, AliasTable); the host opens the menu on a `cellClick` of `rowMenu`.
 * @returns {Object} grid column
 */
export const rowMenuColumn = () => ({
    dataField: 'rowMenu',
    text     : '',
    width    : 48,
    sortable : false,
    hideable : false,
    renderer : () => `<i class="go-icon go-md-row-menu" title="${t('More options')}">more_vert</i>`
});

/**
 * Settings of a module (Module/get by package and name)
 * @param {String} pkg
 * @param {String} name
 * @returns {Promise<Object>}
 */
export async function moduleSettings(pkg, name) {
    try {
        const {list} = await client.queryGet('Module', {filter: {package: pkg, name}, properties: ['id', 'settings']});
        return list[0]?.settings || {}
    } catch (e) {
        return {}
    }
}
