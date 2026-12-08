import {credentials, expect, login, test, until} from './neuralLink.mjs';

// Classic Ext.Msg focused OK / Yes: Enter pressed it, Escape closed the box. GO.view.ConfirmDialog
// focuses its primary button on open and presses it on Enter also after a click on the message.
// NEO_SCREENSHOTS=<folder> saves the confirm in the light and dark theme.
for (const user of ['', 'admin_']) {
	test(`ConfirmDialog: Enter closes an alert, a following confirm keeps its own answer, Escape cancels (${user || 'user'})`, async ({neuralLink, page}) => {
		await login(page, credentials(user));

		const app       = await neuralLink.connectToApp('go'),
			  [main]    = await app.queryComponent({className: 'GO.view.MainView'}, ['id', 'appName', 'windowId']),
			  dialogs   = () => page.locator('.go-confirm-dialog'),
			  open      = async config => {
				  await app.createInstance({className: 'GO.view.ConfirmDialog', config: {appName: main.properties.appName, windowId: main.properties.windowId, ...config}});
				  await until(async () => await dialogs().count() === 1, 'the dialog');
			  },
			  focused   = () => page.evaluate(() => document.activeElement?.textContent?.trim()),
			  closed    = () => until(async () => await dialogs().count() === 0, 'the dialog to close');

		// alert: OK has the focus, Enter closes it; the confirm opened while Enter is still down keeps its question
		await open({okOnly: true, title: 'Information', message: 'e2e alert'});
		await until(async () => await focused() === 'Ok', 'OK focused');
		await page.keyboard.down('Enter');
		await closed();
		await open({message: 'e2e confirm'});
		await until(async () => await focused() === 'Yes', 'Yes focused');
		await page.keyboard.up('Enter');
		await page.waitForTimeout(300);
		expect(await dialogs().count(), 'the confirm is not answered by the alert\'s Enter').toBe(1);

		const dir = process.env.NEO_SCREENSHOTS;

		if (dir) {
			await page.screenshot({path: `${dir}/confirm-${user || 'user'}-light.png`});
			await page.evaluate(() => document.body.classList.add('dark'));
			await page.screenshot({path: `${dir}/confirm-${user || 'user'}-dark.png`});
			await page.evaluate(() => document.body.classList.remove('dark'));
		}

		// Escape cancels
		await page.keyboard.press('Escape');
		await closed();

		// Enter after a click on the message (focus on body) still presses the default button
		await open({okOnly: true, message: 'e2e alert body'});
		await until(async () => await focused() === 'Ok', 'OK focused');
		await dialogs().locator('.go-confirm-message').click();
		expect(await page.evaluate(() => document.activeElement === document.body), 'focus on body').toBe(true);
		await page.keyboard.press('Enter');
		await closed();
	});
}
