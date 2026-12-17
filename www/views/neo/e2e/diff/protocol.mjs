#!/usr/bin/env node
/**
 * Protocol view of a runtime-diff run (docs/neo-runtime-diff-core.md): per scenario and client, every request that
 * carries a call on the given entities, with the arguments that make the data layer's protocol (query paging and
 * total, get by ids or result reference, set with ifInState, changes / queryChanges), the answer in short, and the
 * push stream and legacy calls. The runner's diff compares what a client asks; this shows how it asks.
 *
 *   node e2e/diff/protocol.mjs <run dir> [--entities Contact,AddressBook] [--only id,id]
 *
 * Writes `<scenario>/protocol.md` and prints it.
 */
import fs   from 'node:fs';
import path from 'node:path';

const argv     = process.argv.slice(2),
	  opt      = name => { const i = argv.indexOf('--' + name); return i > -1 ? argv[i + 1] : null },
	  dir      = path.resolve(argv[0]),
	  entities = (opt('entities') || 'Contact,AddressBook,Note,NoteBook,Task,TaskList,User,Group,Principal').split(','),
	  only     = opt('only')?.split(',');

const count = v => Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0;

/** one call in short: its protocol arguments */
function callText(method, a = {}) {
	const verb = method.split('/')[1], p = [];
	if (verb === 'query') {
		a.filter && count(a.filter) && p.push('filter ' + JSON.stringify(a.filter));
		a.sort && p.push('sort ' + a.sort.map(s => s.property + (s.isAscending === false ? '↓' : '')).join(','));
		for (const k of ['position', 'limit', 'anchor', 'anchorOffset', 'calculateTotal']) a[k] !== undefined && p.push(k + ' ' + JSON.stringify(a[k]));
	} else if (verb === 'get') {
		p.push(a['#ids'] ? '#ids→' + a['#ids'].resultOf : a.ids === null || a.ids === undefined ? 'ids ALL' : 'ids ' + count(a.ids));
		p.push(a.properties ? 'props ' + a.properties.length : 'props all');
	} else if (verb === 'set') {
		for (const k of ['create', 'update', 'destroy']) count(a[k]) && p.push(k + ' ' + count(a[k]) +
			(k === 'update' ? ' {' + [...new Set(Object.values(a.update).flatMap(Object.keys))].join(',') + '}' : ''));
		p.push(a.ifInState !== undefined ? 'ifInState' : a['#ifInState'] ? '#ifInState→' + a['#ifInState'].resultOf : 'NO ifInState');
	} else if (verb === 'changes' || verb === 'queryChanges') {
		p.push(a.sinceState !== undefined ? 'sinceState' : a.sinceQueryState !== undefined ? 'sinceQueryState' : 'no state');
		a.maxChanges !== undefined && p.push('maxChanges ' + a.maxChanges);
	}
	return method + (p.length ? ' (' + p.join('; ') + ')' : '')
}

/** the answer in short */
function answerText(r) {
	if (!r) return '→ no answer';
	const [name, a] = r;
	if (name === 'error') return '→ ERROR ' + a?.type + (a?.description ? ': ' + String(a.description).slice(0, 80) : '');
	const verb = name.split('/')[1], p = [];
	if (verb === 'query') p.push('ids ' + count(a.ids), ...a.total !== undefined ? ['total ' + a.total] : [], ...a.position ? ['position ' + a.position] : []);
	if (verb === 'get') p.push('list ' + count(a.list), ...count(a.notFound) ? ['notFound ' + count(a.notFound)] : []);
	if (verb === 'set') {
		for (const k of ['created', 'updated', 'destroyed']) count(a[k]) && p.push(k + ' ' + count(a[k]));
		for (const k of ['notCreated', 'notUpdated', 'notDestroyed']) count(a[k]) &&
			p.push(k + ' ' + Object.values(a[k]).map(e => e.type + (e.validationErrors ? ' ' + Object.keys(e.validationErrors).join(',') : '')).join(','));
	}
	if (verb === 'changes' || verb === 'queryChanges') {
		for (const k of ['created', 'updated', 'destroyed', 'added', 'removed']) count(a[k]) && p.push(k + ' ' + count(a[k]));
		a.hasMoreChanges && p.push('hasMore');
		p.length || p.push('none');
	}
	return '→ ' + p.join(', ')
}

/**
 * What the client fetched in the 15 s after a change: from the other session's call the scenario made
 * (`info.pushAt` / `info.hiddenPushAt`), else from the client's own first `/set` on the entities (that request left
 * out): requests, queries, changes calls and entities read by `/get` (repeated reads of one id count each time).
 * Pass `--entities` with the scenario's entity only: the first `/set` of any listed type is the trigger.
 */
function refetch(run) {
	const own = (run.calls || []).find(c => Array.isArray(c.request) && c.request.some(([m]) => entities.includes(m.split('/')[0]) && m.endsWith('/set'))),
		  push = run.info?.hiddenPushAt ?? run.info?.pushAt,
		  from = push ?? own?.t;
	if (!from) return 'Refetch: no change in this scenario';
	const n = {requests: 0, queries: 0, changes: 0, entities: 0},
		  // the capture ends with the scenario: the window may be shorter than 15 s (runs before endedAt: unknown)
		  covered = run.endedAt ? (Math.min(15000, run.endedAt - from) / 1000).toFixed(1) + ' s' : 'unknown, scenario end not recorded';
	for (const c of run.calls) {
		if (c.t < from || c.t > from + 15000 || !Array.isArray(c.request) || (!push && c === own)) continue;
		const xs = c.request.filter(([m]) => entities.includes(m.split('/')[0]) && /\/(get|query|changes|queryChanges)$/.test(m));
		if (!xs.length) continue;
		n.requests++;
		for (const [m, , id] of xs) {
			const a = (Array.isArray(c.response) ? c.response : []).find(r => r[2] === id)?.[1] || {};
			m.endsWith('/query') && n.queries++;
			/\/(changes|queryChanges)$/.test(m) && n.changes++;
			m.endsWith('/get') && (n.entities += count(a.list))
		}
	}
	return `Refetch in 15 s after the ${push ? 'push (from the other session\'s call)' : 'own set (from its request)'}: ${n.requests} requests, ` +
		`${n.queries} queries, ${n.changes} changes / queryChanges, ${n.entities} entities read (window covered: ${covered})`
}

for (const id of fs.readdirSync(dir).filter(f => fs.statSync(path.join(dir, f)).isDirectory()).sort()) {
	if (only && !only.includes(id)) continue;
	const out = [`# ${id}`];
	for (const client of ['classic', 'neo']) {
		const file = path.join(dir, id, client + '.json');
		if (!fs.existsSync(file)) continue;
		const run = JSON.parse(fs.readFileSync(file, 'utf8')), t0 = run.calls?.[0]?.t ?? 0;
		out.push('', `## ${client}`, '', refetch(run));
		for (const c of run.calls || []) {
			const at = '+' + ((c.t - t0) / 1000).toFixed(1) + 's';
			if (!c.url.endsWith('jmap.php')) {
				out.push(`- ${at} ${c.method} ${c.url}${c.stream ? ' (stream)' : ''} ${c.status ?? ''}${c.failed ? ' FAILED ' + c.failed : ''}`);
				continue
			}
			const req = Array.isArray(c.request) ? c.request : [], res = Array.isArray(c.response) ? c.response : [];
			if (!req.some(([m]) => entities.includes(m.split('/')[0]))) continue;
			out.push(`- ${at} request of ${req.length} call(s)${c.failed ? ' FAILED ' + c.failed : ''}`);
			for (const [m, a, cid] of req) {
				if (!entities.includes(m.split('/')[0])) continue;
				out.push(`  - ${cid}: ${callText(m, a)} ${answerText(res.find(r => r[2] === cid))}`)
			}
			const others = req.filter(([m]) => !entities.includes(m.split('/')[0])).map(([m]) => m);
			others.length && out.push(`  - + ${others.length} other: ${[...new Set(others)].join(', ').slice(0, 200)}`)
		}
	}
	const text = out.join('\n') + '\n';
	fs.writeFileSync(path.join(dir, id, 'protocol.md'), text);
	console.log(text)
}
