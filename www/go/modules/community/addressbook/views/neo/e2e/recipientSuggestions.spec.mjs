import {cleanUp, component, credentials, expect, jmap, login, test} from 'go-neo-e2e';

const lastName = `E2e${Date.now()}`;

// left behind by a failed run
test.afterEach(({page}) => cleanUp(page, 'Contact', 'lastName', lastName));

// GO.form.RecipientCombo suggests from Search/email (as the ExtJS combo): every address of a contact, with its department
test('RecipientCombo suggests every e-mail address of a contact with the department', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const [[, {ids: [addressBookId]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 30}}, 'q']]);

	await jmap(page, [['Contact/set', {create: {c: {
		firstName: 'Recipient', lastName, addressBookId, department: 'Sales',
		emailAddresses: [{type: 'work', email: `${lastName}@work.example`}, {type: 'home', email: `${lastName}@home.example`}]
	}}}, 's']]);

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/core/Recipients', windowId);
	const rcId  = await component(app, {className: 'GO.form.RecipientCombo', name: 'to'}),
		  input = page.locator(`#${rcId}__input`);

	await input.click();
	await input.pressSequentially(lastName);

	const menu = page.locator('.go-recipients-menu'),
		  email = type => `${lastName}@${type}.example`.toLowerCase();

	// both addresses (the order follows the last mail time setting)
	await expect(menu.locator('.go-menu-detail')).toHaveCount(2);
	for (const type of ['work', 'home']) {
		await expect(menu.locator('.go-menu-detail', {hasText: email(type)})).toHaveText(`${email(type)} (Sales)`, {ignoreCase: true});
	}

	// picking the home address makes it the chip
	await menu.locator('li', {hasText: email('home')}).click();
	expect((await app.getComponent(rcId, ['value'])).value.map(v => v.email.toLowerCase())).toEqual([email('home')]);
});
