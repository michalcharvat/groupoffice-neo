#!/usr/bin/env node
// coreMemberDiff.mjs: member-by-member diff of the ExtJS core classes that docs/neo-core-map.md marks
// done or partial against their neo counterparts. docs/neo-core-member-diff.md is judged by hand from
// its output; rerun after core changes and compare the candidate lists.
//
// usage: node buildScripts/coreMemberDiff.mjs [--json out.json] [--md out.md] [--only <ExtJS file substring>]
//        node buildScripts/coreMemberDiff.mjs --merge <sync merge> | --range A..B [--md out.md] [--json out.json]
//        node buildScripts/coreMemberDiff.mjs --extract <file>...   what the rules find in a file, as JSON
//        node buildScripts/coreMemberDiff.mjs --selftest            (--update-fixtures rewrites the fixtures' JSON)
//
// The extraction is ast-grep (`ast-grep` on the PATH, or AST_GREP=<binary>) with the rules in
// tools/member-diff/rules, one rule per kind of item; this script runs them, joins the matches and compares.
// How to add a rule: docs/neo-core-member-diff.md, "Extraction rules".
//
// The map rows come from the ExtJS sections and the GOUI sections (`## GOUI \`goui/script\``,
// `## GOUI \`groupoffice-core/script\``) of docs/neo-core-map.md. --merge / --range is the upstream sync mode:
// a port list of what a GroupOffice master range changed (docs/neo-upstream-sync.md, "Member port list").
//
// Per row it lists, from the ExtJS file (and the GOUI code it delegates to through window.groupofficeCore):
//   members  config options / properties and public methods of the class body
//   events   fireEvent() / fire() / addEvents()
//   jmap     JMAP method names ("Foo/get") and the JMAP argument keys used (ifInState, calculateTotal, ...)
//   rpc      legacy controller routes (GO.url / url: / client.legacy)
//   keys     keyboard keys handled
//   texts    t() strings (buttons, menu items, messages)
//   edges    branches on permission level, phone width, empty selection
// and tells for each item whether the neo counterpart has it (here), another neo file has it (elsewhere,
// with file:line) or nothing in neo has it (missing). Matching is by name, so "here" can be a false
// positive (same name, other meaning) and "missing" a false one (renamed): the hand pass decides.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const NEO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WWW = path.resolve(NEO, '../..');
const ROOT = path.resolve(WWW, '..');
const HOME = os.homedir();
const MAIN = HOME + '/Projects/groupoffice26-neo/www';
const AMD = process.env.AMD_REPO || HOME + '/Projects/groupoffice26-neo-amd';
// worktrees have no node_modules and no goui submodules: fall back to the main checkout (read only)
const firstDir = (...dirs) => dirs.find(d => fs.existsSync(d));
// the neo.mjs framework classes a map row names (`neo.mjs:form/field/Hidden.mjs`)
const NODE_BASE = path.dirname(path.dirname(firstDir(NEO + '/node_modules/neo.mjs', MAIN + '/views/neo/node_modules/neo.mjs') ?? NEO + '/node_modules/x'));
const GOUI_ROOT = [WWW + '/views/goui', MAIN + '/views/goui'].find(d => fs.existsSync(d + '/goui/script')) ?? WWW + '/views/goui';
const GOUI_DIRS = [WWW + '/views/goui/groupoffice-core/script', MAIN + '/views/goui/groupoffice-core/script']
	.filter(d => fs.existsSync(d) && fs.readdirSync(d).length).slice(0, 1);

const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };

// ---------- what counts ----------
// ExtJS plumbing that every component has: not a member a module sets because of this class
const PLUMBING = new Set(('constructor initComponent onRender afterRender beforeRender onDestroy destroy beforeDestroy initEvents '
	+ 'onLayout doLayout onResize afterLayout xtype layout layoutConfig border autoScroll autoHeight autoWidth cls ctCls bodyCls '
	+ 'bodyStyle style frame region split margins cmargins width height minWidth minHeight maxWidth maxHeight anchor flex '
	+ 'defaults defaultType items hideMode hideBorders stateEvents applyState getState plain bodyBorder baseCls overCls '
	+ 'boxMinWidth boxMinHeight boxMaxWidth listeners renderTo applyTo autoEl autoShow initValue onBlur onFocus onSelect '
	+ 'onTriggerClick initList onKeyUp onKeyDown afterShow beforeShow onShow onHide afterHide onEnable onDisable '
	+ 'superclass prototype el ownerCt').split(' '));
const JMAP_ARGS = ['ifInState', 'calculateTotal', 'anchor', 'anchorOffset', 'position', 'limit', 'sort', 'filter', 'properties',
	'collapseThreads', 'sinceState', 'maxChanges', 'resultOf', 'accountId', 'ids', 'create', 'update', 'destroy', 'onSuccessDestroyOriginal',
	'fetchAllRecordId', 'calculateHasMore'];
const KEY_NORM = {ENTER: 'Enter', RETURN: 'Enter', ESC: 'Escape', ESCAPE: 'Escape', DELETE: 'Delete', BACKSPACE: 'Backspace',
	UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight', TAB: 'Tab', SPACE: 'Space', ' ': 'Space',
	HOME: 'Home', END: 'End', PAGE_UP: 'PageUp', PAGEUP: 'PageUp', PAGE_DOWN: 'PageDown', PAGEDOWN: 'PageDown', F2: 'F2', F5: 'F5',
	ARROWUP: 'ArrowUp', ARROWDOWN: 'ArrowDown', ARROWLEFT: 'ArrowLeft', ARROWRIGHT: 'ArrowRight', SPACEBAR: 'Space', DEL: 'Delete', INSERT: 'Insert'};
const KEY_CODES = {13: 'Enter', 27: 'Escape', 46: 'Delete', 8: 'Backspace', 38: 'ArrowUp', 40: 'ArrowDown', 37: 'ArrowLeft', 39: 'ArrowRight', 9: 'Tab', 32: 'Space', 113: 'F2'};
const normKey = k => KEY_NORM[String(k).toUpperCase()] ?? (/^[a-z]$/i.test(k) ? k.toUpperCase() : null);
const EDGE = {
	permission: /permissionLevel|PERMISSION_|mayChange|canCreate|canUpdate|isAdmin|hasPermission|userRights|write_permission|manage_permission/,
	phone: /isMobile|isPhone|isNarrow|isTablet|phone|mobile|narrow|screen\.width|innerWidth/i,
	selection: /getSelections|getSelected|selections?\.length|getSelectionModel|selectedRecords|selected.*length|hasSelection/,
};
const JMAP_METHOD = /^[A-Z][A-Za-z]+\/[a-z][A-Za-z]+$/;
const ROUTE = /^[a-z][a-zA-Z0-9]*(\/[a-zA-Z0-9]+){1,3}$/;


// ---------- extraction: ast-grep rules in tools/member-diff/rules ----------
// Every rule extracts one kind of item and names it with metavariables ($K a key, $A a first argument, ...);
// the ctx-* rules mark which objects count (an ExtJS class body, a neo static config, JMAP arguments) as $BODY;
// structure() puts every object-member / class-member into the innermost object or class body around it, and
// they are joined on the object's offset. One `ast-grep scan --json=stream` per batch of files.
const SG = NEO + '/tools/member-diff';
const SG_BIN = process.env.AST_GREP || 'ast-grep';
const warnings = [];
// label -> source text, for files read from a git revision (range mode)
const virtual = new Map();
// file -> its matches in source order, or null when the file does not exist
const matches = new Map();
function scan(files) {
	const todo = [...new Set(files)].filter(f => !matches.has(f));
	if (!todo.length) return;
	const onDisk = new Map();
	let tmp = null;
	try {
		for (const f of todo) {
			matches.set(f, null);
			const src = virtual.has(f) ? virtual.get(f) : fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
			if (src === null) continue;
			matches.set(f, []);
			// a minified vendor bundle (chart.js, xlsx): every match would repeat its huge lines in the JSON, and it has
			// no GroupOffice members, keys or texts anyway. Most of it is in lines over 10,000 characters; one long
			// embedded string in an ordinary file does not count (its members would show as removed in range mode)
			const long = src.split('\n').reduce((n, l) => n + (l.length > 10000 ? l.length : 0), 0);
			if (long > src.length / 2) { warnings.push(`minified, not scanned: ${f}`); continue; }
			if (virtual.has(f)) {
				tmp ??= fs.mkdtempSync(path.join(os.tmpdir(), 'cmd-sg-'));
				// the extension picks the grammar's file glob; the name only has to be unique
				const p = path.join(tmp, onDisk.size + (f.endsWith('.ts') ? '.ts' : '.js'));
				fs.writeFileSync(p, src);
				onDisk.set(p, f);
			} else onDisk.set(f, f);
		}
		// batches of about 4 MB of source: the JSON is some 20 times the source, and a string over 512 MB breaks Node.
		// (No path at all would make ast-grep scan the working directory: empty batches are not run.)
		const batches = [[]];
		let size = 0;
		for (const p of onDisk.keys()) {
			const n = virtual.has(onDisk.get(p)) ? virtual.get(onDisk.get(p)).length : fs.statSync(p).size;
			if (size + n > 4e6 && batches.at(-1).length) { batches.push([]); size = 0; }
			batches.at(-1).push(p);
			size += n;
		}
		for (const batch of batches.filter(b => b.length)) {
			const res = spawnSync(SG_BIN, ['scan', '-c', SG + '/sgconfig.yml', '--json=stream', ...batch], {encoding: 'utf8', maxBuffer: 1 << 30});
			// thrown, not process.exit(): the finally removes the revision files first
			if (res.error || res.status !== 0) throw new Error(`${SG_BIN} scan failed (ast-grep installed? brew install ast-grep): ${res.error?.message ?? res.stderr}`);
			for (const line of res.stdout.split('\n')) if (line) {
				const m = JSON.parse(line), f = onDisk.get(m.file);
				if (!f) throw new Error(`ast-grep reported an unknown file ${m.file}`);
				matches.get(f).push(m);
			}
		}
	} finally { if (tmp) fs.rmSync(tmp, {recursive: true}); }
	for (const f of todo) {
		const ms = matches.get(f);
		ms?.sort((a, b) => off(a) - off(b));
		const err = ms?.find(m => m.ruleId === 'parse-error');
		if (err) warnings.push(`parse error ${f}:${lineOf(err)}: items there may be missing`);
	}
}
const mv = (m, k) => m.metaVariables?.single[k];
const off = n => n.range.byteOffset.start;
const lineOf = n => n.range.start.line + 1;
// the value of a string literal as written: 'it\'s' -> it's (a template literal without substitutions too)
function unquote(t) {
	if (!/^['"`]/.test(t)) return null;
	let s = '';
	const body = t.slice(1, -1);
	for (let i = 0; i < body.length; i++) {
		if (body[i] !== '\\') { s += body[i]; continue; }
		const c = body[++i];
		// \xHH, \uHHHH, \u{H...}: the character ('Caf\u00e9' is the text Café)
		const hex = c === 'x' ? /^[\da-f]{2}/i.exec(body.slice(i + 1)) : c === 'u' ? /^(\{[\da-f]+\}|[\da-f]{4})/i.exec(body.slice(i + 1)) : null;
		if (hex) { s += String.fromCodePoint(parseInt(hex[0].replace(/[{}]/g, ''), 16)); i += hex[0].length; continue; }
		s += {n: '\n', t: '\t', r: '\r', '\n': ''}[c] ?? c;
	}
	return s;
}
// a key as a name: foo, 'foo' -> foo, 13 -> 13, #foo; a computed key [x] has none
const keyName = t => t.startsWith('[') ? null : /^['"`]/.test(t) ? unquote(t) : /^\d/.test(t) ? String(Number(t)) : t;
const dotted = t => /^[\w$]+(\.[\w$]+)*$/.test(t ?? '') ? t : null;
// the source between the start of match m and the start of node n: the modifiers before a class member's name
const before = (m, n) => Buffer.from(m.text).subarray(0, off(n) - off(m)).toString();

// The members of a file by their container: objects (object offset -> [{k, m}]) and classes ([{k, m, name}], m an
// object-member method or a class-member field / parameter property). The container is the innermost object or
// class body around the member: the rules leave `inside` out (see object-member.yml).
const structures = new Map();
function structure(file) {
	if (structures.has(file)) return structures.get(file);
	const ms = matches.get(file) ?? [], end = n => n.range.byteOffset.end;
	const boxes = [];
	for (const m of ms) {
		if (m.ruleId === 'object') boxes.push({start: off(m), end: end(m)});
		if (m.ruleId === 'class') boxes.push({start: off(mv(m, 'B')), end: end(mv(m, 'B')), cls: true, name: mv(m, 'N')?.text});
	}
	boxes.sort((a, b) => a.start - b.start || b.end - a.end);
	const objects = new Map(), classes = [], open = [];
	let i = 0;
	// ms is in source order: open the boxes that start before the member, close the ones that ended
	for (const m of ms) {
		if (m.ruleId !== 'object-member' && m.ruleId !== 'class-member') continue;
		while (i < boxes.length && boxes[i].start <= off(m)) open.push(boxes[i++]);
		while (open.length && open.at(-1).end <= off(m)) open.pop();
		const box = open.at(-1), k = keyName(mv(m, 'K').text);
		if (!box || k === null) continue;
		if (box.cls) classes.push({k, m, name: box.name});
		else if (m.ruleId === 'object-member') (objects.get(box.start) ?? objects.set(box.start, []).get(box.start)).push({k, m});
	}
	const st = {objects, classes};
	structures.set(file, st);
	return st;
}

function collect(file, {classBodies = true, lifecycle = false} = {}) {
	scan([file]);
	const ms = matches.get(file);
	const out = {members: new Map(), events: new Map(), jmap: new Map(), args: new Map(), entities: new Map(), rpc: new Map(), keys: new Map(), texts: new Map(), edges: new Map(), strings: new Map(), tokens: new Map(), core: new Set()};
	if (!ms) return out;
	// items in source order: the first occurrence of a name is the one listed
	const items = [];
	const put = (cat, k, at, line, extra) => { if (k) items.push({cat, k, at, line, extra}); };
	const by = id => ms.filter(m => m.ruleId === id);
	const {objects, classes} = structure(file);
	// the members of the object a ctx-* match names as $BODY
	const membersOf = m => mv(m, 'BODY') ? objects.get(off(mv(m, 'BODY'))) ?? [] : [];
	const bodyMembers = (body, owner) => {
		for (const {k, m} of membersOf(body)) {
			if (!lifecycle && (PLUMBING.has(k) || k.startsWith('_'))) continue;
			// range mode compares per class: a file with several classes has several constructors
			put('members', lifecycle && owner ? owner + '#' + k : k, off(m), lineOf(m), {kind: mv(m, 'FN') ? 'method' : 'config', owner, text: m.text});
		}
	};
	if (classBodies) {
		// the callee starts where the call starts
		const owners = new Map(by('ctx-ext-class-owner').map(m => [off(mv(m, 'C')), dotted(mv(m, 'OWNER').text)]));
		for (const m of by('ctx-ext-class')) {
			// $A: one or two arguments, $A3: three or more
			const callee = 'Ext.' + mv(m, 'F').text, a0 = (mv(m, 'A') ?? mv(m, 'A3')).text;
			const owner = callee === 'Ext.define' ? unquote(a0) : callee === 'Ext.extend' && mv(m, 'A') ? owners.get(off(m)) : dotted(a0);
			if (callee !== 'Ext.apply' && callee !== 'Ext.applyIf' || /^(go|GO)\./.test(owner ?? '')) bodyMembers(m, owner);
		}
		// namespace objects: go.Jmap = {...}, GO.util.format = {...}
		for (const m of by('ctx-namespace')) bodyMembers(m, mv(m, 'OWNER').text);
		if (file.endsWith('.ts')) {
			for (const {k, m, name: owner} of classes) {
				const mods = before(m, mv(m, 'K'));
				if ( (!lifecycle && (k === 'constructor' || PLUMBING.has(k) || k.startsWith('_') || k.startsWith('#')))) continue;
				if (!lifecycle && /\b(private|protected)\b/.test(mods)) continue;
				const acc = /\b(get|set)\s*$/.exec(mods)?.[1];
				put('members', lifecycle ? (owner ? owner + '#' : '') + (/\bstatic\b/.test(mods) ? 'static ' : '') + (acc ? acc + ' ' : '') + k : k, off(m), lineOf(m), {kind: mv(m, 'FN') || mv(m, 'FV') ? 'method' : 'config', text: m.text});
			}
		}
	}
	const STORE = {set: 'Entity/set', save: 'Entity/set', destroy: 'Entity/set', get: 'Entity/get', single: 'Entity/get', query: 'Entity/query', getUpdates: 'Entity/changes'};
	const CLIENT = {get: 'Entity/get', set: 'Entity/set', queryGet: 'Entity/query', query: 'Entity/query'};
	for (const m of ms) {
		const at = off(m), line = lineOf(m), A = mv(m, 'A'), a0 = A ? unquote(A.text) : null;
		switch (m.ruleId) {
			case 'token': put('tokens', unquote(m.text) ?? m.text, at, line); break;
			case 'string': {
				const s = unquote(m.text);
				put('strings', s, at, line);
				if (JMAP_METHOD.test(s)) put('jmap', s, at, line);
				break;
			}
			case 'core-ref': out.core.add(mv(m, 'P').text); break;
			case 'jmap-store-class': put('jmap', 'Entity/query', at, line); put('jmap', 'Entity/get', at, line); break;
			case 'jmap-store-call': put('jmap', STORE[mv(m, 'M').text], at, line); break;
			case 'event-fire': put('events', a0.toLowerCase(), at, line, {name: a0}); break;
			case 'event-add':
				if (a0 !== null) put('events', a0.toLowerCase(), at, line, {name: a0});
				else for (const {k, m: p} of membersOf(m)) put('events', k.toLowerCase(), off(p), lineOf(p), {name: k});
				break;
			case 'text-t': put('texts', a0, at, line); break;
			case 'rpc-url': if (ROUTE.test(a0)) put('rpc', a0, at, line); break;
			case 'entity-property': if (/^[A-Z]\w+$/.test(a0)) put('entities', a0, at, line); break;
			case 'entity-call': {
				const fn = mv(m, 'F').text.split('.').pop();
				if (!mv(m, 'F').text.startsWith('client.')) put('entities', a0, at, line);
				else if (CLIENT[fn]) { put('entities', a0, at, line); put('jmap', CLIENT[fn], at, line); if (fn === 'queryGet') put('jmap', 'Entity/get', at, line); }
				else if (fn === 'call' && JMAP_METHOD.test(a0)) put('entities', a0.split('/')[0], at, line);
				break;
			}
			// JMAP arguments: the known argument keys of an object passed to a request/store call or of a params object
			case 'ctx-jmap-args':
				for (const {k, m: p} of membersOf(m)) if (JMAP_ARGS.includes(k) || k.startsWith('#')) put('args', k, off(p), lineOf(p));
				break;
			case 'key-handler': {
				const form = m.metaVariables.single, v = Object.values(form)[0].text, q = unquote(v);
				let key;
				// a literal as acorn's value: 13, 0x0d and '13' are Enter, 'a' is A; Ext.EventObject.ESC its constant
				const lit = q ?? (/^(0x[\da-f]+|\d+)$/i.test(v) ? String(Number(v)) : null);
				if (form.KEY) key = lit !== null ? KEY_CODES[lit] ?? normKey(lit) : normKey(/\.(\w+)$/.exec(v)?.[1] ?? '');
				else if (form.EV) key = normKey(v);
				else if (form.CMP) key = normKey(q) ?? (KEY_NORM[q.toUpperCase()] ? q : null) ?? (/^(Enter|Escape|Delete|Backspace|Arrow\w+|Tab|Home|End|Page\w+|F\d+)$/.test(q) ? q : null);
				else key = q ?? v; // CASE, MAP: the rule's regex already picked the key names
				put('keys', key, at, line);
				break;
			}
			case 'edge-branch': {
				// an if's condition is the match, its parentheses included; a ternary's is a part of it
				const C = mv(m, 'C').text, cond = (C === m.text ? C.slice(1, -1) : C).replace(/\s+/g, ' ');
				for (const [cat, re] of Object.entries(EDGE)) if (re.test(cond)) put('edges', cat, at, line, {cond: cond.slice(0, 80)});
				break;
			}
		}
	}
	items.sort((a, b) => a.at - b.at);
	for (const {cat, k, line, extra} of items) if (!out[cat].has(k)) out[cat].set(k, {line, ...extra});
	return out;
}

// neo class members (static config keys without the trailing _, methods, class fields, exported names)
function neoMembers(file) {
	scan([file]);
	const ms = matches.get(file), m = new Map();
	if (!ms) return m;
	const items = [];
	const put = (k, at, line, kind) => { if (k) items.push({k, at, line, kind}); };
	const {objects, classes} = structure(file);
	const keysOf = (ctx, kind, strip) => { for (const {k, m: p} of mv(ctx, 'BODY') ? objects.get(off(mv(ctx, 'BODY'))) ?? [] : []) put(strip ? k.replace(/_$/, '') : k, off(p), lineOf(p), kind); };
	// the static config field is a class-member match at the same offset
	const configs = new Map(ms.filter(x => x.ruleId === 'ctx-static-config').map(x => [off(x), x]));
	for (const {k, m: x} of classes) {
		if (configs.has(off(x))) keysOf(configs.get(off(x)), 'config', true);
		// a method; a field holding a function ($FV) stays a field, as neo declares it
		else if (x.ruleId === 'object-member') {
			put(k, off(x), lineOf(x), 'method');
			const hook = k.match(/^(?:after|before)(?:Set|Get)(\w+)$/);
			if (hook) put(hook[1][0].toLowerCase() + hook[1].slice(1), off(x), lineOf(x), 'config');
		} else put(k, off(x), lineOf(x), 'field');
	}
	for (const x of ms.filter(x => x.ruleId === 'export-name')) {
		put(mv(x, 'N').text, off(x), lineOf(x), 'export');
		keysOf(x, 'export');
	}
	items.sort((a, b) => a.at - b.at);
	for (const {k, line, kind} of items) if (!m.has(k)) m.set(k, {line, kind});
	return m;
}

function filesIn(dir, exts, out = []) {
	let ents; try { ents = fs.readdirSync(dir, {withFileTypes: true}); } catch { return out; }
	for (const e of ents) {
		const f = path.join(dir, e.name);
		if (e.isDirectory()) { if (!['node_modules', 'dist', 'tests', 'e2e', 'resources'].includes(e.name)) filesIn(f, exts, out); }
		else if (exts.some(x => e.name.endsWith(x)) && !e.name.endsWith('.d.ts')) out.push(f);
	}
	return out;
}

// ---------- the map ----------
function readMap(all = false) {
	const md = fs.readFileSync(ROOT + '/docs/neo-core-map.md', 'utf8').split('\n');
	const rows = [];
	let base = null;
	md.forEach((line, i) => {
		if (line.startsWith('## `www/go/core/views/extjs3`')) base = WWW + '/go/core/views/extjs3/';
		else if (line.startsWith('## `www/views/Extjs3/javascript`')) base = WWW + '/views/Extjs3/javascript/';
		else if (line.startsWith('## amd `libs/views/extjs3`')) base = AMD + '/';
		else if (line.startsWith('## GOUI `goui/script`')) base = GOUI_ROOT + '/goui/script/';
		else if (line.startsWith('## GOUI `groupoffice-core/script`')) base = GOUI_ROOT + '/groupoffice-core/script/';
		else if (line.startsWith('## ')) base = null;
		if (!base || !line.startsWith('| `')) return;
		const c = line.split('|').map(s => s.trim());
		const status = c[4];
		if (!all && !/^(done|partial)/.test(status)) return;
		const extFile = c[1].replace(/`/g, '');
		const neoFiles = [...c[3].matchAll(/`((?:src|apps)\/[^`]+)`/g)].map(x => x[1].split(' ')[0].replace(/:\d+(-\d+)?$/, ''))
			.flatMap(p => p.endsWith('/') ? filesIn(NEO + '/' + p, ['.mjs']).filter(f => path.dirname(f) === NEO + '/' + p.replace(/\/$/, '')) : [NEO + '/' + p])
			// neo.mjs framework classes (`neo.mjs:form/field/Hidden.mjs`) and module paths (`go/modules/.../views/neo/x.mjs`)
			.concat([...c[3].matchAll(/`neo\.mjs:([^`\s]+?\.mjs)(?::[\d-]+)?`/g)].map(x => NODE_BASE + '/node_modules/neo.mjs/src/' + x[1]))
			.concat([...c[3].matchAll(/`((?:www\/)?(?:go\/modules|modules)\/[^`\s]+?\.mjs)(?::[\d-]+)?`/g)].map(x => WWW + '/' + x[1].replace(/^www\//, '')))
			.concat([...c[3].matchAll(/`GO\.([\w.]+?)(?:\.\w+\(\))?`/g)].map(x => NEO + '/src/' + x[1].replace(/\./g, '/') + '.mjs'))
			.concat([...c[3].matchAll(/`(libs\/views\/neo\/[^`]+\.mjs)`/g)].map(x => AMD + '/' + x[1]))
			.filter((f, i, a) => fs.existsSync(f) && a.indexOf(f) === i);
		// a referenced .mjs that does not resolve (glob, typo, moved file) would silently shrink the neo side.
		// shortcut: counts references against files, so an alias can warn needlessly and a directory can hide one
		const refs = [...c[3].matchAll(/`[^`]*\.mjs[^`]*`/g)].length;
		if (refs > neoFiles.length) warnings.push(`map:${i + 1} ${extFile}: ${refs - neoFiles.length} neo reference(s) not resolved`);
		rows.push({mapLine: i + 1, extFile, extPath: base + extFile, extClass: c[2].replace(/`/g, ''), neo: c[3], status, neoFiles});
	});
	return rows;
}

// ---------- neo-wide index (for "elsewhere") ----------
const neoAll = filesIn(NEO + '/src', ['.mjs']).concat(filesIn(NEO + '/apps', ['.mjs']));
let neoIndex = null;
function index() {
	if (neoIndex) return neoIndex;
	neoIndex = {tokens: new Map(), strings: new Map(), texts: new Map(), events: new Map(), keys: new Map(), rpc: new Map(), jmap: new Map(), args: new Map(), entities: new Map()};
	for (const f of neoAll) {
		const c = collect(f, {classBodies: false});
		for (const k of Object.keys(neoIndex)) for (const [n, v] of c[k]) if (!neoIndex[k].has(n)) neoIndex[k].set(n, rel(f) + ':' + v.line);
	}
	return neoIndex;
}
const rel = f => path.relative(ROOT, f).replace(/^(\.\.\/)+Projects\//, '~/Projects/');

// GOUI code the ExtJS class delegates to (window.groupofficeCore.jmapds -> JmapDataSource.ts)
function gouiFiles(names) {
	if (!GOUI_DIRS.length || !names.size) return [];
	const files = filesIn(GOUI_DIRS[0], ['.ts']), out = new Set();
	for (const name of names) for (const f of files) {
		if (new RegExp(`export\\s+(const|class|function|let)\\s+${name}\\b`).test(fs.readFileSync(f, 'utf8'))) out.add(f);
	}
	return [...out];
}

// ---------- module usage ----------
// A member counts as used by a module when a module ExtJS file names the class (class name or xtype) and
// the member name. shortcut: a module that reaches the class only through a core subclass is not seen.
const MODULE_ROOTS = [WWW + '/go/modules', WWW + '/modules', HOME + '/Projects/groupoffice26-neo-sf', AMD];
let moduleFiles = null;
function modules() {
	if (moduleFiles) return moduleFiles;
	const skip = new Set(['node_modules', 'dist', '.claude', 'worktrees', 'neo', 'vendor', 'build', 'tests', 'e2e', '.git', 'libs']);
	const walkDir = (d, out) => { let es; try { es = fs.readdirSync(d, {withFileTypes: true}); } catch { return out; }
		for (const e of es) { const f = path.join(d, e.name);
			if (e.isDirectory()) { if (!skip.has(e.name) || (e.name === 'libs' && d === AMD)) walkDir(f, out); }
			else if (e.name.endsWith('.js') || (e.name.endsWith('.ts') && !e.name.endsWith('.d.ts') && f.includes('/views/goui/'))) { const st = fs.statSync(f); if (st.size < 400000) out.push({f, src: fs.readFileSync(f, 'utf8')}); } }
		return out; };
	moduleFiles = MODULE_ROOTS.flatMap(r => walkDir(r, []));
	return moduleFiles;
}
function classRefs(extPath, extClass) {
	const src = fs.existsSync(extPath) ? fs.readFileSync(extPath, 'utf8') : '';
	// GOUI: module .ts files that name an export of the file (class, factory function)
	if (extPath.endsWith('.ts')) {
		const names = [...src.matchAll(/export\s+(?:abstract\s+)?(?:class|const|function)\s+(\w+)/g)].map(m => m[1]);
		const re = names.length ? new RegExp(`\\b(${names.join('|')})\\b`) : null;
		return re ? modules().filter(({f, src}) => f.endsWith('.ts') && re.test(src)) : [];
	}
	const names = new Set(extClass.split(/,\s*/).map(n => n.split(' ')[0]).filter(n => /^[\w.]+$/.test(n)));
	for (const m of src.matchAll(/Ext\.reg\(\s*['"]([\w.]+)['"]/g)) names.add(m[1]);
	for (const m of src.matchAll(/^\s*([\w]+(?:\.[\w]+)+)\s*=\s*Ext\.extend/gm)) names.add(m[1]);
	const res = [...names].map(n => n.includes('.') ? new RegExp(n.replace(/\./g, '\\.') + '\\b') : new RegExp(`xtype\\s*:\\s*['"]${n}['"]`));
	return modules().filter(({f, src}) => f !== extPath && res.some(re => re.test(src)));
}
// shortcut: only writes and calls (`name:`, `.name(`, `name =`); a read (if (grid.loadMask)) or an event
// listener (on('saved')) is not counted, so such a member is not listed. Upgrade to an AST scan if gaps slip through.
function moduleUse(users, name) {
	const re = new RegExp(`(\\.|\\b)${name.replace(/[^\w$]/g, '')}\\b\\s*[:(=]`);
	return users.filter(u => re.test(u.src)).map(u => rel(u.f));
}

// ---------- diff ----------
function diffRow(row) {
	const ext = collect(row.extPath);
	// vendor bundles (vis-timeline, xlsx, Autolinker): their keys, texts and branches are not GroupOffice behaviour
	if (/\.min\.js$|Autolinker/.test(row.extPath)) for (const k of ['keys', 'texts', 'edges', 'args', 'events']) ext[k].clear();
	const goui = gouiFiles(ext.core).map(f => ({f, c: collect(f, {classBodies: false})}));
	const neo = row.neoFiles.map(f => ({f, c: collect(f, {classBodies: false}), m: neoMembers(f)}));
	const idx = index();
	const here = (cat, name) => lookup(neo, cat, name);
	const elsewhere = (cat, name) => lookupElsewhere(idx, cat, name);
	return diffItems(row, ext, goui, neo, here, elsewhere);
}

// where the neo counterpart has an item: {at, how} or null
function lookup(neo, cat, name) {
		for (const {f, c, m} of neo) {
			if (cat === 'members') {
				if (m.has(name)) return {at: rel(f) + ':' + m.get(name).line, how: 'declared'};
			} else if (cat === 'texts') {
				const hit = [...c.strings.keys()].find(s => s.toLowerCase() === name.toLowerCase());
				if (hit !== undefined) return {at: rel(f) + ':' + c.strings.get(hit).line};
			} else if (cat === 'jmap' || cat === 'rpc' || cat === 'entities') {
				// a t() text with the entity's name (a dialog title "Mailbox") is not the entity
				if (c[cat].has(name) || (c.strings.has(name) && !(cat === 'entities' && c.texts.has(name)))) return {at: rel(f) + ':' + (c[cat].get(name) ?? c.strings.get(name)).line};
			} else if (cat === 'edges') {
				if (c.edges.has(name)) return {at: rel(f) + ':' + c.edges.get(name).line, cond: c.edges.get(name).cond};
			} else if (c[cat].has(name)) return {at: rel(f) + ':' + c[cat].get(name).line};
		}
		if (cat === 'members') for (const {f, c} of neo) {
			if (c.tokens.has(name) || c.tokens.has(name + '_')) return {at: rel(f) + ':' + (c.tokens.get(name) ?? c.tokens.get(name + '_')).line, how: 'mentioned'};
		}
		return null;
}
function lookupElsewhere(idx, cat, name) {
		if (cat === 'members') return idx.tokens.get(name) ?? idx.tokens.get(name + '_') ?? null;
		if (cat === 'texts') return idx.strings.get(name) ?? null;
		// shortcut: the t() rule is index-wide here (one t('Note') hides a 'Note' elsewhere); only the "elsewhere" hint suffers
		if (cat === 'jmap' || cat === 'rpc' || cat === 'entities') return idx[cat].get(name) ?? (cat === 'entities' && idx.texts.has(name) ? null : idx.strings.get(name)) ?? null;
		if (cat === 'edges' || cat === 'events') return null; // per class: a same-named event or branch elsewhere says nothing
		return idx[cat].get(name) ?? null;
}
function diffItems(row, ext, goui, neo, here, elsewhere) {
	const users = classRefs(row.extPath, row.extClass);
	const res = {row, goui: goui.map(g => rel(g.f)), moduleFiles: users.length, cats: {}};
	for (const cat of ['members', 'events', 'jmap', 'entities', 'args', 'rpc', 'keys', 'texts', 'edges']) {
		const items = [];
		const add = (src, from) => { for (const [name, v] of src[cat]) {
			if (items.some(i => i.name === name)) continue;
			const h = here(cat, name);
			items.push({name, from, line: v.line, kind: v.kind, cond: v.cond, status: h ? 'here' : (elsewhere(cat, name) ? 'elsewhere' : 'missing'), at: h?.at ?? elsewhere(cat, name), how: h?.how, neoCond: h?.cond,
				users: cat === 'members' && !(h && h.how) ? moduleUse(users, name) : undefined});
		} };
		add(ext, rel(row.extPath));
		// GOUI internals are not members a module sets: only what reaches the server or the user
		if (!['members', 'texts', 'edges'].includes(cat)) for (const g of goui) add(g.c, rel(g.f));
		res.cats[cat] = items;
	}
	return res;
}

function toMarkdown(results) {
	const lines = ['# coreMemberDiff output (generated, do not edit)', '', `Generated ${new Date().toISOString().slice(0, 10)} from docs/neo-core-map.md by www/views/neo/buildScripts/coreMemberDiff.mjs.`, ''];
	for (const r of results) {
		// a member no module sets or calls is no gap for a module port; core-internal behaviour shows in the other categories
		const gaps = Object.entries(r.cats).flatMap(([cat, items]) => items.filter(i => i.status !== 'here' && (cat !== 'members' || i.users.length)).map(i => ({cat, ...i})));
		if (!gaps.length) continue;
		lines.push(`## ${r.row.extFile} (${r.row.extClass}) -> ${r.row.neoFiles.map(rel).join(', ') || '(no neo file)'} [map:${r.row.mapLine} ${r.row.status.split(' ')[0]}]`);
		lines.push(`module files naming the class: ${r.moduleFiles}`);
		if (r.goui.length) lines.push(`GOUI: ${r.goui.join(', ')}`);
		for (const g of gaps) lines.push(`- ${g.cat} ${g.kind ?? ''} \`${g.name}\` (${g.from.split('/').pop()}:${g.line}) ${g.status}${g.how ? ' ' + g.how : ''}${g.at ? ' ' + g.at : ''}${g.cond ? ' if: ' + g.cond : ''}${g.users?.length ? ` modules(${g.users.length}): ` + g.users.slice(0, 3).map(u => u.split('/').slice(-4).join('/')).join(', ') : ''}`);
		lines.push('');
	}
	return lines.join('\n');
}

// What the rules extract from a file, as JSON: every category with name -> {line, kind, ...}, and for a neo
// file (.mjs) its neo members. Strings and names (the lookup material) and member texts are left out.
function extract(file) {
	const c = collect(file), res = {};
	for (const [cat, v] of Object.entries(c)) {
		if (cat === 'strings' || cat === 'tokens') continue;
		res[cat] = v instanceof Set ? [...v] : Object.fromEntries([...v].map(([k, {text, ...rest}]) => [k, rest]));
	}
	if (file.endsWith('.mjs')) res.neoMembers = Object.fromEntries(neoMembers(file));
	return res;
}
const FIXTURES = SG + '/fixtures';
const fixtureFiles = () => fs.readdirSync(FIXTURES).filter(f => /\.(js|ts|mjs)$/.test(f)).sort();
const extractFixtures = () => Object.fromEntries(fixtureFiles().map(f => [f, extract(FIXTURES + '/' + f)]));

function selftest() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cmd-'));
	// diffRow indexes every neo file: one batched ast-grep run, not one per file (minutes under load)
	try { scan(neoAll); selftestIn(dir); } finally { fs.rmSync(dir, {recursive: true}); }
	// the rules against the fixtures (one ExtJS, one GOUI, one neo file); after a deliberate rule change rewrite
	// expected.json with --update-fixtures and review its diff
	assert.deepEqual(extractFixtures(), JSON.parse(fs.readFileSync(FIXTURES + '/expected.json', 'utf8')), 'fixtures: tools/member-diff/fixtures/expected.json');
	console.log('selftest passed');
}
function selftestIn(dir) {
	const ext = dir + '/A.js', neo = dir + '/A.mjs';
	fs.writeFileSync(ext, `go.A = Ext.extend(Ext.Panel, {entity: 'Note', initComponent() {}, reload: function() {
		if (this.permissionLevel < go.permissionLevels.write) return;
		this.fireEvent('saved', this); go.Jmap.request({method: 'Note/set', params: {ifInState: 's', '#ids': {}}});
		GO.request({url: 'notes/note/export'}); if (e.getKey() === e.ENTER) {} t("Delete"); }});`);
	fs.writeFileSync(neo, `class A extends Panel { static config = {entity_: null}; reload() { this.fire('saved'); client.set('Note', {}); t('Delete'); } }`);
	const c = collect(ext);
	assert.ok(c.members.has('entity') && c.members.has('reload') && !c.members.has('initComponent'), 'members');
	assert.ok(c.events.has('saved') && c.jmap.has('Note/set') && c.args.has('ifInState') && c.args.has('#ids'), 'events/jmap/args');
	assert.ok(c.rpc.has('notes/note/export') && c.keys.has('Enter') && c.texts.has('Delete') && c.edges.has('permission'), 'rpc/keys/texts/edges');
	const m = neoMembers(neo);
	assert.ok(m.has('entity') && m.has('reload'), 'neo members');
	const r = diffRow({extPath: ext, extFile: 'A.js', extClass: 'go.A', neoFiles: [neo], status: 'done', mapLine: 1});
	const st = (cat, n) => r.cats[cat].find(i => i.name === n)?.status;
	assert.ok(st('members', 'reload') === 'here' && st('events', 'saved') === 'here' && st('texts', 'Delete') === 'here', 'here');
	assert.ok(st('args', 'ifInState') !== 'here' && st('edges', 'permission') === 'missing' && st('keys', 'Enter') !== 'here', 'gaps');
	// GOUI (TypeScript): public members only; jmapds() names an entity
	const ts = dir + '/B.ts';
	fs.writeFileSync(ts, `export class B extends Component { public title: string = ''; private secret = 1; protected hidden() {} constructor() { super(); jmapds("MailBox"); } load(id: string): void {} }`);
	const cb = collect(ts);
	assert.ok(cb.members.has('title') && cb.members.has('load') && !cb.members.has('secret') && !cb.members.has('hidden') && !cb.members.has('constructor'), 'ts members');
	assert.ok(cb.entities.has('MailBox') && collect(ts, {lifecycle: true}).members.has('B#constructor'), 'ts entities, lifecycle');
	// Jmap-style namespace object, two classes in one file, store call through a call receiver
	const ns = dir + '/C.js';
	fs.writeFileSync(ns, `go.Jmap = {request: function() {}}; go.A = Ext.extend(Ext.Panel, {constructor: function() {}}); go.B = Ext.extend(go.A, {constructor: function() { go.Db.store("Note").get([1]); }});`);
	const cn = collect(ns), cl = collect(ns, {lifecycle: true});
	assert.ok(cn.members.has('request') && cn.entities.has('Note') && cn.jmap.has('Entity/get'), 'namespace object, store call');
	assert.ok(cl.members.has('go.A#constructor') && cl.members.has('go.B#constructor'), 'owner-qualified lifecycle members');
	assert.ok(JSON.stringify(lineDelta('a: 1,\nb: 1,', 'a: 1,\nb: 1,\nb: 1,')) === JSON.stringify(['+ b: 1,']), 'lineDelta multiset');

}

// ---------- upstream sync: what a GroupOffice master range changed, member by member ----------
// --range A..B (the upstream side, e.g. <previous sync merge-base>..origin/master) or --merge <sync merge commit>
// (its merge-base with the first parent .. its second parent). Lists, for the classic core, GOUI and module view
// files changed in the range, the members and other items added, changed or removed, each with the neo side.
import {execFileSync} from 'node:child_process';
const git = (dir, ...a) => { try { return execFileSync('git', ['-C', dir, ...a], {encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore']}); } catch { return null; } };
// legacy modules keep their ExtJS at the module root (www/modules/email/EmailComposer.js); other views/ trees
// (views/site assets, views/neo) are not classic UI
const CLASSIC = /^www\/(go\/core\/views\/extjs3\/.*\.js|views\/Extjs3\/javascript\/.*\.js|go\/modules\/[^/]+\/[^/]+\/views\/(extjs3|goui)\/.*\.(js|ts)|modules\/[^/]+\/[^/]+\.js|modules\/[^/]+\/views\/(extjs3|Extjs3|goui)\/.*\.(js|ts))$/;
const SKIP = /\/(node_modules|dist|vendor|lib|libs|language)\/|\.min\.js$|\.d\.ts$/;
const SUBMODULES = {'www/views/goui/goui': 'goui/script/', 'www/views/goui/groupoffice-core': 'groupoffice-core/script/'};

function changedFiles(A, B) {
	const out = [];
	// shortcut: a rename shows as delete + add (--name-only, no -M); fine for a port list, upgrade to --name-status -M if renames get frequent
	const names = git(ROOT, 'diff', '--name-only', A, B);
	if (names === null) { console.error(`git diff ${A} ${B} failed`); process.exit(2); }
	for (const f of names.split('\n').filter(Boolean)) {
		if (CLASSIC.test(f) && !SKIP.test(f)) out.push({path: f, label: f, read: rev => git(ROOT, 'show', `${rev}:${f}`), A, B});
	}
	// GOUI submodules: the pointer moved, so diff inside the submodule (its checkout must have both commits)
	for (const [sub, prefix] of Object.entries(SUBMODULES)) {
		const ptr = rev => (git(ROOT, 'ls-tree', rev, sub) ?? '').split(/\s+/)[2];
		const [a, b] = [ptr(A), ptr(B)];
		if (a === b) continue;
		if (!a || !b) { warnings.push(`${sub}: submodule ${a ? 'removed' : 'added'} in the range, not listed: compare it by hand`); continue; }
		const dir = [ROOT + '/' + sub, MAIN + '/' + sub.replace(/^www\//, '')].find(d => git(d, 'cat-file', '-e', b + '^{commit}') !== null && git(d, 'cat-file', '-e', a + '^{commit}') !== null);
		if (!dir) { warnings.push(`${sub}: commits ${a.slice(0, 10)}..${b.slice(0, 10)} not in a local checkout (git -C <sub> fetch)`); continue; }
		const subNames = git(dir, 'diff', '--name-only', a, b, '--', 'script');
		if (subNames === null) { console.error(`git -C ${dir} diff ${a} ${b} failed`); process.exit(2); }
		for (const f of subNames.split('\n').filter(Boolean)) {
			if (/\.ts$/.test(f) && !SKIP.test(f)) out.push({path: f, label: prefix.split('/')[0] + ':' + f.replace(/^script\//, ''), gouiRel: prefix + f.replace(/^script\//, ''), read: rev => git(dir, 'show', `${rev}:${f}`), A: a, B: b});
		}
	}
	return out;
}

// neo side of a classic file: its map row (core, legacy, GOUI) or the module's views/neo
function neoSideOf(file, rows) {
	const abs = file.gouiRel ? GOUI_ROOT + '/' + file.gouiRel : ROOT + '/' + file.path;
	const row = rows.find(r => r.extPath === abs || (file.gouiRel && r.extPath === WWW + '/views/goui/' + file.gouiRel));
	if (row) return {how: `map:${row.mapLine} ${row.status.split(' ')[0]}`, files: row.neoFiles, status: row.status};
	const mod = file.path.match(/^(www\/go\/modules\/[^/]+\/[^/]+|www\/modules\/[^/]+)\//);
	if (mod) {
		const files = filesIn(ROOT + '/' + mod[1] + '/views/neo', ['.mjs']);
		return {how: files.length ? mod[1] + '/views/neo' : 'module has no views/neo', files};
	}
	return {how: file.gouiRel || /go\/core\/views|views\/Extjs3/.test(file.path) ? 'no row in docs/neo-core-map.md' : 'no neo side', files: []};
}

// the lines of a member that are new or gone (trimmed, at most 4): what to look for on the neo side.
// shortcut: a pure reordering of lines gives no delta (the member still shows as changed), use git diff then
function lineDelta(a = '', b = '') {
	const la = a.split('\n').map(l => l.trim()).filter(Boolean), lb = b.split('\n').map(l => l.trim()).filter(Boolean);
	// multiset difference: a line that also occurs elsewhere in the member still counts once per occurrence
	const minus = (x, y) => { const left = [...y]; return x.filter(l => { const i = left.indexOf(l); if (i < 0) return true; left.splice(i, 1); return false; }); };
	return [...minus(lb, la).map(l => '+ ' + l), ...minus(la, lb).map(l => '- ' + l)].slice(0, 4);
}
const CATS = ['members', 'events', 'jmap', 'entities', 'args', 'rpc', 'keys', 'texts', 'edges'];
function rangeDiff(A, B) {
	const rows = readMapAll();
	const results = [];
	scan([...rows.flatMap(r => r.neoFiles), ...neoAll]);
	for (const file of changedFiles(A, B)) {
		const ext = file.label.endsWith('.ts') || file.path.endsWith('.ts') ? '.ts' : '.js';
		const before = file.read(file.A), after = file.read(file.B);
		const la = `@${file.A}/${file.label}${ext}`, lb = `@${file.B}/${file.label}${ext}`;
		if (before !== null) virtual.set(la, before);
		if (after !== null) virtual.set(lb, after);
		const ca = before !== null ? collect(la, {lifecycle: true}) : null, cb = after !== null ? collect(lb, {lifecycle: true}) : null;
		const side = neoSideOf(file, rows);
		const neo = side.files.map(f => ({f, c: collect(f, {classBodies: false}), m: neoMembers(f)}));
		const items = [];
		for (const cat of CATS) {
			const a = ca?.[cat] ?? new Map(), b = cb?.[cat] ?? new Map();
			for (const [name, v] of b) {
				const old = a.get(name);
				const change = !old ? 'added' : (cat === 'members' && old.text !== v.text ? 'changed' : null);
				if (change) items.push({cat, name, change, kind: v.kind, line: v.line, delta: change === 'changed' ? lineDelta(old.text, v.text) : null});
			}
			for (const [name, v] of a) if (!b.has(name)) items.push({cat, name, change: 'removed', kind: v.kind, line: v.line, old: true});
		}
		// a changed file the extractor explains with no item (an edit inside a private helper, a renamed call): still a to-do
		if (!items.length && before !== after) items.push({cat: 'file', name: '(edits)', change: before === null ? 'added' : after === null ? 'removed' : 'changed', line: 1, unexplained: true});
		for (const i of items) {
			const bare = i.cat === 'members' ? i.name.split('#').pop().replace(/^(static |get |set )+/, '') : i.name;
			const h = side.files.length && !i.unexplained ? lookup(neo, i.cat, bare) : null;
			i.at = h?.at;
			i.status = /^not needed/.test(side.status ?? '') ? 'not needed (map: not needed)'
				: !side.files.length ? (side.how === 'module has no views/neo' ? 'not needed (no neo views)' : 'check: ' + side.how)
				: i.unexplained ? 'check: changed, no member-level item (read the diff)'
				: i.change === 'removed' ? (h ? 'removed upstream, neo still has it: check' : 'removed upstream, not in neo: nothing to do')
				: i.unexplained ? 'check: changed, no member-level item (read the diff)'
				// a name that only occurs in some neo file of the module (other.reload()) proves nothing
				: h?.how === 'mentioned' ? 'in neo by name only: check'
				: h ? (i.change === 'changed' ? 'in neo: check the change' : 'already in neo')
				// a lifecycle method has no same-named neo member: what changed inside it is the item
				: i.cat === 'members' && (PLUMBING.has(bare) || bare === 'constructor') ? 'check the change (lifecycle method)'
				// neo ported the member under another name (or inlined it): its changed lines are the to-do
				: i.change === 'changed' ? 'check the change (no same-named neo member)' : 'needs a neo port';
		}
		results.push({file, side, items, added: before === null, deleted: after === null});
	}
	return results;
}
// all map rows, not only done/partial: the sync also needs to know a file is "not needed"
function readMapAll() { return readMap(true); }

function rangeMarkdown(A, B, results) {
	const lines = [`# Upstream sync port list ${A}..${B}`, '', 'Generated by www/views/neo/buildScripts/coreMemberDiff.mjs; tick an item when neo has it or it is judged not needed. "needs a neo port" items become cards (fix with a test).', ''];
	const group = st => /^needs/.test(st) ? 'needs' : /^already/.test(st) ? 'already' : /^(not needed|removed upstream, not)/.test(st) ? 'nothing' : 'check';
	const n = g => results.reduce((t, r) => t + r.items.filter(i => group(i.status) === g).length, 0);
	lines.push(`Files: ${results.length}; needs a neo port: ${n('needs')}; check: ${n('check')}; already in neo: ${n('already')}; nothing to do: ${n('nothing')}.`, '');
	for (const r of results) {
		if (!r.items.length) continue;
		const src = r.file.gouiRel ? r.file.label : r.file.path;
		lines.push(`## ${src}${r.added ? ' (new upstream)' : r.deleted ? ' (deleted upstream)' : ''} → ${r.side.files.length > 3 ? r.side.files.length + ' neo files' : r.side.files.map(rel).join(', ') || '—'} [${r.side.how}]`);
		for (const i of r.items) {
			const done = /^(already|not needed|removed upstream, not)/.test(i.status);
			lines.push(`- [${done ? 'x' : ' '}] ${i.status}: ${i.cat}${i.kind ? ' ' + i.kind : ''} \`${i.name}\` ${i.change} (${src.split('/').pop()}:${i.line} at ${(i.old ? r.file.A : r.file.B).slice(0, 10)})${i.at ? ' — neo ' + i.at : ''}`);
			for (const d of i.delta ?? []) lines.push(`  - \`${d.slice(0, 160).replace(/`/g, "'")}\``);
		}
		lines.push('');
	}
	return lines.join('\n');
}

if (args.includes('--selftest')) selftest();
else if (args.includes('--update-fixtures')) fs.writeFileSync(FIXTURES + '/expected.json', JSON.stringify(extractFixtures(), null, '\t') + '\n');
else if (args.includes('--extract')) console.log(JSON.stringify(Object.fromEntries(args.slice(args.indexOf('--extract') + 1).map(f => [f, extract(path.resolve(f))])), null, '\t'));
else if (opt('--range') || opt('--merge')) {
	let A, B;
	if (opt('--merge')) { const m = opt('--merge'); B = git(ROOT, 'rev-parse', m + '^2')?.trim(); A = B && git(ROOT, 'merge-base', m + '^1', m + '^2')?.trim(); }
	else [A, B] = opt('--range').split('..');
	// a typo must not give an empty, "clean" port list
	for (const r of [A, B]) if (!r || git(ROOT, 'rev-parse', '--verify', '--quiet', r + '^{commit}') === null) { console.error(`cannot resolve revision "${r}"`); process.exit(2); }
	const results = rangeDiff(A, B);
	const md = rangeMarkdown(A.slice(0, 10), B.slice(0, 10), results);
	if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(results.map(r => ({file: r.file.label, neo: r.side, items: r.items})), null, 1));
	if (opt('--md')) fs.writeFileSync(opt('--md'), md); else console.log(md);
	console.error(md.split('\n')[4]);
	if (warnings.length) console.error(warnings.join('\n'));
}
else {
	const only = opt('--only');
	const rows = readMap().filter(r => !only || r.extFile.includes(only));
	// one ast-grep run for everything the rows read (spawning one per file triples the run time)
	scan([...rows.map(r => r.extPath), ...rows.flatMap(r => r.neoFiles), ...neoAll, ...(GOUI_DIRS.length ? filesIn(GOUI_DIRS[0], ['.ts']) : [])]);
	const results = rows.map(diffRow);
	if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(results, null, 1));
	const md = toMarkdown(results);
	if (opt('--md')) fs.writeFileSync(opt('--md'), md); else if (!opt('--json')) console.log(md);
	const n = cat => results.reduce((s, r) => s + r.cats[cat].filter(i => i.status !== 'here' && (cat !== 'members' || i.users.length)).length, 0);
	console.error(`${results.length} rows; not here: ` + ['members', 'events', 'jmap', 'entities', 'args', 'rpc', 'keys', 'texts', 'edges'].map(c => `${c} ${n(c)}`).join(', '));
	for (const r of results) if (!r.row.neoFiles.length) console.error('no neo file resolved: map:' + r.row.mapLine + ' ' + r.row.extFile);
	if (warnings.length) console.error(warnings.join('\n'));
}
