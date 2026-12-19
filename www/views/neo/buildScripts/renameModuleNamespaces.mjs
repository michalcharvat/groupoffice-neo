#!/usr/bin/env node
/**
 * Puts the package in the class names of neo module classes: a module in go/modules/<package>/<module> defines its
 * classes as GO.<package>.<module>.*, so modules of different packages can never define the same className (neo's
 * Neo.setupClass() silently returns the class that loaded first). A legacy module (www/modules/<module>, no package)
 * is package 'legacy': GO.legacy.<module>.*. Core classes (www/views/neo) keep their names. Rule and usage: docs/neo-code-style.md.
 *
 *   node buildScripts/renameModuleNamespaces.mjs [--dry-run] <root>...
 *
 * A root is a repository checkout: the GroupOffice repo, or an amd/sf module repo (both may be given in one run, so
 * references between them are rewritten too). Package and module come from the module's Module.php namespace
 * (go\modules\<package>\<module>), never from a folder name, so a module repo checked out anywhere works; a legacy
 * module (www/modules/<module>, no such namespace) is package 'legacy'.
 *
 * The map holds every class a module defines (`static config = {className: ...}` in its views/neo) under another
 * namespace: GO.<x>.<rest> -> GO.<package>.<module>.<rest> (amd/tasks defines GO.amdtasks.*, which becomes
 * GO.amd.tasks.*). Exact class names are replaced, never a bare namespace prefix: core defines GO.comments.* and
 * GO.dev.* classes of its own. The script then
 *  - rewrites every reference to those names in the .mjs, .md and .scss files of all roots (CHANGELOG*.md files keep
 *    their history), also in specs, docs, sheet comments and neural-link lookups;
 *  - moves each class's theme sheet (resources/scss/<folder>/apps/go/<path>.scss, the path neo derives from the
 *    className) and the partials of a folder all of whose sheets move, and fixes the relative @use/@import paths.
 *
 * Idempotent: classes already named GO.<package>.<module>.* stay. Once renamed, a stale reference GO.<module>.<rest>
 * to such a class (e.g. from a branch merged later) is rewritten as well: inside the module always, elsewhere unless
 * another module or core still defines that old name. A name two modules define (amd/projects and sf/projects), or a module and
 * core, maps per module inside each module's tree and is reported, not rewritten, elsewhere. Inside a module, a
 * computed lookup 'GO.x.view.' + name becomes 'GO.<package>.<module>.view.' when every class below it agrees.
 * Only files git tracks are read and changed (a root outside git: all its files).
 * Refuses (changes nothing) when a new name or a sheet's new path already exists.
 */
import {execFileSync} from 'node:child_process';
import fs   from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const SKIP_DIRS = new Set(['node_modules', 'vendor', 'dist']);

// The class definition: className as the first key of `static config`, after comments if any
const DEFINITION = /static\s+config\s*=\s*\{\s*(?:\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*className\s*:\s*['"]([^'"]+)['"]/g;

/**
 * @summary Every file below `dir`, without dot folders (.git, .claude worktrees), node_modules, vendor, dist and
 * symbolic links (a linked module checkout is given as its own root).
 * @param {String} dir
 * @param {String[]} [out]
 * @returns {String[]}
 */
export function walk(dir, out = []) {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
        const file = path.join(dir, entry.name);

        if (entry.isDirectory()) {
            entry.name.startsWith('.') || SKIP_DIRS.has(entry.name) || walk(file, out)
        } else if (entry.isFile()) {
            out.push(file)
        }
    }

    return out
}

/**
 * @summary The files of a root the script may change: the files git tracks below it when the root is in a git
 * checkout (never ignored or untracked files: test results, local plans, work in progress), else every file `walk`
 * finds. Tracked files get the same exclusions as `walk`.
 * @param {String} root
 * @returns {String[]}
 */
export function rootFiles(root) {
    const git = (...args) => execFileSync('git', ['-C', root, ...args], {encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe']});

    try {
        git('rev-parse', '--git-dir');
    } catch (error) {
        if (error.status === 128) {
            return walk(root) // not a git checkout
        }

        throw error // no git, or a broken one: never fall back to rewriting untracked files
    }

    const real = fs.realpathSync(root);

    return git('ls-files', '-z').split('\0')
        .filter(file => file && !path.dirname(file).split('/').some(part => part.startsWith('.') || SKIP_DIRS.has(part)))
        .map(file => path.join(root, file))
        // deleted in the work tree, a link, or below a folder replaced by a link
        .filter(file => fs.lstatSync(file, {throwIfNoEntry: false})?.isFile() && fs.realpathSync(file) === path.join(real, path.relative(root, file)))
}

/**
 * @summary The classNames a source defines.
 * @param {String} source
 * @returns {String[]}
 */
export function definedClassNames(source) {
    // code samples are no definitions: template literals, comment blocks and line comments go first
    const code = source.replace(/`(?:\\[\s\S]|[^`\\])*`/g, '``').replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');

    // a dotted name, or a namespace ending in a dot ('GO.x.model.' + name); skips placeholders such as '…'
    return [...code.matchAll(DEFINITION)].map(match => match[1]).filter(name => /^[A-Za-z_$][\w$]*(\.[\w$]+)+\.?$/.test(name))
}

/**
 * @summary Package and module of a module's views/neo folder, from the go\modules\<package>\<module> namespace of
 * its Module.php; package 'legacy' for www/modules/<module>; null for a folder that is no module.
 * @param {String} neoDir
 * @returns {{pkg: String, mod: String}|null}
 */
export function moduleOf(neoDir) {
    const moduleDir = path.resolve(neoDir, '..', '..'),
          php   = path.join(moduleDir, 'Module.php'),
          match = fs.existsSync(php) && fs.readFileSync(php, 'utf8').match(/^\s*namespace\s+go\\modules\\(\w+)\\(\w+)\s*;/m),
          parent = path.dirname(moduleDir);

    if (match) {
        return {pkg: match[1], mod: match[2]}
    }

    // a legacy module, www/modules/<module>: package 'legacy', as the ModuleRegistry calls it
    return path.basename(parent) === 'modules' && path.basename(path.dirname(parent)) !== 'go'
        ? {pkg: 'legacy', mod: path.basename(moduleDir)} : null
}

/**
 * @summary The class definitions of the given roots.
 * @param {String[]} roots
 * @returns {{files: String[], definitions: {className: String, file: String, module: Object|null}[]}}
 *   `module` is {pkg, mod, dir} for a class of a module (legacy ones too), null for core classes.
 */
export function scan(roots) {
    const files = roots.flatMap(root => rootFiles(path.resolve(root))),
          modules = new Map(), // views/neo folder -> {pkg, mod, dir}
          definitions = [];

    const moduleOfFile = file => {
        const at = file.lastIndexOf(`${path.sep}views${path.sep}neo${path.sep}`);

        if (at < 0) {
            return null
        }

        const dir = file.substring(0, at) + `${path.sep}views${path.sep}neo`;

        modules.has(dir) || modules.set(dir, moduleOf(dir) && {...moduleOf(dir), dir});

        return modules.get(dir)
    };

    for (const file of files) {
        // test files define stand-ins and fixtures of their own
        if (file.endsWith('.mjs') && !file.includes(`${path.sep}tests${path.sep}`)) {
            definedClassNames(fs.readFileSync(file, 'utf8')).forEach(className =>
                definitions.push({className, file, module: moduleOfFile(file)}))
        }
    }

    return {files, definitions, moduleOfFile}
}

/**
 * @summary The name a module class gets: GO.<x>.<rest> -> GO.<pkg>.<mod>.<rest>; the name itself when it already
 * has the module's namespace.
 * @param {String} className
 * @param {{pkg: String, mod: String}} module
 * @returns {String}
 */
export function packagedName(className, {pkg, mod}) {
    const prefix = `GO.${pkg}.${mod}.`;

    return className.startsWith(prefix) ? className : prefix + className.split('.').slice(2).join('.')
}

/**
 * @summary The theme-map path neo derives from a className (neo.mjs util/Theme.mjs getThemeNamespace()), relative to
 * a theme folder's `apps/go`: GO.community.notes.view.Main -> community/notes/view/Main.
 * @param {String} className
 * @returns {String}
 */
export function themePath(className) {
    const parts = className.split('.').slice(1);

    parts[0] === 'view' && parts.shift();

    return parts.join('/')
}

/**
 * @summary Builds the rename plan of the given roots without changing anything.
 * @param {String[]} roots
 * @returns {{renames: Map, perModule: Map, ownStale: Map, ambiguous: Set, files: String[], moduleOfFile: Function,
 *   errors: String[]}} `renames`: old -> new for references outside a module's own tree, `perModule`: views/neo
 *   folder -> Map old -> new of the module's own classes, `ownStale`: views/neo folder -> Map GO.<mod>.<rest> -> new
 *   of the module's classes renamed earlier, `ambiguous`: old names with no single owner outside its module.
 */
export function plan(roots) {
    const {files, definitions, moduleOfFile} = scan(roots),
          defined    = new Set(definitions.map(d => d.className)),
          // names core code defines: never renamed outside the module that defines them too
          reserved   = new Set(definitions.filter(d => !d.module).map(d => d.className)),
          candidates = new Map(), // old -> Set of new
          perModule  = new Map(),
          ownStale   = new Map(),
          errors     = [];

    const add = (map, key, old, target) => {
        map.has(key) || map.set(key, new Map());
        map.get(key).set(old, target)
    };

    for (const {className, module} of definitions) {
        if (!module) {
            continue
        }

        const target = packagedName(className, module);

        if (target !== className) {
            add(perModule, module.dir, className, target);
            candidates.has(className) || candidates.set(className, new Set());
            candidates.get(className).add(target);
        } else {
            // stale references to a class renamed earlier: GO.<mod>.<rest>; in the module's own tree always
            const old = `GO.${module.mod}.` + className.split('.').slice(3).join('.');

            // elsewhere a candidate like any other: next to a module that still defines it, the name is ambiguous
            add(ownStale, module.dir, old, target);
            candidates.has(old) || candidates.set(old, new Set());
            candidates.get(old).add(target);
        }
    }

    const renames   = new Map(),
          ambiguous = new Set();

    candidates.forEach((targets, old) => targets.size === 1 && !reserved.has(old) ? renames.set(old, [...targets][0]) : ambiguous.add(old));

    // two classes must not end up with one name
    const targets = new Map();

    perModule.forEach(map => map.forEach((target, old) => {
        if (defined.has(target)) {
            errors.push(`${old} -> ${target}: ${target} is already defined`)
        } else if (targets.has(target) && targets.get(target) !== old) {
            errors.push(`${old} and ${targets.get(target)} would both become ${target}`)
        }

        targets.set(target, old)
    }));

    return {renames, perModule, ownStale, ambiguous, reserved, files, moduleOfFile, errors}
}

/**
 * @summary Computed lookups in a module's own code: a string 'GO.x.view.' (followed by `' + name` or `${name}`) of
 * which every renamed class below it gets the same new namespace becomes that namespace ('GO.amd.x.view.').
 * @param {String} text
 * @param {Map<String, String>} map old -> new of the module's classes
 * @returns {String}
 */
export function replacePrefixes(text, map) {
    return text.replace(/(?<=['"`])(GO(?:\.[\w$]+)+\.)(?=['"`]|\$\{)/g, prefix => {
        const news = new Set([...map].filter(([old]) => old.startsWith(prefix))
            .map(([old, target]) => target.endsWith(old.substring(prefix.length)) ? target.substring(0, target.length - old.length + prefix.length) : null));

        return news.size === 1 && !news.has(null) ? [...news][0] : prefix
    })
}

const escape = text => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/**
 * @summary Replaces exact names (not followed or preceded by a name character, so GO.x.view.Main never matches inside
 * GO.x.view.MainPanel) by their new names.
 * @param {String} text
 * @param {Map<String, String>} map
 * @returns {String}
 */
export function replaceNames(text, map) {
    if (!map.size) {
        return text
    }

    const keys = [...map.keys()].sort((a, b) => b.length - a.length),
          // a namespace key ('GO.x.model.') also matches in front of the names below it
          re   = new RegExp(`(?<![\\w$])(?:${keys.map(key => escape(key) + (key.endsWith('.') ? '' : '(?![\\w$])')).join('|')})`, 'g');

    return text.replace(re, name => map.get(name))
}

/**
 * @summary The theme sheet moves of a rename map: for each `resources/scss/<folder>/apps/go` of the roots, the
 * sheet of each renamed class and the partials of a folder all of whose sheets move.
 * @param {String[]} files
 * @param {Map<String, String>} classMap old -> new className
 * @returns {Map<String, String>} old file -> new file
 */
export function sheetMoves(files, classMap) {
    const moves  = new Map(),
          marker = `${path.sep}apps${path.sep}go${path.sep}`,
          sheets = files.filter(file => file.endsWith('.scss') && file.includes(`${path.sep}resources${path.sep}scss${path.sep}`) && file.includes(marker)),
          exists = new Set(sheets);

    const baseOf = file => file.substring(0, file.indexOf(marker) + marker.length);

    for (const base of new Set(sheets.map(baseOf))) {
        classMap.forEach((target, old) => {
            const from = base + themePath(old).split('/').join(path.sep) + '.scss';

            exists.has(from) && moves.set(from, base + themePath(target).split('/').join(path.sep) + '.scss')
        })
    }

    // partials move with their folder when every sheet of the folder (and its subfolders) moves
    const movedDirs = new Map(); // old dir -> new dir

    moves.forEach((to, from) => movedDirs.set(path.dirname(from), path.dirname(to)));

    for (const partial of sheets.filter(file => path.basename(file).startsWith('_') && !moves.has(file))) {
        let dir = path.dirname(partial), rel = '';

        // the nearest folder above the partial that is a moved folder: calendar/field/_attachment follows calendar/
        while (!movedDirs.has(dir) && dir.length > baseOf(partial).length) {
            rel = path.join(path.basename(dir), rel);
            dir = path.dirname(dir)
        }

        const owned = movedDirs.has(dir) && sheets.filter(file => file.startsWith(dir + path.sep) && !path.basename(file).startsWith('_'))
            .every(file => moves.has(file));

        owned && moves.set(partial, path.join(movedDirs.get(dir), rel, path.basename(partial)))
    }

    return moves
}

/**
 * @summary The file a Sass @use/@import path names, tried as Sass does: name.scss, _name.scss, name/_index.scss.
 * @param {String} dir The importing file's folder
 * @param {String} spec The path in the rule
 * @returns {String|null}
 */
function resolveSass(dir, spec) {
    const full = path.resolve(dir, spec),
          bare = full.replace(/\.scss$/, ''),
          tries = [full, full + '.scss', path.join(path.dirname(bare), '_' + path.basename(bare) + '.scss'),
              path.join(full, '_index.scss'), path.join(full, 'index.scss')];

    return tries.find(file => fs.existsSync(file) && fs.statSync(file).isFile()) || null
}

/**
 * @summary A sheet's @use/@forward/@import paths after the moves, for the sheet at its new place.
 * @param {String} source
 * @param {String} oldFile
 * @param {String} newFile
 * @param {Map<String, String>} moves
 * @returns {String}
 */
export function rewriteSassPaths(source, oldFile, newFile, moves) {
    return source.replace(/(@(?:use|forward|import)\s+['"])([^'"]+)(['"])/g, (all, head, spec, tail) => {
        if (/^(sass:|https?:|\/)/.test(spec)) {
            return all
        }

        const target = resolveSass(path.dirname(oldFile), spec);

        if (!target || (oldFile === newFile && !moves.has(target))) {
            return all
        }

        const moved = moves.get(target) || target,
              // keep the rule's form: no extension, no partial underscore unless written, a folder for its _index
              index = /(^|\/)_?index\.scss$/.test(target) && !/index(\.scss)?$/.test(spec),
              name  = path.basename(moved, '.scss').replace(path.basename(spec).startsWith('_') ? '' : /^_/, ''),
              rel   = path.relative(path.dirname(newFile), index ? path.dirname(moved) : path.join(path.dirname(moved), name))
                  .split(path.sep).join('/');

        return head + (rel || '.') + tail
    })
}

/**
 * @summary Runs the rename on the given roots.
 * @param {String[]} roots
 * @param {{dryRun?: Boolean, log?: Function}} [options]
 * @returns {{renames: Number, files: String[], moves: Map<String, String>, ambiguous: String[], errors: String[]}}
 */
export function run(roots, {dryRun = false, log = console.log} = {}) {
    const {renames, perModule, ownStale, ambiguous, reserved, files, moduleOfFile, errors} = plan(roots);

    if (errors.length) {
        return {renames: 0, files: [], moves: new Map(), ambiguous: [...ambiguous], errors}
    }

    // every class name that changes, for the sheets and the docs' sheet paths
    const classMap = new Map(renames);

    // a name two modules define has no single sheet path: such classes are listed per module below
    perModule.forEach(map => map.forEach((target, old) => ambiguous.has(old) || classMap.set(old, target)));

    const moves     = sheetMoves(files, classMap),
          pathMap   = new Map(),
          changed   = [],
          skipped   = new Set(),
          sheets    = files.filter(file => file.endsWith('.scss'));

    // a sheet never overwrites another one (e.g. a branch with an old and an edited new copy): resolve it by hand
    const claims = new Map();

    moves.forEach((to, from) => {
        fs.existsSync(to) && errors.push(`${from} -> ${to}: ${to} exists`);
        claims.has(to) && errors.push(`${from} and ${claims.get(to)} would both move to ${to}`);
        claims.set(to, from)
    });

    if (errors.length) {
        return {renames: 0, files: [], moves: new Map(), ambiguous: [...ambiguous], errors}
    }

    // sheet paths in docs and comments: apps/go/community/calendar/WeekView.scss
    moves.forEach((to, from) => {
        const rel = file => file.substring(file.indexOf(`${path.sep}apps${path.sep}go${path.sep}`) + 1).split(path.sep).join('/');

        pathMap.set(rel(from), rel(to))
    });

    for (const file of files) {
        if (!/\.(mjs|md|scss)$/.test(file) || /^CHANGELOG.*\.md$/i.test(path.basename(file))) {
            continue
        }

        const own    = moduleOfFile(file),
              ownMap = new Map([...(own && ownStale.get(own.dir) || []), ...(own && perModule.get(own.dir) || [])]),
              // core names map to themselves: a namespace key ('GO.x.model.') must not rename them
              map    = new Map([...[...reserved].map(name => [name, name]), ...renames, ...ownMap]),
              source = fs.readFileSync(file, 'utf8');

        ambiguous.forEach(name => {
            map.has(name) || (new RegExp(`(?<![\\w$])${escape(name)}(?![\\w$])`).test(source) && skipped.add(`${name} in ${file}`))
        });

        const result = replacePrefixes(replaceNames(replaceNames(source, map), pathMap), ownMap);

        if (result !== source) {
            changed.push(file);
            dryRun || fs.writeFileSync(file, result)
        }
    }

    // sheets: every path resolved against the tree as it is, then written, then the old files removed
    const results = sheets.map(file => {
        const target = moves.get(file) || file,
              source = fs.readFileSync(file, 'utf8');

        return {file, target, source, result: rewriteSassPaths(source, file, target, moves)}
    });

    for (const {file, target, source, result} of results) {

        if (!dryRun && (result !== source || target !== file)) {
            fs.mkdirSync(path.dirname(target), {recursive: true});
            fs.writeFileSync(target, result)
        }

        result !== source && target === file && !changed.includes(file) && changed.push(file)
    }

    dryRun || moves.forEach((to, from) => [...moves.values()].includes(from) || fs.unlinkSync(from));

    if (!dryRun) {
        // folders the moves emptied
        moves.forEach((to, from) => {
            for (let dir = path.dirname(from); fs.existsSync(dir) && !fs.readdirSync(dir).length; dir = path.dirname(dir)) {
                fs.rmdirSync(dir)
            }
        })
    }

    log(`${dryRun ? '[dry run] ' : ''}${classMap.size + ambiguous.size} class names, ${changed.length} files changed, ${moves.size} sheets moved`);
    classMap.forEach((target, old) => log(`  ${old} -> ${target}`));
    perModule.forEach(map => map.forEach((target, old) => ambiguous.has(old) && log(`  ${old} -> ${target} (in its module)`)));
    changed.forEach(file => log(`  edit ${file}`));
    moves.forEach((to, from) => log(`  move ${from} -> ${to}`));
    skipped.forEach(text => log(`  NOT rewritten (two modules, or a module and core, define it): ${text}`));

    return {renames: classMap.size, files: changed, moves, ambiguous: [...ambiguous], errors}
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
    const args   = process.argv.slice(2),
          dryRun = args.includes('--dry-run'),
          roots  = args.filter(arg => arg !== '--dry-run');

    if (!roots.length) {
        console.error('usage: node renameModuleNamespaces.mjs [--dry-run] <root>...');
        process.exit(2)
    }

    const {errors} = run(roots, {dryRun});

    errors.forEach(error => console.error(`ERROR ${error}`));
    process.exit(errors.length ? 1 : 0)
}
