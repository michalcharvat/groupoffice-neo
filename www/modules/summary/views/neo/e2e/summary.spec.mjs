import {component, credentials, expect, jmap, login, openModule, records, test, until} from 'go-neo-e2e';

/**
 * "Manage announcements" and "All users" of the feeds follow the module's mayManage right (administrators always), read from the session.
 * @param {Object} page logged in
 * @returns {Promise<Boolean>}
 */
async function mayManage(page) {
	const session = await (await page.request.get('/api/jmap.php')).json();

	return !!session.capabilities?.['go:legacy:summary']?.mayManage
}

for (const [who, isAdmin, user] of [['an administrator', true, credentials('admin_')], ['a user', false, credentials()]]) {
	test(`start page: "Manage announcements" and feeds "All users" for ${who} follow the mayManage right`, async ({neuralLink, page}) => {
		await login(page, user);

		const app      = await neuralLink.connectToApp('go'),
			  viewId   = await openModule(app, 'summary'),
			  buttonId = await component(app, {reference: 'manageButton'}, {rootId: viewId}),
			  {hidden} = await app.getComponent(buttonId, ['hidden']);

		expect(hidden).toBe(!(isAdmin || await mayManage(page)));

		if (!hidden) {
			// the button opens the announcements admin with its table
			await page.locator('#' + buttonId).click();

			const dialogId = await component(app, {className: 'GO.legacy.summary.AnnouncementsDialog'});

			await component(app, {reference: 'table'}, {rootId: dialogId});
			await app.callMethod(dialogId, 'close');
			await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close')
		}

		// the feeds dialog offers "All users" on the same right: add the News portlet like a user, open its
		// settings, and remove the portlet again so the saved layout ends as it was.
		// StartPage.load() reads the saved layout asynchronously and fills "Add" last: until then no portlet is there
		// (without the announcements dialog above nothing waited for it)
		const addId     = await component(app, {reference: 'addButton'}, {rootId: viewId}),
			  // the wrapper (GO.legacy.summary.Portlet) is added with the layout, its RSS view only after an import
			  newsId    = async () => (await app.queryComponent({className: 'GO.legacy.summary.Portlet'}, ['portlet.id']))
				  .find(c => c.properties['portlet.id'] === 'portlet-rss-reader')?.id,
			  // the layout reaches the server after a delay (State.mjs setState())
			  savedNews = async () => ((await jmap(page, [['core/Webclient/getState', {}, 's']]))[0][1].state['summary-active-portlets'] || '')
				  .includes('portlet-rss-reader');

		await until(async () => (await app.getComponent(addId, ['menu.length']))['menu.length'] > 0, 'the saved layout to load');

		const hadNews = !!await newsId();

		if (!hadNews) {
			await page.locator('#' + addId).click();
			await page.locator('.neo-menu-list:visible', {hasText: 'News'}).getByText('News', {exact: true}).click()
		}

		let portletId = null;

		try {
			portletId = await until(newsId, 'the News portlet');

			const rssId = await component(app, {className: 'GO.legacy.summary.RssPortlet'}, {rootId: portletId});

			await app.callMethod(rssId, 'openSettings');

			const feedsId    = await component(app, {className: 'GO.legacy.summary.FeedsDialog'}),
				  allUsersId = await component(app, {reference: 'allUsers'}, {rootId: feedsId});

			expect((await app.getComponent(allUsersId, ['hidden'])).hidden).toBe(hidden)
		} finally {
			// a failed check leaves the modal feeds dialog open over the header menu
			for (const {id} of await app.queryComponent({className: 'GO.legacy.summary.FeedsDialog'}, ['id'])) {
				await app.callMethod(id, 'close')
			}

			await until(async () => !(await app.queryComponent({className: 'GO.legacy.summary.FeedsDialog'}, ['id'])).length, 'the feeds dialog to close');

			portletId ??= await newsId();

			if (!hadNews && portletId) {
				// the added News first reaches the server, so its removal is the last save there
				await until(savedNews, 'the layout with News saved');
				await page.locator(`#${portletId} .go-portlet-header button`).last().click(); // ×
				await until(async () => !(await app.queryComponent({id: portletId}, ['id'])).length, 'the News portlet removed');
				// or the closing context can leave News in the user's saved layout
				await until(async () => !await savedNews(), 'the layout without News saved')
			}
		}
	});
}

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

// unique per run: the cleanup of another run must not delete this run's announcement
const announcementPrefix = `e2e announcement acl ${Date.now()} `;

// left behind by a failed run
test.afterEach(async ({apiSessions: api}) => {
	const admin = credentials('admin_'),
		  {results = []} = await legacy(api, admin, 'summary/announcement/store', {limit: 0});

	for (const {id} of results.filter(r => String(r.title).startsWith(announcementPrefix))) {
		await legacy(api, admin, 'summary/announcement/delete', {id})
	}
});

// TabbedFormDialog.addPermissionsPanel() (legacy addPermissionsPanel): who may read an announcement is set in its dialog
test('announcement: the Permissions tab saves a group to the announcement\'s ACL', async ({neuralLink, page, apiSessions: api}) => {
	const admin = credentials('admin_');

	await login(page, admin);

	const {id, acl_id: aclId} = await legacy(api, admin, 'summary/announcement/submit', {id: 0, title: announcementPrefix + 'x', content: 'x'});

	expect(+aclId).toBeGreaterThan(0);

	const app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'summary'),
		  buttonId = await component(app, {reference: 'manageButton'}, {rootId: viewId});

	await page.locator('#' + buttonId).click();

	const listId = await component(app, {className: 'GO.legacy.summary.AnnouncementsDialog'});

	await app.callMethod(listId, 'openAnnouncement', [{id}]);

	const dialogId = await component(app, {className: 'GO.legacy.summary.AnnouncementDialog'}),
		  panelId  = await component(app, {reference: 'sharePanel'}, {rootId: dialogId}),
		  gridId   = await component(app, {reference: 'grid'}, {rootId: panelId});

	process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/announcement-general.png`});
	await app.setProperties(await component(app, {reference: 'cards'}, {rootId: dialogId}), {activeIndex: 1});
	await until(async () => {
		const g = await app.getComponent(gridId, ['store.isLoading', 'store.count']);

		return !g['store.isLoading'] && g['store.count'] > 0
	}, 'the groups of the ACL');
	// the administrator manages the ACL: the panel turns editable once it has loaded
	await until(async () => (await app.getComponent(panelId, ['readOnly'])).readOnly === false, 'the panel editable');

	process.env.NEO_SCREENSHOTS && await page.screenshot({path: `${process.env.NEO_SCREENSHOTS}/announcement-permissions.png`});

	const group = (await records(app, gridId)).find(r => !r.selected);

	test.skip(!group, 'every group already reads the announcement');

	await page.locator(`#${panelId} .neo-grid-row`).filter({has: page.locator(`.go-sharepanel-members[data-group-id="${group.id}"]`)})
		.locator('.go-check-column').click();
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save');

	const {results = []} = await legacy(api, admin, 'core/aclGroup/selectedStore', {model_id: aclId, limit: 0});

	expect(+results.find(r => String(r.id) === String(group.id))?.level).toBeGreaterThan(0);
	await app.callMethod(listId, 'close')
});

/**
 * Logs in through the login form on a page opened at a route, like a user following a link to it.
 * @param {Object} page
 * @param {Object} user credentials
 * @param {String} route e.g. `notes`
 */
async function loginAt(page, {username, password}, route) {
	await page.goto('/#' + route);
	await page.locator('input[name=username]').fill(username);
	await page.locator('input[name=password]').fill(password);
	await page.locator('input[name=password]').press('Enter');
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000})
}

// classic MainPanel.js: after login a new announcement the user may read opens the start page (checkLatestRead);
// once it has been read (the announcements store marks the newest as read) the login stays where it was
test('announcements: a new one the user may read opens the start page after login, a read one does not', async ({browser, baseURL, page, apiSessions: api}) => {
	test.setTimeout(90_000);

	const admin = credentials('admin_'),
		  user  = credentials(),
		  u     = await api(user),
		  hash  = p => new URL(p.url()).hash.replace(/^#/, ''),
		  [[, {list: [{personalGroup}]}]] = await (await api(admin)).call([['User/get', {ids: [u.userId], properties: ['personalGroup']}, 'g']]);

	// nothing unread to start with
	await legacy(api, user, 'summary/announcement/store', {limit: 0});
	expect((await legacy(api, user, 'summary/announcement/checkLatestRead')).has_unread).toBe(false);

	// a new announcement the user's own group may read
	const {acl_id: aclId} = await legacy(api, admin, 'summary/announcement/submit', {id: 0, title: announcementPrefix + 'unread', content: 'x'});

	await legacy(api, admin, 'core/aclGroup/selectedStore', {model_id: aclId, add: JSON.stringify([personalGroup.id])});
	expect((await legacy(api, user, 'summary/announcement/checkLatestRead')).has_unread).toBe(true);

	// the login at another module goes to the start page
	await loginAt(page, user, 'notes');
	await until(async () => hash(page) === 'summary', 'the start page after the login');

	// read (the start page's announcements store): the next login stays at the module
	await legacy(api, user, 'summary/announcement/store', {limit: 0});
	expect((await legacy(api, user, 'summary/announcement/checkLatestRead')).has_unread).toBe(false);

	const context = await browser.newContext({baseURL});

	try {
		const second = await context.newPage();

		await loginAt(second, user, 'notes');
		// shortcut: checkLatestRead runs in the App worker, out of Playwright's sight; 5 s after the main view it has
		// answered on the card instances (well under a second); wait for the call itself if this ever flakes
		await second.waitForTimeout(5000);
		expect(hash(second)).toBe('notes')
	} finally {
		await context.close()
	}
});
