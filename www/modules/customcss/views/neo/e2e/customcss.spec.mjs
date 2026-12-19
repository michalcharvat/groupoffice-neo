import {component, credentials, expect, login, openModule, routeTo, test, until} from 'go-neo-e2e';

/**
 * Calls a legacy controller route as the user over the test's API session (`apiSessions` fixture: one login per
 * user and test, logged out after it). An answer that is no JSON (an error page) is `{success: false}`.
 * @param {Function} api the `apiSessions` fixture
 * @param {Object} user credentials
 * @param {String} route
 * @param {Object} [params]
 * @param {String} [method] `post` or `get`
 * @returns {Promise<Object>}
 */
async function legacy(api, user, route, params = {}, method = 'post') {
	return (await api(user)).legacy(route, params, method)
}

// CustomcssController::actionData() answers this text when no style.css exists
const EXAMPLE_CSS = `/*
* Put custom styles here that will be applied to Group-Office. You can use the select file button to upload your logo and insert the URL in to this stylesheet.
*/

/* this will override the logo at the top right */
#go-logo, #headerLeft {
background-image:url(/insert/url/here) !important;
/*
background-size: auto 36px;
background-position: 0 -5px;
*/
}

/* this will override the logo at the login screen */
.go-app-logo {
background-image:url(/insert/url/here) !important;
}`;

/**
 * The capabilities of the logged in user
 * @param {Object} page
 * @returns {Promise<Object>}
 */
async function capabilities(page) {
	return (await (await page.request.get('/api/jmap.php')).json()).capabilities || {}
}

// classic GO.customcss.MainPanel: the style sheet and script of the installation, edited by an administrator
test('custom CSS: an administrator edits and saves the style sheet and script; Select file opens the customcss folder', async ({neuralLink, page, apiSessions: api}) => {
	const admin = credentials('admin_');

	await login(page, admin);
	test.skip(!(await capabilities(page))['go:legacy:customcss'], 'the customcss module is not installed on this instance');

	const {data: before} = await legacy(api, admin, 'customcss/customcss/data', {}, 'get'),
		  marker = `/* e2e ${Date.now()} */`;

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'customcss'),
			  saveId = await component(app, {reference: 'saveButton'}, {rootId: viewId}),
			  fileId = await component(app, {reference: 'selectFileButton'}, {rootId: viewId}),
			  cssId  = await component(app, {name: 'css'}, {rootId: viewId}),
			  jsId   = await component(app, {name: 'javascript'}, {rootId: viewId});

		// the loaded files enable Save and Select file
		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the loaded style sheet');
		expect((await app.getComponent(fileId, ['disabled'])).disabled).toBe(false);
		// an empty text area holds null
		expect((await app.getComponent(cssId, ['value'])).value ?? '').toBe(before.css || '');
		expect((await app.getComponent(jsId, ['value'])).value ?? '').toBe(before.javascript || '');

		// the user types into both text areas and saves
		// no leading line break: a textarea drops it
		const css = (before.css ? before.css + '\n' : '') + marker,
			  js  = (before.javascript ? before.javascript + '\n' : '') + '// e2e';

		await page.locator(`#${cssId} textarea`).fill(css);
		await page.locator(`#${jsId} textarea`).fill(js);
		await page.locator('#' + saveId).click();

		await until(async () => (await legacy(api, admin, 'customcss/customcss/data', {}, 'get')).data.css.includes(marker), 'the saved style sheet');

		const {data: saved} = await legacy(api, admin, 'customcss/customcss/data', {}, 'get');

		expect(saved.css.replace(/\r\n/g, '\n')).toBe(css);
		expect(saved.javascript.replace(/\r\n/g, '\n')).toBe(js);
		// Save is enabled again after the request
		await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'Save enabled after saving');

		// "Select file" opens the files module's picker in public/customcss, the folder the server names
		const fileVisible = !(await app.getComponent(fileId, ['hidden'])).hidden;

		expect(fileVisible).toBe(!!(await capabilities(page))['go:legacy:files']);

		if (fileVisible) {
			await page.locator('#' + fileId).click();

			const pickerId = await component(app, {className: 'GO.legacy.files.view.SelectFilesDialog'});

			expect(String((await app.getComponent(pickerId, ['folderId'])).folderId)).toBe(String(before.filesFolderId));
			await app.callMethod(pickerId, 'close');
			await until(async () => !(await app.queryComponent({id: pickerId}, ['id'])).length, 'the picker to close');
			// nothing picked: the style sheet is unchanged
			expect((await app.getComponent(cssId, ['value'])).value).toBe(css)
		}
	} finally {
		// without a style.css the server answers its example text (CustomcssController::actionData()), whose rules
		// replace the logos with "/insert/url/here": restored, that would become a real style sheet. An empty file
		// applies no styles either. shortcut: the API cannot delete the file, so it stays (empty) on the instance
		const example = (before.css || '').replace(/\r\n/g, '\n') === EXAMPLE_CSS;

		await legacy(api, admin, 'customcss/customcss/data', {css: example ? '' : before.css || '', javascript: before.javascript || ''})
	}
});

// CustomcssModule::adminModule(): a user without the module has no route to it
test('custom CSS: a user without the module cannot open it', async ({neuralLink, page}) => {
	await login(page);

	const caps = await capabilities(page);

	test.skip(!!caps['go:legacy:customcss'], 'the test user has the customcss module');

	const app = await neuralLink.connectToApp('go');

	expect(await routeTo(app, 'customcss')).toBeNull()
});
