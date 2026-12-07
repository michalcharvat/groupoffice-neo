import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// The core options of the second sf port round on their dev demo (#dev/modulecomponents, "Options from the sf ports"):
// SelectField onCreate "+", AutocompleteField keyboard pick and maxLength.
// NEO_SCREENSHOTS=<folder> also saves the fieldset in the light and the dark theme.
test('sf port gaps 2: SelectField "+" and AutocompleteField keyboard work on the demo page', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	const mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/modulecomponents', windowId);

	const demoId = await component(app, {className: 'GO.dev.demo.ModuleComponents'}),
		  find   = selector => component(app, selector, {rootId: demoId});

	// SelectField onCreate: the "+" adds an option and selects it, without opening the options
	const listId = await find({className: 'GO.form.SelectField', name: 'list'});

	await page.locator(`#${listId}__create`).click();
	await until(async () => (await app.getComponent(listId, ['value'])).value === 2, 'created option selected');
	await expect(page.locator(`#${listId} .go-selectfield-text`)).toHaveText('List 2');
	await expect(page.locator('.go-menu')).toHaveCount(0);

	// AutocompleteField: maxLength on the input, ArrowDown into the suggestions, Enter picks, focus back in the input
	const currencyId = await find({className: 'GO.form.AutocompleteField', name: 'currency'}),
		  input      = page.locator(`#${currencyId}__input`),
		  item       = index => page.locator('.go-autocomplete-menu .neo-list-item').nth(index);

	await expect(input).toHaveAttribute('maxlength', '3');
	await input.click();
	await input.pressSequentially('EURO');
	await expect(input).toHaveValue('EUR');

	await input.fill('');
	await input.pressSequentially('u');
	await expect(page.locator('.go-autocomplete-menu')).toBeVisible();
	// the focus moves into the suggestions through the App worker: a key pressed before it arrived goes to the input
	await input.press('ArrowDown');
	await expect(item(0)).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(item(1)).toBeFocused();
	await page.keyboard.press('Enter');
	await until(async () => (await app.getComponent(currencyId, ['value'])).value === 'USD', 'second suggestion picked with the keyboard');
	await expect(input).toBeFocused();

	// Escape in the suggestions: back in the input, typing goes on
	await input.fill('');
	await input.pressSequentially('e');
	await expect(page.locator('.go-autocomplete-menu')).toBeVisible();
	await input.press('ArrowDown');
	await expect(item(0)).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(page.locator('.go-autocomplete-menu')).toHaveCount(0);
	await expect(input).toBeFocused();

	if (process.env.NEO_SCREENSHOTS) {
		await input.fill('');
		await input.pressSequentially('e');
		await expect(page.locator('.go-autocomplete-menu')).toBeVisible();
		await page.locator(`#${listId}__create`).hover();

		const box  = await page.locator(`#${listId}`).boundingBox(),
			  clip = {x: Math.max(0, box.x - 20), y: Math.max(0, box.y - 20), width: box.width + 40, height: 360};

		await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/sf-port-gaps-2-light.png`, clip});
		await page.evaluate(() => document.body.classList.add('dark'));
		await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/sf-port-gaps-2-dark.png`, clip});
		await page.evaluate(() => document.body.classList.remove('dark'))
	}
});
