import {attachPageSharedAppWorker, cleanUp, component, expect, jmap, login, openDetail, test, until} from 'go-neo-e2e';

// Module masks carry the classic text (docs/neo-load-masks-inventory.md "Module follow-ups"): "Assign me" in the
// task detail masks it "Saving..." (ExtJS TaskDetail.js) while a slowed Task/set runs, and the mask goes when it ends.
const title = `e2e mask text ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Task', 'title', title));

/**
 * @summary Makes the App worker's Task/set calls wait `ms`; 0: no wait
 */
async function slowTaskSet(worker, origin, ms) {
	await worker.evaluate(async ({origin, ms}) => {
		const {default: client} = await import(origin + '/views/neo/src/jmap/Client.mjs');

		client.e2eSet ??= client.set;
		delete client.set;

		if (ms) {
			client.set = function (entity, ...rest) {
				const set = () => client.e2eSet.call(this, entity, ...rest);
				return entity === 'Task' ? new Promise(resolve => setTimeout(resolve, ms)).then(set) : set()
			}
		}
	}, {origin, ms})
}

test('tasks: "Assign me" masks the detail "Saving..." until the task is saved', async ({neuralLink, page, browser, baseURL}) => {
	test.setTimeout(90000);
	await login(page);

	const origin = new URL(baseURL).origin,
		  [[, {ids: [tasklistId]}]]  = await jmap(page, [['TaskList/query', {filter: {permissionLevel: 30, role: 'list'}, limit: 1}, 'q']]),
		  [[, {created: {t: {id}}}]] = await jmap(page, [['Task/set', {create: {t: {title, tasklistId, responsibleUserId: null}}}, 's']]),
		  app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'tasks/task/' + id),
		  worker   = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker'),
		  buttonId = await component(app, {reference: 'assignMeButton'}, {rootId: detailId}),
		  mask     = page.locator(`#${detailId} .neo-load-mask`);

	await until(async () => (await app.getComponent(buttonId, ['hidden'])).hidden === false, '"Assign me" shown');

	try {
		await slowTaskSet(worker, origin, 3000);
		await page.locator('#' + buttonId).click();

		await expect(mask).toBeVisible({timeout: 5000});
		await expect(mask.locator('.neo-loading-message')).toHaveText('Saving...');
		expect((await app.getComponent(detailId, ['isLoading'])).isLoading).toBe('Saving...');

		// saved: the mask goes, the task has a responsible user
		await until(async () => (await app.getComponent(detailId, ['isLoading'])).isLoading === false, 'the mask to go', 20000);
		await expect(mask).toHaveCount(0);

		const [[, {list: [task]}]] = await jmap(page, [['Task/get', {ids: [id], properties: ['responsibleUserId']}, 'g']]);
		expect(task.responsibleUserId).toBeTruthy();
	} finally {
		await slowTaskSet(worker, origin, 0)
	}
});
