import {apiSession, component, credentials, expect, jmap, login, records, searchToolbar, test, until} from 'go-neo-e2e';
import {checkedIds, checkOnly, checkRow, cleanUpTasks, clickYes, isDisabled, keepTaskSettings, makeLists, makeTasks, openTasks,
		rowMenuItem, scheduleEntry, untilGone, untilStateSaved, untilTitles, userId, ymd} from './tasksHelpers.mjs';

// The west panel of tasks, driven like a user: the schedule entries, "Show completed", Mine / Unassigned, the lists
// (check, select all, search, ⋮ menus, create, subscribe) and the categories (+, ⋮). FEATURES.md rows 8-30.
const prefix = `e2e tw ${Date.now()}`;

// a click that can't happen fails at its step, not at the test's timeout
test.use({actionTimeout: 20000});

test.afterEach(({page}) => cleanUpTasks(page, prefix));

test('tasks west: schedule, show completed and assignment filter the grid; schedule and completed are remembered', async ({neuralLink, page}) => {
	await login(page);

	const settings = await keepTaskSettings(page),
		  me       = await userId(page),
		  [list]   = await makeLists(page, [prefix + ' list']),
		  T        = name => prefix + ' ' + name;

	await makeTasks(page, list, [
		{title: T('started'), start: ymd(-2), due: ymd(20), responsibleUserId: me},
		{title: T('soon'), start: ymd(3), due: ymd(3)},
		{title: T('none')},
		{title: T('done'), start: ymd(-2), progress: 'completed'}
	]);

	let {app, viewId, gridId, listId, scheduleId} = await openTasks(neuralLink, page);
	const showCompletedId = await component(app, {reference: 'showCompleted'}, {rootId: viewId}),
		  original = {schedule: (await app.getComponent(viewId, ['schedule'])).schedule, completed: (await app.getComponent(showCompletedId, ['checked'])).checked};

	try {
		await checkOnly(page, app, listId, [prefix + ' list']);

		// "Show completed" on for the schedule checks
		if (!original.completed) {
			await page.locator('#' + showCompletedId).getByText('Show completed').click()
		}

		// row 8: Today = started by now (the completed one too while shown)
		await scheduleEntry(page, scheduleId, 'Today').click();
		await untilTitles(app, gridId, prefix, [T('started'), T('done')], 'Today: the started tasks');

		// row 8: due in seven days
		await scheduleEntry(page, scheduleId, 'Due in seven days').click();
		await untilTitles(app, gridId, prefix, [T('soon')], 'due in seven days');

		// row 8: unscheduled = no dates, scheduled = with a date
		await scheduleEntry(page, scheduleId, 'Unscheduled').click();
		await untilTitles(app, gridId, prefix, [T('none')], 'unscheduled');
		await scheduleEntry(page, scheduleId, 'Scheduled').click();
		await untilTitles(app, gridId, prefix, [T('started'), T('soon'), T('done')], 'scheduled');

		// row 8: All
		await scheduleEntry(page, scheduleId, 'All').click();
		await untilTitles(app, gridId, prefix, [T('started'), T('soon'), T('none'), T('done')], 'all');

		// row 9: Show completed off hides the completed task
		await page.locator('#' + showCompletedId).getByText('Show completed').click();
		await untilTitles(app, gridId, prefix, [T('started'), T('soon'), T('none')], 'without the completed task');

		// row 11: Mine = responsible is me; Unassigned = nobody; both = either
		const mineId = await component(app, {reference: 'assignedToMe'}, {rootId: viewId}),
			  noneId = await component(app, {reference: 'unassigned'}, {rootId: viewId});

		await page.locator('#' + mineId).getByText('Mine').click();
		await untilTitles(app, gridId, prefix, [T('started')], 'mine');
		await page.locator('#' + noneId).getByText('Unassigned').click();
		await untilTitles(app, gridId, prefix, [T('started'), T('soon'), T('none')], 'mine or unassigned');
		await page.locator('#' + mineId).getByText('Mine').click();
		await untilTitles(app, gridId, prefix, [T('soon'), T('none')], 'unassigned');
		await page.locator('#' + noneId).getByText('Unassigned').click();

		// row 10: schedule "All" and completed off come back after a reload
		await untilStateSaved(page, 'tasks-main', '"schedule":"all","showCompleted":false');
		({app, viewId, gridId, scheduleId} = await openTasks(neuralLink, page));
		expect((await app.getComponent(viewId, ['schedule'])).schedule).toBe('all');
		expect((await app.getComponent(await component(app, {reference: 'showCompleted'}, {rootId: viewId}), ['checked'])).checked).toBe(false);
		await expect(scheduleEntry(page, scheduleId, 'All')).toHaveClass(/neo-selected/);
		await untilTitles(app, gridId, prefix, [T('started'), T('soon'), T('none')], 'the remembered filters after the reload')
	} finally {
		// the user's schedule and completed back (state tasks-main)
		const completedId = await component(app, {reference: 'showCompleted'}, {rootId: viewId});

		if ((await app.getComponent(completedId, ['checked'])).checked !== original.completed) {
			await page.locator('#' + completedId).getByText('Show completed').click()
		}
		await scheduleEntry(page, scheduleId, {today: 'Today', week: 'Due in seven days', all: 'All', unscheduled: 'Unscheduled', scheduled: 'Scheduled'}[original.schedule] || 'Today').click();
		await settings.restore()
	}
});

test('tasks west: checked lists filter and title the grid, are remembered, select all, search; categories follow the lists', async ({neuralLink, page}) => {
	await login(page);

	const settings = await keepTaskSettings(page),
		  me       = await userId(page),
		  [a, b]   = await makeLists(page, [prefix + ' A', prefix + ' B']),
		  T        = name => prefix + ' ' + name;

	await makeTasks(page, a, [{title: T('a1')}, {title: T('a2')}]);
	const [b1] = await makeTasks(page, b, [{title: T('b1')}, {title: T('b2 no category')}]);

	// categories: one of list A, one of list B, one of the user
	const [[, {created: cats}]] = await jmap(page, [['TaskCategory/set', {create: {
		ca: {name: T('cat A'), tasklistId: a}, cb: {name: T('cat B'), tasklistId: b}, cm: {name: T('cat mine'), ownerId: me}
	}}, 's']]);
	await jmap(page, [['Task/set', {update: {[b1]: {categories: [cats.cb.id]}}}, 'u']]);

	try {
		await settings.set({tasksSettings: {rememberLastItems: true, lastTasklistIds: [b]}});

		let {app, gridId, listId, catId, titleId, viewId, scheduleId} = await openTasks(neuralLink, page);
		const catNames = async () => (await records(app, catId)).map(c => c.name).filter(n => n.startsWith(prefix)).sort();

		// row 13: remembered lists start checked; row 14: the grid shows their tasks, the title names them
		expect(await checkedIds(app, listId)).toEqual([b]);
		// the fixtures have no dates: "All" shows them whatever schedule the user left
		await scheduleEntry(page, scheduleId, 'All').click();
		await untilTitles(app, gridId, prefix, [T('b1'), T('b2 no category')], 'the tasks of B');
		await until(async () => (await app.getComponent(titleId, ['title'])).title === T('B'), 'the title B');

		// row 26: categories offered: own, global and those of the checked lists
		await until(async () => JSON.stringify(await catNames()) === JSON.stringify([T('cat B'), T('cat mine')]), 'the categories of B and mine');

		// row 27: a checked category filters the tasks
		await checkRow(page, catId, T('cat B')).locator('.go-check').click();
		await untilTitles(app, gridId, prefix, [T('b1')], 'the tasks of cat B');
		await checkRow(page, catId, T('cat B')).locator('.go-check').click();
		await untilTitles(app, gridId, prefix, [T('b1'), T('b2 no category')], 'both again without the category');

		// row 13: checking A too is stored in lastTasklistIds
		await checkOnly(page, app, listId, [T('A'), T('B')]);
		await until(async () => {
			const [[, {list: [u]}]] = await jmap(page, [['User/get', {ids: [me], properties: ['tasksSettings']}, 'g']]);
			return JSON.stringify(u.tasksSettings.lastTasklistIds.map(String).sort()) === JSON.stringify([a, b].sort())
		}, 'lastTasklistIds of A and B');
		await untilTitles(app, gridId, prefix, [T('a1'), T('a2'), T('b1'), T('b2 no category')], 'the tasks of A and B');
		await until(async () => JSON.stringify(await catNames()) === JSON.stringify([T('cat A'), T('cat B'), T('cat mine')]), 'the categories of A, B and mine');

		// row 15: the select all box: every list, again none: all subscribed lists and the title "Tasks"
		const selectAllId = await component(app, {reference: 'selectAllLists'}, {rootId: viewId});
		await page.locator('#' + selectAllId).click();
		await until(async () => (await checkedIds(app, listId)).length === (await records(app, listId)).length, 'every list checked');
		await page.locator('#' + selectAllId).click();
		await until(async () => !(await checkedIds(app, listId)).length, 'no list checked');
		await until(async () => (await app.getComponent(titleId, ['title'])).title === 'Tasks', 'the title Tasks');
		await untilTitles(app, gridId, prefix, [T('a1'), T('a2'), T('b1'), T('b2 no category')], 'all subscribed lists');

		// row 16: the lists' search
		await searchToolbar(page, app, await component(app, {reference: 'listMenuButton'}, {rootId: viewId}), T('A'));
		await until(async () => JSON.stringify((await records(app, listId)).map(l => l.name)) === JSON.stringify([T('A')]), 'only list A listed');
		await searchToolbar(page, app, await component(app, {reference: 'listMenuButton'}, {rootId: viewId}), '');
		await until(async () => (await records(app, listId)).some(l => l.name === T('B')), 'all lists again');

		// row 13: without rememberLastItems the default list starts checked
		await settings.set({tasksSettings: {rememberLastItems: false, defaultTasklistId: Number(a)}});
		({app, listId} = await openTasks(neuralLink, page));
		expect(await checkedIds(app, listId)).toEqual([a])
	} finally {
		await settings.restore()
	}
});

test('tasks west: create, edit, unsubscribe, subscribe and delete a list; add, edit and delete a category', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page);

	const settings = await keepTaskSettings(page),
		  T = name => prefix + ' ' + name;

	try {
		const {app, viewId, listId, catId} = await openTasks(neuralLink, page),
			  menuButton = page.locator('#' + await component(app, {reference: 'listMenuButton'}, {rootId: viewId})),
			  menuItem   = text => page.locator('.neo-menu-list:visible .neo-list-item', {hasText: text}).first(),
			  saveDialog = async (className, name) => {
				  const dialogId = await component(app, {className}),
						nameId   = await component(app, {name: 'name'}, {rootId: dialogId}),
						saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

				  await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
				  await page.locator(`#${nameId} input`).fill(name);
				  await page.locator('#' + saveId).click();
				  await untilGone(app, dialogId, 'the dialog to close after save')
			  };

		// row 17: ⋮ → Create task list..., the new list is listed (push)
		await menuButton.click();
		await menuItem('Create task list').click();
		await saveDialog('GO.community.tasks.TaskListDialog', T('new'));
		await expect(checkRow(page, listId, T('new'))).toBeVisible({timeout: 20000});
		const [[, {ids: [newId]}]] = await jmap(page, [['TaskList/query', {filter: {text: T('new')}}, 'q']]),
			  [[, {list: [created]}]] = await jmap(page, [['TaskList/get', {ids: [newId], properties: ['role', 'name']}, 'g']]);
		expect(created.role).toBe('list');

		// row 18: ⋮ Edit renames it
		await (await rowMenuItem(page, listId, T('new'), 'Edit')).click();
		await saveDialog('GO.community.tasks.TaskListDialog', T('renamed'));
		await expect(checkRow(page, listId, T('renamed'))).toBeVisible({timeout: 20000});

		// row 19: ⋮ Unsubscribe takes it out of the west
		await (await rowMenuItem(page, listId, T('renamed'), 'Unsubscribe')).click();
		await expect(checkRow(page, listId, T('renamed'))).toHaveCount(0, {timeout: 20000});

		// row 20: ⋮ → Subscribe to task list...: the list among the unsubscribed ones, its Subscribe button
		await menuButton.click();
		await menuItem('Subscribe to task list').click();
		const subId = await component(app, {className: 'GO.community.tasks.SubscribeDialog'}),
			  subRow = page.locator(`#${subId} .neo-list-item`, {hasText: T('renamed')});
		await expect(subRow).toBeVisible({timeout: 20000});
		await subRow.locator('.go-tasks-subscribe-button').click();
		await expect(subRow).toHaveCount(0, {timeout: 20000});
		await expect(checkRow(page, listId, T('renamed'))).toBeVisible({timeout: 20000});
		await page.locator(`#${subId}`).getByRole('button', {name: 'Close'}).first().click();
		await untilGone(app, subId, 'the subscribe dialog to close');

		// row 21: ⋮ Delete asks, then deletes
		await (await rowMenuItem(page, listId, T('renamed'), 'Delete')).click();
		await clickYes(page, app);
		await expect(checkRow(page, listId, T('renamed'))).toHaveCount(0, {timeout: 20000});
		const [[, {notFound}]] = await jmap(page, [['TaskList/get', {ids: [newId], properties: ['id']}, 'g']]);
		expect(notFound.map(String)).toEqual([String(newId)]);

		// row 28: + of Categories adds the user's own category
		await page.locator(`#${viewId} .neo-toolbar`, {has: page.locator('h3', {hasText: /^Categories$/})}).locator('button').click();
		await saveDialog('GO.community.tasks.CategoryDialog', T('cat'));
		await expect(checkRow(page, catId, T('cat'))).toBeVisible({timeout: 60000});
		const newCat = (await records(app, catId)).find(c => c.name === T('cat'));
		expect(String(newCat.ownerId), 'the own category').toBe(await userId(page));

		// row 29: ⋮ Edit renames, ⋮ Delete asks and deletes
		await (await rowMenuItem(page, catId, T('cat'), 'Edit')).click();
		await saveDialog('GO.community.tasks.CategoryDialog', T('cat 2'));
		await expect(checkRow(page, catId, T('cat 2'))).toBeVisible({timeout: 20000});
		await (await rowMenuItem(page, catId, T('cat 2'), 'Delete')).click();
		await clickYes(page, app);
		await expect(checkRow(page, catId, T('cat 2'))).toHaveCount(0, {timeout: 20000})
	} finally {
		await settings.restore()
	}
});

// rows 18, 21, 29: Edit and Delete of a list need manage, Delete also mayChangeTasklists; a category of someone else
// needs mayChangeCategories
test('tasks west: the row menus follow the permission level', async ({baseURL, neuralLink, page}) => {
	await login(page);

	const admin = await apiSession(baseURL, credentials('admin_')),
		  me    = await userId(page),
		  T     = name => prefix + ' ' + name;

	try {
		// a list of the admin the test user may only read, and a global category
		const [[, {created}]] = await admin.call([['TaskList/set', {create: {r: {name: T('read only'), role: 'list'}}}, 's']]),
			  readId = created.r.id,
			  [[, {list: [acl]}]] = await admin.call([['TaskList/get', {ids: [readId], properties: ['acl']}, 'g']]),
			  [[, {list: [user]}]] = await admin.call([['User/get', {ids: [me], properties: ['personalGroup']}, 'g']]);

		await admin.call([['TaskList/set', {update: {[readId]: {acl: {...acl.acl, [user.personalGroup.id]: 10}}}}, 'u']]);
		await admin.call([['TaskCategory/set', {create: {g: {name: T('global'), ownerId: null}}}, 'c']]);
		await jmap(page, [['TaskList/set', {update: {[readId]: {isSubscribed: true}}}, 's']]);
		const [mine] = await makeLists(page, [T('mine')]);
		expect(mine).toBeTruthy();

		const {listId, catId} = await openTasks(neuralLink, page);

		await expect(checkRow(page, listId, T('read only'))).toBeVisible({timeout: 20000});
		expect(await isDisabled(page, await rowMenuItem(page, listId, T('read only'), 'Edit'))).toBe(true);
		expect(await isDisabled(page, await rowMenuItem(page, listId, T('read only'), 'Delete'))).toBe(true);
		expect(await isDisabled(page, await rowMenuItem(page, listId, T('mine'), 'Edit'))).toBe(false);

		// the global category: Edit and Delete follow mayChangeCategories of the session
		const {mayChangeCategories} = (await (await page.request.get('/api/jmap.php')).json()).capabilities['go:community:tasks'] || {};
		await expect(checkRow(page, catId, T('global'))).toBeVisible({timeout: 20000});
		expect(await isDisabled(page, await rowMenuItem(page, catId, T('global'), 'Edit'))).toBe(!mayChangeCategories)
	} finally {
		// the admin's category first: the test user may not delete it
		const [[, {ids}]] = await admin.call([['TaskList/query', {filter: {text: T('read only')}}, 'q']]),
			  [[, {ids: catIds}]] = await admin.call([['TaskCategory/query', {}, 'q']]),
			  [[, {list: cats}]] = await admin.call([['TaskCategory/get', {ids: catIds, properties: ['id', 'name']}, 'g']]);
		await admin.call([['TaskCategory/set', {destroy: cats.filter(c => c.name.startsWith(prefix)).map(c => c.id)}, 'd']]);
		ids.length && await admin.call([['TaskList/set', {destroy: ids}, 'd']]);
		await admin.dispose();
		await cleanUpTasks(page, prefix)
	}
});
