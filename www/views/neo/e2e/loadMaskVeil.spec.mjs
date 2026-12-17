import {attachPageSharedAppWorker} from '../node_modules/neo.mjs/test/playwright/sharedWorkerAppWorker.mjs';
import {cleanUp, component, expect, jmap, login, openModule, test, until} from './neuralLink.mjs';

// Load masks look like the classic client: a translucent veil over the content (still visible, no clicks) with the
// text in a centred box. Saves a note dialog against a slowed Note/set and checks the veil, the text and that a click
// on the form lands on the mask, in the light and the dark theme. NEO_SCREENSHOTS=<folder> saves both.
const name = `e2e mask veil ${Date.now()}`;

test.afterEach(async ({page}) => {
	await cleanUp(page, 'Note', 'name', name)
});

/**
 * @summary Makes the App worker's Note/set calls wait `ms`; 0: no wait
 */
async function slowNoteSet(worker, origin, ms) {
	await worker.evaluate(async ({origin, ms}) => {
		const {default: client} = await import(origin + '/views/neo/src/jmap/Client.mjs');

		client.e2eCall ??= client.call;
		delete client.call;

		if (ms) {
			client.call = function (method, ...rest) {
				const call = () => client.e2eCall.call(this, method, ...rest);
				return method === 'Note/set' ? new Promise(resolve => setTimeout(resolve, ms)).then(call) : call()
			}
		}
	}, {origin, ms})
}

test('a saving dialog: veil, "Saving..." box, clicks blocked (light and dark)', async ({neuralLink, page, browser, baseURL}) => {
	test.setTimeout(120000);
	await login(page);

	const origin = new URL(baseURL).origin,
		  app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker'),
		  [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 30}, limit: 1}, 'q']]);

	await app.callMethod(viewId, 'initialLoad.then');
	await app.callMethod(await component(app, {reference: 'noteBookList'}, {rootId: viewId}), 'setCheckedIds', [[String(bookId)]]);

	try {
		await slowNoteSet(worker, origin, 4000);

		for (const theme of ['light', 'dark']) {
			await page.evaluate(dark => document.body.classList.toggle('dark', dark), theme === 'dark');
			await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

			const dialogId = await component(app, {className: 'GO.notes.view.NoteDialog'}),
				  formId   = await component(app, {reference: 'form'}, {rootId: dialogId}),
				  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
				  mask     = page.locator(`#${dialogId} .neo-load-mask`);

			await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'the dialog ready');
			await app.callMethod(formId, 'setValues', [{name: `${name} ${theme}`}]);
			await page.locator('#' + saveId).click();

			await expect(mask).toBeVisible({timeout: 5000});
			await expect(mask.locator('.neo-loading-message')).toHaveText('Saving...');

			const look = await page.evaluate(({dialogId, formId}) => {
				const maskEl = document.querySelector(`#${dialogId} .neo-load-mask`),
					  box    = maskEl.querySelector('.neo-load-mask-body'),
					  field  = document.querySelector(`#${formId} input`).getBoundingClientRect(),
					  hit    = document.elementFromPoint(field.left + field.width / 2, field.top + field.height / 2),
					  m      = maskEl.getBoundingClientRect(),
					  b      = box.getBoundingClientRect();

				return {
					veil    : getComputedStyle(maskEl).backgroundColor,
					boxColor: getComputedStyle(box).backgroundColor,
					blocked : !!hit?.closest('.neo-load-mask'),
					centred : [b.left + b.width / 2 - m.left - m.width / 2, b.top + b.height / 2 - m.top - m.height / 2]
				}
			}, {dialogId, formId});

			process.env.NEO_SCREENSHOTS && await page.locator('#' + dialogId).screenshot({path: `${process.env.NEO_SCREENSHOTS}/load-mask-${theme}.png`});

			// translucent: the form shows through; the box is opaque
			expect(look.veil).toMatch(/^(rgba|color)\(.*(\/ 0\.\d+|, 0\.\d+)\)$/);
			expect(look.boxColor).toMatch(/^rgb\(/);
			expect(look.blocked).toBe(true);
			expect(look.centred.every(offset => Math.abs(offset) < 2)).toBe(true);

			// the save ends: the mask goes, the dialog closes
			await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the dialog to close after save', 20000);
		}
	} finally {
		await slowNoteSet(worker, origin, 0);
		await page.evaluate(() => document.body.classList.remove('dark'))
	}
});
