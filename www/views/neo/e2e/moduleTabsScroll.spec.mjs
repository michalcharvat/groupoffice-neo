import {component, credentials, expect, login, openModule, test, until} from './neuralLink.mjs';

// More module tabs open than fit in the top bar (classic MainLayout.js enableTabScroll): only the tabs scroll, the
// logo and the tools on the right stay; arrows at both ends, the module that shows has its tab in view, the mouse
// wheel scrolls. A phone shows only the open module's tab. NEO_SCREENSHOTS=<folder> saves the top bar, light and dark.

/**
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} locator
 * @param {String} name
 */
async function shoot(page, locator, name) {
	if (!process.env.NEO_SCREENSHOTS) {
		return
	}

	await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-light.png`});
	await page.evaluate(() => document.body.classList.add('dark'));
	await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-dark.png`});
	await page.evaluate(() => document.body.classList.remove('dark'))
}

/**
 * The strip's scroll position and whether the tab is entirely inside it
 * @param {import('@playwright/test').Locator} strip
 * @param {String} [tabId] the tab's component id
 */
function stripState(strip, tabId = null) {
	return strip.evaluate((el, tabId) => {
		const box = el.getBoundingClientRect(),
			  r   = tabId && document.getElementById(tabId)?.getBoundingClientRect();

		return {
			scrollLeft: el.scrollLeft,
			overflows : el.scrollWidth > el.clientWidth + 1,
			tabInView : !!r && r.width > 0 && r.left >= box.left - 1 && r.right <= box.right + 1
		}
	}, tabId)
}

for (const [role, prefix] of [['admin', 'admin_'], ['user', '']]) {
	test(`${role}: module tabs that don't fit scroll between the logo and the tools`, async ({neuralLink, page}) => {
		await page.setViewportSize({width: 1280, height: 800});
		await login(page, credentials(prefix));

		const app    = await neuralLink.connectToApp('go'),
			  mainId = await component(app, {className: 'GO.view.MainView'});

		await app.callMethod(mainId, 'ready.then');

		const before = await app.callMethod(mainId, 'getTabs'),
			  names  = (await app.queryComponent({className: 'Neo.button.Base'}, ['reference']))
				  .map(c => c.properties.reference).filter(ref => ref?.startsWith('module-')).map(ref => ref.slice(7));

		try {
			for (const name of names) {
				await app.callMethod(mainId, 'addTab', [name]);
			}

			const header = page.locator('.go-topbar'),
				  strip  = header.locator('.go-module-tabs'),
				  start  = header.locator('.go-tabs-scroll-start'),
				  end    = header.locator('.go-tabs-scroll-end'),
				  tools  = header.locator('.go-header-avatar'),
				  brand  = header.locator('.go-brand'),
				  tabs   = await app.callMethod(mainId, 'getTabs');

			expect(tabs.length, 'tabs for ' + role).toBeGreaterThan(10);
			await until(async () => (await stripState(strip)).overflows, 'tabs that do not fit');
			await expect(header).toHaveClass(/go-tabs-overflow/);
			await expect(start).toBeVisible();
			await expect(end).toBeVisible();
			// the tools and the logo stay inside the window
			await expect(tools).toBeInViewport({ratio: 1});
			await expect(brand).toBeInViewport({ratio: 1});
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1280);

			// the module that shows has its tab in view: the last one
			const last  = tabs.at(-1),
				  tabId = (await app.queryComponent({reference: 'module-' + last}))[0].id,
				  toolX = (await tools.boundingBox()).x;

			await openModule(app, last);
			await until(async () => (await stripState(strip, tabId)).tabInView, 'the tab of ' + last + ' in view');
			await expect(header).toHaveClass(/go-tabs-at-end/);
			await shoot(page, header, `module-tabs-end-${role}`);

			// the start arrow scrolls back, the tools stay where they are
			const atEnd = (await stripState(strip)).scrollLeft;

			await start.click();
			await until(async () => (await stripState(strip)).scrollLeft < atEnd, 'scrolled back by the arrow');
			expect((await tools.boundingBox()).x).toBe(toolX);

			// the mouse wheel over the tabs scrolls them
			await strip.evaluate(el => el.scrollLeft = 0);
			await expect(header).toHaveClass(/go-tabs-at-start/);
			await shoot(page, header, `module-tabs-start-${role}`);
			await strip.hover();
			await page.mouse.wheel(0, 300);
			await until(async () => (await stripState(strip)).scrollLeft > 0, 'scrolled by the wheel');

			// a tab that gets the keyboard focus comes into view
			await strip.evaluate(el => el.scrollLeft = 0);
			await page.locator('#' + tabId).focus();
			await until(async () => (await stripState(strip, tabId)).tabInView, 'the focused tab in view');

			// a closed module opened again: its tab comes back pressed and in view
			await app.callMethod(mainId, 'closeModule', [last]);
			await strip.evaluate(el => el.scrollLeft = 0);
			await openModule(app, last);
			await until(async () => (await stripState(strip, tabId)).tabInView, 'the reopened tab in view');

			// a phone: only the open module's tab, no arrows (unchanged)
			await page.setViewportSize({width: 400, height: 800});
			await until(async () => !(await stripState(strip)).overflows, 'one tab on a phone');
			await expect(start).toBeHidden();
			await expect(end).toBeHidden();
			await expect(tools).toBeInViewport({ratio: 1});
			await shoot(page, header, `module-tabs-phone-${role}`)
		} finally {
			// the user's tabs as they were (they are stored for the next login)
			for (const name of await app.callMethod(mainId, 'getTabs')) {
				before.includes(name) || await app.callMethod(mainId, 'closeModule', [name]);
			}
		}
	})
}
