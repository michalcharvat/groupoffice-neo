import {component, confirm, credentials, expect, jmap, login, openModule, records, test, until} from 'go-neo-e2e';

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

// unique per run: the cleanup of another run must not delete this run's items
const prefix = `e2e summary ${Date.now()} `;

/**
 * Puts a portlet on the start page through "Add" unless it is there, like a user.
 * @param {Object} page
 * @param {Object} app
 * @param {String} viewId the start page
 * @param {String} type registry id, e.g. portlet-note
 * @param {String} title its "Add" menu text
 * @returns {Promise<{portletId: String, added: Boolean}>}
 */
async function ensurePortlet(page, app, viewId, type, title) {
	const addId = await component(app, {reference: 'addButton'}, {rootId: viewId}),
		  find  = async () => (await app.queryComponent({className: 'GO.legacy.summary.Portlet'}, ['portlet.id']))
			  .find(c => c.properties['portlet.id'] === type)?.id;

	// StartPage.load() reads the saved layout asynchronously and fills "Add" last
	await until(async () => (await app.getComponent(addId, ['menu.length']))['menu.length'] > 0, 'the saved layout to load');

	let portletId = await find();

	if (portletId) {
		return {portletId, added: false}
	}

	await page.locator('#' + addId).click();
	await page.locator('.neo-menu-list:visible', {hasText: title}).getByText(title, {exact: true}).click();
	portletId = await until(find, 'the ' + title + ' portlet');

	return {portletId, added: true}
}

/**
 * Removes a portlet the test added with its × and waits until the saved layout is without it
 * @param {Object} page
 * @param {Object} app
 * @param {String} portletId
 * @param {String} type
 */
async function removePortlet(page, app, portletId, type) {
	const saved = async () => ((await jmap(page, [['core/Webclient/getState', {}, 's']]))[0][1].state['summary-active-portlets'] || '').includes(type);

	// the addition reaches the server first, so the removal is the last save there
	await until(saved, 'the layout with the portlet saved');
	await page.locator(`#${portletId} .go-portlet-header button`).last().click(); // ×
	await until(async () => !(await app.queryComponent({id: portletId}, ['id'])).length, 'the portlet removed');
	await until(async () => !await saved(), 'the layout without the portlet saved')
}

/**
 * Clicks a row action (edit / delete) of an ActionTable row: an icon button, or an item of the row's ⋮ menu
 * @param {Object} page
 * @param {Object} row locator of the row
 * @param {String} icon e.g. 'edit'
 * @param {String} text the menu text, e.g. 'Edit'
 */
async function rowAction(page, row, icon, text) {
	await row.hover();

	const button = row.locator('.go-row-action', {hasText: icon});

	if (await button.count()) {
		await button.first().click();
		return
	}

	await row.locator('.go-row-action').last().click();
	await page.locator('.neo-menu-list:visible, .go-menu-list:visible').getByText(text, {exact: true}).last().click()
}

test.afterEach(async ({apiSessions: api}) => {
	const admin = credentials('admin_'),
		  {results = []} = await legacy(api, admin, 'summary/announcement/store', {limit: 0});

	for (const {id} of results.filter(r => String(r.title).startsWith(prefix))) {
		await legacy(api, admin, 'summary/announcement/delete', {id})
	}

	// feeds of this run (saveFeeds keeps only the feeds it is sent)
	const {results: feeds = []} = await legacy(api, admin, 'summary/rssFeed/store');

	if (feeds.some(f => String(f.title).startsWith(prefix))) {
		await legacy(api, admin, 'summary/rssFeed/saveFeeds', {feeds: JSON.stringify(feeds.filter(f => !String(f.title).startsWith(prefix))
			.map(({id, title, url, summary}) => ({id, title, url, summary: Number(summary) ? 1 : 0})))})
	}
});

// classic Portlets.js portlet-note: the user's own note, saved while typing; the portlet collapses like the classic tool
test('start page: the Notes portlet saves what the user types; a portlet collapses and expands', async ({neuralLink, page, apiSessions: api}) => {
	test.setTimeout(90_000);

	const admin = credentials('admin_');

	await login(page, admin);

	const snapshot = await legacy(api, admin, 'summary/note/load');

	// restored at the end: an unread note must not be restored as an empty one
	expect(snapshot.success, 'the note read before the test').not.toBe(false);

	const {data: {text: original = ''} = {}} = snapshot,
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'summary'),
		  {portletId, added} = await ensurePortlet(page, app, viewId, 'portlet-note', 'Notes');

	try {
		const textId = await component(app, {className: 'GO.legacy.summary.NotePortlet'}, {rootId: portletId}).then(id => component(app, {reference: 'text'}, {rootId: id}));

		// the saved note is shown once the portlet has loaded it (before that typing would be overwritten)
		const noteId = await component(app, {className: 'GO.legacy.summary.NotePortlet'}, {rootId: portletId});

		await until(async () => (await app.getComponent(noteId, ['saved'])).saved !== null, 'the note loaded');
		expect((await app.getComponent(textId, ['value'])).value ?? '').toBe(original ?? '');

		const text = prefix + 'note';

		await page.locator(`#${textId} textarea`).fill(text);
		// saved a second after the typing stops
		await until(async () => (await legacy(api, admin, 'summary/note/load')).data?.text === text, 'the note saved');

		// collapse hides the body, expand shows it again
		const collapseId = await component(app, {reference: 'collapseButton'}, {rootId: portletId}),
			  body       = page.locator(`#${portletId} .go-portlet-body`);

		await expect(body).toBeVisible();
		await page.locator('#' + collapseId).click();
		await expect(page.locator('#' + portletId)).toHaveClass(/go-portlet-collapsed/);
		await expect(body).toBeHidden();
		expect((await app.getComponent(collapseId, ['icon'])).icon).toBe('expand_more');
		await page.locator('#' + collapseId).click();
		await expect(body).toBeVisible();
		expect((await app.getComponent(collapseId, ['icon'])).icon).toBe('expand_less')
	} finally {
		await legacy(api, admin, 'summary/note/submit', {text: original ?? ''});
		added && await removePortlet(page, app, portletId, 'portlet-note')
	}
});

// classic MainPanel "Manage announcements" (AnnouncementsGrid, AnnouncementDialog) and AnnouncementsViewGrid
test('announcements: add, edit and delete in "Manage announcements"; the Announcements portlet follows', async ({neuralLink, page, apiSessions: api}) => {
	test.setTimeout(120_000);

	const admin = credentials('admin_');

	await login(page, admin);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'summary'),
		  {portletId, added} = await ensurePortlet(page, app, viewId, 'portlet-announcements', 'Announcements'),
		  title  = prefix + 'news',
		  shown  = async text => (await records(app, await component(app, {className: 'GO.legacy.summary.AnnouncementsPortlet'}, {rootId: portletId})))
			  .some(r => r.title === text);

	try {
		await page.locator('#' + await component(app, {reference: 'manageButton'}, {rootId: viewId})).click();

		const listId  = await component(app, {className: 'GO.legacy.summary.AnnouncementsDialog'}),
			  tableId = await component(app, {reference: 'table'}, {rootId: listId}),
			  row     = text => page.locator(`#${tableId} .go-actiontable-row:visible`, {hasText: text});

		// Add: a new announcement with its title and content
		await page.locator(`#${listId} .neo-button`, {hasText: 'Add'}).first().click();

		let dialogId = await component(app, {className: 'GO.legacy.summary.AnnouncementDialog'});

		await page.locator(`#${await component(app, {name: 'title'}, {rootId: dialogId})} input`).fill(title);
		// the HTML editor: its value is set like a paste (the editor is a contenteditable of its own)
		await app.callMethod(await component(app, {name: 'content'}, {rootId: dialogId}), 'set', [{value: '<p>e2e content</p>'}]);
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the new announcement saved');

		// the table and the portlet show it, the server has it with the content
		await expect(row(title)).toHaveCount(1, {timeout: 20000});
		await until(() => shown(title), 'the announcement in the portlet');

		const {results} = await legacy(api, admin, 'summary/announcement/store', {limit: 0}),
			  saved     = results.find(r => r.title === title);

		expect(saved.content).toContain('e2e content');

		// Edit through the row's pencil: a new title
		await rowAction(page, row(title), 'edit', 'Edit');
		dialogId = await component(app, {className: 'GO.legacy.summary.AnnouncementDialog'});

		const titleId = await component(app, {name: 'title'}, {rootId: dialogId});

		await until(async () => (await app.getComponent(titleId, ['value'])).value === title, 'the loaded announcement');
		await page.locator(`#${titleId} input`).fill(title + ' edited');
		await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the edited announcement saved');
		await expect(row(title + ' edited')).toHaveCount(1, {timeout: 20000});
		await until(() => shown(title + ' edited'), 'the edited title in the portlet');

		// Delete through the row's bin, after the question
		await rowAction(page, row(title + ' edited'), 'delete', 'Delete');
		await confirm(app);
		await expect(row(title + ' edited')).toHaveCount(0, {timeout: 20000});
		await until(async () => !await shown(title + ' edited'), 'the announcement gone from the portlet');
		expect((await legacy(api, admin, 'summary/announcement/store', {limit: 0})).results.some(r => r.id === saved.id)).toBe(false);

		await app.callMethod(listId, 'close')
	} finally {
		// a failed check can leave the modal dialogs over the portlet's ×
		for (const className of ['GO.legacy.summary.AnnouncementDialog', 'GO.legacy.summary.AnnouncementsDialog']) {
			for (const {id} of await app.queryComponent({className}, ['id'])) {
				await app.callMethod(id, 'close')
			}
		}

		added && await removePortlet(page, app, portletId, 'portlet-announcements')
	}
});

// classic WebFeedsGrid (the News portlet's gear): the user's feeds, a tab per feed in the portlet
test('News: feeds are added, edited and removed in the feeds dialog; the portlet has a tab per feed', async ({neuralLink, page, apiSessions: api}) => {
	test.setTimeout(120_000);

	const admin = credentials('admin_');

	await login(page, admin);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'summary'),
		  {portletId, added} = await ensurePortlet(page, app, viewId, 'portlet-rss-reader', 'News'),
		  title  = prefix + 'feed',
		  // the server saves only a URL that answers with a feed (RssFeed::validate(), public addresses only)
		  noFeed = 'https://example.com/',
		  url    = 'https://www.debian.org/News/news',
		  tabs   = async () => (await app.queryComponent({className: 'GO.legacy.summary.RssFeedGrid'}, ['feed.title']))
			  .map(c => c.properties['feed.title']),
		  open   = async () => {
			  // the portlet's gear (its "Settings" header button)
			  await page.locator(`#${portletId} .go-portlet-header .neo-button`, {hasText: 'settings'}).click();
			  return component(app, {className: 'GO.legacy.summary.FeedsDialog'})
		  };

	try {
		let dialogId = await open(),
			formId   = await component(app, {reference: 'form'}, {rootId: dialogId});

		const tableId = await component(app, {reference: 'table'}, {rootId: dialogId}),
			  row     = text => page.locator(`#${dialogId} .go-actiontable-row:visible`, {hasText: text}),
			  field   = name => component(app, {name}, {rootId: formId}),
			  button  = text => page.locator(`#${dialogId} .neo-button`, {hasText: text}).first();

		await until(async () => !(await app.getComponent(tableId, ['isLoading'])).isLoading, 'the feeds');

		// Add without a URL adds nothing
		const allRows = page.locator(`#${dialogId} .go-actiontable-row:visible`),
			  before  = await allRows.count();

		await button('Add').click();
		await expect(allRows).toHaveCount(before);

		// the form below the list adds a feed
		await page.locator(`#${await field('title')} input`).fill(title);
		await page.locator(`#${await field('url')} input`).fill(noFeed);
		await button('Add').click();
		await expect(row(title)).toHaveCount(1);

		// a page that is no feed: Save tells why and the dialog stays open with the list
		await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
		await until(async () => (await app.queryComponent({ntype: 'toast'}, ['msg'])).some(c => String(c.properties.msg).includes('not an RSS feed')), 'the error of the server');
		expect((await app.queryComponent({id: dialogId}, ['id'])).length).toBe(1);
		expect((await legacy(api, admin, 'summary/rssFeed/store')).results.some(f => f.title === title)).toBe(false);

		// a feed in the form is edited with Apply: another title and the feed's address
		await rowAction(page, row(title), 'edit', 'Edit');
		await until(async () => (await app.getComponent(await field('url'), ['value'])).value === noFeed, 'the feed in the form');
		expect((await app.getComponent(await component(app, {reference: 'applyButton'}, {rootId: dialogId}), ['text'])).text).toBe('Apply');
		await page.locator(`#${await field('title')} input`).fill(title + ' edited');
		await page.locator(`#${await field('url')} input`).fill(url);
		await button('Apply').click();
		await expect(row(title + ' edited')).toHaveCount(1);
		await expect(row(title + ' edited')).toContainText(url);

		// the first error notice goes away on its own
		await until(async () => !(await app.queryComponent({ntype: 'toast'}, ['id'])).length, 'the notice to go away', 30000);

		// Save sends the list: the server has the feed, the portlet a tab for it
		await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length
			|| (await app.queryComponent({ntype: 'toast'}, ['msg'])).some(c => String(c.properties.msg).includes('not an RSS feed')), 'the feeds dialog to close');
		// the server fetches the feed: without internet it refuses it as well
		test.skip(!!(await app.queryComponent({id: dialogId}, ['id'])).length, 'the server cannot fetch ' + url);
		expect((await legacy(api, admin, 'summary/rssFeed/store')).results.some(f => f.title === title + ' edited' && f.url === url)).toBe(true);
		await until(async () => (await tabs()).includes(title + ' edited'), 'the feed\'s tab in the portlet');

		// remove it again and save: the server and the portlet drop it
		dialogId = await open();
		await expect(row(title + ' edited')).toHaveCount(1, {timeout: 20000});
		await rowAction(page, row(title + ' edited'), 'delete', 'Delete');
		await expect(row(title + ' edited')).toHaveCount(0);
		await page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the feeds dialog to close');
		expect((await legacy(api, admin, 'summary/rssFeed/store')).results.some(f => f.title === title + ' edited')).toBe(false);
		await until(async () => !(await tabs()).includes(title + ' edited'), 'the feed\'s tab gone')
	} finally {
		for (const {id} of await app.queryComponent({className: 'GO.legacy.summary.FeedsDialog'}, ['id'])) {
			await app.callMethod(id, 'close')
		}

		added && await removePortlet(page, app, portletId, 'portlet-rss-reader')
	}
});

// classic CalendarPortlet: today's and tomorrow's events of the calendars picked with the gear; a click opens the event
test('Appointments: the gear picks a calendar, its event of today is listed and opens on a click', async ({neuralLink, page, apiSessions: api}) => {
	test.setTimeout(120_000);

	const admin = credentials('admin_');

	await login(page, admin);

	const session = await (await page.request.get('/api/jmap.php')).json();

	test.skip(!session.capabilities?.['go:community:calendar'], 'no calendar module');

	const pad   = n => String(n).padStart(2, '0'),
		  now   = new Date(),
		  today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
		  selected = async () => (await legacy(api, admin, 'summary/calendar/selectedStore', {limit: 1000})).results.map(r => String(r.id ?? r.calendar_id));

	let app, portletId, added = false, calendarId = null, eventId = null;

	try {
		[[, {created: {c: {id: calendarId}}}]] = await jmap(page, [['Calendar/set', {create: {c: {name: prefix + 'calendar', color: '0E7C86'}}}, 's']]);
		[[, {created: {e: {id: eventId}}}]] = await jmap(page, [['CalendarEvent/set', {create: {e: {
			calendarId, title: prefix + 'event', start: today + 'T23:00:00', duration: 'PT30M', timeZone: null, showWithoutTime: false
		}}}, 's']]);
		app = await neuralLink.connectToApp('go');

		const viewId = await openModule(app, 'summary');

		({portletId, added} = await ensurePortlet(page, app, viewId, 'portlet-calendar', 'Appointments'));

		// the gear: "Visible calendars", the new calendar checked and saved
		await page.locator(`#${portletId} .go-portlet-header`).getByRole('button', {name: 'Settings'}).click();

		const winId = await component(app, {className: 'GO.form.multiselect.Window'});

		await page.locator(`#${winId} [role=row]`, {hasText: prefix + 'calendar'}).first().getByRole('checkbox', {name: 'Select'}).click();
		await page.locator('#' + winId).getByRole('button', {name: 'Save'}).click();
		await until(async () => !(await app.queryComponent({id: winId}, ['id'])).length, 'the calendars dialog to close');
		await until(async () => (await selected()).includes(String(calendarId)), 'the calendar saved as visible');

		// the portlet lists today's event with its time and calendar, under "Today"
		const gridId = await component(app, {className: 'GO.legacy.summary.CalendarPortlet'}, {rootId: portletId}),
			  row    = page.locator(`#${gridId} .neo-grid-row:visible`, {hasText: prefix + 'event'});

		await expect(row).toHaveCount(1, {timeout: 20000});
		await expect(row).toContainText('23:00');
		await expect(row).toContainText(prefix + 'calendar');
		expect((await records(app, gridId)).find(r => r.title === prefix + 'event')).toMatchObject({start: expect.stringContaining(today)});

		// a click opens the event in the calendar
		await row.locator('[role=gridcell]').nth(1).click();
		await until(async () => new URL(page.url()).hash.endsWith('event/' + eventId), 'the route of the event')
	} finally {
		calendarId && await legacy(api, admin, 'summary/calendar/selectedStore', {delete_keys: JSON.stringify([Number(calendarId)]), limit: 1000});
		eventId && await jmap(page, [['CalendarEvent/set', {destroy: [eventId]}, 'd']]);
		calendarId && await jmap(page, [['Calendar/set', {destroy: [calendarId]}, 'c']]);

		if (added && app) {
			await openModule(app, 'summary');
			await removePortlet(page, app, portletId, 'portlet-calendar')
		}
	}
});
