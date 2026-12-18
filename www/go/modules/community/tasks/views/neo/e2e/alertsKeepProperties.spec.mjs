import {cleanUp, component, expect, jmap, login, openDetail, saveDialog, test} from 'go-neo-e2e';

const title = `e2e alerts ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Task', 'title', title));

// The alert rows have an input for the time only: their FormContainer keeps the rest (id, action,
// relatedTo) through load + save (GOUI ContainerField keepUnknownValues). Without it the
// alerts lose their id on save and come back as new ones.
test('tasks: editing a task keeps its alerts with their ids', async ({neuralLink, page}) => {
	await login(page);

	// a relative alert can't be created over JMAP (Alert::setTrigger() reads the task before it is set):
	// absolute ones, the unit test formContainerKeepUnknown covers nested unknown properties
	const [[, {ids: [tasklistId]}]]  = await jmap(page, [['TaskList/query', {filter: {permissionLevel: 30, role: 'list'}, limit: 1}, 'q']]),
		  [[, {created: {t: {id}}}]] = await jmap(page, [['Task/set', {create: {t: {title, tasklistId, start: '2027-01-20', alerts: {
			  1: {trigger: {when: '2027-01-19T09:00:00'}},
			  2: {trigger: {when: '2027-01-20T08:00:00'}}
		  }}}}, 's']]),
		  alertsOf = async () => (await jmap(page, [['Task/get', {ids: [id], properties: ['alerts']}, 'g']]))[0][1].list[0].alerts,
		  before   = await alertsOf();

	expect(Object.keys(before)).toHaveLength(2);

	const app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'tasks/task/' + id);

	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();

	// a changed alert sends the alerts (unchanged ones the dialog doesn't submit): move the first one
	const dialogId = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
		  alertsId = await component(app, {reference: 'alerts'}, {rootId: dialogId}),
		  whenId   = await component(app, {className: 'GO.form.DateTimeField'}, {rootId: alertsId});

	await app.setProperties(whenId, {value: '2027-01-19T10:30:00'});

	const sent = await app.callMethod(whenId, 'getSubmitValue');

	await saveDialog(app, 'GO.community.tasks.TaskDialog', {title: title + ' edited'}, page);

	const after          = await alertsOf(),
		  [first, other] = Object.keys(before);

	// the same alerts (ids), the moved one with its new time, the other as it was
	expect(Object.keys(after)).toEqual(Object.keys(before));
	expect(Date.parse(after[first].trigger.when)).toBe(Date.parse(sent));
	expect(after[first].trigger.when).not.toEqual(before[first].trigger.when);
	expect(after[other]).toEqual(before[other]);
});
