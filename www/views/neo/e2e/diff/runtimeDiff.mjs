#!/usr/bin/env node
/**
 * Differential run of one module in the classic client (GO 26: ExtJS shell + the module's GOUI) and the neo client,
 * on one GroupOffice instance, so both see the same server and, after each re-seed, the same data
 * (docs/neo-runtime-diff.md).
 *
 * For every scenario of the module's scenario file and each client: re-seed, open a fresh headless browser context,
 * log in, run the scenario's user actions, then record every JMAP call (method, arguments, response), the server
 * state the scenario reads, the URL, the observations the scenario makes and a screenshot. Then compare the two
 * clients: the same "semantic" calls (every call that changes data or is a custom method, and every query's filter
 * and sort, on the module's entities, ids replaced by names) and the same end state and observations = SAME.
 *
 *   node e2e/diff/runtimeDiff.mjs --scenarios <file.mjs> --url http://localhost:8030/ [--out <dir>]
 *        [--only <id,id>] [--clients classic,neo] [--headed]
 *
 * The scenario file (e.g. `go/modules/community/notes/views/neo/e2e/runtimeDiff.scenarios.mjs`) exports
 * `module` (`{name, entities, ignore, equivalent(method, args)}`), `users` (`{admin: 'admin_', user: ''}`: credential prefixes),
 * `seed(ctx)` returning `{names}` (id => readable name per entity), `state(ctx)` and `scenarios`, an array of
 * `{id, title, rows, phone, setup({api, ids}), steps(ctx) or classic(ctx) and neo(ctx), state(ctx)}`: `setup` runs
 * after the seed, before the login; `steps` is one story for both clients (`ctx.client` says which).
 */
import {chromium}    from '@playwright/test';
import fs            from 'node:fs';
import path          from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, i, all) => {
	if (arg.startsWith('--')) {
		pairs.push([arg.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true])
	}
	return pairs
}, []));

if (!args.scenarios) {
	console.error('usage: runtimeDiff.mjs --scenarios <file.mjs> --url http://localhost:8030/ [--out <dir>] [--only a,b] [--clients classic,neo]');
	process.exit(2)
}

if (!args.url) {
	console.error('--url is required: the card instance, e.g. http://localhost:8030/ (the run changes data)');
	process.exit(2)
}

const baseURL = new URL(args.url);

// real credentials, and the seed deletes data: a local card instance only (go-cards 8030-8039), never the dev
// instances :8026 / :8027 or a live one
if (baseURL.hostname !== 'localhost' || !/^803\d$/.test(baseURL.port)) {
	throw new Error(`--url must be a go-cards card, http://localhost:8030-8039/, got ${baseURL}`)
}

const here      = path.dirname(fileURLToPath(import.meta.url)),
	  spec      = await import(pathToFileURL(path.resolve(args.scenarios)).href),
	  outDir    = path.resolve(args.out || path.join(here, '../../test-results/runtime-diff', spec.module.name)),
	  clients   = (args.clients || 'classic,neo').split(','),
	  only      = args.only ? String(args.only).split(',') : null,
	  credFile  = process.env.NEO_CREDENTIALS || path.join(here, '../../test/credentials.local'),
	  credLines = Object.fromEntries(fs.readFileSync(credFile, 'utf8').split('\n')
		  .map(line => line.match(/^\s*([\w.]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2]]));

/**
 * Credentials by prefix from the credentials file, or `{username, password}` given by the scenario file itself
 * (a user the seed creates).
 */
function credentials(who) {
	if (typeof who === 'object') {
		return who
	}
	return {username: credLines[who + 'username'], password: credLines[who + 'password']}
}

// ---------------------------------------------------------------------------------------------------------- API

/**
 * A JMAP session over /api/auth.php (Bearer token), for seeding and reading state outside the browser.
 */
const SECRET = /password|token|secret/i;

/**
 * JSON without secrets: every non-empty string under a key like `password`, `CSRFToken`, `securityToken` becomes
 * `<redacted>`. For error messages and the evidence files (they hold every request and response).
 */
function redacted(value, space) {
	return JSON.stringify(value, (k, v) => typeof v !== 'string' || v === '' ? v : SECRET.test(k) ? '<redacted>'
		// form bodies and query strings of legacy calls: security_token=…, password=…
		: v.replace(/((?:^|[?&])[\w%]*(?:password|token|secret)[\w%]*=)[^&\s]*/gi, '$1<redacted>'), space)
}

async function apiSession(login) {
	const {username, password} = credentials(login),
		  response = await fetch(new URL('api/auth.php', baseURL), {method: 'POST', headers: {'Content-Type': 'application/json'},
			  body: JSON.stringify({username, password})}),
		  session  = await response.json().catch(() => ({}));

	if (!session.accessToken) {
		throw new Error('API login failed for ' + username + ': ' + response.status)
	}

	const headers = {Authorization: 'Bearer ' + session.accessToken, 'Content-Type': 'application/json'};

	return {
		userId: session.userId,
		/**
		 * Sends method calls, throws on an `error` response. Returns the responses' arguments by call id.
		 */
		async call(methodCalls) {
			const res = await fetch(new URL('api/jmap.php', baseURL), {method: 'POST', headers, body: JSON.stringify(methodCalls)}),
				  out = await res.json();

			const failed = out.find?.(([name, a]) => name === 'error' || (a && (a.notCreated || a.notUpdated || a.notDestroyed) &&
				Object.keys({...a.notCreated, ...a.notUpdated, ...a.notDestroyed}).length));

			if (!res.ok || failed) {
				throw new Error('JMAP failed: ' + redacted(methodCalls).slice(0, 300) + ' => ' + redacted(failed || out).slice(0, 600))
			}
			return Object.fromEntries(out.map(([, a, id]) => [id, a]))
		},
		async dispose() {
			await fetch(new URL('api/auth.php', baseURL), {method: 'DELETE', headers}).catch(() => {})
		}
	}
}

// ---------------------------------------------------------------------------------------------------- capture

/**
 * Records JMAP and upload requests of a browser context: the page's own (classic) through Playwright, and those of
 * the neo App SharedWorker through a browser CDP session (Playwright does not report SharedWorker traffic).
 *
 * A request is recorded when it starts and completed when its response body is read; `stop()` waits for open ones
 * (at most 10 s) and reports what stayed open, so a slow last save is never silently missing.
 */
async function startCapture(browser, context, page) {
	const calls  = [],
		  open   = new Set(),
		  // JMAP, uploads, legacy controllers (index.php?r=) and the push stream (sse.php: its start only, it never ends)
		  wanted = url => /\/api\/(jmap|upload|sse)\.php|\/index\.php\?(.*&)?r=/.test(url),
		  parse  = text => { try { return JSON.parse(text) } catch { return text } };

	// one entry per request, filled in when its response (or failure) arrives
	const begin = (url, method, postData) => {
		const entry = {t: Date.now(), url: new URL(url).pathname, method, request: parse(postData), status: null, response: null};
		calls.push(entry);
		// the stream's query names the watched types
		/sse\.php/.test(url) ? Object.assign(entry, {stream: true, query: new URL(url).search}) : open.add(entry);
		// a legacy call's route (index.php?r=…)
		/index\.php/.test(url) && (entry.query = new URL(url).search);
		return entry
	};
	const finish = (entry, status, body, failed) => {
		// a push stream ends when the page goes: not a failure
		if (entry.stream) { entry.status = status; return }
		Object.assign(entry, {status, response: parse(body), ...failed ? {failed} : {}});
		open.delete(entry)
	};

	const pageEntries = new Map();
	context.on('request', request => wanted(request.url()) && pageEntries.set(request, begin(request.url(), request.method(), request.postData())));
	context.on('requestfinished', async request => {
		const entry = pageEntries.get(request);
		if (!entry) return;
		const response = await request.response().catch(() => null),
			  body = await response?.text().then(t => ({t}), e => ({e}));
		finish(entry, response?.status() ?? null, body?.t ?? null, !response ? 'no response' : body.e ? 'body: ' + body.e.message : undefined)
	});
	context.on('requestfailed', request => {
		const entry = pageEntries.get(request);
		entry && finish(entry, null, null, request.failure()?.errorText || 'failed')
	});

	const cdp = await browser.newBrowserCDPSession(),
		  {targetInfo} = await (async () => {
			  const s = await context.newCDPSession(page);
			  try { return await s.send('Target.getTargetInfo') } finally { await s.detach().catch(() => {}) }
		  })(),
		  contextId = targetInfo.browserContextId,
		  sessions = new Map(),   // sessionId => targetId
		  pending = new Map(),    // command id => {resolve, reject, sessionId}
		  requests = new Map();   // sessionId + requestId => entry
	let nextId = 0;

	const send = (sessionId, method, params = {}) => new Promise((resolve, reject) => {
		const id = ++nextId,
			  timer = setTimeout(() => pending.delete(id) && reject(new Error(method + ' timed out')), 10000);
		pending.set(id, {sessionId, resolve: v => (clearTimeout(timer), resolve(v)), reject: e => (clearTimeout(timer), reject(e))});
		cdp.send('Target.sendMessageToTarget', {sessionId, message: JSON.stringify({id, method, params})})
			.catch(e => { pending.delete(id); clearTimeout(timer); reject(e) })
	});

	cdp.on('Target.receivedMessageFromTarget', ({sessionId, message}) => {
		const data = JSON.parse(message);

		if (pending.has(data.id)) {
			const {resolve, reject} = pending.get(data.id);
			pending.delete(data.id);
			return data.error ? reject(new Error(data.error.message)) : resolve(data.result)
		}

		const p = data.params, key = sessionId + p?.requestId;

		if (data.method === 'Network.requestWillBeSent' && wanted(p.request.url)) {
			const entry = begin(p.request.url, p.request.method, p.request.postData);
			requests.set(key, entry);
			if (p.request.postData === undefined && p.request.hasPostData) {
				send(sessionId, 'Network.getRequestPostData', {requestId: p.requestId})
					.then(r => { entry.request = parse(r.postData) }, () => { entry.request = '<post data unreadable>'; entry.failed = 'request body unreadable' })
			}
		} else if (data.method === 'Network.responseReceived' && requests.has(key)) {
			requests.get(key).status = p.response.status
		} else if (data.method === 'Network.loadingFinished' && requests.has(key)) {
			const entry = requests.get(key);
			requests.delete(key);
			send(sessionId, 'Network.getResponseBody', {requestId: p.requestId})
				.then(r => finish(entry, entry.status, r.body), e => finish(entry, entry.status, null, 'body: ' + e.message))
		} else if (data.method === 'Network.loadingFailed' && requests.has(key)) {
			const entry = requests.get(key);
			requests.delete(key);
			finish(entry, entry.status, null, p.errorText || 'failed')
		}
	});

	// a worker gone: its commands will never be answered
	cdp.on('Target.detachedFromTarget', ({sessionId}) => {
		sessions.delete(sessionId);
		for (const [id, c] of pending) {
			if (c.sessionId === sessionId) { pending.delete(id); c.reject(new Error('worker detached')) }
		}
	});

	// SharedWorkers of this context, attached when they appear. Browser-level auto-attach (which could hold a new
	// worker until Network is on) needs flattened sessions, which Playwright's CDP session can't address: a worker
	// started by ctx.goto() can send a first request before its attach is done (shortcut: known race, only after
	// goto(); a missing startup call shows as a classic-only query).
	const attaching = new Set();
	const attach = info => {
		if (info.type !== 'shared_worker' || info.browserContextId !== contextId || [...sessions.values()].includes(info.targetId)) return;
		const done = (async () => {
			const {sessionId} = await cdp.send('Target.attachToTarget', {targetId: info.targetId, flatten: false});
			sessions.set(sessionId, info.targetId);
			await send(sessionId, 'Network.enable', {maxPostDataSize: 1 << 20})
		})().catch(e => calls.push({t: Date.now(), url: '<capture>', failed: 'attach to the worker: ' + e.message}));
		attaching.add(done);
		done.finally(() => attaching.delete(done))
	};

	cdp.on('Target.targetCreated', ({targetInfo: info}) => attach(info));
	await cdp.send('Target.setDiscoverTargets', {discover: true});
	(await cdp.send('Target.getTargets')).targetInfos.forEach(attach);
	await Promise.all([...attaching]);

	return {
		calls,
		/**
		 * Detaches from the SharedWorkers before a page load: an attached session keeps the old worker alive and the
		 * reloaded page then hangs on "Loading..." (neo.mjs `sharedWorkerAppWorker.mjs`). The new worker is attached
		 * when it appears.
		 */
		async pause() {
			await Promise.all([...attaching]);
			for (const sessionId of [...sessions.keys()]) {
				await cdp.send('Target.detachFromTarget', {sessionId}).catch(() => {});
				sessions.delete(sessionId)
			}
		},
		/**
		 * Waits for open requests (at most 10 s) and returns how many stayed open.
		 */
		async stop() {
			const end = Date.now() + 10000;
			await new Promise(resolve => setTimeout(resolve, 500));
			await Promise.all([...attaching]);
			while (open.size && Date.now() < end) {
				await new Promise(resolve => setTimeout(resolve, 200))
			}
			await cdp.detach().catch(() => {});
			return open.size
		}
	}
}

// ---------------------------------------------------------------------------------------------- normalisation

// state tokens differ per run: their presence is kept (`<state>`), their value is not; the rest is dropped
const STATE_KEYS = new Set(['sinceState', 'sinceQueryState', 'ifInState']);
const VOLATILE = new Set(['accountId', 'oldState', 'newState', 'state',
	'queryState', 'calculateTotal', 'position', 'limit', 'anchor', 'anchorOffset', 'createdAt', 'modifiedAt',
	'modifiedBy', 'filesFolderId', 'aclId']);

const USER_KEYS = new Set(['createdBy', 'modifiedBy', 'ownedBy', 'userId']);

/**
 * The entity an id under `key` belongs to: `noteBookId` / `defaultNoteBookId` / `lastNoteBookIds` → NoteBook (the
 * longest entity name in `names` the key ends with), `createdBy` → User, `id` / `ids` → `self` (the method's entity).
 */
function entityOf(key, names, self) {
	if (key === 'id' || key === 'ids' || key === 'destroy' || key === 'update') return self;
	if (USER_KEYS.has(key)) return 'User';

	const m = key.match(/^(.*?)(Id|Ids)$/);
	if (!m || !m[1]) return null;

	const guess = m[1].charAt(0).toUpperCase() + m[1].slice(1);
	return Object.keys(names).filter(e => guess.endsWith(e)).sort((a, b) => b.length - a.length)[0] || guess
}

/**
 * Replaces ids with `<Entity>:<name>` (`names[entity][id]`) and drops volatile keys, so runs with other ids compare.
 * An id of a known entity that is not in `names` becomes `<Entity>:<id?n>`, numbered by first sight per run, so two
 * unknown ids stay apart. JMAP defaults are dropped from sorts
 * (`isAscending: true`) and so is a trailing ascending `id` tie-breaker. Creates are ordered by their payload.
 * @param {*} value
 * @param {Object} names
 * @param {String} [key] the property `value` is the value of
 * @param {String} [self] the entity of the method, for `id`, `ids`, `update` and `destroy`
 */
const unknownIds = new WeakMap();

function normalise(value, names, key = '', self = null) {
	const name = (entity, id) => {
		if (id === null || id === undefined || id === '') return id;
		id = String(id);
		if (names[entity]?.[id] !== undefined) return `${entity}:${names[entity][id]}`;
		if (!entity) return id;
		const seen = unknownIds.get(names) ?? unknownIds.set(names, new Map()).get(names);
		seen.has(entity + ':' + id) || seen.set(entity + ':' + id, seen.size + 1);
		return `${entity}:<id?${seen.get(entity + ':' + id)}>`
	};

	if (key === 'sort' && Array.isArray(value)) {
		const sort = value.map(s => Object.fromEntries(Object.entries(s).filter(([k, v]) => !(k === 'isAscending' && v === true))));
		while (sort.length > 1 && sort.at(-1).property === 'id' && Object.keys(sort.at(-1)).length === 1) sort.pop();
		return sort
	}
	if (Array.isArray(value)) {
		const entity = entityOf(key, names, self);
		return value.map(v => (typeof v === 'string' || typeof v === 'number') && entity ? name(entity, v) : normalise(v, names, key, self))
	}
	if (key === 'create' && value && typeof value === 'object') {
		// client ids of creates are random: number them by payload, so the order of independent creates doesn't count
		return Object.fromEntries(Object.values(value).map(v => JSON.stringify(normalise(v, names, '', self))).sort()
			.map((json, i) => ['#new' + (i + 1), JSON.parse(json)]))
	}
	if (value && typeof value === 'object') {
		const out = {};
		// a custom method naming its entity (User/setActiveItem {entity, id}): the id is one of that entity
		if (typeof value.entity === 'string' && value.id !== undefined && key === '') {
			self = value.entity
		}
		for (const [k, v] of Object.entries(value).sort(([a], [b]) => key === 'create' ? 0 : a.localeCompare(b))) {
			if (VOLATILE.has(k)) continue;
			if (STATE_KEYS.has(k)) { out[k] = '<state>'; continue }
			// classic sends empty create / update / destroy, neo leaves them out
			if (key === '' && ['create', 'update', 'destroy'].includes(k) && (Array.isArray(v) ? !v.length : v && !Object.keys(v).length)) continue;
			let nk = key === 'update' ? name(self, k) : k;
			// two unknown ids in one update: keep both
			while (key === 'update' && nk in out) nk += "'";
			const
				  entity = entityOf(k, names, self);
			if ((typeof v === 'string' || typeof v === 'number') && entity && key !== 'update') {
				out[nk] = name(entity, v)
			} else {
				out[nk] = normalise(v, names, key === 'update' ? '' : k, self)
			}
		}
		return out
	}
	if (typeof value === 'string' && value !== '' && SECRET.test(key)) {
		return '<secret>'
	}
	if (typeof value === 'string' && value.startsWith('{ENCRYPTED}')) {
		return '{ENCRYPTED}<cipher>'
	}
	return value
}

/**
 * A canonical JMAP filter: `{operator: 'AND', conditions: [{a}, {b}]}` → `{a, b}` when no key repeats (26 nests the
 * search text, neo merges it); AND and OR conditions sorted (both commute), recursively. `NOT` keeps its order.
 */
function flattenFilter(filter) {
	if (!filter || typeof filter !== 'object' || Array.isArray(filter)) return filter;
	if (Array.isArray(filter.conditions)) {
		const parts = filter.conditions.map(flattenFilter),
			  keys  = parts.flatMap(p => p && !p.conditions ? Object.keys(p) : [null]);
		if (filter.operator === 'AND' && !keys.includes(null) && new Set(keys).size === keys.length) return Object.assign({}, ...parts);
		const canonical = v => JSON.stringify(v, (k, o) => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b))) : o);
		return {...filter, conditions: filter.operator === 'NOT' ? parts : parts.sort((x, y) => canonical(x).localeCompare(canonical(y)))}
	}
	return filter
}

/**
 * The calls that define behaviour, in order and with repeats: `/set` and custom methods with their arguments and
 * whether they failed (`error`, `notCreated` / `notUpdated` / `notDestroyed`), and `/query` with filter and sort
 * (repeats of a query are counted once: stores reload), restricted to the module's entities. Reads (`/get`,
 * `/changes`) differ by caching and are kept as evidence only.
 */
function semantic(calls, entities, names, client) {
	const out = [], queries = new Set();

	for (const c of calls) {
		if (c.url.endsWith('upload.php')) {
			out.push('upload' + (c.failed || c.status >= 400 ? ' => FAILED' : ''));
			continue
		}
		const responses = Array.isArray(c.response) ? c.response : [];
		for (const [method, a, callId] of Array.isArray(c.request) ? c.request : []) {
			const [entity, verb] = method.split('/');

			if (!entities.includes(entity) || ['get', 'changes', 'queryChanges'].includes(verb)) continue;
			const r = responses.find(x => x[2] === callId),
				  failed = !r ? 'no response' : r[0] === 'error' ? r[1]?.type || 'error'
					  : ['notCreated', 'notUpdated', 'notDestroyed'].filter(k => r[1]?.[k] && Object.keys(r[1][k]).length).join(',');
			if (verb === 'query') {
				// shortcut: a repeated query counts once, so a missing reload after a save is not seen; the end
				// state and the observed grid cover that
				const q = method + ' ' + JSON.stringify(normalise({filter: flattenFilter(a.filter ?? {}), sort: a.sort ?? []}, names, '', entity)) +
					(failed ? ' => FAILED ' + failed : '');
				if (!queries.has(q)) { queries.add(q); out.push(q) }
				continue
			}
			out.push(method + ' ' + JSON.stringify(normalise(spec.module.equivalent?.(method, structuredClone(a), client) ?? a, names, '', entity)) +
				(failed ? ' => FAILED ' + failed : ''))
		}
	}
	return out
}

/**
 * Names the records a trace created (also those deleted again later), from the `/set` responses: `create` key →
 * created id, named by the payload's `name`, else `new <n>`.
 */
function nameCreated(calls, names) {
	let n = 0;
	for (const c of calls) {
		const responses = Array.isArray(c.response) ? c.response : [];
		for (const [method, a, callId] of Array.isArray(c.request) ? c.request : []) {
			const created = responses.find(x => x[2] === callId)?.[1]?.created;
			if (!method.endsWith('/set') || !created) continue;
			const entity = method.split('/')[0];
			names[entity] ??= {};
			for (const [key, rec] of Object.entries(created)) {
				if (rec?.id === undefined || names[entity][rec.id] !== undefined) continue;
				let name = a.create?.[key]?.name ?? 'new ' + (++n);
				// two records of one name stay apart
				while (Object.values(names[entity]).includes(name)) name += ' #2';
				names[entity][rec.id] = name
			}
		}
	}
}

/** the entries of `a` missing in `b`, counting repeats */
function minus(a, b) {
	const rest = [...b];
	return a.filter(x => { const i = rest.indexOf(x); if (i < 0) return true; rest.splice(i, 1); return false })
}

function diffJson(a, b, at = '') {
	const out = [];

	if (JSON.stringify(a) === JSON.stringify(b)) return out;
	if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
		for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
			out.push(...diffJson(a[k], b[k], at ? at + '.' + k : k))
		}
		return out
	}
	return [{at, classic: a, neo: b}]
}

// ---------------------------------------------------------------------------------------------------- clients

const VIEWPORTS = {
	desktop: {viewport: {width: 1600, height: 1000}},
	phone  : {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 2}
};

/**
 * Logs in through the client's own login form. Classic: `?webclient=classic` (this page only), the ExtJS form;
 * neo: the default client. Waits for the client's shell.
 */
async function login(page, client, who) {
	const {username, password} = credentials(who);

	await page.goto(client === 'classic' ? '?webclient=classic' : '?webclient=neo');
	await page.locator('input[name=username]:visible').fill(username);
	await page.locator('input[name=password]:visible').fill(password);
	await page.locator('input[name=password]:visible').press('Enter');

	if (client === 'classic') {
		await page.waitForFunction(() => globalThis.go?.User?.id && globalThis.GO?.mainLayout?.rendered, null, {timeout: 60000})
	} else {
		await page.locator('.go-header-avatar').waitFor({state: 'visible', timeout: 60000})
	}
}

/**
 * Opens a route of the module in the client: classic `?webclient=classic#<route>`, neo `#<route>`.
 */
async function route(page, client, hash) {
	await page.evaluate(h => { location.hash = h }, hash)
}

// ---------------------------------------------------------------------------------------------------------- run

async function runOne(browser, scenario, client, api, dir) {
	const seeded   = await spec.seed({api, credentials}),
		  names    = seeded.names,
		  _        = await scenario.setup?.({api, ids: seeded.ids, names}),
		  form     = scenario.phone ? 'phone' : 'desktop',
		  context  = await browser.newContext({baseURL: baseURL.href, locale: spec.locale || 'en-GB', ...VIEWPORTS[form]}),
		  page     = await context.newPage(),
		  observed = {},
		  shots    = [],
		  errors   = [];

	page.on('pageerror', e => errors.push(String(e.message).slice(0, 300)));
	// native alert/confirm (26's dirty-close question is a window.confirm): answered "Cancel", listed for the scenario
	const dialogs = [];
	page.on('dialog', d => { dialogs.push(d.type() + ': ' + d.message()); d.dismiss().catch(() => {}) });

	const result = {client, form, observed, shots, errors, dialogs};
	let capture;

	try {
		await login(page, client, scenario.user ?? spec.users.user);
		capture = await startCapture(browser, context, page);

		const ctx = {
			client, page, api, names, seeded, form, dialogs,
			ids: seeded.ids,
			route: hash => route(page, client, hash),
			/** a full page load (a link opened in a new load), without the worker capture keeping the old worker */
			async goto(url) {
				result.navigatedAt = Date.now();
				await capture.pause();
				// a fresh document, not a same-document hash change of the login URL
				await page.goto('about:blank');
				await page.goto(url)
			},
			observe(key, value) { observed[key] = value },
			/** recorded in the evidence, not compared (timings, texts whose wording may differ) */
			info(key, value) { (result.info ??= {})[key] = value },
			async shot(label) {
				const file = `${scenario.id}-${client}-${label}.png`;
				await page.screenshot({path: path.join(dir, file)});
				shots.push(file)
			},
			wait: ms => page.waitForTimeout(ms)
		};

		await (scenario[client] || scenario.steps)(ctx);
		await page.waitForTimeout(scenario.settle ?? 800);
		await ctx.shot('end');
		result.url = page.url().replace(baseURL.href, '/');
		result.ok = true
	} catch (e) {
		result.ok = false;
		// the first line and Playwright's "waiting for locator(...)": which control was missing
		result.error = String(e.message || e).split('\n').filter((l, i) => i === 0 || /waiting for|locator resolved/.test(l)).join(' ').slice(0, 600);
		await page.screenshot({path: path.join(dir, `${scenario.id}-${client}-error.png`)}).catch(() => {});
		shots.push(`${scenario.id}-${client}-error.png`)
	}

	try {
		if (capture) {
			// requests still open after the wait: the trace is incomplete, which the verdict reports
			result.captureOpen = await capture.stop();
			// the capture's end: how long after a change the trace still saw requests (protocol.mjs)
			result.endedAt = Date.now();
			result.calls = capture.calls;
		}
		// names first (state() names what is left, the /set responses what was made), then the calls
		result.state = normalise(await (scenario.state || spec.state)({api, names, seeded}), names);
		nameCreated(result.calls || [], names);
		result.semantic = semantic(result.calls || [], spec.module.entities, names, client);
		result.names = names
	} finally {
		await context.close().catch(() => {})
	}
	return result
}

fs.mkdirSync(outDir, {recursive: true});

const browser = await chromium.launch({headless: !args.headed}),
	  results = [];
let admin, user, api;

try {
admin = await apiSession(spec.users.admin);
await spec.prepare?.({api: admin, credentials});
user = await apiSession(spec.users.user);
api = {admin, user};

for (const scenario of spec.scenarios) {
	if (only && !only.includes(scenario.id)) continue;

	const dir = path.join(outDir, scenario.id);
	fs.mkdirSync(dir, {recursive: true});

	const runs = {};
	for (const client of clients) {
		process.stdout.write(`${scenario.id} ${client} ... `);
		runs[client] = await runOne(browser, scenario, client, api, dir);
		console.log(runs[client].ok ? 'ok' : 'FAILED ' + runs[client].error);
		fs.writeFileSync(path.join(dir, client + '.json'), redacted(runs[client], 1))
	}

	const [a, b] = [runs.classic, runs.neo];
	let verdict = 'n/a', diff = null;

	if (a && b) {
		// calls the module classified once for all scenarios (module.ignore: [{call: RegExp, client, reason}]): only
		// in that client's trace; listed, not counted
		const rule        = (c, client) => !c.includes('=> FAILED') && (spec.module.ignore || []).find(r => r.call.test(c) && (!r.client || r.client === client)),
			  extraClassic = minus(a.semantic, b.semantic),
			  extraNeo     = minus(b.semantic, a.semantic),
			  ignored     = [...extraClassic.map(call => ({client: 'classic', call})), ...extraNeo.map(call => ({client: 'neo', call}))]
				  .filter(x => rule(x.call, x.client)).map(x => ({...x, reason: rule(x.call, x.client).reason})),
			  onlyClassic = extraClassic.filter(c => !rule(c, 'classic')),
			  onlyNeo     = extraNeo.filter(c => !rule(c, 'neo')),
			  state       = diffJson(a.state, b.state),
			  observed    = diffJson(a.observed, b.observed),
			  // the same changes in another order (queries left out: stores reload in their own order)
			  changes     = r => r.semantic.filter(c => !/^\w+\/query /.test(c) && !rule(c, r.client)),
			  order       = !onlyClassic.length && !onlyNeo.length && JSON.stringify(changes(a)) !== JSON.stringify(changes(b))
				  ? {classic: changes(a), neo: changes(b)} : null,
			  // uncaught page errors and requests that never finished: the trace can't be trusted as SAME
			  problems    = [a, b].flatMap(r => [...r.errors.map(e => `${r.client} page error: ${e}`),
				  ...r.captureOpen ? [`${r.client}: ${r.captureOpen} request(s) still open, trace incomplete`] : [],
				  // a page load (ctx.goto) aborts the requests of the page it leaves: not a failure of the client
				  ...(r.calls || []).filter(c => c.failed && !(c.t < r.navigatedAt && /ERR_ABORTED/.test(c.failed))).map(c => `${r.client}: ${c.url} failed: ${c.failed}`)]);

		diff = {onlyClassic, onlyNeo, order, state, observed, problems, ignored};
		verdict = !a.ok || !b.ok ? 'ERROR'
			: onlyClassic.length || onlyNeo.length || order || state.length || observed.length ? 'DIFFERENT'
			: problems.length ? 'CHECK' : 'SAME';
		fs.writeFileSync(path.join(dir, 'diff.json'), JSON.stringify({verdict, ...diff}, null, 1))
	}

	results.push({id: scenario.id, title: scenario.title, rows: scenario.rows, form: scenario.phone ? 'phone' : 'desktop',
		verdict, errors: Object.fromEntries(Object.entries(runs).filter(([, r]) => !r.ok).map(([c, r]) => [c, r.error])), diff});
	console.log('  => ' + verdict)
}

fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 1));
fs.writeFileSync(path.join(outDir, 'results.md'), ['| Scenario | Rows | Form | Result | Evidence |', '|---|---|---|---|---|',
	...results.map(r => `| ${r.id}: ${r.title} | ${r.rows.join(', ')} | ${r.form} | ${r.verdict} | ${r.id}/ |`)].join('\n') + '\n');

} finally {
	if (api) await spec.cleanup?.({api}).catch(e => console.error('cleanup failed: ' + e.message));
	await user?.dispose();
	await admin?.dispose();
	await browser.close()
}
console.log('\n' + results.map(r => r.verdict).reduce((m, v) => (m[v] = (m[v] || 0) + 1, m), {}), '→', outDir)
