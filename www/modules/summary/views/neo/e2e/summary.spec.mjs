import {component, credentials, expect, jmap, login, openModule, test, until} from 'go-neo-e2e';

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

			const dialogId = await component(app, {className: 'GO.summary.AnnouncementsDialog'});

			await component(app, {reference: 'table'}, {rootId: dialogId});
			await app.callMethod(dialogId, 'close');
			await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close')
		}

		// the feeds dialog offers "All users" on the same right: add the News portlet like a user, open its
		// settings, and remove the portlet again so the saved layout ends as it was.
		// StartPage.load() reads the saved layout asynchronously and fills "Add" last: until then no portlet is there
		// (without the announcements dialog above nothing waited for it)
		const addId     = await component(app, {reference: 'addButton'}, {rootId: viewId}),
			  // the wrapper (GO.summary.Portlet) is added with the layout, its RSS view only after an import
			  newsId    = async () => (await app.queryComponent({className: 'GO.summary.Portlet'}, ['portlet.id']))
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

			const rssId = await component(app, {className: 'GO.summary.RssPortlet'}, {rootId: portletId});

			await app.callMethod(rssId, 'openSettings');

			const feedsId    = await component(app, {className: 'GO.summary.FeedsDialog'}),
				  allUsersId = await component(app, {reference: 'allUsers'}, {rootId: feedsId});

			expect((await app.getComponent(allUsersId, ['hidden'])).hidden).toBe(hidden)
		} finally {
			// a failed check leaves the modal feeds dialog open over the header menu
			for (const {id} of await app.queryComponent({className: 'GO.summary.FeedsDialog'}, ['id'])) {
				await app.callMethod(id, 'close')
			}

			await until(async () => !(await app.queryComponent({className: 'GO.summary.FeedsDialog'}, ['id'])).length, 'the feeds dialog to close');

			portletId ??= await newsId();

			if (!hadNews && portletId) {
				// the added News first reaches the server, so its removal is the last save there
				await until(savedNews, 'the layout with News saved');
				await page.locator(`#${portletId} .go-portlet-header button`).last().click();
				await page.locator('.neo-menu-list:visible').getByText('Remove', {exact: true}).click();
				await until(async () => !(await app.queryComponent({id: portletId}, ['id'])).length, 'the News portlet removed');
				// or the closing context can leave News in the user's saved layout
				await until(async () => !await savedNews(), 'the layout without News saved')
			}
		}
	});
}
