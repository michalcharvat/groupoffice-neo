import {attachPageSharedAppWorker, cleanUp, credentials, component, expect, jmap, login, test, until} from './neuralLink.mjs';

// a header of its own: the checksum of the headers finds no profile of another run or user
const stamp  = Date.now(),
	  prefix = `e2e csvcopy ${stamp}`,
	  file   = 'e2e-csv-copy.csv';

// left behind by a failed run: the imported notes and both column profiles
test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', prefix);
	await cleanUp(page, 'ImportMapping', 'name', prefix, {filter: {entity: 'Note'}})
});

// classic CsvMappingDialog profile menu "Copy as…": the chosen column profile is saved under a new name on
// import, the original stays
test('CsvMappingDialog: Copy as… saves the chosen column profile under a new name, the original stays', async ({browser, neuralLink, page}) => {
	// admin: ImportMapping has no ACL, only an admin may destroy one (the clean-up)
	await login(page, credentials('admin_'));

	const [, [, {list: [book]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q'],
			  ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id']}, 'g']]),
		  worker = await attachPageSharedAppWorker({browser, page});

	let blobId;

	try {
		blobId = await worker.evaluate(async ({prefix, file, stamp}) => {
			const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href);
			// lazy loaded by importFile()
			await import(new URL('../../../../src/import/CsvMappingDialog.mjs', self.location.href).href);
			return (await client.upload(new File([`name,content,e2e${stamp}\n${prefix} note,hello,x\n`], file, {type: 'text/csv'}))).blobId
		}, {prefix, file, stamp})
	} finally {
		await worker.close()
	}

	const app     = await neuralLink.connectToApp('go'),
		  [main]  = await app.queryComponent({className: 'GO.view.MainView'}, ['id', 'appName', 'windowId']),
		  dialogs = () => page.locator('.go-import-dialog'),
		  profiles = async () => {
			  const [[, {ids}]] = await jmap(page, [['ImportMapping/query', {filter: {entity: 'Note'}}, 'q']]),
					[[, {list}]] = await jmap(page, [['ImportMapping/get', {ids, properties: ['name', 'columnMapping']}, 'g']]);
			  return list.filter(p => p.name.startsWith(prefix)).sort((a, b) => a.name.localeCompare(b.name))
		  },
		  open = async () => {
			  await app.createInstance({className: 'GO.import.CsvMappingDialog', config: {appName: main.properties.appName,
				  windowId: main.properties.windowId, entity: 'Note', blobId, fileName: file, values: {noteBookId: book.id}}});
			  await until(async () => await dialogs().count() === 1, 'the mapping dialog');
			  const [dialog] = await app.queryComponent({className: 'GO.import.CsvMappingDialog'}, ['id']),
					ref      = reference => component(app, {reference}, {rootId: dialog.id});
			  await until(async () => !(await app.getComponent(await ref('importButton'), ['disabled'])).disabled, 'the mapping loaded');
			  return ref
		  },
		  doImport = async ref => {
			  await page.locator('#' + await ref('importButton')).click();
			  await until(async () => await dialogs().count() === 0, 'the dialog to close')
		  };

	// first import saves the profile "<prefix> original"
	let ref = await open();
	await page.locator('#' + await ref('saveName') + ' input').fill(`${prefix} original`);
	await doImport(ref);
	await until(async () => (await profiles()).length === 1, 'the original profile');

	// the same headers find it again; Copy as… asks the new name and lets go of the chosen profile
	ref = await open();
	const copyId = await ref('copyProfile');
	await until(async () => !(await app.getComponent(copyId, ['disabled'])).disabled, 'Copy as enabled');
	expect((await app.getComponent(await ref('saveName'), ['value'])).value).toBe(`${prefix} original`);

	await page.locator('#' + copyId).click();
	const prompt = page.locator('.go-text-prompt');
	await expect(prompt).toBeVisible();
	await prompt.locator('input').fill(`${prefix} copy`);
	await page.keyboard.press('Enter');
	await expect(prompt).toHaveCount(0);

	expect((await app.getComponent(await ref('profile'), ['value'])).value ?? null).toBeNull();
	expect((await app.getComponent(copyId, ['disabled'])).disabled).toBe(true);

	await doImport(ref);
	await until(async () => (await profiles()).length === 2, 'the copied profile beside the original');
	const [copy, original] = await profiles();
	expect([copy.name, original.name]).toEqual([`${prefix} copy`, `${prefix} original`]);
	// the copy has the original's columns
	expect(original.columnMapping.name.csvIndex).toBe(0);
	expect(copy.columnMapping).toEqual(original.columnMapping);
});
