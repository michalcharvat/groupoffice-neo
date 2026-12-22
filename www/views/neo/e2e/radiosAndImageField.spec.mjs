import {component, expect, login, openModule, test, until} from './neuralLink.mjs';

// The GO look of radio buttons (circle with a dot) and the shape of GO.form.ImageField: a person's photo is round,
// any other picture is shown whole. NEO_SCREENSHOTS=<folder> saves both in the light and the dark theme, on a
// desktop and a phone. Unit test: tests/imageField.test.mjs.

/**
 * Opens the dialog of a new contact or organization.
 * @returns {Promise<{app: Object, dialogId: String}>}
 */
async function contactDialog(neuralLink, page, isOrganization) {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'addressbook');

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(viewId, 'openDialog', [null, {isOrganization}]);

	const dialogId = await component(app, {className: 'GO.community.addressbook.view.ContactDialog'}),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');

	return {app, dialogId}
}

/**
 * A PNG with a coloured frame, so a cropped edge shows.
 * @returns {Promise<Buffer>}
 */
async function png(page, width, height) {
	const url = await page.evaluate(([w, h]) => {
		const canvas = Object.assign(document.createElement('canvas'), {width: w, height: h}),
			  ctx    = canvas.getContext('2d');

		ctx.fillStyle = '#c62828';
		ctx.fillRect(0, 0, w, h);
		ctx.fillStyle = '#90caf9';
		ctx.fillRect(20, 20, w - 40, h - 40);

		return canvas.toDataURL('image/png')
	}, [width, height]);

	return Buffer.from(url.split(',')[1], 'base64')
}

/** Uploads a picture through the field and waits until its thumbnail is drawn. */
async function choose(page, field, width, height) {
	const img = field.locator('img'),
		  old = await img.count() ? await img.getAttribute('src') : null;

	await field.locator('input[type=file]').setInputFiles({name: 'picture.png', mimeType: 'image/png', buffer: await png(page, width, height)});
	await until(async () => await img.count() && await img.getAttribute('src') !== old && await img.evaluate(el => el.complete && el.naturalWidth > 0), 'the thumbnail drawn')
}

/** Saves light and dark, desktop and phone pictures of the element when NEO_SCREENSHOTS is set. */
async function screenshots(page, locator, name) {
	if (!process.env.NEO_SCREENSHOTS) {
		return
	}

	for (const [device, viewport] of [['desktop', {width: 1600, height: 1000}], ['phone', {width: 390, height: 844}]]) {
		await page.setViewportSize(viewport);
		await page.waitForTimeout(500);

		for (const theme of ['light', 'dark']) {
			await page.evaluate(dark => document.body.classList.toggle('dark', dark), theme === 'dark');
			await locator.scrollIntoViewIfNeeded();
			await page.waitForTimeout(200);
			await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-${device}-${theme}.png`})
		}
	}

	await page.evaluate(() => document.body.classList.remove('dark'));
	await page.setViewportSize({width: 1600, height: 1000})
}

test('ImageField: a wide or tall picture of an organization is shown whole, a person is round', async ({neuralLink, page}) => {
	test.setTimeout(90_000);

	const {app, dialogId} = await contactDialog(neuralLink, page, true),
		  fieldId = await component(app, {reference: 'photoField'}, {rootId: dialogId}),
		  field   = page.locator('#' + fieldId),
		  frame   = field.locator('.go-imagefield-image'),
		  img     = field.locator('img'),
		  dialog  = page.locator('#' + dialogId),
		  ratio   = () => img.evaluate(el => el.getBoundingClientRect().width / el.getBoundingClientRect().height),
		  natural = () => img.evaluate(el => el.naturalWidth / el.naturalHeight);

	try {
		await expect(field.locator('.go-imagefield-image .go-icon')).toHaveText('business');
		await screenshots(page, dialog, 'image-organization-empty');

		for (const [name, width, height] of [['wide', 800, 200], ['tall', 200, 800]]) {
			await choose(page, field, width, height);
			// the server did not crop it, the browser neither crops nor stretches it
			expect(await natural()).toBeCloseTo(width / height, 1);
			expect(await ratio()).toBeCloseTo(width / height, 1);
			await expect(frame).not.toHaveCSS('border-radius', '50%');

			// nothing of the picture is cut off by the frame or covered by the delete button
			const [i, f, c] = await Promise.all([img, frame, field.locator('.go-imagefield-clear')].map(l => l.boundingBox()));

			expect(i.x >= f.x - .5 && i.y >= f.y - .5 && i.x + i.width <= f.x + f.width + .5 && i.y + i.height <= f.y + f.height + .5).toBe(true);
			expect(c.x).toBeGreaterThanOrEqual(i.x + i.width);
			await screenshots(page, dialog, 'image-organization-' + name);

			// a field narrower than the picture scales it down, without a crop
			await field.evaluate(el => el.style.width = '150px');
			const [ni, nf] = await Promise.all([img, frame].map(l => l.boundingBox()));

			expect(ni.x >= nf.x - .5 && ni.x + ni.width <= nf.x + nf.width + .5 && nf.width <= 150).toBe(true);
			expect(await ratio()).toBeCloseTo(width / height, 1);
			await field.evaluate(el => el.style.width = '');

			// on a phone the picture leaves the fields beside it their room
			await page.setViewportSize({width: 390, height: 844});
			await expect.poll(async () => (await field.boundingBox()).width).toBeLessThanOrEqual(121);
			expect(await ratio()).toBeCloseTo(width / height, 1);
			await page.setViewportSize({width: 1600, height: 1000})
		}

		// the same field for a person
		await app.callMethod(dialogId, 'setOrganization', [false]);
		await expect(frame).toHaveCSS('border-radius', '50%');
		await until(async () => await img.evaluate(el => el.complete && el.naturalWidth === 240 && el.naturalHeight === 240), 'the cropped thumbnail');
		expect(await ratio()).toBeCloseTo(1, 1);
		await screenshots(page, dialog, 'image-person');

		await field.locator('.go-imagefield-clear').click();
		await expect(field.locator('.go-imagefield-image .go-icon')).toHaveText('person');
		await screenshots(page, dialog, 'image-person-empty')
	} finally {
		await app.callMethod(dialogId, 'close', [false])
	}
});

test('RadioGroup: circles with a dot, by mouse and by keyboard', async ({neuralLink, page}) => {
	test.setTimeout(90_000);

	const {app, dialogId} = await contactDialog(neuralLink, page, false),
		  tabId   = await component(app, {reference: 'generalTab'}, {rootId: dialogId}),
		  options = ['One', 'Two', 'Three', 'Four'].map(label => ({label, value: label.toLowerCase()})),
		  groups  = {row: {}, vertical: {vertical: true}, columns: {columns: 3}, segmented: {type: 'button'}, disabled: {disabled: true}};

	try {
		await app.createComponent(tabId, {ntype: 'container', reference: 'e2eRadios', flex: 'none', layout: {ntype: 'vbox', align: 'stretch'},
			items: Object.entries(groups).map(([name, config]) => ({className: 'GO.form.RadioGroup', reference: 'e2e-' + name, label: name, options, flex: 'none', ...config}))});

		const boxId = await component(app, {reference: 'e2eRadios'}, {rootId: dialogId}),
			  ids   = {};

		for (const name of Object.keys(groups)) {
			ids[name] = await component(app, {reference: 'e2e-' + name}, {rootId: boxId});
			await app.callMethod(ids[name], 'applyValue', ['two'])
		}

		const value = name => app.callMethod(ids[name], 'getSubmitValue'),
			  icon  = (name, i) => page.locator(`#${ids[name]} .neo-checkbox-icon`).nth(i),
			  // the scale of the dot: 0 unchecked, .4 checked
			  dot   = (name, i) => icon(name, i).evaluate(el => new DOMMatrix(getComputedStyle(el, '::after').transform).a);

		for (const name of ['row', 'vertical', 'columns', 'disabled']) {
			await expect(icon(name, 1)).toHaveCSS('border-radius', '50%');
			await expect.poll(() => dot(name, 1)).toBeCloseTo(.4, 2);
			expect(await dot(name, 0)).toBe(0)
		}

		await expect(icon('segmented', 1)).toBeHidden();

		// mouse
		await page.locator(`#${ids.row}`).getByText('Three', {exact: true}).click();
		await until(async () => await value('row') === 'three', 'the clicked option checked');
		await expect.poll(() => dot('row', 2)).toBeCloseTo(.4, 2);
		await expect.poll(() => dot('row', 1)).toBe(0);

		// keyboard: an arrow key checks the next option, which shows the focus ring
		await page.keyboard.press('ArrowRight');
		await until(async () => await value('row') === 'four', 'the next option checked by the arrow key');
		await expect.poll(() => dot('row', 3)).toBeCloseTo(.4, 2);
		await expect(icon('row', 3)).toHaveCSS('outline-style', 'solid');

		// forced colours replace backgrounds with Canvas: the dot has to stay visible
		await page.emulateMedia({forcedColors: 'active'});
		const [dotColor, canvas] = await icon('row', 3).evaluate(el => {
			const probe = document.body.appendChild(Object.assign(document.createElement('i'), {style: 'color: Canvas'})),
				  color = getComputedStyle(probe).color;
			probe.remove();
			return [getComputedStyle(el, '::after').backgroundColor, color]
		});
		expect(dotColor).not.toBe(canvas);
		await page.emulateMedia({forcedColors: null});

		await screenshots(page, page.locator('#' + boxId), 'radios')
	} finally {
		await app.callMethod(dialogId, 'close', [false])
	}
});
