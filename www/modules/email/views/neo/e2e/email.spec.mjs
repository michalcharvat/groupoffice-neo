import {attachPageSharedAppWorker, cleanUp, component, expect, jmap, login, openModule, openMyAccount, records, test, until} from 'go-neo-e2e';

// The e-mail components (PORTING.md): MessagesGrid in Main, the address book pickers of
// UnknownRecipientsDialog, SelectAccount in the sync settings. Needs an e-mail account for the composer.
test('email: MessagesGrid and the unknown recipients pickers', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'email'),
		  gridId = await component(app, {className: 'GO.legacy.email.view.MessagesGrid'}, {rootId: viewId});

	expect(await app.getComponent(gridId, ['multiSelect', 'rowLines', 'stateId'])).toMatchObject({multiSelect: true, rowLines: 2, stateId: 'email-messageGrid'});
	// two lines per message, also after the theme measurement sets the row height
	await new Promise(resolve => setTimeout(resolve, 1000));
	expect((await app.getComponent(gridId, ['rowHeight'])).rowHeight).toBeGreaterThan(40);
	await expect(page.locator('#' + gridId)).toBeVisible();

	// the composer shows the dialog after sending to addresses that are no contact
	await app.callMethod(viewId, 'onCompose');

	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'});

	app.callMethod(composerId, 'showUnknownRecipients', [[{email: 'e2e-unknown@example.com', name: 'E2e Unknown', first_name: 'E2e', last_name: 'Unknown'}]]);

	const dialogId = await component(app, {className: 'GO.legacy.email.message.UnknownRecipientsDialog'}),
		  bookId   = await component(app, {className: 'GO.community.addressbook.form.AddressBookCombo'}, {rootId: dialogId});

	expect((await app.getComponent(bookId, ['store.jmapFilter']))['store.jmapFilter']).toEqual({permissionLevel: 30});

	// "Add to existing contact": contacts and organizations the user may write, no "+"
	const asking   = app.callMethod(dialogId, 'onAddToExisting', [0]),
		  pickerId = await component(app, {className: 'GO.legacy.email.message.ContactPickerDialog'}),
		  comboId  = await component(app, {className: 'GO.community.addressbook.form.ContactCombo'}, {rootId: pickerId});

	expect((await app.getComponent(comboId, ['store.jmapFilter']))['store.jmapFilter']).toEqual({permissionLevel: 30});
	await page.locator('#' + pickerId).screenshot({path: test.info().outputPath('contact-picker.png')});

	await app.callMethod(pickerId, 'close');
	await asking;
	await app.callMethod(dialogId, 'close');
	await app.callMethod(composerId, 'close');
});

test('email: SelectAccount in My account → Synchronization', async ({neuralLink, page}) => {
	await login(page);

	const app = await neuralLink.connectToApp('go');

	// My account → Synchronization (legacy sync; amd/sync registers as 'amdsync', so both coexist)
	// the account picker queries email/account/store for the edited user
	const accountId = await openMyAccount(app),
		  selectId  = await component(app, {className: 'GO.legacy.email.form.SelectAccount'}, {rootId: accountId}),
		  {entityId} = await app.getComponent(accountId, ['entityId']);

	expect((await app.getComponent(selectId, ['url'])).url).toBe('email/account/store');
	await until(async () => String((await app.getComponent(selectId, ['store.baseParams']))['store.baseParams']?.permissionLevelUserId) === String(entityId), 'the edited user in the account store filter');
	expect((await app.getComponent(selectId, ['store.baseParams']))['store.baseParams'].permissionLevel).toBe(30);
});

/**
 * A horizontal touch swipe over the element (as notesPhone.spec.mjs): leftwards (dx < 0) from its right part.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} locator
 * @param {Number} dx px
 */
async function swipe(page, locator, dx) {
	const box = await locator.boundingBox(),
		  cdp = await page.context().newCDPSession(page),
		  y   = box.y + box.height / 2,
		  x0  = box.x + box.width * (dx < 0 ? .8 : .2),
		  touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y, id: 1}]});

	await touch('touchStart', x0);

	for (let step = 1; step <= 10; step++) {
		await touch('touchMove', x0 + dx * step / 10);
		await page.waitForTimeout(16)
	}

	await touch('touchEnd', x0 + dx);
	await cdp.detach()
}

/**
 * Sends a plain message from the alias of the account to its own address, through the App worker's client.
 * @param {import('@playwright/test').Browser} browser
 * @param {import('@playwright/test').Page} page
 * @param {String|Number} accountId the open account, so the message arrives in the INBOX shown
 * @param {String} subject
 */
async function sendToSelf(browser, page, accountId, subject) {
	const worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

	try {
		await worker.evaluate(async ([subject, accountId]) => {
			const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href),
				  {results} = await client.legacy('email/alias/store', {limit: 0}),
				  alias = results.find(a => String(a.account_id) === String(accountId));

			// the in-memory dev server may have no Sent folder yet: the message went out, only its copy failed
			await client.legacy('email/message/send', {alias_id: alias.id, to: alias.email, subject, content_type: 'plain', plainbody: 'swipe'})
				.catch(e => {
					if (!/folder "Sent"/.test(e.message)) throw e
				})
		}, [subject, accountId])
	} finally {
		await worker.close()
	}
}

test.describe('email on a phone', () => {
	test.use({viewport: {width: 390, height: 844}, hasTouch: true});

	// the toolbar above the list: no Delete (the swipe action deletes), search options only while searching, no overflow
	test('email on a phone: the slim toolbar above the message list', async ({neuralLink, page}) => {
		await login(page);

		const app      = await neuralLink.connectToApp('go'),
			  viewId   = await openModule(app, 'email'),
			  ref      = async reference => page.locator('#' + await component(app, {reference}, {rootId: viewId})),
			  toolbar  = (await ref('tableTitle')).locator('xpath=ancestor::*[contains(@class,"neo-toolbar")][1]'),
			  options  = await ref('searchOptionsButton'),
			  search   = await ref('searchButton'),
			  overflow = () => toolbar.evaluate(el => el.scrollWidth - el.clientWidth);

		await app.callMethod(viewId, 'activatePanel', ['center']);
		await expect(await ref('composeButton')).toBeVisible();
		await expect(await ref('deleteButton')).toBeHidden();
		await expect(options).toBeHidden();
		expect(await overflow()).toBeLessThanOrEqual(0);
		// NEO_SCREENSHOTS=<folder> saves the toolbar
		process.env.NEO_SCREENSHOTS && await toolbar.screenshot({path: `${process.env.NEO_SCREENSHOTS}/email-phone-toolbar.png`});

		// open: the options button is shown (under the search overlay); a query keeps it after closing, clearing hides it
		await search.click();
		const field = toolbar.locator('.go-toolbar-overlay input');
		await expect(field).toBeVisible();
		await expect(options).toHaveCount(1); // in the DOM again (neo removes a hidden component)
		await field.fill('e2e-toolbar');
		await field.press('Enter');
		await toolbar.locator('.go-toolbar-overlay .neo-button').first().click();
		await expect(options).toBeVisible();
		expect(await overflow()).toBeLessThanOrEqual(0);

		await search.click();
		await field.fill('');
		await field.press('Enter');
		await toolbar.locator('.go-toolbar-overlay .neo-button').first().click();
		await expect(options).toBeHidden();

		// a wider window shows both again
		await page.setViewportSize({width: 1280, height: 844});
		await expect(options).toBeVisible();
		await expect(await ref('deleteButton')).toBeVisible()
	});

	// The message is sent to the user's own address and swiped in the INBOX. GreenMail keeps mail in memory only,
	// so nothing is cleaned up.
	test('email on a phone: swipe right replies and forwards, swipe left marks read / unread', async ({browser, neuralLink, page}) => {
		await login(page);

		const subject = `e2e swipe ${Date.now()}`,
			  app     = await neuralLink.connectToApp('go'),
			  viewId  = await openModule(app, 'email'),
			  gridId  = await component(app, {className: 'GO.legacy.email.view.MessagesGrid'}, {rootId: viewId});

		const accountId = await until(async () => (await app.getComponent(viewId, ['accountId'])).accountId, 'an open account');

		await sendToSelf(browser, page, accountId, subject);

		// delivery takes a moment: reload until it is there (newest first; GreenMail's TEXT search finds nothing)
		await until(async () => {
			await app.callMethod(viewId, 'reload');
			return (await records(app, gridId)).some(r => r.subject === subject)
		}, 'the sent message in the list', 30000);

		const grid = page.locator('#' + gridId),
			  tile = grid.locator('.go-list-tile', {hasText: subject}).first(),
			  // a CDP touch swipe now and then opens nothing (Chrome may take it for a tap, which may open and so read
			  // the message): swipe again, the action (a function) read anew each time
			  swipeOpen = async (dx, action) => {
				  await expect(async () => {
					  await app.callMethod(viewId, 'activatePanel', ['center']);
					  await swipe(page, tile, dx);
					  await page.waitForTimeout(300);
					  await expect(tile.locator('.go-swipe-action', {hasText: typeof action === 'function' ? await action() : action})).toBeVisible({timeout: 500})
				  }).toPass()
			  },
			  seen = async () => (await records(app, gridId)).find(r => r.subject === subject).seen,
			  unreadMark = tile.locator('.go-list-tile-subtitle .go-icon', {hasText: 'mark_email_unread'});

		await expect(tile).toBeVisible();

		// swipe right: Reply and Forward open the composer with the message loaded
		for (const [action, prefix] of [['Reply', 'Re: '], ['Forward', 'Fwd: ']]) {
			await swipeOpen(200, action);
			await tile.locator('.go-swipe-action', {hasText: action}).tap();

			const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
				  subjectId  = await component(app, {reference: 'subjectField'}, {rootId: composerId});

			await until(async () => (await app.getComponent(subjectId, ['value'])).value === prefix + subject, `${action}: the composer's subject`);
			await app.callMethod(composerId, 'close');
			await until(async () => !(await app.queryComponent({className: 'GO.legacy.email.composer.ComposerWindow'})).length, 'the composer closed')
		}

		// swipe left: the read / unread action before Delete follows the message, the tile's unread mark too
		for (let i = 0; i < 2; i++) {
			const label = async () => await seen() ? 'Mark as unread' : 'Mark as read';

			await swipeOpen(-240, label);
			// NEO_SCREENSHOTS=<folder> saves the open read / unread action
			process.env.NEO_SCREENSHOTS && await tile.screenshot({path: `${process.env.NEO_SCREENSHOTS}/email-phone-swipe-${i}.png`});

			const read   = await seen(),
				  action = read ? 'Mark as unread' : 'Mark as read';

			await expect(tile.locator('.go-swipe-trailing .go-swipe-action').nth(1)).toHaveText(/Delete/);
			await tile.locator('.go-swipe-action', {hasText: action}).tap();
			await until(async () => await seen() === !read, action);
			await expect(unreadMark).toHaveCount(read ? 1 : 0)
		}
	});

	// neo 14.2 on iOS Safari (no `touch-action: pan-down`, emulated here) let no row of a list at its top swipe
	// (src/main/Gesture.mjs): the first row, a middle row and both again after a reload run their read / unread action.
	// Each row is marked twice, so the messages end as they were.
	test('email on a phone, iOS: the first row, a middle row and rows after a reload swipe', async ({browser, neuralLink, page}) => {
		await page.addInitScript(() => {
			const supports = CSS.supports.bind(CSS);

			CSS.supports = (...args) => !/pan-down/.test(args.join(' ')) && supports(...args)
		});
		await login(page);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'email'),
			  gridId = await component(app, {className: 'GO.legacy.email.view.MessagesGrid'}, {rootId: viewId}),
			  grid   = page.locator('#' + gridId),
			  count  = async () => (await records(app, gridId)).length;

		const accountId = await until(async () => (await app.getComponent(viewId, ['accountId'])).accountId, 'an open account');

		// GreenMail keeps mail in memory only: a fresh one may hold too few messages
		await until(async () => await count() > 0, 'messages in the list', 5000).catch(() => {});

		if (await count() < 4) {
			for (let i = 0; i < 3; i++) {
				await sendToSelf(browser, page, accountId, `e2e swipe rows ${Date.now()} ${i}`)
			}

			await until(async () => {
				await app.callMethod(viewId, 'reload');
				return await count() >= 3
			}, 'three messages in the list', 30000)
		}

		// the row at the index on screen (two messages may share a subject); the list is at its top, so row = record
		const tileAt = async index => page.locator('#' + await grid.locator('.go-list-tile').evaluateAll((tiles, index) =>
				  tiles.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[index].id, index)),
			  seenAt = async index => (await records(app, gridId))[index].seen;

		const markRow = async index => {
			let read, action;

			// a CDP touch swipe now and then opens nothing (Chrome may take it for a tap, which may open and so read
			// the message): swipe again, the label read anew each time
			await expect(async () => {
				await app.callMethod(viewId, 'activatePanel', ['center']);
				read   = await seenAt(index);
				action = read ? 'Mark as unread' : 'Mark as read';

				const tile = await tileAt(index);

				await swipe(page, tile, -240);
				await page.waitForTimeout(300);
				await expect(tile.locator('.go-swipe-action', {hasText: action})).toBeVisible({timeout: 500})
			}).toPass({timeout: 10000});
			await (await tileAt(index)).locator('.go-swipe-action', {hasText: action}).tap();
			await until(async () => await seenAt(index) === !read, `row ${index}: ${action}`)
		};

		await app.callMethod(viewId, 'activatePanel', ['center']);
		// the list at its top, where the swipe failed
		expect(await grid.locator('.go-phone-list, .neo-list').first().evaluate(el => el.scrollTop)).toBe(0);

		const middle = Math.min(3, await count() - 1);

		await markRow(0);
		await markRow(middle);

		// reload() gives null when the load failed (the old rows would stay)
		expect(await app.callMethod(viewId, 'reload')).not.toBeNull();
		await until(async () => await count() > middle, 'the reloaded list');

		await markRow(0);
		await markRow(middle)
	});
});

// ExtJS EmailEditorPanel HtmlEditorImageInsert: the composer's editor uploads images and picks them in Files
test('email: the composer inserts images (upload and "Add from GroupOffice")', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'email');

	await app.callMethod(viewId, 'onCompose');

	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
		  editorId   = await component(app, {reference: 'htmlField'}, {rootId: composerId});

	try {
		expect((await app.getComponent(editorId, ['imageUpload'])).imageUpload).toBe(true);
		await expect(page.locator(`#${editorId} [data-cmd="image"]`)).toBeVisible();
		await expect(page.locator(`#${editorId} [data-cmd="imageFromFiles"]`)).toBeVisible();
		// the composer attaches Files its own way ("Add from personal folder"), not through the field's button
		await expect(page.locator(`#${composerId} .go-attachmentsfield button[data-action="files"]`)).toHaveCount(0)
	} finally {
		await app.callMethod(composerId, 'close')
	}
});

test('email: "Add from item" offers only items with a files folder (ExtJS LinkAttachmentDialog supportsFiles)', async ({neuralLink, page}) => {
	const name = `e2e supportsfiles ${Date.now()}`;

	await login(page);

	try {
		const [, [, {list: [book]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q'],
			['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id']}, 'g']]);

		await jmap(page, [['Note/set', {create: {n: {name, noteBookId: book.id, content: ''}}}, 's']]);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'email');

		await app.callMethod(viewId, 'onCompose');

		const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'});

		try {
			// the attachments field's add menu → "Add from item"; it settles when the picker closes
			const picking = app.callMethod(composerId, 'onAttachFrom', ['item']).catch(() => {});

			const winId  = await component(app, {className: 'GO.links.CreateLinkWindow'}),
				  gridId = await component(app, {reference: 'entityGrid'}, {rootId: winId}),
				  win    = page.locator('#' + winId);

			expect((await app.getComponent(winId, ['supportsFiles'])).supportsFiles).toBe(true);

			// Note, File and Folder have a files folder; Comment has none
			await until(async () => (await records(app, gridId)).some(r => r.entity === 'Folder'), 'the types with files listed');

			const entities = (await records(app, gridId)).map(r => r.entity);

			expect(entities).toEqual(expect.arrayContaining(['Note', 'File', 'Folder']));
			expect(entities).not.toContain('Comment');
			await expect(win.locator('.go-link-entity-grid').getByText('Comment', {exact: true})).toHaveCount(0);

			// the search finds the note; every result is of a listed type
			await win.getByRole('textbox').first().fill(name);
			await until(async () => (await app.getComponent(winId, ['records'])).records?.some(r => r.name === name), 'the note found');
			expect((await app.getComponent(winId, ['records'])).records.every(r => entities.includes(r.entity))).toBe(true);
			await app.callMethod(winId, 'close');
			await picking
		} finally {
			await app.callMethod(composerId, 'close')
		}
	} finally {
		await cleanUp(page, 'Note', 'name', name)
	}
});
