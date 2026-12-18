import {apiSession, component, credentials, expect, jmap, login, openDetail, openModule, test, until} from 'go-neo-e2e';
import {cleanUpTasks, getTasks, keepTaskSettings, makeLists, makeTasks, reloadApp, untilGone, userId, ymd} from './tasksHelpers.mjs';

// Ways into tasks from outside the module, driven like a user: header "+" and search, a note's "+" → Task, the task
// cards of another item's detail, My account → Tasks, the start page portlet, the notification of an assignment.
// FEATURES.md rows 3-7, 71-80.
const prefix = `e2e te ${Date.now()}`,
	  T      = name => prefix + ' ' + name;

// a click that can't happen fails at its step, not at the test's timeout
test.use({actionTimeout: 20000});

test.afterEach(async ({page}) => {
	await cleanUpTasks(page, prefix);
});

/** fills the open task dialog's title, clicks Save and waits until it closes */
async function saveTaskDialog(app, page, title) {
	const id     = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
		  saveId = await component(app, {reference: 'saveButton'}, {rootId: id});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the task dialog ready');
	await page.locator(`#${id} input[name=title]`).fill(title);
	await page.locator('#' + saveId).click();
	await untilGone(app, id, 'the task dialog to close');
	return id
}

async function taskByTitle(page, title) {
	const [[, {ids}]] = await jmap(page, [['Task/query', {filter: {text: title}}, 'q']]),
		  list = ids.length ? await getTasks(page, ids, ['id', 'title', 'tasklistId', 'progress', 'start', 'due']) : [];

	return list.find(t => t.title === title)
}

test('tasks entry points: header + Task, header search, a note\'s + → Task, the task cards of the note', async ({neuralLink, page}) => {
	await login(page);

	const settings = await keepTaskSettings(page),
		  [list, other] = await makeLists(page, [T('default'), T('other')]),
		  [found] = await makeTasks(page, other, [{title: T('found')}]),
		  // the item the linked task is added to: a task (another module's item works the same, GO.detail.Panel)
		  [host] = await makeTasks(page, other, [{title: T('host')}]);

	try {
		await settings.set({tasksSettings: {rememberLastItems: false, defaultTasklistId: Number(list), defaultDate: true}});
		await reloadApp(page);

		const app = await neuralLink.connectToApp('go');

		// row 3: the header "+" → Task: the new task opens in its detail
		await openModule(app, 'tasks');
		const topbarId = await component(app, {reference: 'header'});
		await page.locator(`#${topbarId} .go-header-button`, {hasText: /^add$/}).last().click();
		await page.locator('.go-menu').getByText('Task', {exact: true}).click();
		await saveTaskDialog(app, page, T('quick'));
		const quick = await until(() => taskByTitle(page, T('quick')), 'the quick task saved');
		expect(String(quick.tasklistId)).toBe(list);
		await until(async () => new URL(page.url()).hash === '#tasks/task/' + quick.id, 'the route of the new task');

		// row 4: the header search finds a task, a click on the result opens it
		await page.locator(`#${topbarId} .go-header-button`, {hasText: /^search$/}).last().click();
		const search = page.locator('#' + await component(app, {reference: 'search'}));
		await search.locator('input').first().pressSequentially(T('found'));
		await search.locator('.go-search-result', {hasText: T('found')}).click();
		await until(async () => new URL(page.url()).hash === '#tasks/task/' + found, 'the route of the found task');
		const detailId = await component(app, {className: 'GO.community.tasks.TaskDetail'});
		await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === found, 'the found task in the detail');

		// row 6: the host task's "+" → Task: the default list, today, linked to the note on save; not opened (redirectOnSave off)
		await openModule(app, 'tasks');
		const hostDetailId = await openDetail(app, 'tasks/task/' + host),
			  addId = await component(app, {reference: 'addLinkButton'}, {rootId: hostDetailId});
		await until(async () => !(await app.getComponent(addId, ['disabled'])).disabled, 'the add button enabled');
		await page.locator('#' + addId).click();
		await page.locator('.go-menu').getByText('Task', {exact: true}).click();
		const linkedDialog = await component(app, {className: 'GO.community.tasks.TaskDialog'});
		await until(async () => String(await app.callMethod(await component(app, {reference: 'tasklistId'}, {rootId: linkedDialog}), 'getSubmitValue')) === list, 'the default list');
		await saveTaskDialog(app, page, T('linked'));
		const linked = await until(() => taskByTitle(page, T('linked')), 'the linked task saved');
		expect({start: linked.start, due: linked.due}).toEqual({start: ymd(), due: ymd()});
		const [[, {ids: linkIds}]] = await jmap(page, [['Link/query', {filter: {entity: 'Task', entityId: host}}, 'q']]),
			  [[, {list: links}]] = await jmap(page, [['Link/get', {ids: linkIds}, 'g']]);
		expect(links.some(l => l.toEntity === 'Task' && String(l.toId) === String(linked.id))).toBe(true);
		expect(new URL(page.url()).hash).toBe('#tasks/task/' + host);

		// rows 74, 75: the host's "Incomplete tasks" card lists it; its check completes it, it moves to "Completed tasks"
		const cards = (await app.queryComponent({className: 'GO.community.tasks.TaskLinkCard'}, ['id', 'complete'])),
			  open  = page.locator('#' + cards.find(c => c.properties.complete === false).id),
			  done  = page.locator('#' + cards.find(c => c.properties.complete === true).id);
		await expect(open.locator('[role=row]', {hasText: T('linked')})).toBeVisible({timeout: 20000});
		await open.locator('[role=row]', {hasText: T('linked')}).locator('.go-check').click();
		await until(async () => (await getTasks(page, [linked.id]))[0].progress === 'completed', 'the linked task completed');
		await expect(done.locator('[role=row]', {hasText: T('linked')})).toBeVisible({timeout: 20000});
		await expect(open.locator('[role=row]', {hasText: T('linked')})).toHaveCount(0)
	} finally {
		await settings.restore()
	}
});

test('tasks settings in My account: default list, remember, today as dates, board grouping', async ({neuralLink, page}) => {
	await login(page);

	const settings = await keepTaskSettings(page),
		  [list]   = await makeLists(page, [T('settings')]),
		  stored   = async () => (await jmap(page, [['User/get', {ids: [settings.id], properties: ['tasksSettings', 'neoTasksSettings']}, 'g']]))[0][1].list[0];

	try {
		await settings.set({tasksSettings: {rememberLastItems: false, defaultDate: false}, neoTasksSettings: {boardGroupBy: 'progress'}});
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
		const app = await neuralLink.connectToApp('go');

		// row 7: avatar menu → My account → Tasks
		await page.locator('.go-header-avatar').click();
		await page.locator('.go-menu').getByText('My account', {exact: true}).click();
		const dialogId = await component(app, {className: 'GO.usersettings.UserSettingsDialog'});
		await page.locator(`#${dialogId} .neo-tab-header-button`, {hasText: /^\s*(\S+\s*)?Tasks\s*$/}).first().click();
		const panelId = await component(app, {className: 'GO.community.tasks.SettingsPanel'}, {rootId: dialogId}),
			  pick = async (field, text) => {
				  const comboId = await component(app, {name: field}, {rootId: panelId});
				  await page.locator(`#${comboId}-trigger-picker`).click();
				  await page.locator(`#${comboId}__picker`).getByRole('option', {name: text, exact: true}).click()
			  };

		// rows 77-79: the default list, the two check boxes, the board grouping
		await pick('tasksSettings.defaultTasklistId', T('settings'));
		await page.locator('#' + panelId).getByText('Remember last selected tasklist', {exact: true}).click();
		await page.locator('#' + panelId).getByText('Set today for start and due date when creating new tasks', {exact: true}).click();
		await pick('neoTasksSettings.boardGroupBy', 'Priority');
		await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
		await untilGone(app, dialogId, 'My account to close');

		const saved = await stored();
		expect({
			list: String(saved.tasksSettings.defaultTasklistId), remember: saved.tasksSettings.rememberLastItems,
			today: saved.tasksSettings.defaultDate, groupBy: saved.neoTasksSettings.boardGroupBy
		}).toEqual({list, remember: true, today: true, groupBy: 'priority'})
	} finally {
		await settings.restore()
	}
});

test('tasks portlet: visible lists, open and started tasks, a click opens, the check completes', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page);

	const settings = await keepTaskSettings(page),
		  [list]   = await makeLists(page, [T('portlet')]),
		  [now]    = await makeTasks(page, list, [
			  {title: T('started'), start: ymd(-1)},
			  {title: T('later'), start: ymd(5)},
			  {title: T('closed'), start: ymd(-1), progress: 'completed'}
		  ]);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'summary'),
		  addId  = await component(app, {reference: 'addButton'}, {rootId: viewId}),
		  portletOf = async () => (await app.queryComponent({className: 'GO.legacy.summary.Portlet'}, ['portlet.id']))
			  .find(c => c.properties['portlet.id'] === 'portlet-tasks')?.id;

	await until(async () => (await app.getComponent(addId, ['menu.length']))['menu.length'] > 0, 'the saved layout to load');
	const hadIt = !!await portletOf();
	let portletId = null;

	try {
		if (!hadIt) {
			await page.locator('#' + addId).click();
			await page.locator('.neo-menu-list:visible').getByText('Tasks', {exact: true}).click()
		}
		portletId = await until(portletOf, 'the Tasks portlet');
		const gridId = await component(app, {className: 'GO.community.tasks.view.TasksPortlet'}, {rootId: portletId}),
			  rows   = page.locator(`#${gridId} [role=row]`);

		// row 72: the header's Settings: "Visible lists", saved to taskPortletTaskLists
		await page.locator(`#${portletId} .go-portlet-header`).getByRole('button', {name: 'Settings'}).click();
		const winId = await component(app, {className: 'GO.form.multiselect.Window'});
		await page.locator(`#${winId} [role=row]`, {hasText: T('portlet')}).first().getByRole('checkbox', {name: 'Select'}).click();
		await page.locator('#' + winId).getByRole('button', {name: 'Save'}).click();
		await untilGone(app, winId, 'the settings to close');
		await until(async () => (await jmap(page, [['User/get', {ids: [settings.id], properties: ['taskPortletTaskLists']}, 'g']]))[0][1].list[0]
			.taskPortletTaskLists.map(String).includes(list), 'the list saved as visible');

		// row 71: the open tasks of the visible lists that started by today
		await expect(rows.filter({hasText: T('started')})).toBeVisible({timeout: 20000});
		await expect(rows.filter({hasText: T('later')})).toHaveCount(0);
		await expect(rows.filter({hasText: T('closed')})).toHaveCount(0);

		// row 73: a click opens the task; the check completes it
		await rows.filter({hasText: T('started')}).locator('[role=gridcell]').nth(2).click();
		await until(async () => new URL(page.url()).hash === '#tasks/task/' + now, 'the route of the task');
		await openModule(app, 'summary');
		await rows.filter({hasText: T('started')}).locator('.go-check').click();
		await until(async () => (await getTasks(page, [now]))[0].progress === 'completed', 'completed from the portlet')
	} finally {
		portletId ??= await portletOf();
		if (!hadIt && portletId) {
			await openModule(app, 'summary');
			await page.locator(`#${portletId} .go-portlet-header`).getByRole('button', {name: 'Close'}).click();
			await untilGone(app, portletId, 'the portlet removed')
		}
		await settings.restore()
	}
});

// row 80: an assignment by someone else shows in the notification area as "You were assigned to this task by <name>"
test('tasks alerts: an assignment by another user is announced with the assigner', async ({baseURL, neuralLink, page}) => {
	await login(page);

	const admin  = await apiSession(baseURL, credentials('admin_')),
		  me     = await userId(page),
		  [[, {list: [adminUser]}]] = await admin.call([['User/get', {ids: [admin.userId], properties: ['displayName']}, 'g']]);
	let taskId;

	try {
		// a list of the test user: the alert is about a task the user can read
		const [list] = await makeLists(page, [T('alerts')]);
		await neuralLink.connectToApp('go');
		const [[, {created}]] = await admin.call([['Task/set', {create: {t: {title: T('assigned'), tasklistId: list, responsibleUserId: me}}}, 's']]);
		taskId = created?.t?.id;
		expect(taskId, 'the assigned task created').toBeTruthy();

		// the bell shows once the alert came (push), its panel lists it
		const bell = page.locator('.go-notification-button');
		await expect(bell).toBeVisible({timeout: 60000});
		await bell.click();
		// the entry of this task (its unique title), with the assigner
		await expect(page.locator('.go-notification-panel').getByText(T('assigned')).first()).toBeVisible({timeout: 30000});
		await expect(page.locator('.go-notification-panel').getByText(`You were assigned to this task by ${adminUser.displayName}`, {exact: false}).first())
			.toBeVisible()
	} finally {
		taskId && await admin.call([['Task/set', {destroy: [taskId]}, 'd']]);
		await admin.dispose()
	}
});
