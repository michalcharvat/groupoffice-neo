import {component, expect, jmap, login, openModule, test, until} from './neuralLink.mjs';

// Combo picker rows line up with the field (owner report 2026-12-20): in the open list of GO.PrincipalCombo the
// avatar sits under the field's avatar and the name under the field's text, in a plain combo (GO.form.ComboBox,
// the task list) the row text sits under the field text, and the list's edges are the field's edges. Measured on
// the task dialog ("Responsible" and "List"), at desktop size and on a 390x844 phone.

/**
 * Left edge of the text of an input: its box plus border and padding
 * @param {import('@playwright/test').Locator} input
 * @returns {Promise<Number>}
 */
const inputTextX = input => input.evaluate(el => {
	const style = getComputedStyle(el);

	return el.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)
});

/**
 * Left edge of the first text in an element (a range over its first non-empty text node)
 * @param {import('@playwright/test').Locator} el
 * @returns {Promise<Number>}
 */
const textX = el => el.evaluate(node => {
	const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {acceptNode: n => n.data.trim() ? 1 : 3}),
		  text   = walker.nextNode(),
		  range  = document.createRange();

	range.selectNodeContents(text);
	return range.getBoundingClientRect().left
});

const left  = async el => (await el.boundingBox()).x,
	  right = async el => {const b = await el.boundingBox(); return b.x + b.width};

/**
 * Opens the list of a combo with its picker trigger and returns the list's first row
 * @returns {Promise<{picker: import('@playwright/test').Locator, row: import('@playwright/test').Locator}>}
 */
async function openList(page, app, comboId) {
	// a user's click on the ▾ trigger: the list of all options
	await page.locator(`#${comboId} .neo-field-trigger.fa-caret-down`).click();

	const listId = await until(async () => (await app.getComponent(comboId, ['list.id']))['list.id'], 'the combo list', 40000),
		  row    = page.locator(`#${listId} .neo-list-item`).first();

	await expect(row).toBeVisible({timeout: 20000});
	return {picker: page.locator(`#${listId}`).locator('xpath=..'), row}
}

/**
 * Checks both combos of a new task dialog
 * @param {import('@playwright/test').Page} page
 * @param {Object} app
 */
async function checkTaskDialog(page, app) {
	const viewId = await openModule(app, 'tasks');

	await app.callMethod(viewId, 'initialLoad.then');
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	const dialogId  = await component(app, {className: 'GO.community.tasks.TaskDialog'}),
		  userCombo = await component(app, {className: 'GO.PrincipalCombo'}, {rootId: dialogId}),
		  listCombo = await component(app, {className: 'GO.community.tasks.form.TasklistCombo'}, {rootId: dialogId});

	// avatar combo: a user picked, so the field shows the avatar in front of the name
	const {userId}        = await (await page.request.get('/api/jmap.php')).json(),
		  [[, {list: [me]}]] = await jmap(page, [['Principal/get', {ids: [String(userId)], properties: ['name']}, 'p']]),
		  field             = page.locator('#' + userCombo),
		  avatar            = field.locator('.go-principal-combo-avatar .go-avatar');

	await field.locator('input').first().fill(me.name.slice(0, 4));
	const userListId = await until(async () => (await app.getComponent(userCombo, ['list.id']))['list.id'], 'the user list');
	await page.locator(`#${userListId} .neo-list-item`, {hasText: me.name}).first().click();

	await expect(avatar).toBeVisible();

	let {picker, row} = await openList(page, app, userCombo);
	const wrapper = field.locator('.neo-input-wrapper');

	const userGeo = {
		avatar: [await left(avatar), await left(row.locator('.go-avatar'))],
		text  : [await inputTextX(field.locator('input').first()), await textX(row.locator('.go-principal-name'))],
		left  : [await left(wrapper), await left(picker)],
		right : [await right(wrapper), await right(picker)]
	};

	// evidence for the card: the open avatar list under its field
	await page.screenshot({path: test.info().outputPath('avatar-combo.png')});
	await app.callMethod(userCombo, 'hidePicker');

	// plain combo: text rows
	({picker, row} = await openList(page, app, listCombo));
	const listField = page.locator('#' + listCombo),
		  listGeo   = {
			  text : [await inputTextX(listField.locator('input').first()), await textX(row)],
			  left : [await left(listField.locator('.neo-input-wrapper')), await left(picker)],
			  right: [await right(listField.locator('.neo-input-wrapper')), await right(picker)]
		  };

	await page.screenshot({path: test.info().outputPath('plain-combo.png')});
	await app.callMethod(listCombo, 'hidePicker');

	for (const [name, geo] of Object.entries({avatar: userGeo, plain: listGeo})) {
		for (const [what, [inField, inList]] of Object.entries(geo)) {
			expect.soft(Math.abs(inField - inList), `${name} combo: ${what} of the list row (${inList}) under the field's (${inField})`).toBeLessThanOrEqual(2)
		}
	}
}

test('combo picker rows line up with the field: avatar and plain combo', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	await login(page);
	await checkTaskDialog(page, await neuralLink.connectToApp('go'))
});

test.describe('phone', () => {
	test.use({viewport: {width: 390, height: 844}, hasTouch: true});

	test('combo picker rows line up with the field on a phone', async ({neuralLink, page}) => {
		test.setTimeout(90000);
		await login(page);
		await checkTaskDialog(page, await neuralLink.connectToApp('go'))
	})
});
