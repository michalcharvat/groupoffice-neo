import {component, expect, login, openModule, test, until} from './neuralLink.mjs';

// theme-go: go-gap-xs/sm/md/lg classes space the items of a hbox/vbox (instead of inline style: {gap: '8px'}), and a
// growing fit-layout vbox item, or one with go-shrink, gets min-height: 0 (instead of inline style: {minHeight: 0}),
// so tall content in it does not push the container. Items that do not grow keep min-height: auto.
test('theme-go: gap classes and min-height: 0 for growing vbox items', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  tabId    = await component(app, {reference: 'generalTab'}, {rootId: dialogId}),
		  box      = text => ({ntype: 'component', flex: 'none', style: {height: '20px'}, text});

	await app.createComponent(tabId, {
		ntype : 'container',
		flex  : 'none',
		cls   : ['e2e-gaps'],
		layout: {ntype: 'vbox', align: 'stretch'},
		items : ['xs', 'sm', 'md', 'lg'].map(size => ({
			ntype : 'container',
			flex  : 'none',
			cls   : ['go-gap-' + size, 'e2e-gap-' + size],
			layout: {ntype: 'hbox'},
			items : [box('a'), box('b')]
		}))
	});

	// a 200px vbox: a fixed head, a growing fit item and a go-shrink vbox item with 1000px content each, a foot
	await app.createComponent(tabId, {
		ntype : 'container',
		flex  : 'none',
		cls   : ['e2e-vbox'],
		style : {height: '200px'},
		layout: {ntype: 'vbox', align: 'stretch'},
		items : [
			{...box('head'), cls: ['e2e-head']},
			{ntype: 'container', flex: 1, cls: ['e2e-grow'], layout: 'fit', items: [{ntype: 'component', style: {height: '1000px'}}]},
			{ntype: 'container', flex: 1, cls: ['e2e-shrink', 'go-shrink'], layout: {ntype: 'vbox'}, items: [{ntype: 'component', flex: 'none', style: {height: '1000px'}}]},
			{ntype: 'component', cls: ['e2e-foot'], text: 'foot'}
		]
	});

	// fit items that do not grow: a fixed height (no inline flex at all) and flex: 'none' keep min-height: auto
	await app.createComponent(tabId, {
		ntype : 'container',
		flex  : 'none',
		layout: {ntype: 'vbox', align: 'stretch'},
		items : [
			{ntype: 'container', height: 40, cls: ['e2e-fit-height'], layout: 'fit', items: [box('fixed')]},
			{ntype: 'container', flex: 'none', cls: ['e2e-fit-none'], layout: 'fit', items: [box('none')]}
		]
	});

	await until(() => page.locator('.e2e-fit-none').count(), 'the test containers');

	const result = await page.evaluate(() => {
		const css = sel => getComputedStyle(document.querySelector(sel)),
			  box = sel => document.querySelector(sel).getBoundingClientRect();

		return {
			gaps      : ['xs', 'sm', 'md', 'lg'].map(size => css('.e2e-gap-' + size).columnGap),
			// neo writes the flex inline; the theme selector keys on that text
			growStyle : document.querySelector('.e2e-grow').getAttribute('style'),
			headStyle : document.querySelector('.e2e-head').getAttribute('style'),
			footStyle : document.querySelector('.e2e-foot').getAttribute('style'),
			growMin   : css('.e2e-grow').minHeight,
			shrinkMin : css('.e2e-shrink').minHeight,
			headMin   : css('.e2e-head').minHeight,
			footMin   : css('.e2e-foot').minHeight,
			fixedStyle: document.querySelector('.e2e-fit-height').getAttribute('style'),
			fixedMin  : css('.e2e-fit-height').minHeight,
			noneMin   : css('.e2e-fit-none').minHeight,
			vboxBottom: box('.e2e-vbox').bottom,
			footBottom: box('.e2e-foot').bottom,
			growHeight: box('.e2e-grow').height + box('.e2e-shrink').height
		}
	});

	expect(result.gaps).toEqual(['4px', '8px', '12px', '16px']);
	expect(result.growStyle).toContain('flex: 1 1 0%');
	expect(result.headStyle).toContain('flex: 0 0 auto'); // flex: 'none' as the browser writes it
	expect(result.growMin).toBe('0px');
	expect(result.shrinkMin).toBe('0px');
	expect(result.headMin).toBe('auto');
	// no flex of its own: neo grows every item of an align: 'stretch' vbox, but a content item keeps min-height: auto
	expect(result.footStyle).toContain('flex: 1 1 0%');
	expect(result.footMin).toBe('auto');
	expect(result.fixedStyle ?? '').not.toContain('flex');
	expect(result.fixedMin).toBe('auto');
	expect(result.noneMin).toBe('auto');
	// the growing items keep their 1000px inside the 200px box: the foot stays inside
	expect(result.growHeight).toBeLessThan(200);
	expect(result.footBottom).toBeLessThanOrEqual(result.vboxBottom + 0.5);

	// a sweep target: the contact dialog's rows keep their 8px between fields
	await app.callMethod(dialogId, 'close', [false]);
	const abId = await openModule(app, 'addressbook');

	await app.callMethod(abId, 'openDialog', [null, {isOrganization: false}]);
	const contactId = await component(app, {className: 'GO.community.addressbook.view.ContactDialog'});

	await until(() => page.locator(`#${contactId} .go-gap-sm`).count(), 'the contact dialog rows');
	expect(await page.locator(`#${contactId} .go-gap-sm`).first().evaluate(el => getComputedStyle(el).columnGap)).toBe('8px');
	await app.callMethod(contactId, 'close', [false]);
});
