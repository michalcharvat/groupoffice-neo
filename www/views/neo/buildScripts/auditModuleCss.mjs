// Module CSS audit: modules compose core components and don't style their own screens (docs/neo-code-style.md,
// "Modules compose, core styles"). Every rule of a module's views/neo/*.css must be a KEEP of
// module-css-allowlist.json (with its reason), or its sheet is "pending" a sweep card that may only lower its count.
//
// Run from www/views/neo:
//   node buildScripts/auditModuleCss.mjs                       core repo (www/modules = legacy, www/go/modules/community)
//   node buildScripts/auditModuleCss.mjs sf=/path/to/sf-checkout amd=/path/to/amd-checkout
// Exit code 1 when a sheet has a rule the allowlist does not allow.
import fs           from 'node:fs';
import path         from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const allowlistFile = path.resolve(here, '../module-css-allowlist.json');

// at-rules whose body holds declarations or keyframes only: one key, not walked into
const leafAtRule = /^@(keyframes|-webkit-keyframes|font-face|page|property|counter-style|font-feature-values)\b/;

const norm = text => text.replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ').replace(/\s*>\s*/g, ' > ').trim();

/**
 * @summary The rules of a style sheet as keys: the selector, whitespace collapsed; a rule inside @media / @container /
 * @supports / @layer / @scope or nested in a rule (CSS nesting) is "<outer prelude> | <selector>" (the nesting rule
 * itself is a key too, @media etc. are not); @keyframes and @font-face are their prelude; `@import …;` is a key
 * @param {String} css
 * @returns {String[]}
 */
export function cssRules(css) {
    const rules = [],
          key   = (context, prelude) => context ? `${context} | ${prelude}` : prelude,
          walk  = (text, context) => {
              let i = 0;

              while (i < text.length) {
                  const open = text.indexOf('{', i);

                  // statements before the block or at the end (@import …;): keys of their own
                  const statements = text.slice(i, open < 0 ? text.length : open).split(';');

                  statements.slice(0, -1).map(norm).filter(s => s.startsWith('@')).forEach(s => rules.push(key(context, s)));

                  if (open < 0) {
                      break
                  }

                  const prelude = norm(statements.pop());
                  let depth = 1, j = open + 1;

                  while (j < text.length && depth) {
                      depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
                      j++
                  }

                  const body = text.slice(open + 1, j - 1);

                  if (leafAtRule.test(prelude)) {
                      rules.push(key(context, prelude))
                  } else {
                      prelude.startsWith('@') || rules.push(key(context, prelude));
                      body.includes('{') && walk(body, key(context, prelude))
                  }

                  i = j
              }
          };

    walk(css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, s => s.replace(/[{};]/g, '_')), '');

    return rules
}

/**
 * @summary Checks one sheet against the allowlist
 * @param {String} key "<package>/<module>/views/neo/<file>.css"
 * @param {String[]} rules cssRules() of the sheet
 * @param {Object} allowlist {keep: {key: {selector: reason} | {'*': reason}}, pending: {key: {max, reason}}}
 * @returns {Object} {key, rules, kept, unlisted: String[], stale: String[], max, ok}
 */
export function checkSheet(key, rules, allowlist) {
    const keep     = allowlist.keep?.[key] || {},
          whole    = '*' in keep,
          keys     = new Set(Object.keys(keep).map(norm)),
          unlisted = whole ? [] : rules.filter(rule => !keys.has(rule)),
          present  = new Set(rules),
          stale    = whole ? [] : [...keys].filter(rule => !present.has(rule)),
          max      = allowlist.pending?.[key]?.max ?? 0;

    return {key, rules: rules.length, kept: rules.length - unlisted.length, unlisted, stale, max, ok: unlisted.length <= max && !stale.length}
}

/**
 * @summary The module sheets below a package root: <root>/<module>/views/neo/**.css
 * @param {String} pkg package name for the key (legacy, community, sf, amd, …)
 * @param {String} root folder holding the package's modules
 * @returns {Object[]} {key, file}
 */
export function findSheets(pkg, root) {
    const sheets = [],
          walk   = (dir, rel) => {
              for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
                  if (entry.name === 'node_modules' || entry.name.startsWith('.')) {
                      continue
                  }

                  const file = path.join(dir, entry.name);

                  if (entry.isDirectory()) {
                      walk(file, `${rel}/${entry.name}`)
                  } else if (entry.name.endsWith('.css')) {
                      sheets.push({key: `${pkg}${rel}/${entry.name}`, file})
                  }
              }
          };

    for (const module of fs.readdirSync(root, {withFileTypes: true})) {
        const neo = path.join(root, module.name, 'views', 'neo');

        if (module.isDirectory() && !module.name.startsWith('.') && fs.existsSync(neo)) {
            walk(neo, `/${module.name}/views/neo`)
        }
    }

    return sheets
}

/**
 * @returns {Object} package name => root of this repository's module packages; www/go/modules/sf, amd, business, nuw
 * are other repositories (mounted there in a container), audited with their own roots
 */
export function coreRoots() {
    const www = path.resolve(here, '../../..');

    return {legacy: path.join(www, 'modules'), community: path.join(www, 'go', 'modules', 'community')}
}

/**
 * @param {Object} roots package name => folder
 * @param {Object} allowlist
 * @returns {Object[]} checkSheet() results
 */
export function audit(roots, allowlist = JSON.parse(fs.readFileSync(allowlistFile, 'utf8'))) {
    const sheets  = Object.entries(roots).flatMap(([pkg, root]) => findSheets(pkg, root)),
          found   = new Set(sheets.map(s => s.key)),
          // an entry of an audited package whose sheet is gone: a new sheet at that path would inherit it
          missing = [...new Set([...Object.keys(allowlist.keep || {}), ...Object.keys(allowlist.pending || {})])]
              .filter(key => key.split('/')[0] in roots && !found.has(key))
              .map(key => ({key, rules: 0, kept: 0, unlisted: [], stale: [], max: 0, missing: true, ok: false}));

    return sheets.map(({key, file}) => checkSheet(key, cssRules(fs.readFileSync(file, 'utf8')), allowlist)).concat(missing)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const args    = process.argv.slice(2),
          roots   = args.length ? Object.fromEntries(args.map(arg => arg.split('='))) : coreRoots(),
          results = audit(roots);

    for (const r of results) {
        if (r.missing) {
            console.log(`FAIL ${r.key}: in the allowlist, but the sheet is gone (remove its entry)`);
            continue
        }

        console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.key}: ${r.rules} rules, ${r.kept} kept, ${r.unlisted.length} unlisted`
            + (r.max ? ` (pending, max ${r.max})` : '') + (r.stale.length ? `, ${r.stale.length} stale keep` : ''));

        if (!r.ok) {
            r.unlisted.forEach(rule => console.log(`       ${rule}`));
            r.stale.forEach(rule => console.log(`       stale keep: ${rule}`))
        }
    }

    const sum = key => results.reduce((total, r) => total + (key === 'unlisted' ? r.unlisted.length : r[key]), 0);

    console.log(`total: ${results.length} sheets, ${sum('rules')} rules, ${sum('kept')} kept, ${sum('unlisted')} unlisted`);
    process.exitCode = results.every(r => r.ok) ? 0 : 1
}
