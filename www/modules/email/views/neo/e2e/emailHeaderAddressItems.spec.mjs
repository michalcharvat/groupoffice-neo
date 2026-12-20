import {attachPageSharedAppWorker, clickRow, expect, test, until} from 'go-neo-e2e';
import {deleteAccount, openInbox as open, row} from './emailE2e.mjs';

// emailMessagePanelPlugins `addressItems` (a plugin's checkbox next to a header address) and setMessage(data,
// {reload}). The App worker registers a test plugin after the login; without it the header is the same HTML as
// before. NEO_SCREENSHOTS=<folder> saves the header without and with the plugin.

let account = null,
	worker  = null;

test.afterEach(async ({browser, page}) => {
	await worker?.evaluate(async origin => {
		const {default: registry} = await import(origin + '/views/neo/src/ModuleRegistry.mjs');

		registry.unregister('e2eaddressitems')
	}, new URL(page.url()).origin).catch(() => {});
	await worker?.close();
	worker = null;
	await deleteAccount(browser, page, account?.id);
	account = null
});

/**
 * @param {import('@playwright/test').Locator} locator
 * @param {String} name
 */
async function shoot(locator, name) {
	process.env.NEO_SCREENSHOTS && await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}.png`})
}

/**
 * The header light and dark, on the desktop and on a 390x844 phone (NEO_SCREENSHOTS only)
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} locator
 * @param {String} name
 */
async function shootThemes(page, locator, name) {
	if (!process.env.NEO_SCREENSHOTS) {
		return
	}

	const size = page.viewportSize();

	for (const [device, viewport] of [['desktop', size], ['phone', {width: 390, height: 844}]]) {
		await page.setViewportSize(viewport);

		for (const dark of [false, true]) {
			await page.evaluate(dark => document.body.classList.toggle('dark', dark), dark);
			await shoot(locator, `${name}-${device}-${dark ? 'dark' : 'light'}`)
		}
	}

	await page.evaluate(() => document.body.classList.remove('dark'));
	await page.setViewportSize(size)
}

test('email header: a plugin checkbox next to an address, the header unchanged without plugins, setMessage reload', async ({browser, neuralLink, page}) => {
	const {app, gridId, panelId, prefix} = await open({browser, neuralLink, page}, 'items', [{
		subject: 'items', from: 'Boss E2e <Boss-E2e@m05.test>', cc: 'Colleague E2e <colleague-e2e@m05.test>', text: 'hello'
	}], a => account = a);

	const panel  = page.locator('#' + panelId),
		  header = panel.locator('.go-email-message-header'),
		  origin = new URL(page.url()).origin,
		  html   = () => header.evaluate(node => node.innerHTML),
		  reload = () => worker.evaluate(id => Neo.getComponent(id).reload(), panelId);

	await clickRow(page, app, gridId, (await row(app, gridId, `${prefix} items`)).id);
	await expect(header.getByText('Boss-E2e@m05.test')).toBeVisible();
	await expect(header.locator('input')).toHaveCount(0);
	const before = await html();

	await shoot(header, 'address-items-without-plugin');

	// a plugin: one checkbox for the sender (the address in another case), linked state kept in the worker
	worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');
	await worker.evaluate(async origin => {
		const {default: registry} = await import(origin + '/views/neo/src/ModuleRegistry.mjs');

		globalThis.e2eAddressItems = {linked: false, fail: false, calls: []};
		registry.register({
			package   : 'legacy',
			name      : 'e2eaddressitems',
			capability: 'go:legacy:email',
			emailMessagePanelPlugins: {
				id: 'e2eaddressitems',
				addressItems: () => ({'boss-e2e@m05.test': [{
					checked: globalThis.e2eAddressItems.linked,
					text   : 'Link to Boss',
					handler: (checked, message, panel) => {
						globalThis.e2eAddressItems.calls.push([checked, message.subject]);
						// the plugin's own state first (unchanged when its request "fails"), then the header shows it
						setTimeout(() => {
							globalThis.e2eAddressItems.fail || (globalThis.e2eAddressItems.linked = checked);
							panel.refreshHeader()
						}, 50)
					}
				}]})
			}
		})
	}, origin);

	await reload();
	const box = header.locator('input.go-email-addressitem');

	// From only: the CC address and the avatar get none
	await expect(box).toHaveCount(1);
	await expect(header.locator('label', {hasText: 'Link to Boss'})).toBeVisible();
	await expect(box).not.toBeChecked();
	await shootThemes(page, header, 'address-items-with-plugin');

	// the core check box (shared .go-check), not the browser's: no native appearance, a square box, the label in
	// the header's caption colour
	const look = await box.evaluate(node => {
		const style = getComputedStyle(node);

		return {
			appearance: style.appearance,
			square    : node.offsetWidth === node.offsetHeight && node.offsetWidth >= 16,
			border    : style.borderStyle,
			label     : getComputedStyle(node.parentNode).color === getComputedStyle(node.closest('table').querySelector('th')).color
		}
	});

	expect(look).toEqual({appearance: 'none', square: true, border: 'solid', label: true});

	// the tick (::before, scaled after a 90 ms transition) shows only on a ticked box
	const tick = () => box.evaluate(node => getComputedStyle(node, '::before').transform),
		  on   = 'matrix(1, 0, 0, 1, 0, 0)';

	await expect.poll(tick).not.toBe(on);

	// a toggle: the browser flips the box at once, so wait for the header the plugin's refreshHeader() renders
	const toggle = async action => {
		const render = await box.getAttribute('data-render');

		await action();
		await expect(box).not.toHaveAttribute('data-render', render)
	};

	// a click on the label text: one handler call with the new state, the re-rendered header keeps it
	await toggle(() => header.locator('label', {hasText: 'Link to Boss'}).click());
	await until(() => worker.evaluate(() => globalThis.e2eAddressItems.linked), 'the plugin linked');
	expect(await worker.evaluate(() => globalThis.e2eAddressItems.calls)).toEqual([[true, `${prefix} items`]]);
	await expect(box).toBeChecked();
	await expect.poll(tick).toBe(on);

	await toggle(() => box.click());
	await until(async () => !(await worker.evaluate(() => globalThis.e2eAddressItems.linked)), 'the plugin unlinked');
	await expect(box).not.toBeChecked();
	expect((await worker.evaluate(() => globalThis.e2eAddressItems.calls)).length).toBe(2);

	// the keyboard: Space on the focused box toggles it like a click
	await toggle(async () => {
		await box.focus();
		await page.keyboard.press('Space')
	});
	await until(() => worker.evaluate(() => globalThis.e2eAddressItems.linked), 'the plugin linked by Space');
	expect((await worker.evaluate(() => globalThis.e2eAddressItems.calls)).at(-1)).toEqual([true, `${prefix} items`]);
	await expect(box).toBeChecked();
	await shootThemes(page, header, 'address-items-checked');

	// a failing plugin keeps its state: refreshHeader() turns the box the browser unticked back on
	await worker.evaluate(() => globalThis.e2eAddressItems.fail = true);
	await toggle(() => box.click());
	await until(async () => (await worker.evaluate(() => globalThis.e2eAddressItems.calls)).length === 4, 'the fourth call');
	await expect(box).toBeChecked();

	// without the plugin: the same header as before
	await worker.evaluate(async origin => {
		const {default: registry} = await import(origin + '/views/neo/src/ModuleRegistry.mjs');

		registry.unregister('e2eaddressitems')
	}, origin);
	await reload();
	await expect(box).toHaveCount(0);
	await until(async () => (await html()) === before, 'the header without the plugin as before');

	// setMessage(data, {reload}): "Unblock images" asks reload() with the flag and shows its answer
	await worker.evaluate(id => {
		const panel = Neo.getComponent(id),
			  data  = {...panel.messageData, blocked_images: 2, htmlbody: '<p>BLOCKED</p>', links: []};

		globalThis.e2eReloadOptions = [];
		panel.setMessage(data, {reload: async options => {
			globalThis.e2eReloadOptions.push(options);
			return {...data, blocked_images: 0, htmlbody: '<p>UNBLOCKED</p>'}
		}})
	}, panelId);
	await expect(panel.getByText('BLOCKED', {exact: true})).toBeVisible();
	await panel.locator('.go-email-unblock').click();
	await expect(panel.getByText('UNBLOCKED', {exact: true})).toBeVisible();
	await expect(panel.locator('.go-email-unblock')).toHaveCount(0);
	expect(await worker.evaluate(() => globalThis.e2eReloadOptions)).toEqual([{unblock: true}])
});
