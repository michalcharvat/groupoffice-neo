import fs   from 'node:fs';
import path from 'node:path';

/**
 * JS coverage of one e2e test, on when `NEO_COVERAGE` names a folder (`npm run coverage`, docs/neo-test-coverage.md).
 *
 * The page's main thread through `page.coverage`, GO's SharedWorker App worker (where the GO classes run) through
 * a CDP connection of its own to the browser's debugging port (Playwright's browser session allows only the flat
 * auto-attach, whose child sessions it does not hand out): every new SharedWorker of the test's browser context is
 * attached paused, gets precise block coverage and only then runs, so its first statement is counted. At the end of the test the counts of both go
 * to `<NEO_COVERAGE>/e2e-<time>-<n>.json` in the format of `NODE_V8_COVERAGE` (`{result: [{url, functions}]}`), which
 * `buildScripts/coverage.mjs` maps back to source files.
 *
 * Before each navigation of the page the workers' counts so far are taken and the workers let go; a new worker is
 * attached again. Only the fixture's own page and context count: a second page or context of a test does not.
 * shortcut: a worker that ends on its own during the test takes its counts with it, and a navigation that is aborted
 * after its harvest leaves the page on a worker that no longer counts; read the counts on
 * `Target.detachedFromTarget` and attach again if that ever loses much.
 */
const dir = process.env.NEO_COVERAGE;
let fileNo = 0;

/**
 * Playwright test fixture body (auto, test scope): records the coverage of `page` and the context's SharedWorkers
 * around `use()`. Does nothing without `NEO_COVERAGE`.
 * @param {{context: import('@playwright/test').BrowserContext, page: import('@playwright/test').Page}} fixtures
 * @param {Function} use
 */
export async function recordCoverage({context, page}, use) {
	if (!dir) {
		return use()
	}

	const {targetInfo: {browserContextId}} = await withPageSession(context, page, s => s.send('Target.getTargetInfo')),
		  {webSocketDebuggerUrl} = await (await fetch(`http://127.0.0.1:${cdpPort()}/json/version`)).json(),
		  ws       = new WebSocket(webSocketDebuggerUrl),
		  pending  = new Map(),
		  workers  = new Set(), // sessionIds of the context's SharedWorkers with coverage running
		  attaching = new Set(), // their setup, awaited before the counts are taken
		  result   = [];
	let nextId = 0;

	const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
		if (ws.readyState !== WebSocket.OPEN) {
			return reject(new Error('CDP connection closed'))
		}

		const id = ++nextId;

		pending.set(id, {resolve, reject});
		ws.send(JSON.stringify({id, method, params, ...(sessionId && {sessionId})}))
	});

	// the counts of the workers so far, then let go of them: an attached worker can outlive its last page and keep
	// the next document waiting for its App worker (the Neural Link fixture lets go before a navigation, too)
	let harvesting = Promise.resolve();

	// one harvest at a time: the teardown's waits for one a navigation started
	const harvest = () => harvesting = harvesting.then(collect);

	const collect = async () => {
		await Promise.allSettled([...attaching]);

		for (const sessionId of [...workers]) {
			workers.delete(sessionId);

			const taken = await send('Profiler.takePreciseCoverage', {}, sessionId).catch(() => null);

			taken && result.push(...taken.result.map(({url, functions}) => ({url, functions})));
			await send('Target.detachFromTarget', {sessionId}).catch(() => {})
		}
	};

	const attach = async ({sessionId, targetInfo}) => {
		try {
			if (targetInfo.browserContextId === browserContextId) {
				await send('Profiler.enable', {}, sessionId);
				await send('Profiler.startPreciseCoverage', {callCount: true, detailed: true}, sessionId);
				workers.add(sessionId)
			}
		} catch {
			// the worker went away meanwhile: nothing to count
		} finally {
			await send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
			// another test's context: resumed and let go
			workers.has(sessionId) || await send('Target.detachFromTarget', {sessionId}).catch(() => {})
		}
	};

	ws.addEventListener('message', ({data}) => {
		const message = JSON.parse(data);

		if (pending.has(message.id)) {
			const {resolve, reject} = pending.get(message.id);

			pending.delete(message.id);
			return message.error ? reject(new Error(message.error.message)) : resolve(message.result)
		}

		if (message.method === 'Target.detachedFromTarget') {
			workers.delete(message.params.sessionId)
		} else if (message.method === 'Target.attachedToTarget') {
			const task = attach(message.params);

			attaching.add(task);
			task.finally(() => attaching.delete(task))
		}
	});

	ws.addEventListener('close', () => {
		pending.forEach(({reject}) => reject(new Error('CDP connection closed')));
		pending.clear()
	});

	const onNavigation = request => {
		request.isNavigationRequest() && request.frame() === page.mainFrame() && harvest()
	};

	try {
		await new Promise((resolve, reject) => {
			ws.addEventListener('open', resolve, {once: true});
			ws.addEventListener('error', reject, {once: true})
		});
		// only SharedWorkers: pages stay with Playwright (`page.coverage`)
		await send('Target.setAutoAttach', {autoAttach: true, waitForDebuggerOnStart: true, flatten: true,
			filter: [{type: 'shared_worker', exclude: false}, {exclude: true}]});
		await page.coverage.startJSCoverage({resetOnNavigation: false, reportAnonymousScripts: false});
		page.on('request', onNavigation);

		await use()
	} finally {
		page.off('request', onNavigation);
		await harvest();
		result.push(...(await page.coverage.stopJSCoverage().catch(() => [])).map(({url, functions}) => ({url, functions})));
		// closing the connection ends its auto-attach
		ws.close();
		fs.mkdirSync(dir, {recursive: true});
		// GO's own sources only: the neo.mjs library would make each file several MB
		fs.writeFileSync(path.join(dir, `e2e-${Date.now()}-${process.pid}-${++fileNo}.json`),
			JSON.stringify({result: result.filter(({url}) => url && !url.includes('/node_modules/'))}))
	}
}

/**
 * The Chrome remote debugging port of a coverage run: one per GO instance (9200 + the last two digits of its port),
 * so parallel runs against different cards don't share a browser. `playwright.config.mjs` launches Chrome with it.
 * @returns {Number}
 */
export function cdpPort() {
	return 9200 + Number(new URL(process.env.GO_URL || 'http://localhost:8027/').port || 80) % 100
}

async function withPageSession(context, page, fn) {
	const session = await context.newCDPSession(page);

	try {
		return await fn(session)
	} finally {
		await session.detach().catch(() => {})
	}
}
