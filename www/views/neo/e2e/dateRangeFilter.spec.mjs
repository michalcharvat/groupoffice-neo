import {cleanUp, component, credentials, expect, jmap, login, openModule, records, test, until} from './neuralLink.mjs';

// GO.form.DateRangeField as a user filters with it, on the History module's Date filter (card C02,
// docs/neo-test-coverage.md): a preset from its menu, a custom range from its dialog and its clear button
// set the LogEntry createdAt filter, and the grid lists what the server finds for it.
const name = `e2e daterange ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

test('History date filter: presets, a custom range and clear filter the log entries', async ({neuralLink, page}) => {
	// the history module is for administrators
	await login(page, credentials('admin_'));

	// a note writes a "create" log entry today
	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]);
	await jmap(page, [['Note/set', {create: {n: {name, content: '', noteBookId: bookId}}}, 's']]);

	const app     = await neuralLink.connectToApp('go'),
		  viewId  = await openModule(app, 'history'),
		  gridId  = await component(app, {reference: 'grid'}, {rootId: viewId}),
		  rangeId = await component(app, {reference: 'dateRange'}, {rootId: viewId}),
		  field   = page.locator('#' + rangeId),
		  text    = field.locator('.go-daterange-text'),
		  filter  = async () => (await app.getComponent(gridId, ['store.jmapFilter']))['store.jmapFilter'],
		  listed  = async () => (await records(app, gridId)).some(r => r.description === name),
		  preset  = async label => {
			  await field.locator('.go-field-box').click();
			  await page.locator('.go-menu .neo-list-item', {hasText: new RegExp('^' + label + '$')}).click();
			  await expect(page.locator('.go-menu')).toBeHidden()
		  };

	await app.callMethod(viewId, 'setFilter', [{text: name}]);

	// this week at first: the entry is there
	const week = (await app.getComponent(rangeId, ['value'])).value,
		  [weekFrom, weekUntil] = week.split('..');
	expect((Date.parse(weekUntil) - Date.parse(weekFrom)) / 864e5, 'seven days').toBe(6);
	expect((await filter()).createdAt, 'the grid filters on it').toBe(week);
	await until(listed, 'the entry in this week');

	// Yesterday: one day, shown once, and today's entry is gone
	await preset('Yesterday');
	const [from, until_] = (await app.getComponent(rangeId, ['value'])).value.split('..');
	expect(from).toBe(until_);
	expect((await filter()).createdAt).toBe(from + '..' + until_);
	await expect(text).toHaveText('Yesterday');
	await until(async () => !(await listed()), 'the entry filtered out');

	// Custom: the dialog opens with the current range (yesterday); From yesterday Until today brings it back
	await field.locator('.go-field-box').click();
	await page.locator('.go-menu .neo-list-item', {hasText: /^Custom$/}).click();
	const dialogId = await component(app, {className: 'GO.form.DateRangeDialog'}),
		  untilId  = await component(app, {reference: 'until'}, {rootId: dialogId}),
		  today    = new Date(Date.parse(from + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
	expect(String(await app.callMethod(untilId, 'getSubmitValue')).slice(0, 10)).toBe(from);
	await app.setProperties(untilId, {value: today});
	await page.locator(`#${dialogId} button`, {hasText: 'Ok'}).click();
	await until(async () => (await app.getComponent(rangeId, ['value'])).value === `${from}..${today}`, 'the custom range');
	expect((await filter()).createdAt).toBe(`${from}..${today}`);
	await expect(text).not.toHaveText('Yesterday');
	await until(listed, 'the entry in the custom range');

	// clear from Yesterday (entry gone): no date filter at all, and the entry is back
	await preset('Yesterday');
	await until(async () => !(await listed()), 'the entry filtered out again');
	await field.locator('.go-daterange-clear').click();
	await until(async () => (await app.getComponent(rangeId, ['value'])).value === null, 'the field cleared');
	expect((await filter()).createdAt).toBeUndefined();
	await expect(field.locator('.go-daterange-clear')).toHaveCount(0);
	await until(listed, 'the entry without a date filter')
});
