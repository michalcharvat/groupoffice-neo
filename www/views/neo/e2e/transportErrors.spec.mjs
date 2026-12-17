import {attachPageSharedAppWorker} from '../node_modules/neo.mjs/test/playwright/sharedWorkerAppWorker.mjs';
import {credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.jmap.Client shows translated messages for a request that timed out or could not reach the server, an HTTP error
// of the server and a disabled account (ExtJS Jmap.js, StoreTrait.js, common.js, JsonStore.js, AuthenticationManager.js),
// not the browser's "Failed to fetch" or "JMAP request failed: 500". Playwright's routes do not see the requests of
// the shared App worker: the spec replaces fetch() in the worker for one URL. The faked answers never reach the
// server, so no failed login is counted.

// neotest's language (en_gb): the login keeps the page and its worker (docs/neo-testing.md)
test.use({locale: 'en-GB'});

/**
 * Makes the App worker answer requests to `path` with `answer` ('unreachable', 'hang' or an HTTP status)
 */
const fake = (worker, path, answer) => worker.evaluate(({path, answer}) => {
	globalThis.e2eFetch ??= globalThis.fetch;
	globalThis.fetch = async (url, init = {}) => {
		if (!String(url).includes(path) || init.method !== 'POST') {
			return globalThis.e2eFetch(url, init)
		}

		if (answer === 'unreachable') {
			throw new TypeError('Failed to fetch')
		}

		if (answer === 'hang') {
			return new Promise((resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal.reason)))
		}

		return new Response('<b>Fatal error</b>', {status: answer})
	}
}, {path, answer});

const appWorker = async (browser, page) => until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

test('login: a disabled account and maintenance mode say so, an unreachable server asks to check the connection', async ({browser, page}) => {
	const {username, password} = credentials();

	await page.goto('/');
	await page.locator('input[name=username]').waitFor();

	const worker = await appWorker(browser, page),
		  submit = () => page.locator('input[name=password]').press('Enter');

	try {
		await fake(worker, 'auth.php', 403);
		await page.locator('input[name=username]').fill(username);
		await page.locator('input[name=password]').fill(password);
		await submit();
		// HTTP/2 and a faked Response have no status text: the title alone
		await expect(page.getByText('Account disabled', {exact: true})).toBeVisible();

		// maintenance mode (AuthenticationManager.js 503)
		await fake(worker, 'auth.php', 503);
		await submit();
		await expect(page.getByText(/Sorry, maintenance mode is enabled and you can't login right now/)).toBeVisible();

		await fake(worker, 'auth.php', 'unreachable');
		await submit();
		await expect(page.getByText('Failed to send the request to the server. Please check your internet connection.')).toBeVisible()
	} finally {
		// the CDP attachment keeps the SharedWorker alive
		await worker.evaluate(() => globalThis.fetch = globalThis.e2eFetch).catch(() => {});
		await worker.close()
	}
});

test('a JMAP request nobody catches shows "Request error": server error and timeout', async ({browser, page}) => {
	await login(page);

	const worker = await appWorker(browser, page),
		  origin = new URL(page.url()).origin,
		  // a call without catch: the app's unhandledrejection shows it
		  uncaught = () => worker.evaluate(async origin => {
			  const {default: client} = await import(origin + '/views/neo/src/jmap/Client.mjs');

			  client.timeout = 300;
			  client.call('Note/get', {ids: []});
		  }, origin),
		  toast = text => page.locator('.neo-toast').filter({hasText: text}).first();

	try {
		await fake(worker, 'jmap.php', 500);
		await uncaught();
		await expect(toast('An error occurred on the webserver.')).toBeVisible();
		await expect(toast('An error occurred on the webserver.')).toContainText('Request error');

		await fake(worker, 'jmap.php', 'hang');
		await uncaught();
		await expect(toast('The request timed out. The server took too long to respond. Please try again.')).toBeVisible();
		await expect(page.getByText('JMAP request failed')).toHaveCount(0)
	} finally {
		await worker.evaluate(async origin => {
			globalThis.fetch = globalThis.e2eFetch;
			(await import(origin + '/views/neo/src/jmap/Client.mjs')).default.timeout = 30000
		}, origin).catch(() => {});
		await worker.close()
	}
});
