import {attachPageSharedAppWorker} from '../node_modules/neo.mjs/test/playwright/sharedWorkerAppWorker.mjs';
import {component, credentials, expect, login, routeTo, test, until} from './neuralLink.mjs';

// Core must not request files of sf/canvasjs, sf/rtm or sf/editorjs while they are missing. The installation has
// them, so the App worker's fetch is wrapped before the login to hide the modules from the session
// (installedModules, capabilities), as an installation without them would answer. Requests of the SharedWorker
// do not pass context.route(). A module's own neo sheet (views/neo/style.css) is no library: Neo.php imports the
// installed module's sheet whatever the session says.
const MODULE_FILES = /go\/modules\/sf\/(canvasjs|rtm|editorjs)\/(?!views\/neo\/style\.css)/;

/**
 * Opens the login page, hides sf/canvasjs, sf/rtm and sf/editorjs in the App worker's API answers and logs in.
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
				  hidden = body.replace(/"go:sf:(canvasjs|rtm|editorjs)"/g, '"go:sf:$1-hidden"');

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

test('without sf/canvasjs, sf/rtm and sf/editorjs the core requests none of their files, the chart and the editor show a message', async ({browser, context, neuralLink, page}) => {
	const pageRequests = [], errors = [];

	context.on('request', request => MODULE_FILES.test(request.url()) && pageRequests.push(request.url()));
	page.on('console', message => message.type() === 'error' && /editorjs|EditorJs/i.test(message.text()) && errors.push(message.text()));

	const worker = await loginWithoutModules(browser, page);

	try {
		const app = await neuralLink.connectToApp('go');

		expect(await routeTo(app, 'dev/core/Chart')).toBeTruthy();

		const chartId = await until(() => component(app, {className: 'GO.chart.Chart'}), 'a chart of the demo');

		await until(async () => (await app.getComponent(chartId, ['vdom'])).vdom.cn.some(node => node.cls?.includes('go-empty')), 'the chart message');
		await expect(page.getByText('The chart could not be shown: the CanvasJS module is not available.').first()).toBeVisible();

		expect(await routeTo(app, 'dev/form/EditorJsField')).toBeTruthy();

		const fieldId = await until(() => component(app, {className: 'GO.form.EditorJsField'}), 'the field of the demo');

		await until(async () => (await app.getComponent(fieldId, ['fallback'])).fallback, 'the field without the editor');
		await expect(page.getByText('The editor is not available: the Editor.js module is not installed. The content is shown read-only.').first()).toBeVisible();
		// the demo's document stays, shown as text
		await expect(page.locator('.go-editorjsfield-fallback').getByText('Inspection').first()).toBeVisible();
		await page.waitForTimeout(3000);

		const [rewritten, workerRequests] = await worker.evaluate(() => [globalThis.e2eRewritten, globalThis.e2eModuleRequests]);

		expect(rewritten).toBeGreaterThan(0);
		expect([...pageRequests, ...workerRequests]).toEqual([]);
		expect(errors).toEqual([])
	} finally {
		await worker.close()
	}
});

test('with sf/canvasjs and sf/editorjs the chart and the editor load their libraries (the check above would see the requests)', async ({context, neuralLink, page}) => {
	const seen = {moduleRequests: []};

	context.on('request', request => MODULE_FILES.test(request.url()) && seen.moduleRequests.push(request.url()));
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	expect(await routeTo(app, 'dev/core/Chart')).toBeTruthy();
	await until(async () => seen.moduleRequests.some(url => url.includes('sf/canvasjs/')), 'the canvasjs.min.js request');

	expect(await routeTo(app, 'dev/form/EditorJsField')).toBeTruthy();
	await until(async () => seen.moduleRequests.some(url => url.includes('sf/editorjs/')), 'a request of the editorjs library')
});
