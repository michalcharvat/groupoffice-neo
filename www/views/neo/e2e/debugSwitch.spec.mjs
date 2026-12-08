import {credentials, expect, login, test} from './neuralLink.mjs';

// docs/neo-switch.md "Debug switch": without $config['debug'] the page loads the minified tree (views/neo/build.php/<build>/),
// with it the sources. Run it once per mode with NEO_DEBUG=true|false, the instance's setting. Without neural link: it
// connects only on a debug installation. The shared worker's requests are not visible here; the module entry points
// it imports (Neo.config.goModules) are checked instead.

// pre-existing, not part of the switch: after the in-place login the legacy routes get the login page's security token
// (Client.securityToken()), which AbstractController::checkSecurityToken() refuses unless debug is on
const KNOWN = /Security token mismatch/;

/**
 * Console errors and warnings, uncaught errors and failed requests of a window
 * @param {import('@playwright/test').Page} page
 * @param {String[]} problems
 */
function watch(page, problems) {
	page.on('console', message => ['error', 'warning'].includes(message.type()) && !KNOWN.test(message.text()) && problems.push(message.text()));
	page.on('pageerror', error => problems.push(error.message));
	page.on('response', response => response.status() >= 400 && problems.push(response.status() + ' ' + response.url()));
}

/**
 * The shell, engine and module scripts a window loaded (libraries in lib and node_modules run beside them)
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<String[]>}
 */
function scripts(page) {
	return page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name)
		.filter(url => /\.m?js(\?|$)/.test(url) && !/\/views\/neo\/(lib\/|node_modules\/(?!neo\.mjs\/))/.test(url)))
}

for (const prefix of ['', 'admin_']) {
	test(`debug switch: shell, a lazily loaded module, a main thread addon and a popout load one copy of the code (${prefix || 'user'})`, async ({context, page}) => {
		const problems = [];

		watch(page, problems);
		await login(page, credentials(prefix));

		const base = await page.evaluate(() => document.baseURI),
			  tree = base.includes('/views/neo/build.php/'),
			  // the tree's own URL prefix, e.g. http://localhost:8030/views/neo/build.php/<build id>/
			  code = tree ? base.replace(/views\/neo\/apps\/go\/$/, '') : null;

		process.env.NEO_DEBUG && expect(tree).toBe(process.env.NEO_DEBUG === 'false');
		// the worker imports the modules: all from the page's copy
		for (const url of await page.evaluate(() => Neo.config.goModules)) {
			expect(tree ? new URL(url, base).href.startsWith(code) : !url.includes('/build.php/')).toBe(true)
		}

		// notes: a module view imported on demand; its dialog's HtmlEditor runs in a main thread addon
		await page.evaluate(() => location.hash = 'notes');
		await page.locator('button.neo-button-primary:has-text("add")').locator('visible=true').first().click();

		const dialog = page.locator('.neo-dialog').last();

		await expect(dialog.locator('[contenteditable=true]')).toBeVisible({timeout: 30000});

		// the popup joins the opener's shared worker, so it must load the same copy (?neoBuild=)
		const [popup] = await Promise.all([context.waitForEvent('page'), dialog.locator('button:has-text("open_in_new")').click()]);

		watch(popup, problems);
		await expect(popup.locator('.neo-dialog [contenteditable=true]')).toBeVisible({timeout: 30000});
		expect(await popup.evaluate(() => document.baseURI)).toBe(base);

		// one engine: no window mixes the tree with the sources
		for (const window of [page, popup]) {
			const loaded = await scripts(window);

			expect(loaded.length).toBeGreaterThan(0);
			expect(loaded.filter(url => tree ? !url.startsWith(code) : url.includes('/views/neo/build.php/'))).toEqual([])
		}

		await popup.close();
		expect(problems).toEqual([])
	});
}
