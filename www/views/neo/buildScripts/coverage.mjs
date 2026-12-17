#!/usr/bin/env node
/**
 * Test coverage of the neo web client: the mocha unit tests and (with GO_URL) the Playwright e2e specs, both as V8
 * JS coverage, mapped to every neo source file (core `src`, `apps`, the `views/neo` of community, legacy, amd and sf
 * modules) and merged into one report. How to run and read it: docs/neo-test-coverage.md.
 *
 *   npm run coverage                                     # unit tests + report
 *   GO_URL=http://localhost:8030/ npm run coverage       # unit + e2e (every spec) + report
 *   GO_URL=... npm run coverage -- -- notes              # e2e: arguments after `--` go to `playwright test`
 *   npm run coverage -- --report                         # only the report, from coverage/raw
 *   npm run coverage -- --no-unit                        # keep coverage/raw/unit, run only the e2e part
 *
 * Writes `coverage/raw/{unit,e2e}` (V8 JSON), `coverage/report.json` (per file: lines and functions covered by unit,
 * e2e, either; uncovered function names), `coverage/report.md` (per core folder and module) and `coverage/files.md`
 * (per file). `coverage/` is not in git.
 *
 * A line counts as code when it holds a token (comments and blank lines don't), and as covered when the innermost V8
 * block range at its first token ran (V8 starts a method's range at its name, a block's at its `{`). A function is covered when its body ran.
 */
import {spawnSync}    from 'node:child_process';
import fs             from 'node:fs';
import os             from 'node:os';
import path           from 'node:path';
import {fileURLToPath} from 'node:url';
import * as acorn     from 'acorn';

const NEO   = fileURLToPath(new URL('..', import.meta.url)),
	  WWW   = path.resolve(NEO, '../..'),
	  OUT   = path.join(NEO, 'coverage'),
	  RAW   = path.join(OUT, 'raw'),
	  // the amd and sf checkouts that www/go/modules/{amd,sf} stand for (mount points in GO)
	  EXTRA = {
		  amd: path.resolve(process.env.NEO_COVERAGE_AMD || path.join(os.homedir(), 'Projects/groupoffice26-neo-amd')),
		  sf : path.resolve(process.env.NEO_COVERAGE_SF || path.join(os.homedir(), 'Projects/groupoffice26-neo-sf'))
	  },
	  SKIP_DIRS = new Set(['e2e', 'tests', 'test', 'node_modules', 'dist', 'resources', 'buildScripts', '.claude', 'coverage']);

const args = process.argv.slice(2),
	  rest = args.includes('--') ? args.slice(args.indexOf('--') + 1) : [];

if (import.meta.main) {
	// the parts this run measured; an older raw part is read only when asked for (--report, --no-unit), so a unit run
	// never mixes in e2e counts of an older source
	const kinds = args.includes('--report') ? ['unit', 'e2e'] : [args.includes('--no-unit') ? 'unit' : runUnit(),
		process.env.GO_URL ? runE2e(rest) : args.includes('--no-unit') && 'e2e'].filter(Boolean);

	report(kinds)
}

function run(command, commandArgs, env) {
	const {status, signal, error} = spawnSync(command, commandArgs, {cwd: NEO, stdio: 'inherit', env: {...process.env, ...env}});

	// failing tests still give coverage: report it, don't stop, but end with a failure
	if (status !== 0) {
		process.exitCode = 1;
		console.warn(`${command} ${commandArgs.join(' ')} ${error ? `did not start (${error.message})` : signal ?
			`was stopped (${signal})` : `exited with ${status}`}; the report uses what ran`)
	}
}

function runUnit() {
	const dir = path.join(RAW, 'unit');

	fs.rmSync(dir, {recursive: true, force: true});
	run(path.join(WWW, 'node_modules/.bin/mocha'), ['tests/'], {NODE_V8_COVERAGE: dir});
	return 'unit'
}

function runE2e(playwrightArgs) {
	const dir = path.join(RAW, 'e2e');

	fs.rmSync(dir, {recursive: true, force: true});
	run(path.join(NEO, 'node_modules/.bin/playwright'), ['test', '-c', 'e2e/playwright.config.mjs', ...playwrightArgs],
		{NEO_COVERAGE: dir});
	return 'e2e'
}

// ---------------------------------------------------------------------------------------------- sources

/**
 * Every neo source file with its report group: `core/<src folder>`, `core/apps`, `<package>/<module>`.
 * @returns {Map<String, {group: String, kind: String}>} absolute path -> group
 */
function sourceFiles() {
	const files = new Map(),
		  add   = (dir, group, kind) => walk(dir).forEach(file => files.set(file, {group, kind}));

	for (const entry of fs.readdirSync(path.join(NEO, 'src'), {withFileTypes: true})) {
		const full = path.join(NEO, 'src', entry.name);

		entry.isDirectory() ? add(full, `core/${entry.name}`, 'core')
			: entry.name.endsWith('.mjs') && files.set(full, {group: 'core/(src root)', kind: 'core'})
	}

	add(path.join(NEO, 'apps'), 'core/(apps)', 'core');

	const modules = [['community', path.join(WWW, 'go/modules/community')], ['legacy', path.join(WWW, 'modules')],
		['amd', EXTRA.amd], ['sf', EXTRA.sf]];

	for (const [pkg, root] of modules) {
		fs.existsSync(root) && fs.readdirSync(root).forEach(name => {
			const views = path.join(root, name, 'views/neo');

			fs.existsSync(views) && add(views, `${pkg}/${name}`, pkg)
		})
	}

	return files
}

function walk(dir) {
	return fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
		const full = path.join(dir, entry.name);

		if (entry.isDirectory()) {
			return SKIP_DIRS.has(entry.name) ? [] : walk(full)
		}

		return entry.name.endsWith('.mjs') && !entry.name.endsWith('.test.mjs') ? [full] : []
	})
}

/**
 * The source file of a V8 script URL: `file://` from the unit tests (any checkout: matched from `www/` on), `http://`
 * from a GO instance (`/views/neo/…`, `/go/modules/{amd,sf}/…`, `/go/modules/…`, `/modules/…`).
 * @param {String} url
 * @returns {String|null}
 */
export function urlToFile(url) {
	let rel;

	if (url.startsWith('file://')) {
		const file = fileURLToPath(url), at = file.lastIndexOf('/www/');

		if (Object.values(EXTRA).some(root => file.startsWith(root + '/'))) {
			return file
		}

		if (at < 0) {
			return null
		}

		rel = file.slice(at + 5)
	} else if (/^https?:/.test(url)) {
		rel = decodeURIComponent(new URL(url).pathname).replace(/^\//, '')
	} else {
		return null
	}

	const extra = rel.match(/^go\/modules\/(amd|sf)\/(.*)$/);

	return extra ? path.join(EXTRA[extra[1]], extra[2]) : path.join(WWW, rel)
}

// ---------------------------------------------------------------------------------------------- per file

/**
 * Code lines (offset of the first token) and functions (body offset, name, line) of a source.
 */
export function analyse(source) {
	const lineStarts = [0];

	for (let i = 0; i < source.length; i++) {
		source[i] === '\n' && lineStarts.push(i + 1)
	}

	const lineOf = offset => {
		let lo = 0, hi = lineStarts.length - 1;

		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1;

			lineStarts[mid] <= offset ? lo = mid : hi = mid - 1
		}

		return lo + 1
	};

	const options = {ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true},
		  lines   = new Map(), // line -> offset of its first token
		  fns     = [];

	for (const token of acorn.tokenizer(source, options)) {
		const line = lineOf(token.start);

		lines.has(line) || lines.set(line, token.start)
	}

	visit(acorn.parse(source, options), null, (node, name) => {
		// the body start, but an arrow's own start when its body is an expression (`x => () => x`: the body is the
		// start of the inner arrow)
		/Function/.test(node.type) && fns.push({at: node.expression ? node.start : node.body.start, name: name || node.id?.name || '(anonymous)',
			line: lineOf(node.start)})
	});

	return {lines, fns}
}

function visit(node, name, fn) {
	fn(node, name);

	for (const [key, value] of Object.entries(node)) {
		if (key === 'type' || !value || typeof value !== 'object') continue;

		const children = Array.isArray(value) ? value : [value];

		for (const child of children) {
			if (!child || typeof child.type !== 'string') continue;

			// the name a function gets from its method, property or variable
			let childName = null;

			if (/Function/.test(child.type)) {
				const holder = node.type === 'MethodDefinition' || node.type === 'Property' || node.type === 'PropertyDefinition'
					? node.key : node.type === 'VariableDeclarator' ? node.id : null;

				childName = holder ? holder.name ?? holder.value ?? null : null
			}

			visit(child, childName, fn)
		}
	}
}

/**
 * Counts at the given offsets: the count of the innermost V8 range around each (none: not run).
 * @param {Object[]} functions V8 `functions` of one script
 * @param {Number[]} offsets sorted
 * @returns {Number[]}
 */
function countsAt(functions, offsets) {
	const counts = new Array(offsets.length).fill(0),
		  ranges = functions.flatMap(f => f.ranges).sort((a, b) => (b.endOffset - b.startOffset) - (a.endOffset - a.startOffset)),
		  lower  = value => {
			  let lo = 0, hi = offsets.length;

			  while (lo < hi) {
				  const mid = (lo + hi) >> 1;

				  offsets[mid] < value ? lo = mid + 1 : hi = mid
			  }

			  return lo
		  };

	// widest first, so an inner range overwrites its outer one
	for (const {startOffset, endOffset, count} of ranges) {
		for (let i = lower(startOffset), end = lower(endOffset); i < end; i++) {
			counts[i] = count
		}
	}

	return counts
}

/**
 * The lines and functions one V8 script covers.
 */
export function covered(info, functions) {
	const offsets = [...new Set([...info.lines.values(), ...info.fns.map(f => f.at)])].sort((a, b) => a - b),
		  counts  = countsAt(functions, offsets),
		  index   = new Map(offsets.map((offset, i) => [offset, counts[i]])),
		  lines   = new Set(),
		  fns     = new Set();

	info.lines.forEach((first, line) => index.get(first) > 0 && lines.add(line));
	info.fns.forEach((f, i) => index.get(f.at) > 0 && fns.add(i));

	return {lines, fns}
}

// ---------------------------------------------------------------------------------------------- report

function readRaw(kind, kinds) {
	const dir = path.join(RAW, kind);

	if (!kinds.includes(kind) || !fs.existsSync(dir)) {
		return null
	}

	const byFile   = new Map(), // file -> [functions, …] of every run
		  minified = new Set();

	for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.json'))) {
		for (const {url, functions} of JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')).result) {
			// a GO instance without debug serves the minified build, whose offsets don't fit the sources
			url?.includes('/build.php/') && minified.add(url.split('/build.php/')[0]);

			const file = url && urlToFile(url);

			if (file) {
				byFile.has(file) || byFile.set(file, []);
				byFile.get(file).push(functions)
			}
		}
	}

	minified.size && console.warn(`${kind}: scripts from the minified build of ${[...minified].join(', ')} left out; ` +
		'measure on an instance with $config[\'debug\'] = true (a go-cards card)');

	return byFile
}

/**
 * The modules (folders with `views/neo`) that import a core group: the usage rank of the core folders.
 */
function coreUsage(files) {
	const users = new Map();

	for (const [file, {group, kind}] of files) {
		if (kind === 'core') continue;

		for (const [, target] of fs.readFileSync(file, 'utf8').matchAll(/views\/neo\/src\/([^'"\s]+)['"]/g)) {
			const core = target.includes('/') ? `core/${target.split('/')[0]}` : 'core/(src root)';

			users.has(core) || users.set(core, new Set());
			users.get(core).add(group)
		}
	}

	return users
}

function report(kinds) {
	const files = sourceFiles(),
		  raw   = {unit: readRaw('unit', kinds), e2e: readRaw('e2e', kinds)},
		  out   = {generated: new Date().toISOString(), sources: {unit: !!raw.unit, e2e: !!raw.e2e}, files: {}},
		  rel   = file => {
			  for (const [pkg, root] of Object.entries(EXTRA)) {
				  if (file.startsWith(root + '/')) return `${pkg}/${path.relative(root, file)}`
			  }

			  return `www/${path.relative(WWW, file)}`
		  };

	if (!raw.unit && !raw.e2e) {
		console.error(`No coverage in ${RAW}: run without --report first`);
		process.exit(1)
	}

	for (const [file, {group, kind}] of files) {
		let info;

		try {
			info = analyse(fs.readFileSync(file, 'utf8'))
		} catch (error) {
			console.warn(`${rel(file)}: not parsed (${error.message}), left out`);
			continue
		}

		const result = {group, kind, lines: info.lines.size, functions: info.fns.length};
		const sets   = {};

		for (const kindName of ['unit', 'e2e']) {
			const lines = new Set(), fns = new Set();

			for (const functions of raw[kindName]?.get(file) || []) {
				const c = covered(info, functions);

				c.lines.forEach(l => lines.add(l));
				c.fns.forEach(f => fns.add(f))
			}

			sets[kindName] = {lines, fns}
		}

		const anyLines = new Set([...sets.unit.lines, ...sets.e2e.lines]),
			  anyFns   = new Set([...sets.unit.fns, ...sets.e2e.fns]);

		Object.assign(result, {
			unitLines: sets.unit.lines.size, e2eLines: sets.e2e.lines.size, anyLines: anyLines.size,
			unitFunctions: sets.unit.fns.size, e2eFunctions: sets.e2e.fns.size, anyFunctions: anyFns.size,
			uncoveredFunctions: info.fns.filter((f, i) => !anyFns.has(i)).map(f => `${f.name}:${f.line}`)
		});

		out.files[rel(file)] = result
	}

	const usage  = coreUsage(files),
		  groups = new Map();

	for (const [file, r] of Object.entries(out.files)) {
		const g = groups.get(r.group) || {group: r.group, kind: r.kind, files: 0, lines: 0, unitLines: 0, e2eLines: 0,
			anyLines: 0, functions: 0, anyFunctions: 0, loaded: 0};

		for (const key of ['lines', 'unitLines', 'e2eLines', 'anyLines', 'functions', 'anyFunctions']) {
			g[key] += r[key]
		}

		g.files++;
		r.anyLines && g.loaded++;
		groups.set(r.group, g)
	}

	const pct     = (a, b) => b ? `${(100 * a / b).toFixed(1)}` : '–',
		  row     = g => `| ${g.files} | ${g.loaded} | ${g.lines} | ${pct(g.unitLines, g.lines)} | ${pct(g.e2eLines, g.lines)} | ` +
			  `${pct(g.anyLines, g.lines)} | ${pct(g.anyFunctions, g.functions)} |`,
		  head    = '| files | files run | code lines | unit % | e2e % | either % | functions either % |',
		  sep     = '|---|---|---|---|---|---|---|',
		  all     = [...groups.values()],
		  total   = kind => all.filter(g => !kind || g.kind === kind).reduce((t, g) => {
			  for (const key of ['files', 'loaded', 'lines', 'unitLines', 'e2eLines', 'anyLines', 'functions', 'anyFunctions']) {
				  t[key] = (t[key] || 0) + g[key]
			  }

			  return t
		  }, {}),
		  core    = all.filter(g => g.kind === 'core')
			  .map(g => ({...g, users: usage.get(g.group)?.size || 0}))
			  .sort((a, b) => b.users - a.users || b.lines - a.lines),
		  pkgOrder = ['community', 'legacy', 'amd', 'sf'],
		  modules = all.filter(g => g.kind !== 'core')
			  .sort((a, b) => (a.group === 'community/notes' ? -1 : b.group === 'community/notes' ? 1 : 0) ||
				  pkgOrder.indexOf(a.kind) - pkgOrder.indexOf(b.kind) || (b.lines - b.anyLines) - (a.lines - a.anyLines));

	const md = [
		`# neo test coverage`, '',
		`Generated ${out.generated} from ${['unit', 'e2e'].filter(k => raw[k]).join(' + ')} (\`npm run coverage\`, docs/neo-test-coverage.md).`, '',
		'## Totals', '', '| part ' + head, '|---' + sep,
		...['core', 'community', 'legacy', 'amd', 'sf', null].map(k => `| ${k || 'all'} ` + row(total(k))), '',
		'## Core folders (ranked by the number of modules that import them)', '',
		'| rank | folder | modules ' + head, '|---|---|---' + sep,
		...core.map((g, i) => `| ${i + 1} | ${g.group} | ${g.users} ` + row(g)), '',
		'## Modules (notes, then community, legacy, amd, sf; largest uncovered first)', '',
		'| module ' + head, '|---' + sep,
		...modules.map(g => `| ${g.group} ` + row(g)), ''
	];

	const filesMd = ['# neo test coverage per file', '', '| file | code lines | unit % | e2e % | either % | functions either % |',
		'|---|---|---|---|---|---|',
		...Object.entries(out.files).sort(([a], [b]) => a.localeCompare(b)).map(([file, r]) =>
			`| ${file} | ${r.lines} | ${pct(r.unitLines, r.lines)} | ${pct(r.e2eLines, r.lines)} | ${pct(r.anyLines, r.lines)} | ${pct(r.anyFunctions, r.functions)} |`), ''];

	out.groups = Object.fromEntries([...core, ...modules].map(g => [g.group, g]));
	fs.mkdirSync(OUT, {recursive: true});
	fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(out, null, 1));
	fs.writeFileSync(path.join(OUT, 'report.md'), md.join('\n'));
	fs.writeFileSync(path.join(OUT, 'files.md'), filesMd.join('\n'));
	console.log(md.slice(0, 13).join('\n'));
	console.log(`\nWrote ${path.relative(process.cwd(), OUT)}/report.md, files.md, report.json`)
}
