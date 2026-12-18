import {component, credentials, expect, jmap, login, openModule, test, until} from './neuralLink.mjs';

// GO.emailtemplate.GridPanel / GO.pdftemplate.GridPanel and their dialogs on the dev demo (#dev/core/Templates: the
// core module, key "neo-dev-demo"), coverage card C10. Add, copy and paste, search, edit, delete like a user; the end
// state is read over JMAP.
const prefix = `e2e tpl ${Date.now()}`,
	  owner  = {module: {package: 'core', name: 'core'}, key: 'neo-dev-demo'};

/** the test's templates of the demo on the server */
async function serverTemplates(page, entity, properties = ['name']) {
	const [, [, {list}]] = await jmap(page, [[entity + '/query', {filter: owner}, 'q'],
		[entity + '/get', {'#ids': {resultOf: 'q', name: entity + '/query', path: '/ids'}, properties: ['id', 'name', 'moduleId', ...properties]}, 'g']]);

	return list.filter(t => t.name.startsWith(prefix)).sort((a, b) => a.name.localeCompare(b.name))
}

test.afterEach(async ({page}) => {
	for (const entity of ['EmailTemplate', 'PdfTemplate']) {
		const ids = (await serverTemplates(page, entity)).map(t => t.id);
		if (ids.length) {
			const [[, {notDestroyed}]] = await jmap(page, [[entity + '/set', {destroy: ids}, 's']]);
			expect(notDestroyed ?? null, entity + ' left behind').toBeNull()
		}
	}
});

/**
 * The demo open; ids of both lists, their tables and a button finder
 */
async function openDemo(page, neuralLink) {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'dev/core/Templates'),
		  mailId = await component(app, {className: 'GO.emailtemplate.GridPanel'}, {rootId: viewId}),
		  pdfId  = await component(app, {className: 'GO.pdftemplate.GridPanel'}, {rootId: viewId});

	return {
		app, mailId, pdfId,
		mailTable: await component(app, {reference: 'table'}, {rootId: mailId}),
		pdfTable : await component(app, {reference: 'table'}, {rootId: pdfId}),
		// a toolbar button by its icon (the tooltip is no attribute)
		tool     : (gridId, icon) => page.locator(`#${gridId} .go-systemsettings-grid-tbar button`).filter({hasText: new RegExp('^' + icon + '$')}).first(),
		// visible rows only: a hidden pool row keeps the text of the record it showed last
		row      : (gridId, name) => page.locator(`#${gridId} .go-actiontable-row:visible`).filter({hasText: name}).first()
	}
}

/** names in a template list */
async function names(app, tableId) {
	return (await app.getComponent(tableId, ['records'])).records.map(r => r.name).filter(n => n.startsWith(prefix)).sort()
}

/** the open dialog of `className`, ready: its id and a field locator */
async function dialog(app, page, className) {
	const id     = await component(app, {className}),
		  saveId = await component(app, {reference: 'saveButton'}, {rootId: id});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, className + ' ready');

	// shortcut: sf/coretemplates (when installed) adds Module / Package combos that stay empty for a new template with
	// a preset module and refuses the save (board card 20261217-232647); its own options are set here until it is fixed
	for (const [reference, value] of [['module-name', 'core'], ['module-package', 'core']]) {
		const fieldId = (await app.callMethod(id, 'down', [{reference}]))?.id;

		if (fieldId && !(await app.callMethod(fieldId, 'getSubmitValue'))) {
			await app.callMethod(fieldId, 'store.add', [{id: value, name: value}]);
			await app.setProperties(fieldId, {value})
		}
	}

	return {id, save: page.locator('#' + saveId), field: async name => page.locator(`#${await component(app, {name}, {rootId: id})} input`).first()}
}

const closed = (app, id) => until(async () => !(await app.queryComponent({id}, ['id'])).length, 'the dialog to close');

test('e-mail templates: Add, Copy and Paste into a new template, search, Delete after a confirmation', async ({neuralLink, page}) => {
	test.setTimeout(90000); // two dialogs, a search and a delete take longer than the 45 s default under load
	const {app, mailId, pdfId, mailTable, tool, row} = await openDemo(page, neuralLink);

	// the columns, and the empty text of a search without a match
	await expect(page.locator(`#${mailId} .neo-grid-header-button`).filter({hasText: 'Name'})).toBeVisible();
	await expect(page.locator(`#${mailId} .neo-grid-header-button`).filter({hasText: 'Language'})).toBeVisible();

	// Add: the module and key of the list, the user's language
	await tool(mailId, 'add').click();
	let d = await dialog(app, page, 'GO.emailtemplate.TemplateDialog');
	await (await d.field('name')).fill(prefix + ' mail');
	await (await d.field('subject')).fill('Hello');
	await page.locator(`#${d.id} .go-emailtemplate-body [contenteditable="true"]`).first().click();
	await page.keyboard.type('Dear {{contact.name}}');
	await d.save.click();
	await closed(app, d.id);

	await until(async () => JSON.stringify(await names(app, mailTable)) === JSON.stringify([prefix + ' mail']), 'the new template in the list');
	const [created] = await serverTemplates(page, 'EmailTemplate', ['subject', 'body', 'language', 'key']);
	expect([created.subject, created.key]).toEqual(['Hello', 'neo-dev-demo']);
	expect(created.body).toContain('Dear {{contact.name}}');
	expect(created.language).toBeTruthy();

	// Copy, then Paste: a new template with the copied values
	await row(mailId, prefix + ' mail').hover();
	await row(mailId, prefix + ' mail').locator('[title="Copy"]').click();
	await expect(page.getByText(`'${prefix} mail' copied`)).toBeVisible();

	await tool(mailId, 'content_paste').click();
	d = await dialog(app, page, 'GO.emailtemplate.TemplateDialog');
	await expect(await d.field('subject')).toHaveValue('Hello');
	await expect(await d.field('name')).toHaveValue(prefix + ' mail');
	await (await d.field('name')).fill(prefix + ' mail copy');
	await d.save.click();
	await closed(app, d.id);

	await until(async () => (await names(app, mailTable)).length === 2, 'the pasted template in the list');
	const both = await serverTemplates(page, 'EmailTemplate', ['subject', 'body']);
	expect(both.map(t => [t.name, t.subject])).toEqual([[prefix + ' mail', 'Hello'], [prefix + ' mail copy', 'Hello']]);
	expect(both[1].body).toBe(both[0].body);

	// the PDF list has a clipboard of its own: nothing to paste there
	await tool(pdfId, 'content_paste').click();
	await expect(page.getByText('Copy one first')).toBeVisible();

	// search: only the copy
	await page.locator(`#${mailId} .go-systemsettings-grid-tbar button`).filter({hasText: 'search'}).click();
	const search = page.locator(`#${mailId} .go-toolbar-overlay input`);
	await search.fill(prefix + ' mail copy');
	await search.press('Enter');
	await until(async () => JSON.stringify(await names(app, mailTable)) === JSON.stringify([prefix + ' mail copy']), 'the search result');

	await search.fill(prefix + ' no such template');
	await search.press('Enter');
	await until(async () => (await names(app, mailTable)).length === 0, 'no match');
	// the hidden pool rows keep their text in the DOM; the empty text is CSS (the grid's data-empty-text)
	await expect(page.locator(`#${mailId} .go-actiontable-row:visible`)).toHaveCount(0);
	const empty = page.locator(`#${mailId} .go-grid-empty`);
	await expect(empty).toHaveAttribute('data-empty-text', 'No items to display');
	expect(await empty.evaluate(el => getComputedStyle(el, '::after').content)).toBe('"No items to display"');
	await search.fill(prefix + ' mail copy');
	await search.press('Enter');
	await until(async () => (await names(app, mailTable)).length === 1, 'the search result again');

	// Delete asks, then the template goes from the server and the list
	await row(mailId, prefix + ' mail copy').hover();
	await row(mailId, prefix + ' mail copy').locator('[title="Delete"]').click();
	const confirmId = await component(app, {className: 'GO.view.ConfirmDialog'});
	await page.locator(`#${confirmId} button`).filter({hasText: 'Yes'}).first().click();
	await until(async () => (await serverTemplates(page, 'EmailTemplate')).length === 1, 'the copy deleted on the server');
	await until(async () => (await names(app, mailTable)).length === 0, 'and gone from the list')
});

test('e-mail template without a body: Add, Copy and Paste save (no "body: Invalid value")', async ({neuralLink, page}) => {
	test.setTimeout(90000); // three dialogs take longer than the 45 s default under load
	const {app, mailId, mailTable, tool, row} = await openDemo(page, neuralLink);

	await tool(mailId, 'add').click();
	let d = await dialog(app, page, 'GO.emailtemplate.TemplateDialog');
	await (await d.field('name')).fill(prefix + ' empty');
	await (await d.field('subject')).fill('No body');
	await d.save.click();
	await closed(app, d.id);
	await until(async () => (await names(app, mailTable)).length === 1, 'the new template in the list');

	await row(mailId, prefix + ' empty').hover();
	await row(mailId, prefix + ' empty').locator('[title="Copy"]').click();
	await expect(page.getByText(`'${prefix} empty' copied`)).toBeVisible();

	await tool(mailId, 'content_paste').click();
	d = await dialog(app, page, 'GO.emailtemplate.TemplateDialog');
	await (await d.field('name')).fill(prefix + ' empty copy');
	await d.save.click();
	await closed(app, d.id);

	await until(async () => (await names(app, mailTable)).length === 2, 'the pasted template in the list');
	const both = await serverTemplates(page, 'EmailTemplate', ['subject', 'body']);
	expect(both.map(t => [t.name, t.subject, t.body])).toEqual([[prefix + ' empty', 'No body', ''], [prefix + ' empty copy', 'No body', '']])
});

test('PDF template: Add with the classic page settings and a content block, stays open after Save; edited from the list', async ({neuralLink, page}) => {
	test.setTimeout(90000); // two dialogs take longer than the 45 s default under load
	const {app, pdfId, pdfTable, tool, row} = await openDemo(page, neuralLink);

	await tool(pdfId, 'add').click();
	let d = await dialog(app, page, 'GO.pdftemplate.TemplateDialog');

	// the classic values of a new template
	for (const [name, value] of [['marginTop', '10'], ['footerY', '-10'], ['fontSize', '10']]) {
		await expect(await d.field(name)).toHaveValue(value)
	}
	await (await d.field('name')).fill(prefix + ' pdf');

	// Content blocks: Add block, its content
	await page.locator(`#${d.id} .neo-tab-header-button`).filter({hasText: 'Content blocks'}).click();
	await page.locator(`#${d.id} .go-pdftemplate-add-block`).click();
	const block = page.locator(`#${d.id} .go-pdftemplate-block`);
	await expect(block).toHaveCount(1);
	await block.locator('textarea').fill('<p>{{invoice.number}}</p>');

	// Save keeps the dialog open and says so
	await d.save.click();
	await expect(page.getByText('Saved successfully')).toBeVisible();
	await until(async () => (await serverTemplates(page, 'PdfTemplate')).length === 1, 'the template on the server');
	expect(await app.queryComponent({id: d.id}, ['id'])).toHaveLength(1);

	const [saved] = await serverTemplates(page, 'PdfTemplate', ['pageSize', 'measureUnit', 'marginTop', 'blocks']);
	expect([saved.pageSize, saved.measureUnit, saved.marginTop]).toEqual(['A4', 'mm', 10]);
	expect(saved.blocks.map(b => [b.content, b.align, b.type, b.x])).toEqual([['<p>{{invoice.number}}</p>', 'L', 'html', null]]);

	await page.locator(`#${d.id} button`).filter({hasText: 'Cancel'}).first().click();
	await closed(app, d.id);
	await until(async () => JSON.stringify(await names(app, pdfTable)) === JSON.stringify([prefix + ' pdf']), 'the template in the list');

	// a double click edits it: renamed on the server
	await row(pdfId, prefix + ' pdf').dblclick();
	d = await dialog(app, page, 'GO.pdftemplate.TemplateDialog');
	await expect(await d.field('name')).toHaveValue(prefix + ' pdf');
	await (await d.field('name')).fill(prefix + ' pdf 2');
	await d.save.click();
	await until(async () => (await serverTemplates(page, 'PdfTemplate'))[0]?.name === prefix + ' pdf 2', 'renamed on the server');
	expect((await serverTemplates(page, 'PdfTemplate', ['blocks']))[0].blocks).toHaveLength(1)
});
