import {attachPageSharedAppWorker} from '../node_modules/neo.mjs/test/playwright/sharedWorkerAppWorker.mjs';
import {component, credentials, expect, jmap, openModule, test, until} from './neuralLink.mjs';

// ModuleRegistry `replaces` and `badge.color` (classic amd/tasks hid community/tasks' tab and start menu entry and
// showed its count in orange; community/tasks' routes, portlet and links kept working). No core module uses them, so
// the App worker registers one before the login: it replaces community/tasks and counts 7 in orange. NEO_SCREENSHOTS=<folder> also saves the header and the tile in
// the light and the dark theme.
const ORANGE = 'rgb(255, 165, 0)';

/**
 * Logs in after registering the module 'e2ereplacer' (main view of notes) in the App worker
 * @param {import('@playwright/test').Browser} browser
 * @param {import('@playwright/test').Page} page
 * @param {{username: String, password: String}} login
 */
async function loginWithReplacer(browser, page, {username, password}) {
	await page.goto('/');
	await page.locator('input[name=username]').waitFor();

	const worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

	// the same URL as the modules' relative imports: the same singleton
	await worker.evaluate(async origin => {
		const {default: registry} = await import(origin + '/views/neo/src/ModuleRegistry.mjs');

		registry.register({
			package   : 'community',
			name      : 'e2ereplacer',
			title     : 'E2E replacer',
			icon      : 'swap_horiz',
			capability: 'go:community:notes',
			replaces  : ['community/tasks'],
			badge     : {count: async () => 7, color: 'orange'},
			mainView  : () => import(origin + '/go/modules/community/notes/views/neo/view/NotesMain.mjs')
		})
	}, new URL(page.url()).origin);

	await page.locator('input[name=username]').fill(username);
	await page.locator('input[name=password]').fill(password);
	await page.locator('input[name=password]').press('Enter');
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

	return worker
}

/**
 * @param {import('@playwright/test').Locator} locator
 * @param {String} name
 */
async function shoot(page, locator, name) {
	if (!process.env.NEO_SCREENSHOTS) {
		return
	}

	await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-light.png`});
	await page.evaluate(() => document.body.classList.add('dark'));
	await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-dark.png`});
	await page.evaluate(() => document.body.classList.remove('dark'))
}

// the login page's language is the browser's: a user of another language gets a new page and App worker after the
// login (apps/go/app.mjs), without the module registered here. neoadmin is 'en', neotest 'en_gb'.
for (const [role, prefix, locale] of [['admin', 'admin_', 'en-US'], ['user', '', 'en-GB']]) test.describe(role, () => {
	test.use({locale});

	const title = `e2e replaces ${role} ${Date.now()}`;

	test(`${role}: a module replacing community/tasks hides its tab and tile, keeps its route and portlet, shows its count in orange`, async ({browser, page, neuralLink}) => {
		const worker = await loginWithReplacer(browser, page, credentials(prefix));
		let app, taskId = null, addedPortletId = null;

		try {
			// the tab with the orange count
			await page.evaluate(() => location.hash = '#e2ereplacer');
			const tab = page.locator('.go-module-button', {hasText: 'E2E replacer'});
			await expect(tab).toBeVisible();
			await expect(tab.locator('.neo-button-badge')).toHaveText('7');
			await expect(tab.locator('.neo-button-badge')).toHaveCSS('background-color', ORANGE);
			await shoot(page, page.locator('.go-topbar'), `replacer-tab-${role}`);

			// community/tasks: its route opens its view, without a tab (amd/tasks, also "Tasks", is 'module-amdtasks');
			// not openModule(): a user's workspace (sf/workspaces) may hold the view in a panel
			app = await neuralLink.connectToApp('go');
			await page.evaluate(() => location.hash = '#tasks');
			await expect(page.locator('.go-tasks:visible').first()).toBeVisible();
			await expect(page.getByText('Not found')).toHaveCount(0);
			await expect(page.locator('[data-ref="module-tasks"]')).toHaveCount(0);

			// its start page portlet: a click on a row opens the task (a task that started today, in the default list)
			const {userId} = await (await page.request.get('/api/jmap.php')).json(),
				  [[, {list: [user]}]] = await jmap(page, [['User/get', {ids: [userId], properties: ['tasksSettings', 'taskPortletTaskLists', 'timezone']}, 'u']]),
				  tasklistId = user.taskPortletTaskLists?.[0] || user.tasksSettings.defaultTasklistId,
				  // the user's today (the portlet shows tasks started by then), YYYY-MM-DD
				  today = new Intl.DateTimeFormat('en-CA', {timeZone: user.timezone || 'UTC'}).format(new Date()),
				  [[, {created}]] = await jmap(page, [['Task/set', {create: {t: {title, tasklistId, start: today}}}, 's']]);

			taskId = created.t.id;

			const startId = await openModule(app, 'summary'),
				  // the start page adds the portlets of the user's layout all at once, after its view (StartPage.load())
				  portletIds = await until(async () => {
					  // mounted: the shell's start page, not one in a workspace panel (sf/workspaces)
					  const list = (await app.queryComponent({className: 'GO.summary.Portlet'}, ['portlet.id', 'mounted'])).filter(c => c.properties.mounted);
					  return list.length && list.map(c => c.properties['portlet.id'])
				  }, 'the start page portlets');
			if (!portletIds.includes('portlet-tasks')) {
				await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: startId})).click();
				await page.locator('.neo-menu-list:visible').getByText('Tasks', {exact: true}).click();
				// the wrapper, not its lazily loaded view: removed again also when the view failed
				addedPortletId = await until(async () => (await app.queryComponent({className: 'GO.summary.Portlet'}, ['portlet.id', 'mounted']))
					.find(c => c.properties.mounted && c.properties['portlet.id'] === 'portlet-tasks')?.id, 'the added Tasks portlet')
			}
			await page.locator('.go-tasks-portlet:visible .go-portlet-row', {hasText: title}).click();
			await until(async () => (await page.evaluate(() => location.hash)) === '#tasks/task/' + taskId, 'the task route');
			await expect(page.locator('.go-tasks-card:visible', {hasText: title}).first()).toBeVisible();
			await expect(page.locator('[data-ref="module-tasks"]')).toHaveCount(0);

			// launcher: a tile of the replacer with the orange count, none of community/tasks
			await page.locator('.go-main-menu-button').click();
			const launcher = page.locator('.go-app-launcher');
			await expect(launcher.locator('[data-go-module="e2ereplacer"]')).toBeVisible();
			await expect(launcher.locator('[data-go-module="tasks"]')).toHaveCount(0);
			const badge = launcher.locator('[data-go-module="e2ereplacer"] .go-app-launcher-badge');
			await expect(badge).toHaveText('7');
			await expect(badge).toHaveCSS('background-color', ORANGE);
			await shoot(page, launcher.locator('[data-go-module="e2ereplacer"]'), `replacer-tile-${role}`);
			await page.keyboard.press('Escape')
		} finally {
			// by id: a text query of Task searches only the subscribed lists
			taskId && await jmap(page, [['Task/set', {destroy: [taskId]}, 'd']]).catch(() => {});
			// the portlet this test added goes again, also when it failed, so the saved start page ends as it was
			if (addedPortletId) {
				await page.keyboard.press('Escape');
				await openModule(app, 'summary');
				await page.locator(`#${addedPortletId} .go-portlet-header button`).last().click();
				await page.locator('.neo-menu-list:visible').getByText('Remove', {exact: true}).click();
				await until(async () => !(await app.queryComponent({id: addedPortletId}, ['id'])).length, 'the Tasks portlet removed');
				// the layout goes to the server after a delay: send it before the context closes
				await worker.evaluate(async origin => (await import(origin + '/views/neo/src/State.mjs')).flushServerState(), new URL(page.url()).origin)
			}
			// the context closes with the test and takes the worker along; do not wait on a worker that is going
			await Promise.race([worker.evaluate(async origin => {
				(await import(origin + '/views/neo/src/ModuleRegistry.mjs')).default.unregister('e2ereplacer')
			}, new URL(page.url()).origin).catch(() => {}), new Promise(resolve => setTimeout(resolve, 3000))]);
			await worker.close?.()
		}
	})
})
