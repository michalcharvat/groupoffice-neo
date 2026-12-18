import {cleanUp, component, expect, jmap, openModule, records, until} from 'go-neo-e2e';

// Shared steps of the tasks specs: open the module, make lists and tasks over JMAP, find west rows and menus, keep
// the user's task settings. Not a spec (no `.spec.`): Playwright doesn't run it.

/**
 * Reloads the page (lists and settings made over JMAP since the last load are then read: a list's subscription is a
 * per-user property without a push), opens the tasks module and waits for its first load.
 * @param {Object} neuralLink
 * @param {Object} page
 * @returns {Promise<Object>} app and the ids of the view's parts
 */
export async function openTasks(neuralLink, page) {
	await reloadApp(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'tasks');

	await app.callMethod(viewId, 'initialLoad.then');

	const ref = reference => component(app, {reference}, {rootId: viewId});

	return {
		app, viewId,
		gridId    : await ref('grid'),
		listId    : await ref('taskListList'),
		catId     : await ref('categoryList'),
		titleId   : await ref('tableTitle'),
		scheduleId: await ref('scheduleList'),
		detailId  : await ref('detail'),
		newId     : await ref('newButton')
	}
}

/**
 * Reloads the page and waits for the shell: the app reads the user's task settings once (a JMAP change after that
 * is not seen until a reload)
 */
export async function reloadApp(page) {
	await page.reload();
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000})
}

/** waits until the server has the client state `name` (core/Webclient/saveState is sent after a delay) with `part` in it */
export async function untilStateSaved(page, name, part) {
	await until(async () => ((await jmap(page, [['core/Webclient/getState', {}, 's']]))[0][1].state?.[name] || '').includes(part),
		`the state ${name} with ${part} saved`)
}

/** the user's id */
export async function userId(page) {
	return String((await (await page.request.get('/api/jmap.php')).json()).userId)
}

/**
 * Task lists of the test user (role list), subscribed
 * @param {Object} page
 * @param {String[]} names
 * @returns {Promise<String[]>} ids
 */
export async function makeLists(page, names) {
	const [[, {created, notCreated}]] = await jmap(page, [['TaskList/set', {create: Object.fromEntries(names.map((name, i) => ['l' + i, {name, role: 'list'}]))}, 's']]);

	expect(notCreated ?? null, 'the lists created').toBeNull();

	const ids = names.map((n, i) => String(created['l' + i].id));

	// a new list is not subscribed for its creator by itself
	await jmap(page, [['TaskList/set', {update: Object.fromEntries(ids.map(id => [id, {isSubscribed: true}]))}, 'u']]);

	return ids
}

/**
 * @param {Object} page
 * @param {String} tasklistId
 * @param {Object[]} tasks Task properties, at least title
 * @returns {Promise<String[]>} ids
 */
export async function makeTasks(page, tasklistId, tasks) {
	const [[, {created, notCreated}]] = await jmap(page, [['Task/set', {create: Object.fromEntries(tasks.map((task, i) => ['t' + i, {tasklistId, ...task}]))}, 's']]);

	expect(notCreated ?? null, 'the tasks created').toBeNull();

	return tasks.map((t, i) => String(created['t' + i].id))
}

/** Task/get of these ids */
export async function getTasks(page, ids, properties = ['id', 'title', 'progress', 'tasklistId', 'responsibleUserId', 'start', 'due', 'percentComplete', 'categories', 'alerts']) {
	const [[, {list}]] = await jmap(page, [['Task/get', {ids, properties}, 'g']]);

	return list
}

/** "Y-m-d" of today + `days` (local time of the test machine, the user's zone on the dev servers) */
export function ymd(days = 0) {
	const d = new Date();

	d.setDate(d.getDate() + days);

	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** a row of a west check list by its exact text */
export function checkRow(page, listId, name) {
	return page.locator(`#${listId} .neo-list-item`).filter({has: page.locator('.go-check-list-text', {hasText: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$')})})
}

/** opens the ⋮ of a west row and returns its menu item `text` */
export async function rowMenuItem(page, listId, name, text) {
	const row = checkRow(page, listId, name);

	await row.hover();
	await row.locator('.go-row-menu').click();

	const item = page.locator('.neo-menu-list:visible .neo-list-item', {hasText: text});
	await expect(item.first()).toBeVisible();

	return item.first()
}

/** whether the visible menu item is disabled; closes the menu */
export async function isDisabled(page, item) {
	const disabled = (await item.getAttribute('class')).includes('neo-disabled');

	await page.keyboard.press('Escape');
	return disabled
}

/** the schedule entry `text` of the west (its icon, then the text) */
export function scheduleEntry(page, scheduleId, text) {
	return page.locator(`#${scheduleId} .neo-list-item`).filter({hasText: new RegExp('^\\s*\\S*\\s*' + text + '\\s*$')}).first()
}

/** ids checked in a check list */
export async function checkedIds(app, listId) {
	return (await app.callMethod(listId, 'getCheckedIds')).map(String).sort()
}

/** checks exactly the rows named `names` with their check boxes */
export async function checkOnly(page, app, listId, names) {
	const all = await records(app, listId),
		  ids = all.filter(r => names.includes(r.name)).map(r => String(r.id)).sort();

	expect(ids.length, 'the rows ' + names.join(', ') + ' listed').toBe(names.length);

	for (const item of all) {
		const want = names.includes(item.name),
			  has  = (await checkedIds(app, listId)).includes(String(item.id));

		if (want !== has) {
			await checkRow(page, listId, item.name).locator('.go-check').click()
		}
	}

	await until(async () => JSON.stringify(await checkedIds(app, listId)) === JSON.stringify(ids), 'checked ' + names.join(', '))
}

/** the grid's records once its store loaded */
export async function gridRecords(app, gridId) {
	await until(async () => !(await app.getComponent(gridId, ['store.isLoading']))['store.isLoading'], 'the grid to load');
	return records(app, gridId)
}

/** waits until the titles of the grid starting with `prefix`, sorted, are `expected` */
export async function untilTitles(app, gridId, prefix, expected, message) {
	let last;

	try {
		await until(async () => JSON.stringify(last = (await gridRecords(app, gridId)).map(r => r.title).filter(t => t?.startsWith(prefix)).sort())
			=== JSON.stringify([...expected].sort()), message)
	} catch (e) {
		throw new Error(`${e.message}: ${JSON.stringify(last)}`)
	}
}

/** the grid row of a task, by its title */
export function taskRow(page, gridId, title) {
	return page.locator(`#${gridId} [role=row]`).filter({hasText: title}).first()
}

/** clicks Yes of the open confirm dialog, waits until it closes */
export async function clickYes(page, app) {
	const dialogId = await component(app, {className: 'GO.view.ConfirmDialog'});

	await page.locator('#' + await component(app, {reference: 'default-button'}, {rootId: dialogId})).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the confirm dialog to close')
}

/** waits until a component is gone */
export async function untilGone(app, id, message) {
	await until(async () => !(await app.queryComponent({id}, ['id'])).length, message)
}

/**
 * Keeps the user's tasks settings; `restore()` puts them back.
 * @returns {Promise<{original: Object, restore: Function, set: Function}>}
 */
export async function keepTaskSettings(page) {
	const id = await userId(page),
		  [[, {list: [user]}]] = await jmap(page, [['User/get', {ids: [id], properties: ['tasksSettings', 'neoTasksSettings', 'taskPortletTaskLists']}, 'g']]),
		  {tasksSettings: t, neoTasksSettings: n} = user,
		  set = values => jmap(page, [['User/set', {update: {[id]: values}}, 's']]);

	return {
		id, original: user, set,
		async restore() {
			const [[, {notUpdated}]] = await set({
				tasksSettings       : {defaultTasklistId: t?.defaultTasklistId ?? null, lastTasklistIds: t?.lastTasklistIds ?? [], rememberLastItems: t?.rememberLastItems ?? false, defaultDate: t?.defaultDate ?? false},
				neoTasksSettings    : {view: n?.view ?? null, boardGroupBy: n?.boardGroupBy ?? null},
				taskPortletTaskLists: user.taskPortletTaskLists ?? []
			});

			expect(notUpdated ?? null, 'the task settings restored').toBeNull()
		}
	}
}

/** deletes the tasks, categories and lists whose name starts with `prefix` */
export async function cleanUpTasks(page, prefix) {
	await cleanUp(page, 'Task', 'title', prefix);
	await cleanUp(page, 'TaskCategory', 'name', prefix, {filter: {}});
	await cleanUp(page, 'TaskList', 'name', prefix, {filter: {}});
	await cleanUp(page, 'EntityFilter', 'name', prefix, {filter: {entity: 'Task'}})
}
