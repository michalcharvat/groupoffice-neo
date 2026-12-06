import {attachPageSharedAppWorker} from '../node_modules/neo.mjs/test/playwright/sharedWorkerAppWorker.mjs';
import {component, credentials, expect, login, routeTo, test, until} from './neuralLink.mjs';

// Core must not request files of sf/canvasjs or sf/rtm while they are missing. The installation has them, so the
// App worker's fetch is wrapped before the login to hide both modules from the session (installedModules,
// capabilities), as an installation without them would answer. Requests of the SharedWorker do not pass
// context.route().
const MODULE_FILES = /go\/modules\/sf\/(canvasjs|rtm)\//;

/**
 * Opens the login page, hides sf/canvasjs and sf/rtm in the App worker's API answers and logs in.
 * @param {import('@playwright/test').Browser} browser
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<Object>} the App worker handle (`evaluate`, `close`)
 */
async function loginWithoutModules(browser, page) {
	const {username, password} = credentials('admin_');

	await page.goto('/');
	await page.locator('input[name=username]').waitFor();

	const worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

	await worker.evaluate(files => {
		const fetch = globalThis.fetch;

		globalThis.e2eModuleRequests = [];
		globalThis.e2eRewritten      = 0;
		globalThis.fetch = async (input, init) => {
			const url = String(input?.url || input);

			// recorded before the request, so a failing or pending one counts too
			new RegExp(files).test(url) && globalThis.e2eModuleRequests.push(url);

			const response = await fetch(input, init);

			if (!/\/api\//.test(url) || !response.headers.get('content-type')?.includes('json')) {
				return response
			}

			const body   = await response.text(),
				  hidden = body.replace(/"go:sf:(canvasjs|rtm)"/g, '"go:sf:$1-hidden"');

			hidden !== body && globalThis.e2eRewritten++;
			return new Response(hidden, {status: response.status, statusText: response.statusText, headers: response.headers})
		}
	}, MODULE_FILES.source);

	await page.locator('input[name=username]').fill(username);
	await page.locator('input[name=password]').fill(password);
	await page.locator('input[name=password]').press('Enter');
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

	return worker
}

test('without sf/canvasjs and sf/rtm the core requests none of their files and the chart shows a message', async ({browser, context, neuralLink, page}) => {
	const pageRequests = [];

	context.on('request', request => MODULE_FILES.test(request.url()) && pageRequests.push(request.url()));

	const worker = await loginWithoutModules(browser, page);

	try {
		const app = await neuralLink.connectToApp('go');

		expect(await routeTo(app, 'dev/core/Chart')).toBeTruthy();

		const chartId = await until(() => component(app, {className: 'GO.chart.Chart'}), 'a chart of the demo');

		await until(async () => (await app.getComponent(chartId, ['vdom'])).vdom.cn.some(node => node.cls?.includes('go-empty')), 'the chart message');
		await expect(page.getByText('The chart could not be shown: the CanvasJS module is not available.').first()).toBeVisible();
		await page.waitForTimeout(3000);

		const [rewritten, workerRequests] = await worker.evaluate(() => [globalThis.e2eRewritten, globalThis.e2eModuleRequests]);

		expect(rewritten).toBeGreaterThan(0);
		expect([...pageRequests, ...workerRequests]).toEqual([])
	} finally {
		await worker.close()
	}
});

test('with sf/canvasjs the chart loads its library (the check above would see the request)', async ({context, neuralLink, page}) => {
	const seen = {moduleRequests: []};

	context.on('request', request => MODULE_FILES.test(request.url()) && seen.moduleRequests.push(request.url()));
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	expect(await routeTo(app, 'dev/core/Chart')).toBeTruthy();
	await until(async () => seen.moduleRequests.some(url => url.includes('sf/canvasjs/')), 'the canvasjs.min.js request')
});
