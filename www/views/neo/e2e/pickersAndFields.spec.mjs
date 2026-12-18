import {component, credentials, expect, login, openModule, openMyAccount, openSystemSettings, test, until} from './neuralLink.mjs';

// Core pickers and fields the by-component module ports were missing. NEO_SCREENSHOTS=<folder> also saves the
// screens in the light and the dark theme.
const shot = async (page, name, locator) => {
	if (!process.env.NEO_SCREENSHOTS) {
		return
	}

	for (const theme of ['light', 'dark']) {
		await page.evaluate(dark => document.body.classList.toggle('dark', dark), theme === 'dark');
		await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-${theme}.png`})
	}

	await page.evaluate(() => document.body.classList.remove('dark'))
};

test('maildomains System settings card is the core settings panel and loads the mail host', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app     = await neuralLink.connectToApp('go'),
		  panelId = (await openSystemSettings(app, 'maildomains'), await component(app, {className: 'GO.community.maildomains.view.SystemSettingsPanel'}));

	await until(async () => (await app.getComponent(panelId, ['currentId'])).currentId, 'the maildomains module loaded');

	const fieldId = await component(app, {name: 'settings.mailHost'}, {rootId: panelId});

	await expect(page.locator(`#${fieldId}`)).toBeVisible();
	await shot(page, 'maildomains-settings', page.locator(`#${panelId}`));
	await app.callMethod(await component(app, {className: 'GO.systemsettings.Dialog'}), 'close', [false])
});

test('UserChips menu stays attached to its field when the list fits neither side', async ({neuralLink, page}) => {
	// a low page: the user list fits neither below nor above the field
	await page.setViewportSize({width: 1280, height: 480});
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  tabId    = await component(app, {reference: 'generalTab'}, {rootId: dialogId});

	try {
		await app.createComponent(tabId, {className: 'GO.users.UserChips', reference: 'e2eUsers', flex: 'none'});

		const usersId = await component(app, {reference: 'e2eUsers'}, {rootId: dialogId}),
			  field   = page.locator(`#${usersId}`),
			  menu    = page.locator('.go-menu:visible');

		await field.scrollIntoViewIfNeeded();
		await page.locator(`#${usersId} .go-chips-trigger`).click();
		await expect(menu).toBeVisible();

		const box     = await field.boundingBox(),
			  menuBox = await until(async () => {
				  const b = await menu.boundingBox();
				  // aligned once it sits at the field's left edge
				  return b && Math.abs(b.x - box.x) < 2 ? b : null
			  }, 'the menu aligned to the field', 5000),
			  below   = Math.abs(menuBox.y - (box.y + box.height)) < 2,
			  above   = Math.abs(menuBox.y + menuBox.height - box.y) < 2;

		expect(below || above, `menu ${JSON.stringify(menuBox)} next to field ${JSON.stringify(box)}`).toBe(true);
		expect(menuBox.y).toBeGreaterThanOrEqual(0);
		expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(480);
		await shot(page, 'user-chips-menu', page.locator(`#${dialogId}`));

		// a pick adds the user id as a number
		await menu.locator('.neo-list-item').first().click();
		await until(async () => typeof (await app.getComponent(usersId, ['value'])).value?.[0] === 'number', 'a user id picked')
	} finally {
		await app.callMethod(dialogId, 'close', [false])
	}
});

test('LanguageCombo (My account, Look & feel) keeps a stored code its list lacks', async ({neuralLink, page}) => {
	await login(page);

	const app        = await neuralLink.connectToApp('go'),
		  dialogId   = await openMyAccount(app),
		  languageId = await until(async () => (await app.queryComponent({className: 'GO.form.LanguageCombo'}, ['id']))[0]?.id,
			  'the Look & feel language combo');

	try {
		// the user's own language once My account loaded, else the load overwrites the code set below
		await until(() => app.callMethod(languageId, 'getSubmitValue'), 'the loaded language');
		await app.callMethod(languageId, 'set', [{value: 'xx_YY'}]);
		// before the fix: null, so a save dropped the language
		expect(await app.callMethod(languageId, 'getSubmitValue')).toBe('xx_YY')
	} finally {
		await app.callMethod(dialogId, 'close', [false])
	}
});
