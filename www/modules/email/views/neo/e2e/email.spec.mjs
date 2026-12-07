import {component, expect, login, openModule, openMyAccount, test, until} from 'go-neo-e2e';

// The e-mail components (PORTING.md): MessagesGrid in EmailMain, the address book pickers of
// UnknownRecipientsDialog, SelectAccount in the sync settings. Needs an e-mail account for the composer.
test('email: MessagesGrid, the unknown recipients pickers and SelectAccount', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'email'),
		  gridId = await component(app, {className: 'GO.email.view.MessagesGrid'}, {rootId: viewId});

	expect(await app.getComponent(gridId, ['multiSelect', 'rowLines', 'stateId'])).toMatchObject({multiSelect: true, rowLines: 2, stateId: 'email-messageGrid'});
	// two lines per message, also after the theme measurement sets the row height
	await new Promise(resolve => setTimeout(resolve, 1000));
	expect((await app.getComponent(gridId, ['rowHeight'])).rowHeight).toBeGreaterThan(40);
	await expect(page.locator('#' + gridId)).toBeVisible();

	// the composer shows the dialog after sending to addresses that are no contact
	await app.callMethod(viewId, 'onCompose');

	const composerId = await component(app, {className: 'GO.email.composer.ComposerWindow'});

	app.callMethod(composerId, 'showUnknownRecipients', [[{email: 'e2e-unknown@example.com', name: 'E2e Unknown', first_name: 'E2e', last_name: 'Unknown'}]]);

	const dialogId = await component(app, {className: 'GO.email.message.UnknownRecipientsDialog'}),
		  bookId   = await component(app, {className: 'GO.addressbook.form.AddressBookCombo'}, {rootId: dialogId});

	expect((await app.getComponent(bookId, ['store.jmapFilter']))['store.jmapFilter']).toEqual({permissionLevel: 30});

	// "Add to existing contact": contacts and organizations the user may write, no "+"
	const asking   = app.callMethod(dialogId, 'onAddToExisting', [0]),
		  pickerId = await component(app, {className: 'GO.email.message.ContactPickerDialog'}),
		  comboId  = await component(app, {className: 'GO.addressbook.form.ContactCombo'}, {rootId: pickerId});

	expect((await app.getComponent(comboId, ['store.jmapFilter']))['store.jmapFilter']).toEqual({permissionLevel: 30});
	await page.locator('#' + pickerId).screenshot({path: test.info().outputPath('contact-picker.png')});

	await app.callMethod(pickerId, 'close');
	await asking;
	await app.callMethod(dialogId, 'close');
	await app.callMethod(composerId, 'close');

	// My account → Synchronization: the account picker queries email/account/store for the edited user
	const accountId = await openMyAccount(app),
		  selectId  = await component(app, {className: 'GO.email.form.SelectAccount'}, {rootId: accountId}),
		  {entityId} = await app.getComponent(accountId, ['entityId']);

	expect((await app.getComponent(selectId, ['url'])).url).toBe('email/account/store');
	await until(async () => String((await app.getComponent(selectId, ['store.baseParams']))['store.baseParams']?.permissionLevelUserId) === String(entityId), 'the edited user in the account store filter');
	expect((await app.getComponent(selectId, ['store.baseParams']))['store.baseParams'].permissionLevel).toBe(30);
});
