/**
 * @summary The catalogue rules of the marketplace settings (classic CatalogGrid.js / SystemSettingsPanel.js): rows
 * from a `MarketplaceRepository/catalog` answer, the install state, the actions a row offers, the filters, "Update
 * all" and the upgrade readiness. No neo imports: node tests run them (tests/catalog.test.mjs).
 */

/** permission level the repository's write actions need (go.permissionLevels.manage) */
export const LEVEL_MANAGE = 50;

/**
 * @summary True for an absolute https URL: anything the browser loads or opens from a remote marketplace server must
 * pass this (a javascript: or data: URL would run in GroupOffice's origin).
 * @param {*} url
 * @returns {Boolean}
 */
export function isHttpsUrl(url) {
    return typeof url === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(url)
}

/**
 * @summary Compares dotted numeric versions.
 * @param {String} a
 * @param {String} b
 * @returns {Number} > 0 when a is newer, < 0 when b is, 0 when equal
 */
export function compareVersions(a, b) {
    const pa = String(a).split('.'),
          pb = String(b).split('.');

    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const na = parseInt(pa[i], 10) || 0,
              nb = parseInt(pb[i], 10) || 0;

        if (na !== nb) {
            return na - nb
        }
    }

    return 0
}

/**
 * @summary True when a published branch is this instance's GO branch (the server's dot-boundary match: goVersion
 * "25.0" matches branch "25").
 * @param {String|null} goVersion
 * @param {String} branch
 * @returns {Boolean}
 */
export function isCurrentBranch(goVersion, branch) {
    const cur = goVersion || '';

    if (!cur || !branch) {
        return false
    }

    return branch === cur || cur.startsWith(branch + '.') || branch.startsWith(cur + '.')
}

/**
 * @summary The actions of a catalogue row: buy, download (also update), downloadCollection, install, changelog.
 * Download and install write code into go/modules and need manage permission on the repository; buying and reading a
 * changelog don't.
 * @param {Object} row {type, state, moduleName, release, modules}
 * @param {Object} options {installed: moduleName → installed in this GO, canManage}
 * @returns {String[]} action keys
 */
export function moduleActions(row, {installed = {}, canManage = false} = {}) {
    const acts       = [],
          downloaded = row.state === 'update' || row.state === 'installed';

    // a collection has no files of its own: its download fans out to its member modules
    if (row.type === 'collection') {
        if (row.state === 'buy') {
            acts.push('buy')
        } else if (row.modules?.length) {
            acts.push('downloadCollection')
        }
    } else {
        if (row.state === 'buy') {
            acts.push('buy')
        } else if (row.moduleName && row.release && ['update', 'ownedNotDownloaded', 'free', 'installed'].includes(row.state)) {
            // only with a release for the running branch: the server has nothing else to send
            acts.push('download')
        }

        // the marketplace only downloads: registering the module in GroupOffice is a step of its own
        row.moduleName && downloaded && !installed[row.moduleName] && acts.push('install');
        row.release?.changelog && acts.push('changelog')
    }

    return canManage ? acts : acts.filter(key => !['download', 'downloadCollection', 'install'].includes(key))
}

/**
 * @summary Rows of a catalogue answer with their install state and actions.
 * States: buy (not owned, not free), free / ownedNotDownloaded (downloadable, no files), installed (files of the
 * latest version), update (older files).
 * @param {Object} response {products, downloaded: moduleName → version, installed: moduleName → Boolean}
 * @param {Boolean} canManage
 * @returns {Object[]}
 */
export function buildRows(response, canManage) {
    const downloaded = response.downloaded || {},
          installed  = response.installed || {};

    return (response.products || []).map(p => {
        const release          = p.release || null,
              latestVersion    = release?.version || null,
              installedVersion = downloaded[p.moduleName] || null;
        let state;

        if (p.owned || p.free) {
            if (installedVersion) {
                state = latestVersion && compareVersions(latestVersion, installedVersion) > 0 ? 'update' : 'installed'
            } else {
                state = p.owned ? 'ownedNotDownloaded' : 'free'
            }
        } else {
            state = 'buy'
        }

        const row = {
            id              : String(p.id ?? p.moduleName ?? p.title),
            productId       : p.id ?? null,
            moduleName      : p.moduleName || null,
            title           : p.title || p.moduleName || '',
            type            : p.type === 'collection' ? 'collection' : 'module',
            description     : p.description || '',
            // loaded by the user's browser: only an https URL of the server
            logoUrl         : isHttpsUrl(p.logoUrl) ? p.logoUrl : null,
            latestVersion,
            installedVersion,
            owned           : !!p.owned,
            free            : !!p.free,
            price           : p.price ?? null,
            currency        : p.currency || '',
            state,
            release,
            availability    : p.availability || {},
            modules         : p.modules || [],
            licenseExpiresAt: p.licenseExpiresAt || null,
            licenseExpired  : !!p.licenseExpired
        };

        row.actions = moduleActions(row, {installed, canManage});
        return row
    })
}

/**
 * @summary The rows the toolbar filters keep: "My modules" (owned or downloaded; a downloaded free module is the
 * user's too) and the product type.
 * @param {Object[]} rows
 * @param {Object} filter {ownedOnly, type: 'all' | 'module' | 'collection'}
 * @returns {Object[]}
 */
export function filterRows(rows, {ownedOnly = false, type = 'all'} = {}) {
    return rows.filter(row => (!ownedOnly || row.owned || row.installedVersion) && (type === 'all' || row.type === type))
}

/**
 * @summary The modules with an update, for "Update all".
 * @param {Object[]} rows
 * @returns {Object[]} [{module, version}]
 */
export function updatable(rows) {
    return rows.filter(row => row.state === 'update').map(row => ({module: row.moduleName, version: row.release?.version || ''}))
}

/**
 * @summary The downloaded modules, for the upgrade readiness.
 * @param {Object[]} rows
 * @returns {Object[]} [{title, moduleName, installed, availability}]
 */
export function installedModules(rows) {
    return rows.filter(row => row.moduleName && row.installedVersion).map(row => ({
        title       : row.title || row.moduleName,
        moduleName  : row.moduleName,
        installed   : row.installedVersion,
        availability: row.availability || {}
    }))
}

/**
 * @summary Upgrade readiness for a target branch: the modules without a build first, then by title.
 * @param {Object[]} mods installedModules() of every repository
 * @param {String} branch
 * @returns {Object} {ready, total, rows: [{title, installed, version (null: no build)}]}
 */
export function readiness(mods, branch) {
    const rows = mods.map(m => ({title: String(m.title), installed: m.installed, version: m.availability[branch] || null}))
        .sort((a, b) => (!!a.version - !!b.version) || a.title.localeCompare(b.title));

    return {ready: rows.filter(row => row.version).length, total: rows.length, rows}
}

/**
 * @summary The branch the upgrade readiness opens with: the first one that is not the current branch.
 * @param {String[]} branches sorted
 * @param {String|null} goVersion
 * @returns {String|null}
 */
export function defaultTargetBranch(branches, goVersion) {
    return branches.find(branch => !isCurrentBranch(goVersion, branch)) ?? branches[0] ?? null
}
