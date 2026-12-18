import {component, credentials, expect, jmap, login, openModule, openSystemSettings, test, until} from 'go-neo-e2e';
import {openCard, settingsReady} from 'go-neo-e2e/settings';

// Dokuwiki (docs/neo-test-coverage.md, card M07): the System settings card (wiki URL and title), the configured
// title naming the module, the module page with the wiki in an iframe and Refresh, and the page without a URL.
// The module must be installed (it is not in the default install).

async function dokuwiki(page) {
	const [, [, {list}]] = await jmap(page, [['Module/query', {filter: {package: 'community', name: 'dokuwiki'}}, 'q'],
		['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'settings', 'enabled']}, 'g']]);

	return list[0]?.enabled ? list[0] : null
}

async function setSettings(page, settings) {
	const {id} = await dokuwiki(page),
		  [[, {notUpdated}]] = await jmap(page, [['Module/set', {update: {[id]: {settings}}}, 's']]);

	expect(notUpdated, 'dokuwiki settings').toBeFalsy()
}

test('dokuwiki: the settings card saves URL and title, the title names the module, the page shows the wiki and Refresh loads it again', async ({neuralLink, page, baseURL}) => {
	test.setTimeout(180000);
	await login(page, credentials('admin_'));

	const before = await dokuwiki(page);

	test.skip(!before, 'the dokuwiki module is not installed');

	const stamp = Date.now(),
		  url   = new URL(`/e2e-wiki-${stamp}.txt`, baseURL).href,
		  title = `E2E wiki ${stamp}`;

	await setSettings(page, {externalUrl: '', title: ''});

	try {
		let app = await neuralLink.connectToApp('go');

		// without a URL the page says what the URL is for, no frame
		let viewId = await openModule(app, 'dokuwiki');
		const emptyId = await component(app, {reference: 'empty'}, {rootId: viewId}),
			  frameId = await component(app, {reference: 'frame'}, {rootId: viewId});

		await until(async () => !(await app.getComponent(emptyId, ['hidden'])).hidden, 'the empty text');
		await expect(page.locator('#' + emptyId)).toHaveText('Used as dokuwiki URL');
		expect((await app.getComponent(frameId, ['hidden'])).hidden).toBe(true);

		// the card: typed URL and title, Save reloads the page
		const dialogId = await openSystemSettings(app),
			  saveId   = await settingsReady(app, dialogId, 90000),
			  panelId  = await openCard(page, app, dialogId, 'Dokuwiki', 'GO.community.dokuwiki.view.SystemSettingsPanel'),
			  input    = async name => page.locator(`#${await component(app, {name: 'settings.' + name}, {rootId: panelId})} input`);

		await (await input('externalUrl')).fill(url);
		await (await input('title')).fill(title);

		const reloaded = page.waitForEvent('load', {timeout: 60000});

		await page.locator('#' + saveId).click();
		await reloaded;

		const {settings} = await dokuwiki(page);

		expect(settings).toMatchObject({externalUrl: url, title});

		// after the reload the configured title names the module in the header
		app = await neuralLink.connectToApp('go');

		const mainId   = await component(app, {className: 'GO.view.MainView'}),
			  buttonId = await component(app, {reference: 'module-dokuwiki'}, {rootId: mainId});

		await until(async () => (await app.getComponent(buttonId, ['text'])).text === title, 'the configured title on the module button');

		// the page loads the URL in its frame
		const loads = [];

		page.on('request', request => request.url() === url && loads.push(request.frame() !== page.mainFrame()));

		viewId = await openModule(app, 'dokuwiki');

		const frame = page.locator(`#${viewId} iframe`);

		await expect(frame).toHaveAttribute('src', url);
		await expect.poll(() => loads.length, 'the wiki loaded in the frame').toBe(1);
		expect(loads[0], 'in the iframe, not the page').toBe(true);

		// Refresh loads it again
		await page.locator(`#${viewId} .neo-button`, {hasText: 'Refresh'}).click();
		await expect.poll(() => loads.length, 'the wiki loaded again').toBe(2);
		await expect(frame).toHaveAttribute('src', url)
	} finally {
		await setSettings(page, {externalUrl: before.settings.externalUrl || '', title: before.settings.title || ''})
	}
});
