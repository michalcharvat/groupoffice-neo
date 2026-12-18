import {cleanUp, component, expect, jmap, login, openModule, test, until} from './neuralLink.mjs';

// GOUI form details of the core member diff (docs/neo-core-member-diff.md, GOUI): keyboard chip selection, the field
// icon of the link search, the segmented Busy / Free buttons (RadioGroup type 'button') and Ctrl/Cmd+Enter saving
// from a text area. Unit test: tests/formGouiDetails.test.mjs.
test('ChipsField arrow keys select a chip and Delete removes it; the link search field shows its icon', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  tabId    = await component(app, {reference: 'generalTab'}, {rootId: dialogId});

	try {
		await app.createComponent(tabId, {className: 'GO.form.ChipsField', reference: 'e2eChips', labelText: 'Chips', flex: 'none', value: ['a', 'b', 'c']});

		const chipsId = await component(app, {reference: 'e2eChips'}, {rootId: dialogId}),
			  chips   = page.locator(`#${chipsId} .go-chip`);

		await expect(chips).toHaveCount(3);
		await page.locator(`#${chipsId}__input`).click();
		await page.keyboard.press('ArrowLeft');
		await page.keyboard.press('ArrowLeft');
		await expect(page.locator(`#${chipsId} .go-chip.go-chip-selected .go-chip-text`)).toHaveText('b');
		await page.keyboard.press('Delete');
		await until(async () => (await app.getComponent(chipsId, ['value'])).value?.join() === 'a,c', 'the selected chip removed');
		// the next chip is selected, Backspace removes it too
		await expect(page.locator(`#${chipsId} .go-chip.go-chip-selected .go-chip-text`)).toHaveText('c');
		await page.keyboard.press('Backspace');
		await until(async () => (await app.getComponent(chipsId, ['value'])).value?.join() === 'a', 'the next chip removed');
		await expect(page.locator(`#${chipsId}__input`)).toBeFocused();

		// GOUI SelectSearchPanel: a search icon at the start of the search field
		await app.callMethod(await component(app, {className: 'GO.links.CreateLinkField'}, {rootId: dialogId}), 'openSearch');

		const winId    = await component(app, {className: 'GO.links.CreateLinkWindow'}),
			  searchId = await component(app, {reference: 'searchField'}, {rootId: winId});

		await expect(page.locator(`#${searchId} .go-field-icon`)).toHaveText('search');
		await expect(page.locator(`#${searchId} .go-field-icon`)).toHaveAttribute('aria-hidden', 'true');
		await app.callMethod(winId, 'close')
	} finally {
		await app.callMethod(dialogId, 'close', [false])
	}
});

test('calendar event: Busy / Free as segmented buttons, Ctrl+Enter in the description saves', async ({neuralLink, page}) => {
	await login(page);

	const prefix = `e2e goui form ${Date.now()}`,
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'calendar');

	await app.callMethod(viewId, 'initialLoad.then');

	try {
		await app.callMethod(viewId, 'onNew');

		const dialogId = await component(app, {className: 'GO.community.calendar.EventDialog'}),
			  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
			  radioId  = await component(app, {className: 'GO.form.RadioGroup', name: 'freeBusyStatus'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the event dialog ready');
		test.skip(!radioId, 'no freeBusyStatus field');

		const segments = page.locator(`#${radioId} .go-radiogroup-options.go-segments`);

		await expect(segments).toBeVisible();
		await expect(segments.locator('.neo-checkbox-label')).toHaveText(['Busy', 'Free']);
		await segments.getByText('Free', {exact: true}).click();
		await until(async () => (await app.callMethod(radioId, 'getSubmitValue')) === 'free', 'Free checked');

		await page.locator(`#${dialogId} input[name="title"]`).fill(prefix);

		const description = page.locator(`#${dialogId} textarea[name="description"]`);

		await description.fill('line one');
		await description.press('ControlOrMeta+Enter');
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the event dialog to close after Ctrl+Enter');

		const [[, {ids}]] = await jmap(page, [['CalendarEvent/query', {filter: {text: prefix}}, 'q']]);

		expect(ids.length).toBe(1);

		const [[, {list: [event]}]] = await jmap(page, [['CalendarEvent/get', {ids, properties: ['title', 'freeBusyStatus', 'description']}, 'g']]);

		expect(event).toMatchObject({title: prefix, freeBusyStatus: 'free', description: 'line one'})
	} finally {
		await cleanUp(page, 'CalendarEvent', 'title', prefix)
	}
});
