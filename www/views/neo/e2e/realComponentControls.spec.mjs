import {component, credentials, expect, login, openSystemSettings, test, until} from './neuralLink.mjs';

// NEO_SCREENSHOTS=<folder> saves the controls
const shot = (locator, name) => process.env.NEO_SCREENSHOTS && locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}.png`});

// Core controls built from real components (parity audit A2/A3): editor toolbars of GO.button.Button with arrow-key
// navigation, UploadButton as a button, SignatureField's toolbar, RecipientCombo's menu, link rows' "more" menu,
// System settings Tools links and module tiles.
test('core controls are real buttons, toolbars and menus that work with the keyboard', async ({neuralLink, page}) => {
	// the Dev module (debug only) and System settings are for administrators
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  mainId = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	// HtmlEditor: a toolbar of buttons; the arrow keys move between them; Bold formats the selection
	await app.setRoute('dev/form/HtmlField', windowId);
	const editorId = await component(app, {className: 'GO.form.HtmlEditor'}),
		  editor   = page.locator('#' + editorId),
		  bold     = editor.locator('.go-htmleditor-toolbar > button.neo-button[data-cmd=bold]');

	await expect(editor.locator('.go-htmleditor-toolbar')).toHaveAttribute('role', 'toolbar');
	await expect(bold).toHaveAttribute('aria-label', 'Bold');
	await editor.locator('.go-htmleditor-editor').click();
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.press('Backspace');
	await page.keyboard.type('hello');
	await page.keyboard.press('ControlOrMeta+a');
	await bold.click();
	await until(async () => /<(b|strong)>hello/.test(await editor.locator('.go-htmleditor-editor').innerHTML()), 'bold text');
	await expect(bold).toHaveAttribute('aria-pressed', 'true');
	await bold.focus();
	await page.keyboard.press('ArrowRight');
	await expect(editor.locator('.go-htmleditor-toolbar > button[data-cmd=italic]')).toBeFocused();

	// the colour buttons hold their input; image is an UploadButton (a button with a hidden file input)
	await shot(editor, 'htmleditor');
	await expect(editor.locator('button.go-htmleditor-color[data-cmd=foreColor] input[type=color]')).toHaveCount(1);

	// MarkdownField: preview is a pressed toggle, the commands are disabled meanwhile
	await app.setRoute('dev/form/MarkdownField', windowId);
	const mdId    = await component(app, {className: 'GO.form.MarkdownField'}),
		  md      = page.locator('#' + mdId),
		  preview = md.locator('button.go-markdownfield-previewbtn');

	await expect(md.locator('button.go-upload-button input.go-upload-input[type=file]')).toHaveCount(1);
	await shot(md, 'markdownfield');
	await preview.click();
	await expect(preview).toHaveAttribute('aria-pressed', 'true');
	await expect(md.locator('button[data-cmd=bold]')).toBeDisabled();
	await preview.click();
	await expect(md.locator('button[data-cmd=bold]')).toBeEnabled();

	// SignatureField: Mask and Clear are buttons of a toolbar
	await app.setRoute('dev/form/SignatureField', windowId);
	const sigId = await component(app, {className: 'GO.form.SignatureField'});
	await expect(page.locator(`#${sigId} .go-signaturefield-toolbar button.neo-button`)).toHaveCount(2);
	await shot(page.locator('#' + sigId), 'signaturefield');

	// RecipientCombo: the suggestions are a GO.menu.List
	await app.setRoute('dev/core/Recipients', windowId);
	const rcId  = await component(app, {className: 'GO.form.RecipientCombo'}),
		  input = page.locator(`#${rcId}__input`);

	await input.click();
	await input.pressSequentially('a');
	const menu = page.locator('.go-recipients-menu');
	await expect(menu).toBeVisible();
	await expect(input).toHaveAttribute('aria-expanded', 'true');
	await shot(page, 'recipients');
	await page.keyboard.press('Escape');
	await expect(menu).toHaveCount(0);

	// GO.component.CheckBox (select all): a button with the checkbox role, Space toggles it
	await app.setRoute('dev/table', windowId);
	const check = page.locator('button.go-check[role=checkbox]').first();

	await check.focus();
	await page.keyboard.press(' ');
	await expect(check).toHaveAttribute('aria-checked', 'true');
	await page.keyboard.press(' ');
	await expect(check).toHaveAttribute('aria-checked', 'false');

	// System settings: the tools are links, the module tiles' actions are buttons
	await openSystemSettings(app, 'tools');
	const tool = page.locator('.go-systemsettings-tools a.neo-button.go-tools-link', {hasText: 'System check'});
	await expect(tool).toHaveAttribute('href', /install\/gotest\.php/);
	await expect(tool).toHaveAttribute('target', '_blank');
	await shot(page.locator('.go-systemsettings-tools'), 'tools');

	await openSystemSettings(app, 'modules');
	const heading = page.locator('.go-module-tiles-package > button.neo-button').first();
	// the legacy module store takes a while
	await expect(heading).toHaveAttribute('aria-expanded', 'true', {timeout: 60000});
	expect(await page.locator('.go-module-tile .go-module-tile-buttons button.neo-button').count()).toBeGreaterThan(2);
	await shot(page.locator('.go-module-tiles'), 'moduletiles');
	await heading.focus();
	await page.keyboard.press('Enter');
	await expect(heading).toHaveAttribute('aria-expanded', 'false');
	await page.keyboard.press('Enter');
	await expect(heading).toHaveAttribute('aria-expanded', 'true')
});
