import {cleanUp, component, expect, jmap, login, openDetail, openModule, test, until} from './neuralLink.mjs';

// Core form fields typed and picked like a user, on the New task dialog (card C02, docs/neo-test-coverage.md):
// GO.form.DurationField (two inputs, outputFormat 's') and GO.form.ColorField (paletteMenu), checked in the
// saved Task.
const title = `e2e fields ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Task', 'title', title));

test('New task: typed duration and a picked colour are what the server saves', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'tasks');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId   = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
		  saveId     = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
		  durationId = await component(app, {name: 'estimatedDuration'}, {rootId: dialogId}),
		  colorId    = await component(app, {name: 'color'}, {rootId: dialogId}),
		  hours      = page.locator(`#${durationId} input.go-duration-hours`),
		  minutes    = page.locator(`#${durationId} input.go-duration-minutes`);

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
	await page.locator(`#${dialogId} input[name="title"]`).fill(title);

	// hours, then 75 minutes: the minutes stop at 59, the inputs show the parsed value
	await hours.fill('2');
	await hours.press('Tab');
	await minutes.fill('75');
	await minutes.press('Tab');
	await until(async () => (await app.getComponent(durationId, ['value'])).value === (2 * 60 + 59) * 60, 'the duration in seconds');
	await expect(minutes).toHaveValue('59');

	// above maxValue (24 h) the field says so and Save keeps the dialog open
	await hours.fill('25');
	await hours.press('Tab');
	await until(async () => (await app.callMethod(durationId, 'getError'))?.includes('24:00'), 'the maximum duration error');
	// Save refuses it: the dialog stays open and nothing is created
	await page.locator('#' + saveId).click();
	await expect(page.locator(`#${durationId}`)).toContainText('24:00');
	// the refused save is over once Save is enabled again
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'Save back after the refused save');
	expect((await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog stays open').toBe(1);
	expect((await jmap(page, [['Task/query', {filter: {text: title}}, 'q']]))[0][1].ids).toEqual([]);
	await hours.fill('1');
	await hours.press('Tab');
	await until(async () => (await app.getComponent(durationId, ['value'])).value === (60 + 59) * 60, '1:59');

	// the swatch opens the palette as a menu; a colour becomes the value without "#"
	await page.locator(`#${colorId} .go-field-box`).click();
	const swatch = page.locator('.go-colormenu .go-colormenu-color').nth(1);
	await expect(swatch).toBeVisible();
	const picked = (await swatch.locator('.go-colormenu-swatch').getAttribute('title')).replace('#', '').toUpperCase();
	await swatch.click();
	await until(async () => (await app.getComponent(colorId, ['value'])).value === picked, 'the picked colour');
	await expect(page.locator('.go-colormenu')).toBeHidden();

	await page.locator('#' + saveId).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save');

	const [[, {ids}]] = await jmap(page, [['Task/query', {filter: {text: title}}, 'q']]),
		  [[, {list: [task]}]] = await jmap(page, [['Task/get', {ids, properties: ['estimatedDuration', 'color']}, 'g']]);

	expect(task).toMatchObject({estimatedDuration: (60 + 59) * 60, color: picked})
});

test('Edit task: × of a combo empties it, a customised recurrence and a preset are what the server saves', async ({neuralLink, page}) => {
	await login(page);

	const {userId} = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {ids: [tasklistId]}]]  = await jmap(page, [['TaskList/query', {filter: {permissionLevel: 30, role: 'list'}, limit: 1}, 'q']]),
		  // Friday 16 October 2026, the third Friday of the month
		  [[, {created: {t: {id}}}]] = await jmap(page, [['Task/set', {create: {t: {title, tasklistId, start: '2026-10-16', responsibleUserId: userId}}}, 's']]),
		  taskOf = async () => (await jmap(page, [['Task/get', {ids: [id], properties: ['responsibleUserId', 'recurrenceRule']}, 'g']]))[0][1].list[0];

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'tasks/task/' + id),
		  openEdit = async () => {
			  await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();

			  const dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
					saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

			  await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the task loaded');
			  return {dialogId, saveId}
		  },
		  save = async ({dialogId, saveId}) => {
			  await page.locator('#' + saveId).click();
			  await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save')
		  };

	let dialog = await openEdit();

	const responsibleId = await component(app, {name: 'responsibleUserId'}, {rootId: dialog.dialogId}),
		  recurrenceId  = await component(app, {name: 'recurrenceRule'}, {rootId: dialog.dialogId});

	// the combo's value is the record, its submit value the id
	await until(async () => String(await app.callMethod(responsibleId, 'getSubmitValue')) === String(userId), 'the responsible user');
	await page.locator(`#${responsibleId} .neo-trigger-clear`).click();
	await until(async () => (await app.callMethod(responsibleId, 'getSubmitValue')) === null, 'the combo cleared');
	await expect(page.locator(`#${responsibleId} input`).first()).toHaveValue('');

	// Customize...: every 2 weeks on Monday and Wednesday, 3 times
	await page.locator(`#${recurrenceId} .go-field-box`).click();
	await page.locator('.go-menu .neo-list-item', {hasText: 'Customize'}).click();

	const customId = await component(app, {className: 'GO.form.RecurrenceDialog'}),
		  setCombo = async (reference, value) => app.setProperties(await component(app, {reference}, {rootId: customId}), {value});

	await page.locator(`#${await component(app, {reference: 'interval'}, {rootId: customId})} input`).fill('2');
	await setCombo('frequency', 'weekly');
	await setCombo('ends', 'count');
	await page.locator(`#${await component(app, {reference: 'count'}, {rootId: customId})} input`).fill('3');
	// weekly shows the weekday row
	await expect(page.locator(`#${await component(app, {reference: 'weekdays'}, {rootId: customId})}`)).toBeVisible();
	for (const day of ['day-mo', 'day-we']) {
		const boxId = await component(app, {reference: day}, {rootId: customId});

		await page.locator(`#${boxId}`).click();
		await until(async () => (await app.getComponent(boxId, ['checked'])).checked, day + ' ticked')
	}
	await page.locator(`#${customId} button`, {hasText: 'Ok'}).click();

	await until(async () => (await app.getComponent(recurrenceId, ['value'])).value?.interval === 2, 'the custom rule');
	await expect(page.locator(`#${recurrenceId} .go-recurrence-text`)).toHaveText('Every 2 weeks at Monday, Wednesday, 3 times');
	await save(dialog);

	expect(await taskOf()).toMatchObject({
		responsibleUserId: null,
		recurrenceRule   : {frequency: 'weekly', interval: 2, count: 3, byDay: [{day: 'mo'}, {day: 'we'}]}
	});

	// the preset "Monthly at the third Friday" replaces it
	dialog = await openEdit();
	await page.locator(`#${await component(app, {name: 'recurrenceRule'}, {rootId: dialog.dialogId})} .go-field-box`).click();
	await page.locator('.go-menu .neo-list-item', {hasText: 'third'}).click();
	await save(dialog);

	const {recurrenceRule} = await taskOf();
	expect(recurrenceRule).toMatchObject({frequency: 'monthly', byDay: [{day: 'fr', nthOfPeriod: 3}]});
	expect(recurrenceRule.count).toBeFalsy();
	expect(recurrenceRule.interval ?? 1, 'every month, not the 2 of the custom rule').toBe(1)
});
