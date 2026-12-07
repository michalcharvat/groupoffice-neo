import {component, credentials, expect, login, openModule, test, until} from 'go-neo-e2e';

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
		// settings, and remove the portlet again so the saved layout ends as it was
		const hadNews = (await app.queryComponent({className: 'GO.summary.RssPortlet'}, ['mounted'])).some(c => c.properties.mounted);

		if (!hadNews) {
			await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: viewId})).click();
			await page.locator('.neo-menu-list:visible', {hasText: 'News'}).getByText('News', {exact: true}).click()
		}

		const rssId = await component(app, {className: 'GO.summary.RssPortlet'});

		try {
			await app.callMethod(rssId, 'openSettings');

			const feedsId    = await component(app, {className: 'GO.summary.FeedsDialog'}),
				  allUsersId = await component(app, {reference: 'allUsers'}, {rootId: feedsId});

			expect((await app.getComponent(allUsersId, ['hidden'])).hidden).toBe(hidden);
			await app.callMethod(feedsId, 'close');
			await until(async () => !(await app.queryComponent({id: feedsId}, ['id'])).length, 'the feeds dialog to close')
		} finally {
			if (!hadNews) {
				const {'parent.parent.id': portletId} = await app.getComponent(rssId, ['parent.parent.id']);

				await page.locator(`#${portletId} .go-portlet-header button`).last().click();
				await page.locator('.neo-menu-list:visible').getByText('Remove', {exact: true}).click();
				await until(async () => !(await app.queryComponent({id: portletId}, ['id'])).length, 'the News portlet removed')
			}
		}
	});
}
