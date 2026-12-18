import {cleanUp, component, credentials, expect, jmap, login, openModule, saveDialog, test, until} from 'go-neo-e2e';

const domain = `e2e${Date.now()}.example`;

// left behind by a failed run (its mailboxes go with it)
test.afterEach(({page}) => cleanUp(page, 'MailDomain', 'domain', domain));

test('maildomains: domain and mailbox dialogs, mailboxes grid and the auto expunge field', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'maildomains');

	// a new domain through the Add button; new mailboxes expunge after 14 days
	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: viewId})).click();
	await saveDialog(app, 'GO.community.maildomains.view.DomainDialog', {domain, defaultAutoExpunge: '14d'});

	const get = async () => {
		const [[, {list}]] = await jmap(page, [['MailDomain/get', {properties: ['id', 'domain', 'defaultAutoExpunge']}, 'g']]);
		return list.find(d => d.domain === domain)
	};

	const created = await until(get, 'the new domain on the server');
	expect(created.defaultAutoExpunge).toBe('14d');

	// the detail shows it (Main selects a new domain)
	const detailId = await component(app, {reference: 'detail'}, {rootId: viewId});
	await until(async () => String((await app.getComponent(detailId, ['record'])).record?.id) === String(created.id), 'the detail of the new domain');

	// a mailbox through the MailboxTable card's Add: the dialog starts with the domain's expunge period
	const cardId = await component(app, {reference: 'mailboxes'}, {rootId: detailId}),
		  gridId = await component(app, {className: 'GO.community.maildomains.view.MailboxTable'}, {rootId: cardId});

	await until(async () => (await app.getComponent(await component(app, {reference: 'addButton'}, {rootId: cardId}), ['disabled'])).disabled === false, 'Add enabled');
	await page.locator('#' + await component(app, {reference: 'addButton'}, {rootId: cardId})).click();

	const fieldId = await component(app, {className: 'GO.community.maildomains.form.AutoExpungeField'});
	await until(async () => (await app.getComponent(fieldId, ['value'])).value === '14d', 'the domain default in the mailbox dialog');

	// the confirmation has no name (not sent): fill it directly
	const dialogId = await component(app, {className: 'GO.community.maildomains.view.MailboxDialog'});
	await app.setProperties(await component(app, {reference: 'passwordConfirm'}, {rootId: dialogId}), {value: 'e2e-Secret-1'});
	await saveDialog(app, 'GO.community.maildomains.view.MailboxDialog', {username: 'box', password: 'e2e-Secret-1', autoExpunge: '0'});

	const [[, {list: boxes}]] = await jmap(page, [['MailBox/query', {filter: {domainId: created.id}}, 'q'],
		['MailBox/get', {'#ids': {resultOf: 'q', name: 'MailBox/query', path: '/ids'}, properties: ['username', 'autoExpunge']}, 'g']]).then(r => [r[1]]);

	expect(boxes.map(b => [b.username, b.autoExpunge])).toEqual([['box@' + domain, '0']]);

	// the grid lists it
	await until(async () => (await app.getComponent(gridId, ['store.count']))['store.count'] === 1, 'the mailbox in the grid');

	// editing the domain: only the changed period is sent
	await app.callMethod(detailId, 'onEdit');
	await saveDialog(app, 'GO.community.maildomains.view.DomainDialog', {defaultAutoExpunge: '0'});
	await until(async () => (await get()).defaultAutoExpunge === '0', 'the domain period switched off');
});
