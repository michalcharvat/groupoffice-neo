import {attachPageSharedAppWorker, cleanUp, component, expect, jmap, login, openModule, test, until} from 'go-neo-e2e';

// GO.form.Dialog prepares a new entity after its custom fields: a name typed before that (formReady) was wiped by
// the reset of a new record. The App worker holds the custom field definitions back, so the typing lands in that gap.

const name = `e2e typed early ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

test('notes: a name typed before the new note dialog is ready is kept and saved', async ({browser, neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker'),
		  // the App worker's own customFields: load() waits until release() (reset() makes the dialog load them again)
		  hold   = release => worker.evaluate(async release => {
			  const {default: customFields} = await import(new URL('../../../../src/customfields/customFields.mjs', self.location.href).href);

			  if (release) {
				  self.e2eReleaseCustomFields?.();
				  return
			  }

			  const load = customFields.load;
			  let open;
			  const gate = new Promise(resolve => open = resolve);

			  // also when the dialog never asked: the worker gets its own load() back
			  self.e2eReleaseCustomFields = () => {
				  customFields.load = load;
				  self.e2eReleaseCustomFields = null;
				  open()
			  };
			  customFields.reset();
			  customFields.load = () => gate.then(() => load.call(customFields))
		  }, release);

	await app.callMethod(viewId, 'initialLoad.then');

	// Add needs a checked book (GO 26)
	const bookListId = await component(app, {reference: 'noteBookList'}, {rootId: viewId});

	if (!(await app.callMethod(bookListId, 'getCheckedIds')).length) {
		const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 20}, limit: 1}, 'q']]);
		await app.callMethod(bookListId, 'setCheckedIds', [[String(bookId)]])
	}

	try {
		await hold(false);
		await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

		const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
			  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
			  nameId   = await component(app, {name: 'name'}, {rootId: dialogId});

		// typed like a user while the dialog still waits
		await page.locator(`#${nameId} input`).pressSequentially(name);
		expect((await app.getComponent(dialogId, ['formReady'])).formReady).toBe(false);

		await hold(true);
		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog to be ready');

		expect((await app.getComponent(nameId, ['value'])).value).toBe(name);

		await page.locator('#' + saveId).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save');

		const [[, {ids}]] = await jmap(page, [['Note/query', {filter: {text: name}}, 'q']]);
		expect(ids.length, 'the note saved with the typed name').toBe(1)
	} finally {
		await hold(true).catch(() => null);
		await worker.close()
	}
});
