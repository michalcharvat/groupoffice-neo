import {apiSession, component, credentials, expect, jmap, login, openDetail, openModule, test, until} from 'go-neo-e2e';
import {cleanUpTasks, makeLists, makeTasks, userId} from './tasksHelpers.mjs';
import {writeFile} from 'node:fs/promises';

// The task detail's card is a field card in the lines look (view/taskFields.mjs): the same <dl> lines as before, ordered
// and hidden by the layout; the layout editor offers no columns or widths for it.
// NEO_SCREENSHOTS=<folder> saves the card (light, dark) and its HTML, desktop and 390x844, for a before / after check.

// fixed names: the screenshots of two runs compare
const prefix = 'e2e tlay',
	  T      = name => prefix + ' ' + name,
	  VIEW   = 'GO.community.tasks.TaskDetail';

// the instance's own layout of the detail, put back after the test; undefined: not read yet, nothing to restore
let original;

test.setTimeout(180000);
test.use({actionTimeout: 20000});

test.afterEach(async ({baseURL, page}) => {
	if (original !== undefined) {
		const admin = await apiSession(baseURL, credentials('admin_'));

		try {
			await admin.call([['core/Webclient/saveViewLayout', {viewKey: VIEW, layout: original}, 'r']])
		} finally {
			await admin.dispose()
		}
	}
	original = undefined;
	await cleanUpTasks(page, prefix)
});

/** the layout of the detail, saved as the editor does; read: keep the instance's own one to put back */
async function saveLayout(page, layout, read = false) {
	if (read) {
		const [[, state]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]);
		original = state.viewLayouts[VIEW] || null
	}
	await jmap(page, [['core/Webclient/saveViewLayout', {viewKey: VIEW, layout}, 'r']])
}

/** a task with every line of the card, its detail open */
async function openTask(neuralLink, page) {
	const me     = await userId(page),
		  [list] = await makeLists(page, [T('list')]),
		  [[, {created: {c}}]] = await jmap(page, [['TaskCategory/set', {create: {c: {name: T('cat'), ownerId: me}}}, 's']]),
		  [id]   = await makeTasks(page, list, [{
			  title: T('shown'), start: '2026-03-01', due: '2026-03-05', responsibleUserId: me, estimatedDuration: 5400,
			  percentComplete: 30, description: 'line one\nline two', location: 'Room <1>', categories: [c.id],
			  recurrenceRule: {frequency: 'weekly', interval: 1}
		  }]),
		  app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'tasks'),
		  detailId = viewId && await openDetail(app, 'tasks/task/' + id),
		  cardId   = await component(app, {reference: 'card'}, {rootId: detailId}),
		  card     = page.locator('#' + cardId);

	// the names load after the task
	await expect(card).toContainText(T('cat'), {timeout: 20000});
	await expect(card).toContainText(T('list'));

	return {app, detailId, card}
}

/** the terms of the card's lines */
const terms = card => card.locator('dl > dt').allTextContents();

const DEFAULT = ['Start at', 'Due at', 'List', 'Responsible', 'Estimated duration', 'Recurrence', 'Percent complete',
	'Description', 'Location', 'Categories'];

/** NEO_SCREENSHOTS: the card light and dark, and its HTML without the generated ids */
async function capture(page, card, name) {
	const dir = process.env.NEO_SCREENSHOTS;

	if (!dir) {
		return
	}

	await new Promise(resolve => setTimeout(resolve, 500));
	await writeFile(`${dir}/${name}-card.html`, (await card.evaluate(el => el.outerHTML)).replace(/ id="[^"]*"/g, ''));
	await card.screenshot({path: `${dir}/${name}-light.png`});
	await page.evaluate(() => document.body.classList.add('dark'));
	await card.screenshot({path: `${dir}/${name}-dark.png`});
	await page.evaluate(() => document.body.classList.remove('dark'))
}

for (const [name, viewport] of [['desktop', {width: 1280, height: 900}], ['phone', {width: 390, height: 844}]]) {
	test.describe(name, () => {
		test.use({viewport, hasTouch: name === 'phone'});

		test(`task detail (${name}): the card's lines in the default layout`, async ({neuralLink, page}) => {
			await login(page, credentials('admin_'));
			await saveLayout(page, null, true);
			await page.reload();

			const {card} = await openTask(neuralLink, page);

			expect(await terms(card)).toEqual(DEFAULT);
			await capture(page, card, 'task-' + name)
		});
	});
}

test('task detail layout: a moved and a removed line, the editor offers no columns or widths for the lines card', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));
	await saveLayout(page, {cards: {card: {fields: ['location', 'start', 'due', 'tasklistId', 'responsibleUserId',
		'estimatedDuration', 'recurrenceRule', 'percentComplete', 'description', 'categories']}}, hiddenFields: ['recurrenceRule']}, true);
	await page.reload();

	const {app, detailId, card} = await openTask(neuralLink, page);

	// Location moved first, Recurrence removed
	expect(await terms(card)).toEqual(['Location', ...DEFAULT.filter(term => term !== 'Location' && term !== 'Recurrence')]);
	await expect(card.locator('dl')).toContainText('Room <1>');

	// ⋮ Customize layout: the lines card has tiles but no Columns and no width buttons
	app.callMethod(detailId, 'editLayout');
	const win   = await component(app, {className: 'GO.detail.LayoutWindow'}),
		  lines = page.locator(`#${win} section.go-layout-card[data-record-id="card"]`);

	await expect(lines.locator('.go-layout-tile')).toHaveCount(9);
	await expect(lines.locator('.go-layout-columns')).toHaveCount(0);
	await expect(lines.locator('.go-layout-width')).toHaveCount(0);

	// its tile menu has no Width either
	await lines.locator('button[data-action="menu"][data-key="location"]').click();
	await expect(page.locator('.neo-menu-list:visible .neo-list-item', {hasText: 'Move later'})).toBeVisible();
	await expect(page.locator('.neo-menu-list:visible .neo-list-item', {hasText: 'Width'})).toHaveCount(0);
	await page.keyboard.press('Escape');

	// remove Due at, save
	await lines.locator('button[data-action="remove"][data-key="due"]').click();
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: win})).click();
	await until(async () => !(await app.getComponent(detailId, ['editingLayout'])).editingLayout, 'the editor to close');

	const [[, state]] = await jmap(page, [['core/Webclient/getState', {}, 'g']]);

	expect(state.viewLayouts[VIEW].hiddenFields).toEqual(expect.arrayContaining(['recurrenceRule', 'due']));
	await until(async () => !(await terms(card)).includes('Due at'), 'Due at gone from the card');
	expect(await terms(card)).toEqual(['Location', 'Start at', 'List', 'Responsible', 'Estimated duration', 'Percent complete',
		'Description', 'Categories'])
});
