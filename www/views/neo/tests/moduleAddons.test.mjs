// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Every main-thread addon name 'WS/…' of the shell and of the module views (core, and sf/amd when their folders are
// mounted under go/modules) points at an addon file that the release build ships and minifies. neo resolves 'WS/<x>'
// to views/neo/src/main/addon/<x>.mjs in both the dev and the release build (Neo.php keeps environment 'development',
// buildScripts/release.mjs keeps the URLs), so a module addon is 'WS/../../../../../go/modules/<pkg>/<module>/views/neo/addon/<Name>'.
// Paths only: the release loading itself (minified, keep_classnames) was checked by hand, docs/neo-core-components.md.
import assert from 'node:assert/strict';
import fs     from 'node:fs';
import path   from 'node:path';

const neo     = path.resolve(import.meta.dirname, '..'),
      www     = path.resolve(neo, '../..'),
      addons  = path.join(neo, 'src/main/addon');

/**
 * The views/neo folders of the shell and of the modules (the globs of buildScripts/release.mjs moduleViewDirs())
 * @returns {String[]}
 */
function viewDirs() {
    const dirs = [path.join(neo, 'apps'), path.join(neo, 'src')];

    for (const [base, depth] of [['modules', 1], ['go/modules', 2], ['promodules', 1]]) {
        let parents = [path.join(www, base)];
        for (let i = 0; i < depth; i++) {
            parents = parents.flatMap(p => fs.existsSync(p)
                ? fs.readdirSync(p, {withFileTypes: true}).filter(e => e.isDirectory()).map(e => path.join(p, e.name))
                : [])
        }
        dirs.push(...parents.map(p => path.join(p, 'views/neo')).filter(p => fs.existsSync(p)))
    }
    return dirs
}

/**
 * Every literal 'WS/<name>' in the .mjs files below the view folders
 * @returns {Object[]} {file, name}
 */
function addonNames() {
    const found = [];

    for (const dir of viewDirs()) {
        for (const entry of fs.readdirSync(dir, {recursive: true, withFileTypes: true})) {
            const file = path.join(entry.parentPath, entry.name);

            if (!entry.isFile() || !file.endsWith('.mjs') || file.includes(`${path.sep}node_modules${path.sep}`)) {
                continue
            }
            for (const [, name] of fs.readFileSync(file, 'utf8').matchAll(/['"`](WS\/[^'"`$\s]+)['"`]/g)) {
                found.push({file: path.relative(www, file), name})
            }
        }
    }
    return found
}

describe('main-thread addons in the release build', () => {
    const names = addonNames();

    it('finds the core and the module addons', () => {
        assert.ok(names.some(n => n.name === 'WS/TabScroll'), 'core WS/TabScroll');
        assert.ok(names.some(n => n.name.startsWith('WS/../')), 'a module addon (community/syncfusion)')
    });

    it('every WS/ name resolves to an addon class inside www that the release build minifies', () => {
        for (const {file, name} of names) {
            // neo.mjs src/Main.mjs importAddonModule(): import(`../../../src/main/addon/${name.substring(3)}.mjs`)
            const target = path.resolve(addons, `${name.substring(3)}.mjs`),
                  rel    = path.relative(www, target);

            assert.ok(fs.existsSync(target), `${file}: ${name} → ${rel} does not exist`);
            assert.ok(!rel.startsWith('..'), `${file}: ${name} leaves www`);
            // the release package moves promodules/* to modules/*, a path into promodules breaks there
            assert.ok(/^(views\/neo\/src\/main\/addon|modules\/[^/]+\/views\/neo|go\/modules\/[^/]+\/[^/]+\/views\/neo)\//.test(rel),
                `${file}: ${name} → ${rel} is not in a folder the release build ships`);
            assert.match(fs.readFileSync(target, 'utf8'), /Neo\.setupClass\(/, `${rel} is no neo class`)
        }
    })
});
