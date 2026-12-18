import {component, expect, jmap, login, records, searchToolbar, test, until} from 'go-neo-e2e';
import {checkOnly, checkRow, cleanUpTasks, clickYes, getTasks, keepTaskSettings, makeLists, makeTasks, openTasks,
		scheduleEntry, taskRow, untilGone, untilStateSaved, untilTitles, ymd} from './tasksHelpers.mjs';

// The task grid (center) of tasks, driven like a user: the check column, a click, a double click, Add, the multi select
// toolbar (merge, delete), dragging onto a list, ⋮ Export / Import. FEATURES.md rows 23, 31-43.
const prefix = `e2e tg ${Date.now()}`,
	  T      = name => prefix + ' ' + name;

// a click that can't happen fails at its step, not at the test's timeout
test.use({actionTimeout: 20000});

test.afterEach(({page}) => cleanUpTasks(page, prefix));

test('tasks grid: check column, row → detail and route, double click edits, Add in the checked list with today', async ({neuralLink, page}) => {
	await login(page);

	const settings = await keepTaskSettings(page),
		  [a, b]   = await makeLists(page, [T('A'), T('B')]),
		  [one]    = await makeTasks(page, a, [{title: T('one')}]);

	let restoreCompleted;
	try {
		// row 40: "Set today for start and due date" (and the default list A, which the checked B overrides)
		await settings.set({tasksSettings: {rememberLastItems: false, defaultTasklistId: Number(a), defaultDate: true}});

		const {app, viewId, gridId, scheduleId, listId, detailId, newId, titleId} = await openTasks(neuralLink, page),
			  mainId = await component(app, {className: 'GO.view.MainView'});

		await checkOnly(page, app, listId, [T('A')]);
		await scheduleEntry(page, scheduleId, 'All').click();
		await untilTitles(app, gridId, prefix, [T('one')], 'the task of A');

		// row 32: the title counts the tasks
		await until(async () => (await app.getComponent(titleId, ['subtitle'])).subtitle === '1 task', 'the count "1 task"');

		// "Show completed" on: a completed task stays in the grid
		const completedId = await component(app, {reference: 'showCompleted'}, {rootId: viewId});
		if (!(await app.getComponent(completedId, ['checked'])).checked) {
			await page.locator('#' + completedId).getByText('Show completed').click();
			// the flag lives in the saved client state (tasks-main), not in the user settings: switched back below
			restoreCompleted = async () => {
				await page.locator('#' + completedId).getByText('Show completed').click();
				await untilStateSaved(page, 'tasks-main', '"showCompleted":false')
			}
		}

		// row 34: the check column completes the task, again: needs action
		await taskRow(page, gridId, T('one')).locator('.go-check').click();
		await until(async () => (await getTasks(page, [one]))[0].progress === 'completed', 'the task completed');
		// the row follows (push) and shows it checked
		await until(async () => (await records(app, gridId)).find(r => String(r.id) === one)?.progress === 'completed', 'the row completed');
		await expect(taskRow(page, gridId, T('one')).locator('.go-check')).toHaveClass(/go-checked/, {timeout: 20000});
		await taskRow(page, gridId, T('one')).locator('.go-check').click();
		await until(async () => (await getTasks(page, [one]))[0].progress === 'needs-action', 'the task open again');

		// row 35: a click shows it in the detail and routes to it
		await taskRow(page, gridId, T('one')).locator('[role=gridcell]').nth(2).click();
		await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === one, 'the task in the detail');
		await until(async () => (await app.getComponent(mainId, ['activeHash'])).activeHash === 'tasks/task/' + one, 'the route of the task');

		// row 36: a double click edits it
		await taskRow(page, gridId, T('one')).locator('[role=gridcell]').nth(2).dblclick();
		let dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'});
		const titleField = await component(app, {name: 'title'}, {rootId: dialogId});
		await until(async () => (await app.getComponent(titleField, ['value'])).value === T('one'), 'the task in the dialog');
		await app.callMethod(dialogId, 'close');
		await untilGone(app, dialogId, 'the dialog to close');

		// rows 39, 40: Add with list B checked: list B and today as start and due; the saved task is selected and shown
		await checkOnly(page, app, listId, [T('B')]);
		await page.locator('#' + newId).click();
		dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'});
		const listCombo = await component(app, {reference: 'tasklistId'}, {rootId: dialogId}),
			  startId   = await component(app, {reference: 'start'}, {rootId: dialogId}),
			  dueId     = await component(app, {reference: 'due'}, {rootId: dialogId}),
			  saveId    = await component(app, {reference: 'saveButton'}, {rootId: dialogId});
		await until(async () => String((await app.callMethod(listCombo, 'getSubmitValue'))) === b, 'list B preset');
		expect((await app.getComponent(startId, ['value'])).value).toBe(ymd());
		expect((await app.getComponent(dueId, ['value'])).value).toBe(ymd());
		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
		await page.locator(`#${dialogId} input[name=title]`).fill(T('new'));
		await page.locator('#' + saveId).click();
		await untilGone(app, dialogId, 'the dialog to close after save');
		await until(async () => (await app.getComponent(detailId, ['record'])).record?.title === T('new'), 'the new task in the detail');
		const [[, {ids: [newTask]}]] = await jmap(page, [['Task/query', {filter: {text: T('new')}}, 'q']]),
			  [saved] = await getTasks(page, [newTask]);
		expect({list: String(saved.tasklistId), start: saved.start, due: saved.due}).toEqual({list: b, start: ymd(), due: ymd()})
	} finally {
		await restoreCompleted?.();
		await settings.restore()
	}
});

test('tasks grid: the multi select toolbar merges and deletes the selected tasks', async ({neuralLink, page}) => {
	await login(page);

	const settings = await keepTaskSettings(page),
		  [a]      = await makeLists(page, [T('M')]),
		  [m1, m2] = await makeTasks(page, a, [{title: T('m1'), description: 'first'}, {title: T('m2'), description: 'second'}]),
		  [d1, d2] = await makeTasks(page, a, [{title: T('d1')}, {title: T('d2')}]),
		  idsOf    = async names => names.map(n => ({d1, d2})[n]);

	try {
		const {app, viewId, gridId, scheduleId, listId} = await openTasks(neuralLink, page),
			  toolbarId = await component(app, {reference: 'multiSelectToolbar'}, {rootId: viewId}),
			  toolbar   = page.locator('#' + toolbarId);

		await checkOnly(page, app, listId, [T('M')]);
		await scheduleEntry(page, scheduleId, 'All').click();
		await untilTitles(app, gridId, prefix, [T('m1'), T('m2'), T('d1'), T('d2')], 'the four tasks');

		// row 37: two selected show the toolbar; Merge asks, keeps the first selected (its id) and opens it; the server
		// copies the non-empty fields of the other one over it (core Entity::mergeProp(), GO 26 alike): m2's title
		await taskRow(page, gridId, T('m1')).locator('[role=gridcell]').nth(2).click();
		await taskRow(page, gridId, T('m2')).locator('[role=gridcell]').nth(2).click({modifiers: ['ControlOrMeta']});
		await expect(toolbar).toBeVisible();
		await toolbar.getByRole('button', {name: 'Merge'}).click();
		await clickYes(page, app);
		const dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'});
		await until(async () => String((await app.getComponent(dialogId, ['form.currentId']))['form.currentId']) === m1, 'the merged task m1 in the dialog');
		await app.callMethod(dialogId, 'close');
		await untilGone(app, dialogId, 'the dialog to close');
		const [[, {list: kept, notFound}]] = await jmap(page, [['Task/get', {ids: [m1, m2], properties: ['id', 'title']}, 'g']]);
		expect(notFound.map(String), 'm2 merged away').toEqual([m2]);
		expect(kept.map(t => t.title), 'm1 kept with the title of m2').toEqual([T('m2')]);
		await until(async () => JSON.stringify((await records(app, gridId)).filter(r => r.title?.startsWith(prefix)).map(r => String(r.id)).sort()) === JSON.stringify([m1, ...(await idsOf(['d1', 'd2']))].sort()), 'm2 merged into m1');

		// row 38: Delete of the toolbar asks, deletes both selected
		await taskRow(page, gridId, T('d1')).locator('[role=gridcell]').nth(2).click();
		await taskRow(page, gridId, T('d2')).locator('[role=gridcell]').nth(2).click({modifiers: ['ControlOrMeta']});
		await expect(toolbar).toBeVisible();
		await toolbar.getByRole('button', {name: 'Delete'}).click();
		await clickYes(page, app);
		await untilTitles(app, gridId, prefix, [T('m2')], 'd1 and d2 deleted, the merged task left')
	} finally {
		await settings.restore()
	}
});

// row 23: tasks dragged onto a list in the west move there; a selected task takes the selection with it
test('tasks grid: dragging tasks onto a list moves them', async ({neuralLink, page}) => {
	await login(page);

	const settings = await keepTaskSettings(page),
		  [from, to] = await makeLists(page, [T('from'), T('to')]),
		  ids = await makeTasks(page, from, [{title: T('d1')}, {title: T('d2')}, {title: T('d3')}]),
		  stored = async () => Object.fromEntries((await getTasks(page, ids, ['title', 'tasklistId'])).map(t => [t.title.replace(prefix + ' ', ''), String(t.tasklistId)]));

	try {
		const {app, viewId, gridId, scheduleId, listId} = await openTasks(neuralLink, page),
			  drag = async (source, target) => {
				  const a = await source.boundingBox(), b = await target.boundingBox();

				  await page.mouse.move(a.x + 60, a.y + a.height / 2);
				  await page.mouse.down();
				  for (let step = 1; step <= 15; step++) {
					  await page.mouse.move(a.x + 60 + (b.x + 40 - a.x - 60) * step / 15, a.y + a.height / 2 + (b.y + b.height / 2 - a.y - a.height / 2) * step / 15);
					  await page.waitForTimeout(30)
				  }
				  await page.mouse.up()
			  };

		await checkOnly(page, app, listId, [T('from')]);
		await scheduleEntry(page, scheduleId, 'All').click();
		await untilTitles(app, gridId, prefix, [T('d1'), T('d2'), T('d3')], 'the three tasks');

		await drag(taskRow(page, gridId, T('d1')), checkRow(page, listId, T('to')));
		await until(async () => JSON.stringify(await stored()) === JSON.stringify({d1: to, d2: from, d3: from}), 'd1 moved');

		await untilTitles(app, gridId, prefix, [T('d2'), T('d3')], 'd1 left the grid');
		await taskRow(page, gridId, T('d2')).locator('[role=gridcell]').nth(2).click();
		await taskRow(page, gridId, T('d3')).locator('[role=gridcell]').nth(2).click({modifiers: ['ControlOrMeta']});
		await drag(taskRow(page, gridId, T('d3')), checkRow(page, listId, T('to')));
		await until(async () => JSON.stringify(await stored()) === JSON.stringify({d1: to, d2: to, d3: to}), 'd2 and d3 moved')
	} finally {
		await settings.restore()
	}
});

// rows 42, 43: ⋮ Export JSON downloads what the grid shows; ⋮ Import of an iCalendar file into the checked list
test('tasks grid: export and import from the ⋮ menu', async ({neuralLink, page}) => {
	await login(page);

	const settings = await keepTaskSettings(page),
		  [list]   = await makeLists(page, [T('io')]);

	await makeTasks(page, list, [{title: T('x1')}, {title: T('x2')}]);

	try {
		const {app, viewId, gridId, scheduleId, listId} = await openTasks(neuralLink, page),
			  more = page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: viewId})),
			  menu = page.locator('.neo-menu-list:visible .neo-list-item');

		await checkOnly(page, app, listId, [T('io')]);
		await scheduleEntry(page, scheduleId, 'All').click();
		await untilTitles(app, gridId, prefix, [T('x1'), T('x2')], 'the two tasks');

		// row 43: Export → JSON, the query the grid shows
		await more.click();
		await menu.filter({hasText: 'Export'}).click();
		const downloading = page.waitForEvent('download', {timeout: 60000});
		await menu.filter({hasText: 'JSON'}).click();
		const download = await downloading,
			  exported = JSON.parse(await (await download.createReadStream()).toArray().then(chunks => Buffer.concat(chunks).toString('utf8')));

		expect(exported.map(t => t.title).sort()).toEqual([T('x1'), T('x2')]);

		// row 42: Import: the checked list preset; "Import list ID from CSV file" takes the list away; an .ics file adds
		// its task to the list
		await more.click();
		await menu.filter({hasText: 'Import'}).click();
		const dialogId = await component(app, {className: 'GO.community.tasks.ImportTaskDialog'}),
			  comboId  = await component(app, {reference: 'tasklistId'}, {rootId: dialogId}),
			  idFromId = await component(app, {reference: 'idFromFile'}, {rootId: dialogId});
		await until(async () => String(await app.callMethod(comboId, 'getSubmitValue')) === list, 'the checked list preset');
		await page.locator('#' + idFromId).getByText('Import list ID from CSV file').click();
		await until(async () => (await app.getComponent(comboId, ['disabled'])).disabled === true, 'the list combo disabled');
		await page.locator('#' + idFromId).getByText('Import list ID from CSV file').click();
		await until(async () => (await app.getComponent(comboId, ['disabled'])).disabled === false, 'the list combo enabled');

		const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//e2e//EN', 'BEGIN:VTODO', `UID:${prefix.replace(/ /g, '-')}@e2e`,
					 `SUMMARY:${T('imported')}`, 'DTSTAMP:20261217T120000Z', 'END:VTODO', 'END:VCALENDAR', ''].join('\r\n'),
			  choosing = page.waitForEvent('filechooser');
		await page.locator('#' + await component(app, {reference: 'upload'}, {rootId: dialogId})).click();
		await (await choosing).setFiles({name: 'tasks.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics)});

		// imported in the background (a CLI process): no push for it, see FEATURES.md
		const imported = await until(async () => {
			const [[, {ids}]] = await jmap(page, [['Task/query', {filter: {text: T('imported')}}, 'q']]);
			return ids.length ? ids : null
		}, 'the imported task on the server', 60000);
		expect(String((await getTasks(page, imported))[0].tasklistId)).toBe(list)
	} finally {
		await settings.restore()
	}
});

// row 33: the toolbar search, also with name:value
test('tasks grid: the toolbar search narrows the grid', async ({neuralLink, page}) => {
	await login(page);

	const settings = await keepTaskSettings(page),
		  [list]   = await makeLists(page, [T('s')]);

	await makeTasks(page, list, [{title: T('apple')}, {title: T('pear')}]);

	try {
		const {app, viewId, gridId, scheduleId, listId, newId} = await openTasks(neuralLink, page);

		await checkOnly(page, app, listId, [T('s')]);
		await scheduleEntry(page, scheduleId, 'All').click();
		await untilTitles(app, gridId, prefix, [T('apple'), T('pear')], 'both tasks');
		await searchToolbar(page, app, newId, 'pear');
		await untilTitles(app, gridId, prefix, [T('pear')], 'the search for pear');
		await searchToolbar(page, app, newId, 'title:apple');
		await untilTitles(app, gridId, prefix, [T('apple')], 'the search title:apple');
		await searchToolbar(page, app, newId, '');
		await untilTitles(app, gridId, prefix, [T('apple'), T('pear')], 'both again')
	} finally {
		await settings.restore()
	}
});
