import {component, expect, login, openModule, test, until} from './neuralLink.mjs';

// GO.form.Dialog: fields stacked straight in a card (not in a fieldset), and a row of fields there, step as in a fieldset
// (classic 26: a field below the other at ~50px, neo's taller fields at 55px); neo's 5px field margins on top of the card
// gap made it 69px (email account Record dialogs, Note dialog).
test('GO.form.Dialog: fields straight in a card step as in a fieldset', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  tabId    = await component(app, {reference: 'generalTab'}, {rootId: dialogId}),
		  field    = (name, config = {}) => ({className: 'Neo.form.field.Text', name, labelText: name, flex: 'none', ...config});

	await app.createComponent(tabId, {...field('e2eA'), reference: 'e2eA'});
	await app.createComponent(tabId, field('e2eB', {labelPosition: 'inline'}));
	await app.createComponent(tabId, {ntype: 'container', flex: 'none', layout: {ntype: 'hbox'}, items: [field('e2eC', {flex: 1}), field('e2eD', {flex: 1})]});
	await app.createComponent(tabId, field('e2eE'));

	const tops = () => page.evaluate(() => ['e2eA', 'e2eB', 'e2eC', 'e2eE']
		.map(name => document.querySelector(`.go-form-card input[name="${name}"]`)?.closest('.neo-textfield')?.getBoundingClientRect().top));

	await until(async () => (await tops()).every(Boolean), 'the fields');

	const [a, b, c, e] = await tops();

	if (process.env.NEO_SCREENSHOTS) {
		await page.locator('#' + dialogId).screenshot({path: `${process.env.NEO_SCREENSHOTS}/form-dialog-field-step.png`});
	}

	for (const [step, what] of [[b - a, 'field to field'], [c - b, 'field to row'], [e - c, 'row to field']]) {
		expect(step, what).toBeLessThanOrEqual(57); // the old 2rem card gap: 59px
		expect(step, what).toBeGreaterThanOrEqual(50);
	}

	// the row does not cut the floated label of its fields
	expect(await page.evaluate(() => getComputedStyle(document.querySelector('.go-form-card input[name="e2eC"]')
		.closest('.neo-textfield').parentElement).overflow), 'row overflow').toBe('visible');
});
