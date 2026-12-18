import {component, confirm, expect, jmap, login, openDetail, openModule, test, until} from 'go-neo-e2e';
import {cleanUpTasks, getTasks, keepTaskSettings, makeLists, makeTasks, openTasks, untilGone, userId, ymd} from './tasksHelpers.mjs';

// The task detail (east) and the task dialogs, driven like a user: the card's lines, the status chip, "Continue task",
// ⋮ Delete; the dialog's dependent fields (start → due and recurrence, list → categories), alerts and the comment of a
// new task. FEATURES.md rows 54-66.
const prefix = `e2e td ${Date.now()}`,
	  T      = name => prefix + ' ' + name;

// a click that can't happen fails at its step, not at the test's timeout
test.use({actionTimeout: 20000});

test.afterEach(({page}) => cleanUpTasks(page, prefix));

test('task detail: the card, the status chip, Continue task and ⋮ Delete', async ({neuralLink, page}) => {
	await login(page);

	const me     = await userId(page),
		  [list] = await makeLists(page, [T('list')]),
		  [[, {created: {c}}]] = await jmap(page, [['TaskCategory/set', {create: {c: {name: T('cat'), ownerId: me}}}, 's']]),
		  [id]   = await makeTasks(page, list, [{
			  // a start in the past: Continue moves only the due date, and the server refuses a start after it (classic alike)
			title: T('shown'), start: '2026-03-01', due: '2026-03-05', responsibleUserId: me, estimatedDuration: 5400,
			  percentComplete: 30, description: 'line one\nline two', location: 'Room <1>', categories: [c.id],
			  recurrenceRule: {frequency: 'weekly', interval: 1}
		  }]),
		  app      = await neuralLink.connectToApp('go'),
		  // from the module: the test user's workspace (sf/workspaces) may keep the start page for a deep link
		  viewId   = await openModule(app, 'tasks'),
		  detailId = viewId && await openDetail(app, 'tasks/task/' + id),
		  cardId   = await component(app, {reference: 'card'}, {rootId: detailId}),
		  card     = page.locator('#' + cardId),
		  statusId = await component(app, {reference: 'progressButton'}, {rootId: detailId});

	// row 54: title, status chip and the lines (names of list, user and category load after the task); a task with a
	// percentage is in progress (the server sets it)
	await expect(card).toContainText(T('shown'));
	await expect(page.locator('#' + statusId)).toHaveText('In progress');
	for (const text of ['Start at', 'Due at', T('list'), 'Responsible', '1:30', 'Recurrence', '30%', 'line one', 'line two', 'Room <1>', T('cat')]) {
		await expect(card, text).toContainText(text, {timeout: 20000})
	}

	// row 55: the status chip's menu sets the progress
	await page.locator('#' + statusId).click();
	await page.locator('.neo-menu-list:visible .neo-list-item', {hasText: 'Failed'}).click();
	await until(async () => (await getTasks(page, [id]))[0].progress === 'failed', 'failed on the server');
	// the chip follows the saved record; on a loaded card instance that took over 20 s
	await expect(page.locator('#' + statusId)).toHaveText('Failed', {timeout: 60000});

	// row 57: Continue task: tomorrow 08:00 preset; saving sets due, an alert at that time, progress and a comment
	await page.locator('#' + detailId).getByRole('button', {name: 'Continue task'}).click();
	const dialogId = await component(app, {className: 'GO.community.tasks.ContinueTaskDialog'}),
		  atId     = await component(app, {reference: 'continueAt'}, {rootId: dialogId}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});
	// the field's value may come in another offset (UTC vs local): compare instants
	await until(async () => Date.parse(await app.callMethod(atId, 'getSubmitValue')) === Date.parse(ymd(1) + 'T08:00:00'), 'tomorrow 08:00 preset');
	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
	await page.locator(`#${dialogId} textarea`).fill('went <on>\nnext line');
	await page.locator('#' + saveId).click();
	await untilGone(app, dialogId, 'the continue dialog to close');

	const [after] = await getTasks(page, [id]);
	expect(after.due).toBe(ymd(1));
	expect(Object.values(after.alerts || {}).map(a => Date.parse(a.trigger.when))).toContain(Date.parse(ymd(1) + 'T08:00:00'));
	const comment = await until(async () => {
		const [[, {ids}]] = await jmap(page, [['Comment/query', {filter: {entity: 'Task', entityId: id}}, 'q']]),
			  [[, {list}]] = await jmap(page, [['Comment/get', {ids, properties: ['text']}, 'g']]);
		return list[0]
	}, 'the comment of Continue task');
	expect(comment.text).toBe('went &lt;on&gt;<br>next line');

	// row 58: ⋮ Delete asks, deletes; the detail empties
	await page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: detailId})).click();
	await page.locator('.neo-menu-list:visible .neo-list-item', {hasText: 'Delete'}).click();
	// shortcut: answered like tasks.spec (confirm()); a click on Yes here once left the task (FEATURES.md row 58)
	await confirm(app);
	await until(async () => (await jmap(page, [['Task/get', {ids: [id], properties: ['id']}, 'g']]))[0][1].notFound.length === 1, 'the task deleted', 30000);
	await until(async () => !(await app.getComponent(detailId, ['record'])).record, 'the detail empty')
});

test('task dialog: start → due and recurrence, list → categories, an alert, the comment of a new task', async ({neuralLink, page}) => {
	await login(page);

	const settings = await keepTaskSettings(page),
		  me       = await userId(page),
		  [a, b]   = await makeLists(page, [T('A'), T('B')]);

	await jmap(page, [['TaskCategory/set', {create: {
		ca: {name: T('cat A'), tasklistId: a}, cb: {name: T('cat B'), tasklistId: b}, cm: {name: T('cat mine'), ownerId: me}
	}}, 's']]);

	try {
		await settings.set({tasksSettings: {rememberLastItems: false, defaultTasklistId: Number(a), defaultDate: false}});

		const {app, viewId, newId} = await openTasks(neuralLink, page);
		expect(viewId).toBeTruthy();

		await page.locator('#' + newId).click();
		const dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
			  ref      = reference => component(app, {reference}, {rootId: dialogId}),
			  startId  = await ref('start'),
			  dueId    = await ref('due'),
			  recurId  = await ref('recurrenceRule'),
			  chipsId  = await ref('categories'),
			  listId   = await ref('tasklistId'),
			  saveId   = await ref('saveButton'),
			  menuText = async () => {
				  const field = page.locator('#' + chipsId);
				  await field.locator('input').first().fill(prefix);
				  await field.locator('.go-chips-trigger').click();
				  const items = page.locator('.go-menu .neo-list-item');
				  await expect(items.first()).toBeVisible();
				  const texts = (await items.allTextContents()).map(s => s.replace(/check_box(_outline_blank)?/g, '').trim()).filter(s => s.startsWith(prefix)).sort();
				  await page.keyboard.press('Escape');
				  return texts
			  };

		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
		await until(async () => String(await app.callMethod(listId, 'getSubmitValue')) === a, 'the default list A');

		// row 66: the comment fieldset shows for a new task
		expect((await app.getComponent(await ref('commentSet'), ['hidden'])).hidden).toBe(false);

		// row 61: recurrence needs a start; a start fills an empty due date
		expect((await app.getComponent(recurId, ['disabled'])).disabled).toBe(true);
		await page.locator(`#${startId} input`).first().fill('2027-04-10');
		await page.locator(`#${startId} input`).first().press('Tab');
		await until(async () => (await app.getComponent(dueId, ['value'])).value === '2027-04-10', 'due follows the start');
		expect((await app.getComponent(recurId, ['disabled'])).disabled).toBe(false);

		// row 62: categories of list A, global and own
		expect(await menuText()).toEqual([T('cat A'), T('cat mine')]);

		// row 64: Add alert: a row at the start date 09:00
		await page.locator('#' + dialogId).getByRole('button', {name: 'Add alert'}).click();
		const alertsId = await ref('alerts');
		await until(async () => ((await app.getComponent(alertsId, ['value'])).value || []).length === 1, 'one alert row');

		// row 66: a comment, added once the task is saved
		const commentId = await ref('comment');
		await page.locator(`#${commentId} [contenteditable=true]`).first().fill('first comment');

		await page.locator(`#${dialogId} input[name=title]`).fill(T('new'));
		await page.locator('#' + saveId).click();
		await untilGone(app, dialogId, 'the dialog to close after save');

		const [[, {ids: [id]}]] = await jmap(page, [['Task/query', {filter: {text: T('new')}}, 'q']]),
			  [task] = await getTasks(page, [id]);
		expect({start: task.start, due: task.due, list: String(task.tasklistId)}).toEqual({start: '2027-04-10', due: '2027-04-10', list: a});
		expect(Object.values(task.alerts).map(x => Date.parse(x.trigger.when))).toEqual([Date.parse('2027-04-10T09:00:00')]);
		await until(async () => {
			const [[, {ids}]] = await jmap(page, [['Comment/query', {filter: {entity: 'Task', entityId: id}}, 'q']]),
				  [[, {list}]] = ids.length ? await jmap(page, [['Comment/get', {ids, properties: ['text']}, 'g']]) : [[, {list: []}]];
			return list.some(c => c.text.includes('first comment'))
		}, 'the comment of the new task');

		// rows 62, 66: editing: no comment fieldset; list B offers its categories
		const detailId = await openDetail(app, 'tasks/task/' + id);
		await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
		const editId = await component(app, {className: 'GO.community.tasks.TaskDialog'});
		await until(async () => String((await app.getComponent(editId, ['form.currentId']))['form.currentId']) === String(id), 'the task in the dialog');
		await until(async () => (await app.getComponent(await component(app, {reference: 'commentSet'}, {rootId: editId}), ['hidden'])).hidden === true, 'no comment when editing');
		const editList = await component(app, {reference: 'tasklistId'}, {rootId: editId});
		await page.locator(`#${editList}-trigger-picker`).click();
		await page.locator(`#${editList}__picker`).getByRole('option', {name: T('B'), exact: true}).click();
		await until(async () => String(await app.callMethod(editList, 'getSubmitValue')) === b, 'list B chosen');
		const editChips = await component(app, {reference: 'categories'}, {rootId: editId}),
			  field = page.locator('#' + editChips);
		await field.locator('input').first().fill(prefix);
		await field.locator('.go-chips-trigger').click();
		await expect(page.locator('.go-menu .neo-list-item', {hasText: T('cat B')})).toBeVisible();
		await expect(page.locator('.go-menu .neo-list-item', {hasText: T('cat A')})).toHaveCount(0);
		await page.keyboard.press('Escape');
		await app.callMethod(editId, 'close')
	} finally {
		await settings.restore()
	}
});
