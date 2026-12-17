import {component, credentials, expect, login, records, searchToolbar, test, until} from './neuralLink.mjs';

// GO.NavGrid search (src/NavGrid.mjs search(), classic go.NavGrid's search field) on the dev List demo (#dev/list,
// "GO.NavGrid", JMAP groups): the toolbar's search button filters the list on the server; a checked row the search
// hides stays checked, so the module's grid keeps its filter; clearing the search shows every row again.

test('NavGrid: the search button filters the list and keeps the checks a search hides (admin, dev List demo)', async ({neuralLink, page}) => {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/list', windowId);

	const demoId   = await component(app, {className: 'GO.dev.demo.List'}),
		  navId    = await component(app, {reference: 'nav'}, {rootId: demoId}),
		  searchId = await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: navId}),
		  {'list.id': listId} = await app.getComponent(navId, ['list.id']),
		  names    = async () => (await records(app, listId)).map(r => r.name),
		  checked  = async () => (await app.callMethod(navId, 'getCheckedIds')).map(String).sort();

	await until(async () => (await names()).length > 1, 'groups loaded');

	const [first, second] = await records(app, listId),
		  ids             = async () => (await records(app, listId)).map(r => String(r.id)),
		  before          = await ids();

	// a clean start, then the user checks the first group with its box
	await app.callMethod(navId, 'setCheckedIds', [[], true]);
	await page.locator(`#${listId} .go-check`).first().click({timeout: 10000});
	await until(async () => (await checked()).join() === String(first.id), 'the first group checked');

	// search for the second group: only rows matching it, from the server's text filter
	await searchToolbar(page, app, searchId, second.name);
	await until(async () => {
		const shown = await names();
		return shown.length >= 1 && shown.every(n => n.toLowerCase().includes(second.name.toLowerCase()))
	}, 'only groups matching the search');

	// the first group is hidden (unless its name matches too) and stays checked
	second.name.toLowerCase().includes(first.name.toLowerCase()) || expect(await ids()).not.toContain(String(first.id));
	expect(await checked()).toEqual([String(first.id)]);

	// clearing the search shows every group again, still with the check
	await searchToolbar(page, app, searchId, '');
	await until(async () => (await ids()).join() === before.join(), 'the same groups as before the search');
	expect(await checked()).toEqual([String(first.id)]);
	await expect(page.locator(`#${listId} .neo-list-item`, {hasText: first.name}).first()).toBeVisible();

	await app.callMethod(navId, 'setCheckedIds', [[], true])
});
