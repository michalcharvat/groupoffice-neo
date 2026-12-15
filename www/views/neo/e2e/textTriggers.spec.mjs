import {attachPageSharedAppWorker} from '../node_modules/neo.mjs/test/playwright/sharedWorkerAppWorker.mjs';
import {component, credentials, expect, openModule, test, until} from './neuralLink.mjs';

// Triggers added by a module's onTextField hook (src/form/textTriggers.mjs, as sf/aiassistant's dictation mic): the
// App worker registers a module before the login whose hook adds a mic trigger to every text field and text area with
// a plain `field.triggers = [...]`. In the contact dialog the mic shows top right in the Notes text area (classic
// FieldDictation 'tr-tr'), also once it grows, and on the one line fields beside their own triggers; hiding a mic
// reaches the DOM (before the fix every later trigger update failed with "createDeltas() must be called for the same
// node", and a text area nested into itself). NEO_SCREENSHOTS=<folder> saves the Notes field light and dark.

/**
 * Logs in after registering the module 'e2etriggers' in the App worker
 * @param {import('@playwright/test').Browser} browser
 * @param {import('@playwright/test').Page} page
 * @param {{username: String, password: String}} login
 */
async function loginWithMic(browser, page, {username, password}) {
	await page.goto('/');
	await page.locator('input[name=username]').waitFor();

	const worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

	await worker.evaluate(async origin => {
		const {default: registry} = await import(origin + '/views/neo/src/ModuleRegistry.mjs'),
			  {default: Trigger}  = await import(origin + '/views/neo/node_modules/neo.mjs/src/form/field/trigger/Base.mjs');

		class E2EMic extends Trigger {
			static config = {className: 'E2E.textTriggers.Mic', type: 'e2eMic', iconCls: 'fa fa-microphone', weight: 40}
		}
		Neo.setupClass(E2EMic);

		registry.register({
			package    : 'community',
			name       : 'e2etriggers',
			onTextField: field => {
				field.triggers = [...field.triggers || [], E2EMic]
			}
		})
	}, new URL(page.url()).origin);

	await page.locator('input[name=username]').fill(username);
	await page.locator('input[name=password]').fill(password);
	await page.locator('input[name=password]').press('Enter');
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

	return worker
}

/**
 * The rectangles of a text area, its box and its mic
 * @param {import('@playwright/test').Page} page
 * @param {String} fieldId
 */
function measure(page, fieldId) {
	return page.evaluate(id => {
		const field = document.getElementById(id),
			  rect  = el => el && el.getBoundingClientRect().toJSON();

		return {
			// the textarea is not inside itself and is the wrapper's direct child
			nested : !!field.querySelector('textarea textarea'),
			box    : rect(field.querySelector('.neo-input-wrapper')),
			input  : rect(field.querySelector('.neo-input-wrapper > textarea')),
			mic    : rect(field.querySelector('.neo-input-wrapper > [id$="-trigger-e2eMic"]'))
		}
	}, fieldId)
}

for (const [role, prefix, locale] of [['admin', 'admin_', 'en-US'], ['user', '', 'en-GB']]) test.describe(role, () => {
	test.use({locale});

	test(`${role}: triggers from onTextField on a text area and a combo, also after updates and auto-grow`, async ({browser, page, neuralLink}) => {
		const errors = [];

		page.on('console', msg => msg.type() === 'error' && errors.push(msg.text()));

		const worker = await loginWithMic(browser, page, credentials(prefix));

		try {
			const app    = await neuralLink.connectToApp('go'),
				  viewId = await openModule(app, 'addressbook');

			await app.callMethod(viewId, 'openDialog', [null, {isOrganization: false}]);

			const dialogId = await component(app, {className: 'GO.addressbook.view.ContactDialog'}),
				  notesId  = await component(app, {name: 'notes'}, {rootId: dialogId});

			// the dialog's Notes card
			await page.locator(`#${dialogId} .neo-tab-header-button`, {hasText: 'Notes'}).click();
			await expect(page.locator(`#${notesId} textarea`)).toBeVisible();

			let m = await measure(page, notesId);
			expect(m.nested).toBe(false);
			expect(m.mic).toBeTruthy();
			// top right: on the first line, at the right edge of the box, right of the text
			expect(m.mic.top - m.box.top).toBeLessThan(12);
			expect(m.box.right - m.mic.right).toBeLessThan(12);
			expect(m.mic.left).toBeGreaterThanOrEqual(m.input.right - 1);

			if (process.env.NEO_SCREENSHOTS) {
				for (const dark of [false, true]) {
					await page.evaluate(dark => document.body.classList.toggle('dark', dark), dark);
					await page.locator('#' + notesId).screenshot({path: `${process.env.NEO_SCREENSHOTS}/textarea-trigger-${role}-${dark ? 'dark' : 'light'}.png`})
				}
				await page.evaluate(() => document.body.classList.remove('dark'))
			}

			// auto-grow: the text area grows with its text, the mic stays top right
			await app.setProperties(notesId, {autoGrow: true});
			const before = m.input.height;
			await page.locator(`#${notesId} textarea`).fill(Array.from({length: 60}, (_, i) => 'line ' + i).join('\n'));
			m = await until(async () => {
				const now = await measure(page, notesId);
				return now.input.height > before + 40 && now
			}, 'the text area to grow (the card is tall: 60 lines)');
			expect(m.mic.top - m.box.top).toBeLessThan(12);
			expect(m.box.right - m.mic.right).toBeLessThan(12);
			expect((await app.getComponent(notesId, ['value'])).value).toContain('line 59');

			// a one line field: the mic beside the combo's own triggers; its own update reaches the DOM (it had the
			// field's reference vnode before: "createDeltas() must be called for the same node"). Hidden and shown again.
			const comboId = await component(app, {reference: 'addressBookField'}, {rootId: dialogId});
			await page.locator(`#${dialogId} .neo-tab-header-button`).first().click();
			await expect(page.locator(`#${comboId}-trigger-e2eMic`)).toBeVisible();
			await app.setProperties(`${comboId}-trigger-e2eMic`, {hidden: true});
			await expect(page.locator(`#${comboId}-trigger-e2eMic`)).toBeHidden();
			// shown again by set() (neo shows a hidden component by show(), core textTriggers.mjs makes it an update)
			// and by an assignment, as a module's trigger does
			await app.setProperties(`${comboId}-trigger-e2eMic`, {hidden: false});
			await expect(page.locator(`#${comboId}-trigger-e2eMic`)).toBeVisible();
			const assign = hidden => worker.evaluate(([id, hidden]) => {Neo.getComponent(id).hidden = hidden}, [`${comboId}-trigger-e2eMic`, hidden]);
			await assign(true);
			await expect(page.locator(`#${comboId}-trigger-e2eMic`)).toBeHidden();
			await assign(false);
			await expect(page.locator(`#${comboId}-trigger-e2eMic`)).toBeVisible();

			await app.callMethod(dialogId, 'close');
			expect(errors.filter(e => /createDeltas|Maximum call stack/.test(e))).toEqual([])
		} finally {
			await Promise.race([worker.evaluate(async origin => {
				(await import(origin + '/views/neo/src/ModuleRegistry.mjs')).default.unregister('e2etriggers')
			}, new URL(page.url()).origin).catch(() => {}), new Promise(resolve => setTimeout(resolve, 3000))]);
			await worker.close?.()
		}
	})
})
