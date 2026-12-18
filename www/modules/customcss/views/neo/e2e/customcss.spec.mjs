import {component, credentials, expect, login, openModule, routeTo, test, until} from 'go-neo-e2e';

/**
 * Calls a legacy controller route with a bearer token of the user (the legacy controllers want a security token
 * with the cookie session). `request` is Playwright's own context: page.request would replace the page's session.
 * @param {Object} request
 * @param {Object} user credentials
 * @param {String} route
 * @param {Object} [params]
 * @param {String} [method] GET reads customcss/customcss/data, POST saves it
 * @returns {Promise<Object>}
 */
async function legacy(request, user, route, params = {}, method = 'POST') {
	const {accessToken} = await (await request.post('/api/auth.php', {data: user})).json(),
		  headers       = {Authorization: 'Bearer ' + accessToken},
		  response      = method === 'GET'
			  ? await request.get('/index.php?r=' + route, {headers, params})
			  : await request.post('/index.php?r=' + route, {headers, form: params});

	return response.json()
}

/**
 * The capabilities of the logged in user
 * @param {Object} page
 * @returns {Promise<Object>}
 */
async function capabilities(page) {
	return (await (await page.request.get('/api/jmap.php')).json()).capabilities || {}
}

// classic GO.customcss.MainPanel: the style sheet and script of the installation, edited by an administrator
test('custom CSS: an administrator edits and saves the style sheet and script; Select file opens the customcss folder', async ({neuralLink, page, request}) => {
	const admin = credentials('admin_');

	await login(page, admin);
	test.skip(!(await capabilities(page))['go:legacy:customcss'], 'the customcss module is not installed on this instance');

	const {data: before} = await legacy(request, admin, 'customcss/customcss/data', {}, 'GET'),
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
		const css = (before.css || '') + '\n' + marker,
			  js  = (before.javascript ? before.javascript + '\n' : '') + '// e2e';

		await page.locator(`#${cssId} textarea`).fill(css);
		await page.locator(`#${jsId} textarea`).fill(js);
		await page.locator('#' + saveId).click();

		await until(async () => (await legacy(request, admin, 'customcss/customcss/data', {}, 'GET')).data.css.includes(marker), 'the saved style sheet');

		const {data: saved} = await legacy(request, admin, 'customcss/customcss/data', {}, 'GET');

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
		// shortcut: without a style.css the server answers its example text, which this writes as a real file;
		// the API cannot delete the files again (on a card clone that is the only trace)
		await legacy(request, admin, 'customcss/customcss/data', {css: before.css || '', javascript: before.javascript || ''})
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
