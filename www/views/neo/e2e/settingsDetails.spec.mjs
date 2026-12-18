import fs from 'node:fs';
import {component, credentials, expect, jmap, login, openModule, openMyAccount, openSystemSettings, test, until} from './neuralLink.mjs';

// Settings details of the core member diff (docs/neo-core-member-diff.md): the debug mode warning on the login
// screen (cards run with $config['debug'] = true), PDF font and the translation spreadsheet in System settings →
// General, the hint of "Show confirmation dialog on move" and "Capital after punctuation" in the HTML editor.

test('the login screen warns that debug mode is on', async ({page}) => {
	await page.goto('/');
	await expect(page.locator('.neo-toast', {hasText: 'Warning! Debug mode enabled'})).toBeVisible({timeout: 30000});
	await expect(page.locator('.neo-toast', {hasText: 'only for development and troubleshooting'})).toBeVisible()
});

test('System settings → General: PDF font is saved, the translation spreadsheet downloads (admin)', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'general'),
		  panelId  = await until(() => component(app, {className: 'GO.systemsettings.GeneralPanel'}, {rootId: dialogId}), 'the General card'),
		  fontId   = await until(() => component(app, {name: 'settings.pdfFont'}, {rootId: panelId}), 'the PDF font field'),
		  core     = async () => (await jmap(page, [['Module/query', {filter: {name: 'core', package: 'core'}}, 'q'],
			  ['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'settings']}, 'g']]))[1][1].list[0];

	await until(async () => (await app.getComponent(panelId, ['currentId'])).currentId, 'the settings loaded');

	const before = (await core()).settings.pdfFont ?? '';

	await expect(page.locator('#' + dialogId).getByText('Font of generated PDF files.', {exact: false})).toBeVisible();

	try {
		await app.setProperties(fontId, {value: 'kozgopromedium'});
		expect(await app.callMethod(panelId, 'save')).toBe(true);
		await until(async () => (await core()).settings.pdfFont === 'kozgopromedium', 'the font saved');
	} finally {
		const {id} = await core();
		await jmap(page, [['Module/set', {update: {[id]: {settings: {pdfFont: before}}}}, 's']])
	}

	// the dev module is enabled on the cards: the button exports the chosen language as CSV
	const button = page.locator('#' + await component(app, {reference: 'exportLanguage'}, {rootId: panelId}));

	await expect(button).toBeVisible();

	// the language picked in the combo, not the saved one (not saved here)
	await app.setProperties(await component(app, {name: 'settings.language'}, {rootId: panelId}), {value: 'nl'});

	// go-cards: the export walks the source tree, and while the System settings cards still load (~30 requests) the
	// shared folder at times refuses a directory ("RecursiveDirectoryIterator … Failed to open directory", also with
	// curl alone under load; docs/neo-testing.md): a second click once the dialog is idle
	const refused    = [],
		  // a failed click fails the test, never retried; a download that did not come resolves {missed: error}
		  exportOnce = async () => {
			  const waiting = page.waitForEvent('download', {timeout: 45000}).catch(missed => ({missed}));

			  await button.click();
			  return waiting
		  };

	// the App worker logs the server's error in the page console
	page.on('console', m => m.text().includes('RecursiveDirectoryIterator') && refused.push(m.text()));

	let download = await exportOnce();

	if (download.missed) {
		// only after that refusal: any other missing download fails here
		if (!refused.length) {
			throw download.missed
		}

		console.log('translation export: the shared folder refused a directory, retried once');
		download = await exportOnce();
		if (download.missed) {
			throw download.missed
		}
	}

	expect(download.suggestedFilename()).toMatch(/\.csv$/);
	// header row: package;module;EN;<ISO code of the language>
	expect(fs.readFileSync(await download.path(), 'utf8').split('\n')[0].trim()).toMatch(/;EN;nl$/)
});

test('Look & feel hint, and "Capital after punctuation" in the HTML editor (neotest)', async ({neuralLink, page}) => {
	test.setTimeout(90_000);
	await login(page);

	const userId = (await (await page.request.get('/api/jmap.php')).json()).userId,
		  set    = value => jmap(page, [['User/set', {update: {[userId]: {auto_punctuation: value}}}, 's']]),
		  [[, {list: [{auto_punctuation: before}]}]] = await jmap(page, [['User/get', {ids: [userId], properties: ['auto_punctuation']}, 'g']]);

	let app = await neuralLink.connectToApp('go');

	const accountId = await openMyAccount(app);

	await expect(page.locator('#' + accountId + ' .go-field-hint',
		{hasText: 'When this is on and items are moved by dragging, confirmation is requested'})).toBeAttached();
	await page.keyboard.press('Escape');

	try {
		await set(true);
		// client.user is read at the start
		await page.reload();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});
		app = await neuralLink.connectToApp('go');

		const viewId = await openModule(app, 'notes');

		await app.callMethod(viewId, 'initialLoad.then');

		const listId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});

		if (!(await app.callMethod(listId, 'getCheckedIds')).length) {
			const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 20}, limit: 1}, 'q']]);
			await app.callMethod(listId, 'setCheckedIds', [[String(bookId)]])
		}

		await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

		const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
			  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
		(await app.getComponent(dialogId, ['type'])).type === 'markdown' && await app.callMethod(dialogId, 'setType', ['html']);

		const content = page.locator('#' + dialogId + ' .go-htmleditor .go-htmleditor-editor');

		await expect(content).toHaveAttribute('contenteditable', 'true');
		await content.click();
		await page.keyboard.type('hello. world, again! yes');
		await expect(content).toHaveText('Hello. World, again! Yes');

		// no save: the note is dropped
		await app.callMethod(dialogId, 'close')
	} finally {
		await set(before ?? false)
	}
});
