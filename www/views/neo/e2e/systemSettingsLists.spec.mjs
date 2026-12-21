import {cleanUp, component, confirm, credentials, expect, jmap, login, openSystemSettings, searchToolbar, test, until} from './neuralLink.mjs';
import {coreModule, dialogButton, domQuiet, exists, setCoreSettings, settingsReady} from './settingsHelpers.mjs';

// The list cards of System settings as an administrator (docs/neo-test-coverage.md, card C05): Oauth 2.0
// (GO.oauth.SystemSettingsPanel, an EntityListPanel), Manage system tasks (GO.cron.SystemSettingsCronGrid on the
// legacy core/cron controller), Authentication's allowed groups (GO.systemsettings.AuthAllowGroupGrid) and Default
// permissions (GO.defaultpermissions.ShareWindow). Each test deletes what it creates and puts back what it changes.

const prefix = 'e2e-c05-' + Date.now() + '-';

/**
 * A shown row of a grid by a text in it (the grid keeps hidden rows for reuse)
 * @param {Object} page
 * @param {String} gridId
 * @param {String} text
 */
function row(page, gridId, text) {
	return page.locator(`#${gridId} [role=row]`, {hasText: text}).filter({visible: true})
}

/**
 * The jobs of core/cron/store (legacy)
 * @param {Object} page
 * @returns {Promise<Object[]>}
 */
async function cronJobs(page) {
	const {results} = await (await page.request.get('/index.php?r=core/cron/store')).json();

	expect(Array.isArray(results), 'core/cron/store answers').toBe(true);
	return results
}

test.afterEach(async ({page}) => {
	await cleanUp(page, 'OauthClient', 'name', prefix, {filter: {}});
	await cleanUp(page, 'Group', 'name', prefix);

	const jobs = (await cronJobs(page)).filter(job => String(job.name).startsWith(prefix));

	if (jobs.length) {
		await page.request.post('/index.php?r=core/cron/store', {form: {delete_keys: JSON.stringify(jobs.map(job => job.id))}});
		expect((await cronJobs(page)).filter(job => String(job.name).startsWith(prefix)), 'cron jobs left behind').toEqual([])
	}
});

test('Oauth 2.0: a client is added with two redirect URIs and a secret, made public, deleted from its row menu', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  name     = prefix + 'client',
		  clients  = async () => {
			  const [, [, {list}]] = await jmap(page, [['OauthClient/query', {}, 'q'],
				  ['OauthClient/get', {'#ids': {resultOf: 'q', name: 'OauthClient/query', path: '/ids'}, properties: ['id', 'name', 'identifier', 'redirectUri', 'isConfidential']}, 'g']]);

			  return list.filter(client => client.name === name)
		  },
		  dialogId = await openSystemSettings(app, 'oauth2');

	await settingsReady(app, dialogId);

	const panelId = await component(app, {className: 'GO.oauth.SystemSettingsPanel'}, {rootId: dialogId}),
		  gridId  = await until(() => component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: panelId}), 'the client list');

	await page.locator('#' + panelId).getByText('Add client', {exact: true}).click();

	let clientId = await component(app, {className: 'GO.oauth.ClientDialog'}),
		form     = page.locator('#' + clientId),
		secretId = await component(app, {name: 'secret'}, {rootId: clientId});

	// public by default: no secret
	expect((await app.getComponent(secretId, ['disabled'])).disabled).toBe(true);
	await form.locator(`#${await component(app, {name: 'name'}, {rootId: clientId})} input`).fill(name);
	await form.locator(`#${await component(app, {name: 'identifier'}, {rootId: clientId})} input`).fill(name + '-id');
	await form.locator(`#${await component(app, {name: 'redirectUri'}, {rootId: clientId})} textarea`).fill('https://a.example/cb\nhttps://b.example/cb');

	// confidential: the secret is needed for a new client
	await form.getByText('Is confidential', {exact: true}).click();
	await until(async () => (await app.getComponent(secretId, ['disabled', 'required'])).required === true, 'the secret required');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: clientId})).click();
	expect(await exists(app, clientId)).toBe(true);
	await form.locator(`#${secretId} input`).fill('e2e-secret-' + Date.now());
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: clientId})).click();
	await until(async () => !await exists(app, clientId), 'the client dialog to close');

	let [saved] = await until(async () => (await clients()).length && clients(), 'the client on the server');

	expect(saved.redirectUri).toEqual(['https://a.example/cb', 'https://b.example/cb']);
	expect(saved.isConfidential).toBe(true);
	// the list shows the new client with its URIs
	await expect(row(page, gridId, name)).toContainText('https://a.example/cb, https://b.example/cb');

	// edit (double click): a saved secret is kept without typing it again; public again
	await row(page, gridId, name).dblclick();
	clientId = await component(app, {className: 'GO.oauth.ClientDialog'});
	form     = page.locator('#' + clientId);
	secretId = await component(app, {name: 'secret'}, {rootId: clientId});
	await until(async () => (await app.getComponent(secretId, ['disabled'])).disabled === false, 'the confidential client loaded');
	expect((await app.getComponent(secretId, ['required'])).required).toBe(false);
	await form.getByText('Is confidential', {exact: true}).click();
	await until(async () => (await app.getComponent(secretId, ['disabled'])).disabled === true, 'no secret for a public client');
	await form.locator(`#${await component(app, {name: 'redirectUri'}, {rootId: clientId})} textarea`).fill('https://c.example/cb');
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: clientId})).click();
	await until(async () => !await exists(app, clientId), 'the client dialog to close');
	[saved] = await until(async () => {
		const [client] = await clients();
		return client?.isConfidential === false && [client]
	}, 'the client public');
	// one URI is a string
	expect(saved.redirectUri).toBe('https://c.example/cb');

	// ⋮ → Delete, confirmed
	await row(page, gridId, name).locator('[data-action="goAction-menu"]').click();
	await page.locator('.neo-menu-list:visible').getByText('Delete', {exact: true}).click();
	await confirm(app);
	await until(async () => !(await clients()).length, 'the client deleted');
	await expect(row(page, gridId, name)).toHaveCount(0);
	await app.callMethod(dialogId, 'close')
});

test('Manage system tasks: a job is added, a wrong time refused, edited and deleted', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  name     = prefix + 'job',
		  dialogId = await openSystemSettings(app, 'cron');

	await settingsReady(app, dialogId);

	const panelId = await component(app, {className: 'GO.cron.SystemSettingsCronGrid'}, {rootId: dialogId}),
		  gridId  = await until(() => component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: panelId}), 'the job list'),
		  panel   = page.locator('#' + panelId);

	// the module schedules (CronJobSchedule) are listed with the legacy jobs
	await until(async () => (await page.locator(`#${gridId} [role=row]`).count()) > 1, 'the jobs');

	await panel.getByText('Add', {exact: true}).click();

	let jobId = await component(app, {className: 'GO.cron.CronDialog'}),
		form  = page.locator('#' + jobId);
	const field = async fieldName => component(app, {name: fieldName}, {rootId: jobId}),
		  fill  = async (fieldName, value) => form.locator(`#${await field(fieldName)} input`).fill(value),
		  save  = async () => page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: jobId})).click(),
		  {options} = await app.getComponent(await field('job'), ['options']);

	expect(options.length).toBeGreaterThan(0);
	await fill('name', name);
	await app.setProperties(await field('job'), {value: options[0].value});
	await fill('minutes', '99');
	await save();
	// the server's message, as text
	await expect(form.locator('.go-form-error')).toContainText("There's an error in your expression", {timeout: 20000});
	await expect(form.locator('.go-form-error')).not.toContainText('<br');
	expect(await exists(app, jobId)).toBe(true);
	expect((await cronJobs(page)).some(job => job.name === name)).toBe(false);

	await fill('minutes', '5');
	await fill('hours', '3');
	await save();
	await until(async () => !await exists(app, jobId), 'the job dialog to close');
	await until(async () => (await cronJobs(page)).some(job => job.name === name), 'the job on the server');
	await expect(row(page, gridId, name)).toContainText('5 3 * * *');

	// double click: the job's values
	await row(page, gridId, name).dblclick();
	jobId = await component(app, {className: 'GO.cron.CronDialog'});
	form  = page.locator('#' + jobId);
	await until(async () => (await app.getComponent(await field('name'), ['value'])).value === name, 'the job loaded');
	expect((await app.getComponent(await field('hours'), ['value'])).value).toBe('3');
	// switched off and saved: the list says No
	const active = await field('active');

	await until(async () => (await app.getComponent(active, ['checked'])).checked === true, 'a new job enabled');
	await form.getByText('Enabled', {exact: true}).click();
	await until(async () => (await app.getComponent(active, ['checked'])).checked === false, 'the job switched off');
	await save();
	await until(async () => !await exists(app, jobId), 'the job dialog to close');
	await until(async () => String((await cronJobs(page)).find(job => job.name === name)?.active) === '0', 'the job disabled on the server');
	await expect(row(page, gridId, name)).toContainText('No');

	// selected, Delete in the toolbar, confirmed
	await row(page, gridId, name).click();
	await panel.getByText('Delete', {exact: true}).click();
	await expect(page.locator('#' + await component(app, {className: 'GO.view.ConfirmDialog'}))).toContainText(`'${name}'`);
	await confirm(app);
	await until(async () => !(await cronJobs(page)).some(job => job.name === name), 'the job deleted');
	await expect(row(page, gridId, name)).toHaveCount(0);

	// a module's schedule: Delete does nothing (the module registers it again); a double click opens its own dialog
	const schedules = (await app.getComponent(await component(app, {reference: 'table'}, {rootId: panelId}), ['records'])).records
		.filter(record => String(record.id).startsWith('new:'));

	expect(schedules.length, 'the core modules register schedules').toBeGreaterThan(0);

	{
		await row(page, gridId, schedules[0].name).first().click();
		await expect(row(page, gridId, schedules[0].name).first()).toHaveClass(/neo-selected/);
		await panel.getByText('Delete', {exact: true}).click();
		await page.waitForTimeout(500);
		expect((await app.queryComponent({className: 'GO.view.ConfirmDialog'}, ['id'])).length).toBe(0);
		await expect(row(page, gridId, schedules[0].name).first()).toBeVisible();
		await row(page, gridId, schedules[0].name).first().dblclick();

		const scheduleId = await component(app, {className: 'GO.cron.NewCronDialog'}),
			  expression = await component(app, {name: 'expression'}, {rootId: scheduleId});

		await until(async () => (await app.getComponent(expression, ['value'])).value === schedules[0].expression, 'the schedule loaded');
		await app.callMethod(scheduleId, 'close')
	}

	await app.callMethod(dialogId, 'close')
});

test('Authentication: an allowed group is added with its IP pattern and deleted; a saved setting reloads the page', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page, credentials('admin_'));

	// a group without members: its pattern locks nobody out
	const [[, {created}]] = await jmap(page, [['Group/set', {create: {g: {name: prefix + 'group'}}}, 's']]),
		  groupId = created.g.id,
		  allowed = async () => {
			  const [, [, {list}]] = await jmap(page, [['AuthAllowGroup/query', {}, 'q'],
				  ['AuthAllowGroup/get', {'#ids': {resultOf: 'q', name: 'AuthAllowGroup/query', path: '/ids'}}, 'g']]);

			  return list.filter(item => String(item.groupId) === String(groupId))
		  },
		  {settings} = await coreModule(page);

	let app = await neuralLink.connectToApp('go');

	try {
		const dialogId = await openSystemSettings(app, 'authentication'),
			  saveId   = await settingsReady(app, dialogId),
			  panelId  = await component(app, {className: 'GO.systemsettings.AuthenticationPanel'}, {rootId: dialogId}),
			  allowId  = await component(app, {className: 'GO.systemsettings.AuthAllowGroupGrid'}, {rootId: panelId}),
			  gridId   = await until(() => component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: allowId}), 'the allowed groups');

		await page.locator(`#${allowId} .go-systemsettings-grid-tbar button`).filter({hasText: 'add'}).click();

		const addId = await component(app, {className: 'GO.systemsettings.AuthAllowGroupDialog'});

		await until(async () => (await app.getComponent(await component(app, {reference: 'saveButton'}, {rootId: addId}), ['disabled'])).disabled === false, 'the dialog ready');
		await app.setProperties(await component(app, {name: 'groupId'}, {rootId: addId}), {value: groupId});
		await page.locator(`#${await component(app, {name: 'ipPattern'}, {rootId: addId})} input`).fill('10.255.255.*');
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: addId})).click();
		await until(async () => !await exists(app, addId), 'the dialog to close');

		const [item] = await until(async () => (await allowed()).length && allowed(), 'the allowed group on the server');

		expect(item.ipPattern).toBe('10.255.255.*');
		// listed by the group's name
		await expect(row(page, gridId, prefix + 'group')).toContainText('10.255.255.*');

		await row(page, gridId, prefix + 'group').locator('[data-action="goAction-delete"]').click();
		await confirm(app);
		await until(async () => !(await allowed()).length, 'the allowed group deleted');
		await expect(row(page, gridId, prefix + 'group')).toHaveCount(0);

		// a changed setting: saved, and the page loads again (the login screen reads it)
		const minLength = await component(app, {name: 'settings.passwordMinLength'}, {rootId: panelId});

		// the server sends a saved setting as text (an untyped property of core Settings)
		const length = Number(settings.passwordMinLength) + 1;

		await page.locator(`#${minLength} input`).fill(String(length));
		await until(async () => Number((await app.getComponent(minLength, ['value'])).value) === length, 'the typed length taken');

		const reloaded = page.waitForEvent('load', {timeout: 60000});

		await page.locator('#' + saveId).click();
		await reloaded;
		await until(async () => Number((await coreModule(page)).settings.passwordMinLength) === length, 'the setting saved');
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000})
	} finally {
		await setCoreSettings(page, {passwordMinLength: settings.passwordMinLength})
	}
});

test('Default permissions: a group added to an entity\'s defaults is saved; discarding and "Reset all" ask first', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page, credentials('admin_'));

	const [[, {created}]] = await jmap(page, [['Group/set', {create: {g: {name: prefix + 'defaults'}}}, 's']]),
		  groupId  = String(created.g.id),
		  notes    = async () => {
			  const [, [, {list: [module]}]] = await jmap(page, [['Module/query', {filter: {name: 'notes', package: 'community'}}, 'q'],
				  ['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'package', 'name', 'entities']}, 'g']]);

			  return module
		  },
		  before   = (await notes()).entities.NoteBook.defaultAcl,
		  app      = await neuralLink.connectToApp('go');

	try {
		const dialogId = await openSystemSettings(app, 'defaultpermissions');

		await settingsReady(app, dialogId);

		const panelId = await component(app, {className: 'GO.defaultpermissions.DefaultPermissionsPanel'}, {rootId: dialogId}),
			  tableId = await component(app, {reference: 'table'}, {rootId: panelId});

		await expect(page.locator('#' + panelId)).toContainText('Select an entity to manage the default permissions when new items are created.');

		// one row per ACL entity of the enabled modules, by title
		const rows = await until(async () => {
			const list = (await app.getComponent(tableId, ['records'])).records;
			return list?.some(r => r.name === 'NoteBook') && list
		}, 'the entities');

		expect(rows.map(r => r.title)).toEqual([...rows.map(r => r.title)].sort((a, b) => a.localeCompare(b)));

		const gridId = await component(app, {className: 'GO.list.ActionTableGrid'}, {rootId: panelId});

		await page.locator(`#${gridId}__goAction-edit__NoteBook`).click();

		let shareId = await component(app, {className: 'GO.defaultpermissions.ShareWindow'});
		const title = rows.find(r => r.name === 'NoteBook').title,
			  open  = async () => {
				  const id      = await component(app, {className: 'GO.defaultpermissions.ShareWindow'}),
						panel   = await component(app, {reference: 'sharePanel'}, {rootId: id}),
						saveId  = await component(app, {reference: 'saveButton'}, {rootId: id});

				  await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the default permissions loaded');
				  await searchToolbar(page, app, await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: panel}), prefix + 'defaults');
				  await until(async () => await row(page, panel, prefix + 'defaults').count() === 1, 'the test group in the list');
				  return {id, panel, saveId}
			  };

		expect((await app.getComponent(shareId, ['title'])).title).toBe('Set default permissions: ' + title);

		let {panel, saveId} = await open();

		// a change and Cancel: asked; No keeps the window
		// a click in the cell of the check column toggles it (GO.grid.CheckColumn); dispatched: Playwright takes the
		// cell in this window for hidden (no size of its own) and would wait for it to the test timeout
		const box = row(page, panel, prefix + 'defaults').locator('button.go-check-column');

		// the window's list may still be rendering: a click before it settles is lost
		await domQuiet(page, shareId);
		await row(page, panel, prefix + 'defaults').locator('[role=gridcell]:has(.go-check-column)').dispatchEvent('click');
		await expect(box).toHaveAttribute('aria-checked', 'true');
		await dialogButton(page, shareId, 'Cancel').click();
		await confirm(app, false);
		expect(await exists(app, shareId)).toBe(true);

		// "Reset all" asks before it changes every note book; No changes nothing
		await dialogButton(page, shareId, 'Reset all').click();
		await expect(page.locator('#' + await component(app, {className: 'GO.view.ConfirmDialog'}))).toContainText('reset all permissions');
		await confirm(app, false);
		expect(String((await notes()).entities.NoteBook.defaultAcl?.[groupId] ?? '')).toBe('');

		// Save: the group is in the default ACL of new note books
		await page.locator('#' + saveId).click();
		await until(async () => !await exists(app, shareId), 'the window to close after save');
		await until(async () => (await notes()).entities.NoteBook.defaultAcl?.[groupId] > 0, 'the group in the defaults');

		// opened again: the saved defaults; unchanged, Cancel closes without asking
		await page.locator(`#${gridId}__goAction-edit__NoteBook`).click();
		shareId = await component(app, {className: 'GO.defaultpermissions.ShareWindow'});
		({panel} = await open());
		await expect(row(page, panel, prefix + 'defaults').locator('button.go-check-column')).toHaveAttribute('aria-checked', 'true');
		await dialogButton(page, shareId, 'Cancel').click();
		await until(async () => !await exists(app, shareId), 'the window to close');
		await app.callMethod(dialogId, 'close')
	} finally {
		const {id} = await notes();

		await jmap(page, [['Module/set', {update: {[id]: {entities: {NoteBook: {defaultAcl: {...before, [groupId]: null}}}}}}, 's']])
	}
});
