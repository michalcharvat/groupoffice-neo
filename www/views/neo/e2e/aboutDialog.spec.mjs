import {component, credentials, expect, jmap, login, test, until} from './neuralLink.mjs';

// Avatar menu → "About GroupOffice" (GO.dialog.AboutDialog, legacy core/about): the version and copyright for
// everyone, the disk usage of the instance ("This instance is using") only for an administrator.
for (const [user, admin] of [['', false], ['admin_', true]]) {
	test(`About GroupOffice shows the version${admin ? ' and the usage (admin)' : ', no usage (user)'}`, async ({neuralLink, page}) => {
		await login(page, credentials(user));

		const app = await neuralLink.connectToApp('go');

		await page.locator('.go-header-avatar').click();
		await page.locator('.go-menu').getByText('About GroupOffice').click();

		const dialogId = await until(() => component(app, {className: 'GO.dialog.AboutDialog'}), 'the About dialog'),
			  dialog   = page.locator('#' + dialogId);

		await expect(dialog.locator('.go-about-text')).toContainText(/Version: \d+\.\d+/);
		await expect(dialog.locator('.go-about-text')).toContainText('All rights reserved');

		const usageId = await component(app, {reference: 'usage'}, {rootId: dialogId}),
			  usersId = await component(app, {reference: 'users'}, {rootId: dialogId});

		if (admin) {
			await until(async () => (await app.getComponent(usageId, ['hidden'])).hidden === false, 'the usage fieldset');

			const [[, {total}]] = await jmap(page, [['User/query', {filter: {showDisabled: false}, calculateTotal: true, limit: 0}, 'q']]),
				  users         = (await app.getComponent(usersId, ['value'])).value;

			expect(Number(users), 'the enabled users of the instance').toBe(total);
			await expect(dialog.getByText('This instance is using')).toBeVisible();

			for (const reference of ['files', 'database', 'mailbox', 'total']) {
				const id = await component(app, {reference}, {rootId: dialogId});

				expect((await app.getComponent(id, ['value'])).value, reference).toMatch(/^\d[\d.,]* (bytes|[KMGT])/)
			}
		} else {
			// the text above came with the same answer: no usage in it
			expect((await app.getComponent(usageId, ['hidden'])).hidden, 'no usage for a user').toBe(true);
			expect((await app.getComponent(usersId, ['value'])).value ?? '').toBe('')
		}

		// the header close tool closes it
		await dialog.getByRole('button', {name: 'Close', exact: true}).first().click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close')
	});
}
