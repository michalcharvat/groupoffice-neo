#!/usr/bin/env node
// coreMemberDiff.mjs: member-by-member diff of the ExtJS core classes that docs/neo-core-map.md marks
// done or partial against their neo counterparts. docs/neo-core-member-diff.md is judged by hand from
// its output; rerun after core changes and compare the candidate lists.
//
// usage: node buildScripts/coreMemberDiff.mjs [--json out.json] [--md out.md] [--only <ExtJS file substring>]
//        node buildScripts/coreMemberDiff.mjs --merge <sync merge> | --range A..B [--md out.md] [--json out.json]
//        node buildScripts/coreMemberDiff.mjs --selftest
//
// The map rows come from the ExtJS sections and the GOUI sections (`## GOUI \`goui/script\``,
// `## GOUI \`groupoffice-core/script\``) of docs/neo-core-map.md. --merge / --range is the upstream sync mode:
// a port list of what a GroupOffice master range changed (docs/neo-upstream-sync.md, "Member port list").
//
// Per row it lists, from the ExtJS file (and the GOUI code it delegates to through window.groupofficeCore):
//   members  config options / properties and public methods of the class body
//   events   fireEvent() / addEvents()
//   jmap     JMAP method names ("Foo/get") and the JMAP argument keys used (ifInState, calculateTotal, ...)
//   rpc      legacy controller routes (GO.url / url: / GO.request)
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
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

process.removeAllListeners('warning'); // stripTypeScriptTypes is experimental and says so on every call

const NEO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WWW = path.resolve(NEO, '../..');
const ROOT = path.resolve(WWW, '..');
const HOME = os.homedir();
const MAIN = HOME + '/Projects/groupoffice26-neo/www';
const AMD = process.env.AMD_REPO || HOME + '/Projects/groupoffice26-neo-amd';
// worktrees have no node_modules and no goui submodules: fall back to the main checkout (read only)
const firstDir = (...dirs) => dirs.find(d => fs.existsSync(d));
const NODE_BASE = firstDir(NEO + '/node_modules/acorn', MAIN + '/views/neo/node_modules/acorn') ? path.dirname(path.dirname(firstDir(NEO + '/node_modules/acorn', MAIN + '/views/neo/node_modules/acorn'))) : NEO;
const require = createRequire(NODE_BASE + '/package.json');
const acorn = require('acorn');
const GOUI_ROOT = [WWW + '/views/goui', MAIN + '/views/goui'].find(d => fs.existsSync(d + '/goui/script')) ?? WWW + '/views/goui';
const GOUI_DIRS = [WWW + '/views/goui/groupoffice-core/script', MAIN + '/views/goui/groupoffice-core/script']
	.filter(d => fs.existsSync(d) && fs.readdirSync(d).length).slice(0, 1);

const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };

// ---------- parsing ----------
const astCache = new Map();
// label -> source text, for files read from a git revision (range mode)
const virtual = new Map();
// file -> {orig, src}: the TypeScript original (for private/protected) and the parsed text (member slices)
const textCache = new Map();
function parse(file) {
	if (astCache.has(file)) return astCache.get(file);
	let src = null, ast = null, orig = null, exact = true;
	if (virtual.has(file)) src = virtual.get(file);
	else try { src = fs.readFileSync(file, 'utf8'); } catch { /* missing */ }
	orig = src;
	if (src !== null && file.endsWith('.ts')) {
		const {stripTypeScriptTypes} = require('node:module');
		try { src = stripTypeScriptTypes(src); }
		catch { src = require('typescript').transpileModule(src, {compilerOptions: {target: 99, module: 99}}).outputText; exact = false; warnings.push(`transpiled (enum/parameter properties): ${file}: line numbers approximate, private members included`); }
	}
	textCache.set(file, {orig: exact ? orig : null, src});
	if (src !== null) for (const sourceType of ['module', 'script']) {
		try {
			ast = acorn.parse(src, {ecmaVersion: 'latest', sourceType, locations: true, allowReturnOutsideFunction: true, allowHashBang: true, allowAwaitOutsideFunction: true});
			break;
		} catch { /* try next */ }
	}
	if (src !== null && !ast) warnings.push('parse error ' + file);
	astCache.set(file, ast);
	return ast;
}
const warnings = [];
const isNode = v => v && typeof v.type === 'string';
function walk(node, fn, parent) {
	if (!isNode(node) || fn(node, parent) === false) return;
	for (const k in node) {
		if (k === 'loc') continue;
		const v = node[k];
		if (Array.isArray(v)) { for (const c of v) if (isNode(c)) walk(c, fn, node); }
		else if (isNode(v)) walk(v, fn, node);
	}
}
function dotted(e) {
	if (!e) return null;
	if (e.type === 'Identifier') return e.name;
	if (e.type === 'ThisExpression') return 'this';
	if (e.type === 'MemberExpression' && !e.computed) { const o = dotted(e.object); return o && o + '.' + e.property.name; }
	return null;
}
const keyName = p => p.key && (p.key.type === 'Identifier' ? p.key.name : p.key.type === 'Literal' ? String(p.key.value) : p.key.type === 'PrivateIdentifier' ? '#' + p.key.name : null);
const strOf = e => e && (e.type === 'Literal' && typeof e.value === 'string' ? e.value : e.type === 'TemplateLiteral' && e.expressions.length === 0 ? e.quasis[0].value.cooked : null);
const FN = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration']);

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

// ---------- extraction ----------
function collect(file, {classBodies = true, lifecycle = false} = {}) {
	const ast = parse(file);
	const out = {members: new Map(), events: new Map(), jmap: new Map(), args: new Map(), entities: new Map(), rpc: new Map(), keys: new Map(), texts: new Map(), edges: new Map(), strings: new Map(), tokens: new Map(), core: new Set()};
	if (!ast) return out;
	const put = (m, k, line, extra) => { if (k && !m.has(k)) m.set(k, {line, ...extra}); };
	const bodyMembers = (obj, owner) => {
		for (const p of obj.properties) {
			const k = keyName(p);
			if (!k || (!lifecycle && (PLUMBING.has(k) || k.startsWith('_')))) continue;
			const fn = p.value && FN.has(p.value.type) || p.method;
			// range mode compares per class: a file with several classes has several constructors
			const key = lifecycle && owner ? owner + '#' + k : k;
			put(out.members, key, p.loc.start.line, {kind: fn ? 'method' : 'config', owner, text: text.src.slice(p.start, p.end)});
		}
	};
	const text = textCache.get(file);
	const classMembers = (body, owner) => {
		for (const d of body.body) {
			const k = keyName(d);
			if (!k || (!lifecycle && (k === 'constructor' || PLUMBING.has(k) || k.startsWith('_') || k.startsWith('#')))) continue;
			// stripTypeScriptTypes keeps positions: the modifiers before the name are still in the original
			if (!lifecycle && text.orig && /\b(private|protected)\s+(static\s+|readonly\s+|async\s+|override\s+|get\s+|set\s+)*$/.test(text.orig.slice(Math.max(0, d.start - 40), d.start))) continue;
			const fn = d.type === 'MethodDefinition' || (d.value && FN.has(d.value.type));
			const acc = d.kind === 'get' || d.kind === 'set' ? d.kind + ' ' : '';
			put(out.members, lifecycle ? (owner ? owner + '#' : '') + (d.static ? 'static ' : '') + acc + k : k, d.loc.start.line, {kind: fn ? 'method' : 'config', text: text.src.slice(d.start, d.end)});
		}
	};
	walk(ast, (n, parent) => {
		const line = n.loc?.start.line;
		if (n.type === 'Identifier') put(out.tokens, n.name, line);
		if (classBodies && n.type === 'ClassBody' && file.endsWith('.ts')) classMembers(n, parent?.id?.name);
		// namespace objects: go.Jmap = {...}, GO.util.format = {...}
		if (classBodies && n.type === 'AssignmentExpression' && n.right.type === 'ObjectExpression' && /^(go|GO)\./.test(dotted(n.left) ?? '')) bodyMembers(n.right, dotted(n.left));
		if (n.type === 'Property' && keyName(n)) put(out.tokens, keyName(n), line);
		const s = strOf(n);
		if (s !== null) {
			put(out.strings, s, line);
			if (JMAP_METHOD.test(s)) put(out.jmap, s, line);
		}
		if (n.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier' && n.object.name === 'groupofficeCore') out.core.add(n.property.name);
		if (n.type === 'Identifier' && /^(JmapStore|EntityStore|DataSourceStore)$/.test(n.name)) { put(out.jmap, 'Entity/query', line); put(out.jmap, 'Entity/get', line); }
		if (n.type === 'MemberExpression' && !n.computed && /^(groupofficeCore)$/.test(dotted(n.object)?.split('.').pop() ?? '')) out.core.add(n.property.name);
		if (n.type === 'CallExpression') {
			const callee = dotted(n.callee) ?? '';
			// go.Db.store("Note").get(): no dotted name, but the method name is what counts
			const last = n.callee.type === 'MemberExpression' && !n.callee.computed ? n.callee.property.name : callee.split('.').pop();
			const a0 = strOf(n.arguments[0]);
			if (classBodies && /^Ext\.(extend|define|apply|applyIf|override)$/.test(callee)) {
				const obj = n.arguments.findLast?.(a => a.type === 'ObjectExpression');
				const owner = callee === 'Ext.define' ? a0
					: callee === 'Ext.extend' && n.arguments.length === 2 ? (parent?.type === 'AssignmentExpression' ? dotted(parent.left) : parent?.id?.name)
					: dotted(n.arguments[0]);
				if (obj && (callee !== 'Ext.apply' && callee !== 'Ext.applyIf' || /^(go|GO)\./.test(owner ?? ''))) bodyMembers(obj, owner);
			}
			if ((last === 'fireEvent' || last === 'fire') && a0) put(out.events, a0.toLowerCase(), line, {name: a0});
			if (last === 'addEvents') for (const a of n.arguments) {
				if (strOf(a)) put(out.events, strOf(a).toLowerCase(), line, {name: strOf(a)});
				if (a.type === 'ObjectExpression') for (const p of a.properties) keyName(p) && put(out.events, keyName(p).toLowerCase(), line, {name: keyName(p)});
			}
			if (/^(GO\.)?t$/.test(callee) && a0) put(out.texts, a0, line);
			if ((callee === 'GO.url' || last === 'legacy' || last === 'legacyUrl') && a0 && ROUTE.test(a0)) put(out.rpc, a0, line);
			if (/^(go\.Db\.store|jmapds|groupofficeCore\.jmapds|window\.groupofficeCore\.jmapds)$/.test(callee) && a0) put(out.entities, a0, line);
			// entity store calls; neo does them with the jmap client (client.get/set/queryGet) or a JmapStore
			const sc = n.callee.type === 'MemberExpression' && /(entityStore|store|Db\.store\(\))$/.test(src0(n.callee.object)) ? last : null;
			const STORE = {set: 'Entity/set', save: 'Entity/set', destroy: 'Entity/set', get: 'Entity/get', single: 'Entity/get', query: 'Entity/query', getUpdates: 'Entity/changes'};
			if (sc && STORE[sc]) put(out.jmap, STORE[sc], line);
			if (/^client$/.test(dotted(n.callee.object ?? {}) ?? '') && a0 && /^(get|set|queryGet|query)$/.test(last)) { put(out.entities, a0, line); put(out.jmap, {get: 'Entity/get', set: 'Entity/set', queryGet: 'Entity/query', query: 'Entity/query'}[last], line); if (last === 'queryGet') put(out.jmap, 'Entity/get', line); }
			if (/^client$/.test(dotted(n.callee.object ?? {}) ?? '') && a0 && last === 'call' && JMAP_METHOD.test(a0)) put(out.entities, a0.split('/')[0], line);
		}
		// JMAP arguments: keys of the object passed to a request/store call or of a params object
		const jmapObj = n.type === 'CallExpression' && /^(request|jmap|set|get|query|queryGet|call|single|save|legacy|load|reload)$/.test((dotted(n.callee) ?? '').split('.').pop()) ? n.arguments.filter(a => a.type === 'ObjectExpression')
			: n.type === 'Property' && /^(params|baseParams|queryParams|jmapParams)$/.test(keyName(n) ?? '') && n.value.type === 'ObjectExpression' ? [n.value] : [];
		for (const o of jmapObj) for (const p of o.properties) {
			const k = keyName(p);
			if (k && (JMAP_ARGS.includes(k) || k.startsWith('#'))) put(out.args, k, p.loc.start.line);
			if (k === 'params' && p.value?.type === 'ObjectExpression') for (const q of p.value.properties) { const kq = keyName(q); if (kq && (JMAP_ARGS.includes(kq) || kq.startsWith('#'))) put(out.args, kq, q.loc.start.line); }
		}
		if (n.type === 'PropertyDefinition' || n.type === 'Property') {
			const k = keyName(n);
			if ((k === 'entity' || k === 'entityName' || k === 'entityStore') && strOf(n.value) && /^[A-Z]\w+$/.test(strOf(n.value))) put(out.entities, strOf(n.value), line);
		}
		if (n.type === 'Property') {
			const k = keyName(n);
			if (k === 'url' && strOf(n.value) && ROUTE.test(strOf(n.value))) put(out.rpc, strOf(n.value), line);
			if (k === 'method' && strOf(n.value) && JMAP_METHOD.test(strOf(n.value))) put(out.jmap, strOf(n.value), line);
			if (k === 'key' && n.value) {
				const v = n.value.type === 'Literal' ? (KEY_CODES[n.value.value] ?? normKey(n.value.value)) : normKey(n.value.property?.name ?? '');
				if (v) put(out.keys, v, line);
			}
		}
		if (n.type === 'MemberExpression' && !n.computed && /^(e|ev|event|evt|Ext\.EventObject|Ext\.EventManager)$/.test(dotted(n.object) ?? '') && /^[A-Z_0-9]+$/.test(n.property.name)) {
			const v = normKey(n.property.name); if (v) put(out.keys, v, line);
		}
		if (n.type === 'Literal' && typeof n.value === 'string' && parent?.type === 'BinaryExpression' && /==/.test(parent.operator)) {
			const side = parent.left === n ? parent.right : parent.left;
			if (/\.(key|code)$/.test(dotted(side) ?? '')) { const v = normKey(n.value) ?? (KEY_NORM[n.value.toUpperCase()] ? n.value : null) ?? (/^(Enter|Escape|Delete|Backspace|Arrow\w+|Tab|Home|End|Page\w+|F\d+)$/.test(n.value) ? n.value : null); if (v) put(out.keys, v, line); }
		}
		if (n.type === 'SwitchCase' && n.test && strOf(n.test) && /^(Enter|Escape|Delete|Backspace|Arrow\w+|Tab|Home|End|Page\w+|F\d+)$/.test(strOf(n.test))) put(out.keys, strOf(n.test), line);
		if (n.type === 'Property' && parent?.type === 'ObjectExpression' && /^(Enter|Escape|Delete|Backspace|Arrow\w+|Tab|Home|End|PageUp|PageDown|F2|Space)$/.test(keyName(n) ?? '')) put(out.keys, keyName(n), line);
		if ((n.type === 'IfStatement' || n.type === 'ConditionalExpression') && n.test) {
			const src = condText(n.test);
			for (const [cat, re] of Object.entries(EDGE)) if (re.test(src)) put(out.edges, cat, line, {cond: src.slice(0, 80)});
		}
	});
	return out;
}
// callee object as text, for calls on go.Db.store("X") / this.entityStore
function src0(e) {
	if (!e) return '';
	if (e.type === 'CallExpression') return src0(e.callee) + '()';
	return dotted(e) ?? (e.type === 'MemberExpression' ? src0(e.object) + '.' + (e.property.name ?? '') : '');
}
function condText(e) {
	const parts = [];
	walk(e, n => { if (n.type === 'Identifier') parts.push(n.name); if (n.type === 'MemberExpression' && !n.computed) parts.push(dotted(n) ?? n.property.name); if (strOf(n)) parts.push(strOf(n)); });
	return parts.join(' ');
}

// neo class members (static config keys without the trailing _, methods, class fields, exported names)
function neoMembers(file) {
	const ast = parse(file), m = new Map();
	if (!ast) return m;
	const put = (k, line, kind) => { if (k && !m.has(k)) m.set(k, {line, kind}); };
	walk(ast, n => {
		if (n.type === 'ClassBody') for (const d of n.body) {
			const k = keyName(d);
			if (d.type === 'PropertyDefinition' && d.static && k === 'config' && d.value?.type === 'ObjectExpression') {
				for (const p of d.value.properties) { const c = keyName(p); if (c) put(c.replace(/_$/, ''), p.loc.start.line, 'config'); }
			} else if (d.type === 'MethodDefinition' && k) {
				put(k, d.loc.start.line, 'method');
				const hook = k.match(/^(?:after|before)(?:Set|Get)(\w+)$/);
				if (hook) put(hook[1][0].toLowerCase() + hook[1].slice(1), d.loc.start.line, 'config');
			} else if (d.type === 'PropertyDefinition' && k) put(k, d.loc.start.line, 'field');
		}
		if (n.type === 'ExportNamedDeclaration' && n.declaration) {
			const d = n.declaration;
			if (d.id) put(d.id.name, d.loc.start.line, 'export');
			if (d.declarations) for (const v of d.declarations) if (v.id?.name) put(v.id.name, v.loc.start.line, 'export');
		}
		if (n.type === 'ExportNamedDeclaration' && n.declaration?.declarations) for (const v of n.declaration.declarations) {
			if (v.init?.type === 'ObjectExpression') for (const p of v.init.properties) { const c = keyName(p); if (c) put(c, p.loc.start.line, 'export'); }
		}
	});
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

function selftest() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cmd-'));
	try { selftestIn(dir); } finally { fs.rmSync(dir, {recursive: true}); }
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
	const results = readMap().filter(r => !only || r.extFile.includes(only)).map(diffRow);
	if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(results, null, 1));
	const md = toMarkdown(results);
	if (opt('--md')) fs.writeFileSync(opt('--md'), md); else if (!opt('--json')) console.log(md);
	const n = cat => results.reduce((s, r) => s + r.cats[cat].filter(i => i.status !== 'here' && (cat !== 'members' || i.users.length)).length, 0);
	console.error(`${results.length} rows; not here: ` + ['members', 'events', 'jmap', 'entities', 'args', 'rpc', 'keys', 'texts', 'edges'].map(c => `${c} ${n(c)}`).join(', '));
	for (const r of results) if (!r.row.neoFiles.length) console.error('no neo file resolved: map:' + r.row.mapLine + ' ' + r.row.extFile);
	if (warnings.length) console.error(warnings.join('\n'));
}
