import {component, expect, jmap, login, test, until} from 'go-neo-e2e';
import {checkOnly, cleanUpTasks, getTasks, keepTaskSettings, makeLists, makeTasks, openTasks, scheduleEntry, untilGone, userId, ymd} from './tasksHelpers.mjs';

// The board of tasks (neo only), driven like a user: the toolbar switch, the columns per grouping, the group by menu,
// a card's ⋯ menu (move, edit), a double click, dragging a card, "Show all". FEATURES.md rows 46-52.
const prefix = `e2e tb ${Date.now()}`,
	  T      = name => prefix + ' ' + name;

// a click that can't happen fails at its step, not at the test's timeout
test.use({actionTimeout: 20000});

test.afterEach(({page}) => cleanUpTasks(page, prefix));

/** a card of the board in the column `status`, by its title */
const card = (page, boardId, status, title) => page.locator(`[id="${boardId}__col__${status}"] .neo-board-card`).filter({hasText: title}).first();

test('tasks board: switch, status columns, ⋯ move and edit, group by, list columns, Show all', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page);

	const settings = await keepTaskSettings(page),
		  me       = await userId(page),
		  [list]   = await makeLists(page, [T('board')]),
		  [todo, doing] = await makeTasks(page, list, [
			  {title: T('todo'), start: ymd(-1), due: ymd(-1), priority: 1},
			  {title: T('doing'), progress: 'in-progress', percentComplete: 40, responsibleUserId: me},
			  {title: T('done'), progress: 'completed'}
		  ]),
		  stored = async () => (await jmap(page, [['User/get', {ids: [me], properties: ['neoTasksSettings']}, 'g']]))[0][1].list[0].neoTasksSettings;

	try {
		await settings.set({neoTasksSettings: {view: 'list', boardGroupBy: 'progress'}});

		let {app, viewId, gridId, listId, scheduleId} = await openTasks(neuralLink, page);
		const ref = reference => component(app, {reference}, {rootId: viewId}),
			  boardId = await ref('board'),
			  viewButton = page.locator('#' + await ref('viewButton'));

		await checkOnly(page, app, listId, [T('board')]);
		await scheduleEntry(page, scheduleId, 'All').click();

		// row 46: the toolbar switch shows the board instead of the grid, remembered per user
		await viewButton.click();
		await until(async () => (await app.getComponent(boardId, ['hidden'])).hidden === false, 'the board shown');
		expect((await app.getComponent(gridId, ['hidden'])).hidden).toBe(true);
		await until(async () => (await stored()).view === 'board', 'view board saved');
		await expect(page.locator('#' + await ref('boardHint'))).toContainText('Closed tasks of the last 14 days');

		// row 47: status columns, a card per task in its progress, with priority, assignee, progress and overdue
		await expect(card(page, boardId, 'needs-action', T('todo'))).toBeVisible({timeout: 20000});
		await expect(card(page, boardId, 'in-progress', T('doing'))).toBeVisible();
		await expect(card(page, boardId, 'completed', T('done'))).toBeVisible();
		await expect(card(page, boardId, 'needs-action', T('todo')).locator('.go-icon', {hasText: 'priority_high'})).toBeVisible();

		// row 49: ⋯ → Move to In progress patches the progress
		await card(page, boardId, 'needs-action', T('todo')).hover();
		await card(page, boardId, 'needs-action', T('todo')).locator('.neo-board-card-menu-button').click();
		await page.locator('.neo-menu-list:visible .neo-list-item', {hasText: 'Move to In progress'}).click();
		await until(async () => (await getTasks(page, [todo]))[0].progress === 'in-progress', 'todo in progress on the server');
		await expect(card(page, boardId, 'in-progress', T('todo'))).toBeVisible({timeout: 20000});

		// row 49: ⋯ → Edit... and a double click open the task
		await card(page, boardId, 'in-progress', T('doing')).hover();
		await card(page, boardId, 'in-progress', T('doing')).locator('.neo-board-card-menu-button').click();
		await page.locator('.neo-menu-list:visible .neo-list-item', {hasText: 'Edit'}).click();
		let dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'});
		await until(async () => String((await app.getComponent(dialogId, ['form.currentId']))['form.currentId']) === doing, 'doing in the dialog');
		await app.callMethod(dialogId, 'close');
		await untilGone(app, dialogId, 'the dialog to close');
		await card(page, boardId, 'in-progress', T('doing')).locator('.neo-board-card-title').dblclick();
		dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'});
		await until(async () => String((await app.getComponent(dialogId, ['form.currentId']))['form.currentId']) === doing, 'doing in the dialog again');
		await app.callMethod(dialogId, 'close');
		await untilGone(app, dialogId, 'the dialog to close');

		// row 50: dragging a card to another column patches the task
		const dragToCompleted = async () => {
			const from = await card(page, boardId, 'in-progress', T('doing')).boundingBox(),
				  to   = await page.locator(`[id="${boardId}__col__completed"]`).boundingBox();
			await page.mouse.move(from.x + 20, from.y + 10);
			await page.mouse.down();
			await page.waitForTimeout(200);
			for (let step = 1; step <= 20; step++) {
				await page.mouse.move(from.x + 20 + (to.x + to.width / 2 - from.x - 20) * step / 20, from.y + 10 + (to.y + 80 - from.y - 10) * step / 20);
				await page.waitForTimeout(40)
			}
			await page.mouse.up()
		};
		const completed = async () => (await getTasks(page, [doing]))[0].progress === 'completed';
		await dragToCompleted();
		// shortcut: a drag that started before the card was ready is tried once more
		await until(completed, 'doing completed by the drop', 8000).catch(async () => {
			await dragToCompleted();
			await until(completed, 'doing completed by the second drop')
		});

		// row 48: Group by → Priority: a column per priority, remembered
		const groupBy = page.locator('#' + await ref('groupByButton')),
			  menu    = page.locator('.neo-menu-list:visible .neo-list-item');
		await groupBy.click();
		// row 51: List columns need one checked list with columns: this list has none
		await expect(menu.filter({hasText: 'List columns'})).toHaveClass(/neo-disabled/);
		await menu.filter({hasText: 'Priority'}).click();
		await until(async () => (await stored()).boardGroupBy === 'priority', 'group by priority saved');
		await until(async () => JSON.stringify((await app.getComponent(boardId, ['boardColumns'])).boardColumns.map(c => c.title)) === JSON.stringify(['Low', 'Normal', 'High']), 'the priority columns');

		// row 51: a list with columns: List columns offered, a column per TaskListGroup
		await jmap(page, [['TaskList/set', {update: {[list]: {groups: [{name: 'Todo', progressChange: 'needs-action'}, {name: 'Done', progressChange: 'completed'}]}}}, 's']]);
		await until(async () => ((await app.callMethod(listId, 'store.get', [list]))?.groups || []).length === 2, 'the list columns loaded (push)');
		await groupBy.click();
		await expect(menu.filter({hasText: 'List columns'})).not.toHaveClass(/neo-disabled/);
		await menu.filter({hasText: 'List columns'}).click();
		await until(async () => JSON.stringify((await app.getComponent(boardId, ['boardColumns'])).boardColumns.map(c => c.title)) === JSON.stringify(['Todo', 'Done']), 'the list columns');

		// row 52: Show all: the list with the completed tasks
		await page.locator('#' + await ref('boardHint')).getByRole('button', {name: 'Show all'}).click();
		await until(async () => (await app.getComponent(gridId, ['hidden'])).hidden === false, 'the grid shown');
		expect((await app.getComponent(await ref('showCompleted'), ['checked'])).checked).toBe(true);
		await until(async () => (await stored()).view === 'list', 'view list saved');

		// row 46: the board view comes back after a reload
		await viewButton.click();
		await until(async () => (await stored()).view === 'board', 'view board saved again');
		({app, viewId} = await openTasks(neuralLink, page));
		await until(async () => (await app.getComponent(await component(app, {reference: 'board'}, {rootId: viewId}), ['hidden'])).hidden === false, 'the board after the reload')
	} finally {
		await settings.restore()
	}
});
