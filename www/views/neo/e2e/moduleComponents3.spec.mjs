import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// The core components of the module style audits, batch 3, on their dev demo (#dev/modulecomponents3): the
// CodeField fit height, BlobField without label and remove button, CheckList secondaryField, TreePanel iconCls,
// scheduler group rows and points, splitView. NEO_SCREENSHOTS=<folder> saves the page in the light and the dark theme.
test('module components (batch 3) work on their demo page', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	const mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/modulecomponents3', windowId);

	const demoId = await component(app, {className: 'GO.dev.demo.ModuleComponents3'}),
		  demo   = page.locator('#' + demoId);

	// suffix: inside the field box, the field as wide as the one beside it without a unit
	const unit = demo.locator('.go-field-affix', {hasText: 'bar'}).first(),
		  [withUnit, without] = await Promise.all([0, 1].map(i => demo.locator('.go-field-row').first().locator(':scope > *').nth(i).boundingBox())),
		  wrapper = await demo.locator('.neo-input-wrapper:has(.go-field-affix)').first().boundingBox(),
		  unitBox = await unit.boundingBox();

	expect(Math.abs(withUnit.width - without.width)).toBeLessThan(2);
	expect(unitBox.x + unitBox.width).toBeLessThanOrEqual(wrapper.x + wrapper.width + 1);

	// CodeField fit: the field box fills the 200px card
	const codeBox = demo.locator('.go-codefield-fit .go-field-box');

	await until(async () => (await codeBox.boundingBox())?.height > 150, 'the fitted editor height');

	// BlobField: no label element, no remove button, the long name ends in an ellipsis inside the row
	const blob = demo.locator('.go-blobfield').first();

	await expect(blob.locator('.go-blobfield-label')).toHaveCount(0);
	await expect(blob.locator('.go-blobfield-clear')).toHaveCount(0);
	expect((await blob.boundingBox()).width).toBeLessThan((await demo.boundingBox()).width);

	// CheckList secondaryField and TreePanel iconCls / muted
	await expect(demo.locator('.go-check-list-secondary', {hasText: 'CZECHIA'})).toHaveCount(1);
	await expect(demo.locator('.go-tree-icon.go-danger')).toHaveCount(2);
	await expect(demo.locator('.go-tree-muted')).toHaveCount(1);

	// detail cards in a card row share the width
	const cards = demo.locator('.go-card-row > .go-detail-card'),
		  [a, b] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];

	expect(Math.abs(a.width - b.width)).toBeLessThan(2);
	expect(Math.abs(a.y - b.y)).toBeLessThan(2);
	await expect(demo.locator('img.go-signaturefield-img')).toHaveCount(1);

	// scheduler: the vessel row is a group row in each body, the two logs without end are points
	await until(async () => await demo.locator('.go-scheduler-point').count() === 2, 'two point bars');
	expect(await demo.locator('.neo-grid-row.go-scheduler-group').count()).toBeGreaterThan(0);
	const dot = await demo.locator('.go-scheduler-point').first().boundingBox();

	// the bar keeps neo's lane height (points at one moment stack), the dot is its ::before
	expect(dot.width).toBeLessThanOrEqual(13);
	expect(await demo.locator('.go-scheduler-point').first().evaluate(e => getComputedStyle(e, '::before').height)).toBe('12px');

	// splitView: side by side at this width, the side (list) first
	const side = await demo.locator('.go-split-side').boundingBox(),
		  main = await demo.locator('.go-split-main').boundingBox();

	expect(side.x).toBeLessThan(main.x);
	expect(Math.abs(side.y - main.y)).toBeLessThan(2);

	if (process.env.NEO_SCREENSHOTS) {
		await page.setViewportSize({width: 1280, height: 2200});
		await new Promise(resolve => setTimeout(resolve, 500));

		await demo.screenshot({path: `${process.env.NEO_SCREENSHOTS}/module-components3-light.png`});
		await page.evaluate(() => document.body.classList.add('dark'));
		await demo.screenshot({path: `${process.env.NEO_SCREENSHOTS}/module-components3-dark.png`});
		await page.evaluate(() => document.body.classList.remove('dark'))
	}
});
