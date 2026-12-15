import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.form.CodeField editor options on its dev demo (#dev/form/CodeField): the prose editor has no line numbers,
// wraps, takes the page font (`font`), insertText() types at the cursor, lineNumbers switches live; a module sheet
// in neo.rules restyles the editor without !important (CodeMirror's own sheet is in neo.vendor).
test('CodeField options, insertText and a module font rule', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	const mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/form/CodeField', windowId);

	const demoId = await component(app, {className: 'GO.dev.demo.CodeField'}),
		  demo   = page.locator('#' + demoId),
		  json   = demo.locator('.go-codefield .CodeMirror').nth(0),
		  prose  = demo.locator('.go-codefield .CodeMirror').nth(1);

	await until(async () => await demo.locator('.go-codefield .CodeMirror').count() === 3, 'the editors');

	const font = locator => locator.evaluate(el => getComputedStyle(el).fontFamily);

	expect(await font(json)).toBe('monospace');
	expect(await font(prose)).not.toBe('monospace');
	await expect(prose).toHaveClass(/CodeMirror-wrap/);
	await expect(prose.locator('.CodeMirror-gutter-wrapper .CodeMirror-linenumber')).toHaveCount(0);
	expect(await json.locator('.CodeMirror-gutter-wrapper .CodeMirror-linenumber').count()).toBeGreaterThan(0);

	// at the cursor, after "A "
	await prose.evaluate(el => el.CodeMirror.setCursor({line: 0, ch: 2}));
	await demo.getByText('Insert #reference').click();
	await until(async () => (await prose.evaluate(el => el.CodeMirror.getValue())).startsWith('A #Note/1 long'), 'the inserted text');

	await demo.getByText('Line numbers').click();
	await until(async () => await prose.locator('.CodeMirror-gutter-wrapper .CodeMirror-linenumber').count() > 0, 'line numbers switched on');

	await page.evaluate(() => {
		const style = document.createElement('style');

		style.textContent = '@layer neo.rules { .go-codefield .CodeMirror {font-family: serif} }';
		document.head.appendChild(style)
	});

	expect(await font(json)).toBe('serif');
	expect(await font(prose)).toBe('serif')
});

// the classic editor's add-ons (sf/codemirror CodeMirrorEditor.js) and editorHeight 'auto' on the demo's HTML editor
test('CodeField add-ons: fold gutter, active line, tags, auto height', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go');

	const mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/form/CodeField', windowId);

	const demoId = await component(app, {className: 'GO.dev.demo.CodeField'}),
		  html   = page.locator('#' + demoId).locator('.go-codefield .CodeMirror').nth(2);

	await until(async () => await html.count() === 1, 'the HTML editor');
	// the mode loads on demand
	await until(async () => await html.evaluate(el => !!el.CodeMirror.getMode().name && el.CodeMirror.getMode().name !== 'null'), 'the html mode');

	expect(await html.evaluate(el => ['styleActiveLine', 'autoCloseTags', 'foldGutter'].map(name => !!el.CodeMirror.getOption(name)))).toEqual([true, true, true]);
	await expect(html.locator('.CodeMirror-foldgutter')).toHaveCount(1);
	// closetag only in XML modes: "</" in another mode throws in the addon
	expect(await page.locator('#' + demoId).locator('.go-codefield .CodeMirror').nth(0).evaluate(el => el.CodeMirror.getOption('autoCloseTags'))).toBe(false);
	await until(async () => await html.locator('.CodeMirror-foldgutter-open').count() > 0, 'a fold marker');

	const height = () => html.evaluate(el => el.getBoundingClientRect().height),
		  before = await height();

	await html.evaluate(el => { el.CodeMirror.focus(); el.CodeMirror.setCursor({line: 2, ch: 6}) });
	await expect(html.locator('.CodeMirror-activeline')).toHaveCount(1);

	// closetag: typing an opening tag adds its closing one
	await page.keyboard.press('Enter');
	await page.keyboard.type('<span>');
	expect(await html.evaluate(el => el.CodeMirror.getLine(3).trim())).toBe('<span></span>');

	for (let i = 0; i < 10; i++) {
		await page.keyboard.press('Enter')
	}

	await until(async () => await height() > before + 100, 'the editor grows with its text');
	// matchtags: the cursor in a tag marks it and its partner
	await html.evaluate(el => el.CodeMirror.setCursor({line: 0, ch: 2}));
	await until(async () => await html.locator('.CodeMirror-matchingtag').count() >= 2, 'the matching tags')
});
