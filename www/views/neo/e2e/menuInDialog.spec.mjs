import {component, expect, login, openModule, test, until} from './neuralLink.mjs';

// A pick in a menu inside a modal GO.form.Dialog runs the item's handler every time. A big form keeps the App worker
// busy, so the focusin of the move from the checked item to the clicked one comes after neo's focus gap: the menu
// read it as a leave and closed before the click (GO.menu.List#onFocusLeave()).
test('menu in a modal dialog with a big form: every pick runs its handler', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  tabId    = await component(app, {reference: 'generalTab'}, {rootId: dialogId}),
		  cells    = Array.from({length: 48}, (_, c) => ({tag: 'td', text: String(c % 10)})),
		  values   = ['a', 'b', 'c'],
		  texts    = ['Alpha', 'Beta', 'Gamma'];

	// a month of half-hour slots, as the rest hours editor
	await app.createComponent(tabId, {ntype: 'component', flex: 'none', style: {maxHeight: '200px', overflow: 'auto'},
		vdom: {tag: 'table', cn: Array.from({length: 31}, () => ({tag: 'tr', cn: cells}))}});

	await app.createComponent(tabId, {
		className: 'GO.form.SelectField', reference: 'e2eSelect', labelText: 'E2E select', flex: 'none',
		options  : values.map((value, i) => ({value, text: texts[i]}))
	});

	const selectId = await component(app, {reference: 'e2eSelect'}, {rootId: dialogId}),
		  menu     = page.locator('.neo-menu-list:visible');

	try {
		for (let i = 0; i < 12; i++) {
			await page.locator(`#${selectId} .go-field-box`).click();
			await menu.getByText(texts[i % 3], {exact: true}).click();
			await until(async () => (await app.getComponent(selectId, ['value'])).value === values[i % 3],
				`pick ${i + 1}: ${texts[i % 3]}`, 3000);
			await until(async () => !(await menu.count()), 'the menu to close', 3000)
		}

		expect((await app.getComponent(selectId, ['value'])).value).toBe('c')
	} finally {
		await app.callMethod(dialogId, 'close', [false])
	}
});
