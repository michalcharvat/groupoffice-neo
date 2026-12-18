import {attachPageSharedAppWorker, component, expect, login, openModule, test} from './neuralLink.mjs';

// Small field details of the core member diff (docs/neo-core-member-diff.md) the user sees: the generate
// trigger's tooltip, the empty-field hints of GroupCombo and SelectCountry. Unit test: tests/formFieldDetails.test.mjs.
test('PasswordGeneratorField trigger tooltip, GroupCombo and SelectCountry placeholders', async ({browser, neuralLink, page}) => {
	await login(page);

	// no screen of the notes dialog imports these: load them into the running app worker
	const worker = await attachPageSharedAppWorker({browser, page});

	try {
		await worker.evaluate(async () => {
			for (const path of ['form/PasswordGeneratorField.mjs', 'groups/GroupCombo.mjs', 'form/SelectCountry.mjs']) {
				await import(new URL('../../../../src/' + path, self.location.href).href)
			}
		})
	} finally {
		await worker.close()
	}

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  tabId    = await component(app, {reference: 'generalTab'}, {rootId: dialogId});

	try {
		for (const [className, reference] of [['GO.form.PasswordGeneratorField', 'e2ePassword'], ['GO.groups.GroupCombo', 'e2eGroup'], ['GO.form.SelectCountry', 'e2eCountry']]) {
			await app.createComponent(tabId, {className, reference, name: reference, flex: 'none'})
		}

		const id = reference => component(app, {reference}, {rootId: dialogId});

		await expect(page.locator(`#${await id('e2ePassword')} .go-password-generate-trigger`)).toHaveAttribute('title', 'Generate password');
		await expect(page.locator(`#${await id('e2ePassword')} .go-password-generate-trigger`)).toHaveAttribute('aria-label', 'Generate password');
		await expect(page.locator(`#${await id('e2eGroup')}__input`)).toHaveAttribute('placeholder', 'Please select...');
		await expect(page.locator(`#${await id('e2eCountry')}__input`)).toHaveAttribute('placeholder', 'No country selected')
	} finally {
		await app.callMethod(dialogId, 'close', [false])
	}
});
