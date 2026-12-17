import {cleanUp, component, expect, jmap, login, openDetail, test, until} from './neuralLink.mjs';

const lastName = `e2e readmore ${Date.now()}`;

test.afterEach(({page}) => cleanUp(page, 'Contact', 'lastName', lastName));

test('detail ReadMore: long contact notes are cut off with "More", which shows the rest; another contact collapses again', async ({neuralLink, page}) => {
	await login(page);

	const [, [, {list: [book]}]] = await jmap(page, [['AddressBook/query', {filter: {permissionLevel: 40}, limit: 1}, 'q'],
			  ['AddressBook/get', {'#ids': {resultOf: 'q', name: 'AddressBook/query', path: '/ids'}, properties: ['id']}, 'g']]),
		  notes = Array.from({length: 40}, (_, i) => `line ${i + 1} <b>`).join('\n'),
		  [[, {created}]] = await jmap(page, [['Contact/set', {create: {
			  long : {firstName: 'Long', lastName, addressBookId: book.id, notes},
			  other: {firstName: 'Other', lastName, addressBookId: book.id, notes: 'short'}}}, 's']]),
		  app      = await neuralLink.connectToApp('go'),
		  detailId = await openDetail(app, 'addressbook/contact/' + created.long.id),
		  cardId   = await component(app, {reference: 'notesCard'}, {rootId: detailId}),
		  moreId   = await component(app, {className: 'GO.detail.ReadMore'}, {rootId: cardId}),
		  more     = page.locator('#' + moreId),
		  expanded = async () => (await app.getComponent(moreId, ['cls'])).cls.includes('go-expanded');

	// the notes as text, line by line, cut off at a fixed height
	await expect(more.locator('.go-read-more-content')).toContainText('line 40 <b>');
	await expect(more.locator('.go-read-more-content br')).toHaveCount(39);
	const box = await more.boundingBox();

	expect(await expanded()).toBe(false);
	await more.getByText('More', {exact: true}).click();
	await until(expanded, 'expanded');
	await expect.poll(async () => (await more.boundingBox()).height, 'the whole text shows').toBeGreaterThan(box.height);

	// another contact's notes start cut off again
	await openDetail(app, 'addressbook/contact/' + created.other.id);
	await expect(more.locator('.go-read-more-content')).toHaveText('short');
	expect(await expanded()).toBe(false)
});
