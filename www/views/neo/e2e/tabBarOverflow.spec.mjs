import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// A tab container with more tabs than fit (outside GO.form.Dialog, like a settings card with 11 tabs): its top tab bar
// scrolls on its own, so a click on the last tab leaves the tab container and its cards in place (go/tab/Container.scss).
test('an overflowing top tab bar scrolls on its own, not the tab container', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/cardcontainer', windowId);

	const demoId = await component(app, {className: 'GO.dev.demo.CardContainer'}),
		  tabsId = await component(app, {reference: 'manyTabs'}, {rootId: demoId}),
		  tabs   = page.locator('#' + tabsId),
		  bar    = tabs.locator(':scope > .neo-tab-header-toolbar'),
		  last   = bar.locator(':scope > .neo-button').last();

	await expect(last).toBeAttached();
	await last.scrollIntoViewIfNeeded();
	await last.click();
	await until(async () => (await app.getComponent(tabsId, ['activeIndex'])).activeIndex === 11, 'the last tab', 3000);

	const state = await tabs.evaluate(el => {
		const header = el.querySelector(':scope > .neo-tab-header-toolbar');

		return {containerScroll: el.scrollLeft, overflowX: getComputedStyle(header).overflowX,
			headerScroll: header.scrollLeft, overflows: header.scrollWidth > header.clientWidth}
	});

	expect(state).toEqual({containerScroll: 0, overflowX: 'auto', headerScroll: state.headerScroll, overflows: true});
	expect(state.headerScroll).toBeGreaterThan(0);
	await expect(last).toBeInViewport()
});
