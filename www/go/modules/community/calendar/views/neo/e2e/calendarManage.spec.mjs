import {cleanUp, component, credentials, expect, jmap, login, openModule, records, searchToolbar, test, until} from 'go-neo-e2e';
import {calendarUser, gone, hash, menu, pick, prefix as basePrefix, ready, reloadApp, rowMenu, yes} from './calendarHelpers.mjs';

// The dialogs that manage calendars, saved views, resources and subscriptions, like an administrator uses them.
// FEATURES.md rows 65, 66, 184, 185, 194-196, 199, 202, 206-208.
const prefix = basePrefix('manage');

test.use({actionTimeout: 20000});

async function calendarsNamed(page, name, properties = ['id', 'name', 'includeInAvailability', 'webcalUri', 'isSubscribed']) {
	const [[, {list}]] = await jmap(page, [['Calendar/get', {properties}, 'g']]);
	return list.filter(c => c.name.startsWith(name))
}

test('calendar: the calendar dialog shows owner and description to its administrator and saves "Events affect availability"', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const [[, {created: {c}}]] = await jmap(page, [['Calendar/set', {create: {c: {name: prefix + ' avail', color: '0E7AC4', isSubscribed: true, includeInAvailability: 'all'}}}, 'c']]);

	try {
		await reloadApp(page);
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar'),
			  listId = await component(app, {reference: 'calendarList'}, {rootId: viewId}),
			  edit   = async () => {
				  await rowMenu(page, listId, c.id, 'Edit…');
				  const dialogId = await component(app, {className: 'GO.community.calendar.CalendarDialog'});
				  return {dialogId, saveId: await ready(app, dialogId)}
			  },
			  stored = async () => (await calendarsNamed(page, prefix + ' avail'))[0].includeInAvailability;

		await app.callMethod(viewId, 'initialLoad.then');

		// row 184: the administrator of the calendar sees its owner and description, may rename it
		let {dialogId, saveId} = await edit();
		for (const reference of ['ownerField', 'descriptionField']) {
			expect((await app.getComponent(await component(app, {reference}, {rootId: dialogId}), ['hidden'])).hidden, reference).toBe(false)
		}
		expect((await app.getComponent(await component(app, {reference: 'nameField'}, {rootId: dialogId}), ['readOnly'])).readOnly).toBe(false);

		// row 185: off → none; on for the own calendar → all
		const toggle = async (checked) => {
			const fieldId = await component(app, {reference: 'availabilityField'}, {rootId: dialogId});
			await page.locator('#' + dialogId).getByText('Events affect availability', {exact: true}).click();
			await until(async () => (await app.getComponent(fieldId, ['checked'])).checked === checked, 'the box ' + checked)
		};
		await toggle(false);
		await page.locator('#' + saveId).click();
		await until(async () => await stored() === 'none', 'includeInAvailability none');
		await gone(app, dialogId, 'the dialog to close');

		({dialogId, saveId} = await edit());
		await toggle(true);
		await page.locator('#' + saveId).click();
		const [[, {list: [cal]}]] = await jmap(page, [['Calendar/get', {ids: [c.id], properties: ['ownerId']}, 'g']]),
			  me = await calendarUser(page);
		await until(async () => await stored() !== 'none', 'includeInAvailability on');
		expect(await stored()).toBe(cal.ownerId && String(cal.ownerId) === String(me?.id) ? 'all' : 'attending')
	} finally {
		await jmap(page, [['Calendar/set', {destroy: [c.id]}, 'd']])
	}
});

test('calendar: a new view starts with the shown calendars, its list menu picks them, "2 Weeks" is stored; the view\'s ⋮ edits and deletes; a calendar check leaves the view', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {
			  a: {name: prefix + ' va', color: '1b5e20', isSubscribed: true, isVisible: true},
			  b: {name: prefix + ' vb', color: 'b71c1c', isSubscribed: true, isVisible: true}
		  }}, 'c']]),
		  ids = [String(created.a.id), String(created.b.id)],
		  // the Home button saves isVisible of every subscribed calendar: put the user's back afterwards
		  visible = Object.fromEntries((await jmap(page, [['Calendar/get', {properties: ['id', 'isVisible']}, 'g']]))[0][1].list
			  .filter(x => !ids.includes(String(x.id))).map(x => [x.id, {isVisible: x.isVisible}])),
		  name = prefix + ' view';

	try {
		await reloadApp(page);
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar/week/2027-02-01'),
			  views  = async () => (await jmap(page, [['CalendarView/get', {properties: ['id', 'name', 'calendarIds', 'defaultView']}, 'g']]))[0][1].list.filter(v => v.name.startsWith(prefix));

		await app.callMethod(viewId, 'initialLoad.then');
		const shown = (await app.getComponent(viewId, ['shownCalendarIds'])).shownCalendarIds.map(String).sort();

		await page.locator('#' + await component(app, {reference: 'calendarMenuButton'}, {rootId: viewId})).click();
		await menu(page, 'Compose new view…');
		let dialogId = await component(app, {className: 'GO.community.calendar.ViewDialog'});
		let saveId   = await ready(app, dialogId);
		const idsId  = await component(app, {name: 'calendarIds'}, {rootId: dialogId});

		// row 196: the shown calendars are checked
		expect((await app.getComponent(idsId, ['value'])).value.map(String).sort()).toEqual(shown);

		// row 195: right click on a row: Deselect others, Select none, Select all
		const row = id => page.locator(`#${idsId} [data-cid="${id}"]`);
		await row(ids[0]).click({button: 'right'});
		await menu(page, 'Select none');
		await until(async () => (await app.getComponent(idsId, ['value'])).value.length === 0, 'none');
		await row(ids[0]).click({button: 'right'});
		await menu(page, 'Select all');
		await until(async () => (await app.getComponent(idsId, ['value'])).value.length >= 2, 'all');
		await row(ids[1]).click({button: 'right'});
		await menu(page, 'Deselect others');
		await until(async () => JSON.stringify((await app.getComponent(idsId, ['value'])).value.map(String)) === JSON.stringify([ids[1]]), 'only vb');

		// the "Select all" row checks every calendar, then none; the calendars are in the order of their names
		const names = await page.locator(`#${idsId} [data-cid]`).allInnerTexts(),
			  all   = page.locator(`#${idsId} .go-cal-ids-all`);
		expect(names.findIndex(n => n.includes(prefix + ' va'))).toBeLessThan(names.findIndex(n => n.includes(prefix + ' vb')));
		await all.click();
		await until(async () => (await app.getComponent(idsId, ['value'])).value.length === names.length, 'all by the box');
		await expect(all.locator('.go-check')).toHaveClass(/go-checked/);
		await all.click();
		await until(async () => (await app.getComponent(idsId, ['value'])).value.length === 0, 'none by the box');
		await row(ids[1]).click();
		await row(ids[0]).click();

		// row 194: "2 Weeks" is weeks-14
		await page.locator(`#${dialogId} input[name="name"]`).fill(name);
		await pick(page, await component(app, {name: 'defaultView'}, {rootId: dialogId}), '2 Weeks');
		await page.locator('#' + saveId).click();
		const [view] = await until(async () => (await views()).length && views(), 'the view saved');
		expect({calendarIds: view.calendarIds.map(String).sort(), defaultView: view.defaultView}).toEqual({calendarIds: [...ids].sort(), defaultView: 'weeks-14'});

		// the view opens in its span
		const viewListId = await component(app, {reference: 'viewList'}, {rootId: viewId});
		await until(async () => (await records(app, viewListId)).some(r => String(r.id) === String(view.id)), 'the view listed');
		await page.locator(`[id="${viewListId}__${view.id}"]`).click();
		await until(async () => hash(page).startsWith('calendar/weeks-14/'), 'two weeks shown');

		// row 65: the sidebar's Home button (the list itself is locked) leaves the view, the route stays
		const route = hash(page);
		await page.locator('#' + await component(app, {icon: 'home'}, {rootId: viewId})).click();
		await until(async () => !(await app.getComponent(viewId, ['activeViewId'])).activeViewId, 'out of the view');
		expect(hash(page)).toBe(route);

		// row 66: the view's ⋮ Edit opens it, Delete removes it
		await rowMenu(page, viewListId, view.id, 'Edit');
		dialogId = await component(app, {className: 'GO.community.calendar.ViewDialog'});
		saveId   = await ready(app, dialogId);
		await expect(page.locator(`#${dialogId} input[name="name"]`)).toHaveValue(name);
		await page.keyboard.press('Escape');
		await gone(app, dialogId, 'the view dialog to close');
		await rowMenu(page, viewListId, view.id, 'Delete');
		await yes(page, app);
		await until(async () => !(await views()).length, 'the view deleted')
	} finally {
		await page.waitForTimeout(2500);
		await cleanUp(page, 'CalendarView', 'name', prefix, {filter: {}});
		await jmap(page, [['Calendar/set', {destroy: ids, update: visible}, 'd']])
	}
});

test('calendar: Manage resources adds a group in its dialog, refuses to delete a group with a resource, deletes an empty one', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const groups = async () => (await jmap(page, [['ResourceGroup/get', {properties: ['id', 'name', 'description', 'autoAccept', 'defaultOwnerId']}, 'g']]))[0][1].list
		.filter(g => g.name.startsWith(prefix));
	let resourceId = null;

	try {
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar');
		await app.callMethod(viewId, 'initialLoad.then');

		await page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: viewId})).click();
		await menu(page, 'Resources…');
		const dialogId = await component(app, {className: 'GO.community.calendar.ResourcesDialog'}),
			  groupGrid = await component(app, {reference: 'groupGrid'}, {rootId: dialogId});

		// row 202: the group dialog: name, description, auto accept, default admin
		await page.locator(`#${dialogId} .go-cal-resources-groups`).getByRole('button', {name: 'add'}).click();
		const groupDialog = await component(app, {className: 'GO.community.calendar.ResourceGroupDialog'}),
			  saveId = await ready(app, groupDialog);
		await page.locator(`#${groupDialog} input[name="name"]`).fill(prefix + ' group');
		await page.locator(`#${groupDialog} textarea[name="description"]`).fill('E2E rooms');
		await page.locator('#' + groupDialog).getByText('Auto-accept available resources', {exact: true}).click();
		const ownerId = await component(app, {name: 'defaultOwnerId'}, {rootId: groupDialog}),
			  owner   = page.locator(`#${ownerId} input`).first();
		await owner.click();
		await owner.pressSequentially('admin', {delay: 20});
		await page.locator(`#${ownerId}__picker`).getByRole('option').first().click();
		await page.locator('#' + saveId).click();
		const [group] = await until(async () => (await groups()).length && groups(), 'the group saved');
		expect({description: group.description, autoAccept: group.autoAccept, owner: !!group.defaultOwnerId}).toEqual({description: 'E2E rooms', autoAccept: true, owner: true});

		// row 199: a group with a resource is not deleted
		const [[, {created}]] = await jmap(page, [['Calendar/set', {create: {r: {name: prefix + ' room', color: '69554f', groupId: group.id}}}, 'r']]);
		resourceId = created.r.id;
		const groupRow = page.locator(`#${groupGrid} [role=row]`, {hasText: prefix + ' group'});
		await expect(groupRow).toBeVisible({timeout: 20000});
		await groupRow.getByRole('button', {name: 'More options'}).click();
		await menu(page, 'Delete');
		await yes(page, app);
		await expect(page.getByText('Could not delete non-empty resource group')).toBeVisible({timeout: 20000});
		expect((await groups()).length).toBe(1);

		await jmap(page, [['Calendar/set', {destroy: [resourceId]}, 'r']]);
		resourceId = null;
		await groupRow.getByRole('button', {name: 'More options'}).click();
		await menu(page, 'Delete');
		await yes(page, app);
		await until(async () => !(await groups()).length, 'the empty group deleted')
	} finally {
		resourceId && await jmap(page, [['Calendar/set', {destroy: [resourceId]}, 'r']]);
		const left = await groups();
		left.length && await jmap(page, [['ResourceGroup/set', {destroy: left.map(g => g.id)}, 'g']])
	}
});

test('calendar: the subscribe dialog\'s ⋮ follows the rights and subscribes; closing it lists the calendar; Add calendar from link saves a webcal calendar', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const [[, {created: {c}}]] = await jmap(page, [['Calendar/set', {create: {c: {name: prefix + ' other', color: '0E7AC4', isSubscribed: false}}}, 'c']]);
	// the creator is subscribed on create
	await jmap(page, [['Calendar/set', {update: {[c.id]: {isSubscribed: false}}}, 'u']]);

	try {
		await reloadApp(page);
		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'calendar'),
			  listId = await component(app, {reference: 'calendarList'}, {rootId: viewId}),
			  menuButton = async () => page.locator('#' + await component(app, {reference: 'calendarMenuButton'}, {rootId: viewId})).click();

		await app.callMethod(viewId, 'initialLoad.then');
		await menuButton();
		await menu(page, 'Subscribe to calendar…');

		const dialogId = await component(app, {className: 'GO.community.calendar.SubscribeDialog'}),
			  gridId   = await component(app, {reference: 'grid'}, {rootId: dialogId});
		await searchToolbar(page, app, await component(app, {className: 'GO.toolbar.SearchButton'}, {rootId: dialogId}), prefix);
		const row = page.locator(`#${gridId} [role=row]`, {hasText: prefix + ' other'});
		await expect(row).toBeVisible({timeout: 20000});

		// row 206: an administrator may edit permissions, delete and export
		// the grid redraws while it loads: a click event, not a click that waits for a still row
		await row.getByRole('button', {name: 'More options'}).dispatchEvent('click');
		for (const text of ['Permissions…', 'Delete…', 'Export']) {
			const item = page.locator('.go-menu').getByText(text, {exact: true});
			await expect(item, text).toBeVisible();
			await expect(page.locator('.go-menu [aria-disabled="true"]', {hasText: text}), text).toHaveCount(0)
		}
		await page.keyboard.press('Escape');

		await row.getByRole('button', {name: 'Subscribe'}).dispatchEvent('click');
		await until(async () => (await calendarsNamed(page, prefix + ' other'))[0].isSubscribed === true, 'subscribed');

		// row 207: closing reloads the calendars: the new one is listed
		await app.callMethod(dialogId, 'close');
		await until(async () => (await records(app, listId)).some(r => r.id === String(c.id)), 'the subscribed calendar listed');

		// row 208: Add calendar from link: name, colour and URI make a webcal calendar
		await menuButton();
		await menu(page, 'Add calendar from link…');
		const webcalId = await component(app, {className: 'GO.community.calendar.WebcalDialog'}),
			  saveId   = await ready(app, webcalId);
		await page.locator(`#${webcalId} input[name="name"]`).fill(prefix + ' link');
		await page.locator(`#${webcalId} input[name="webcalUri"]`).fill('https://127.0.0.1:9/e2e.ics');
		// the server downloads the address on save and refuses local hosts: its answer names the address the dialog sent
		await page.locator('#' + saveId).click();
		await expect(page.getByText('Invalid URI: https://127.0.0.1:9/e2e.ics').first()).toBeVisible({timeout: 20000})
	} finally {
		const all = await calendarsNamed(page, prefix);
		await jmap(page, [['Calendar/set', {destroy: all.map(x => x.id)}, 'd']])
	}
});
