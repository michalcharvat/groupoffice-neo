import {component, credentials, expect, login, openMyAccount, openSystemSettings, test, until} from './neuralLink.mjs';
import {settingsReady} from './settingsHelpers.mjs';

// System settings and My account: the core cards first, then a separator line, then the modules' cards A-Z by the
// title the user sees (ModuleRegistry.loadSettingsPanels(), class go-settings-group-start on the first module card).
// Reads only.

/**
 * The card list of a settings dialog: [{text, separator}] per tab button, in order
 * @returns {Promise<Object[]>}
 */
async function cardList(page, app, dialogId) {
	const cardsId = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId});

	return page.locator(`#${cardsId} > .neo-tab-header-toolbar .neo-tab-header-button`).evaluateAll(buttons => buttons.map(button => ({
		text     : button.querySelector('.neo-button-text')?.textContent.trim() || '',
		separator: button.classList.contains('go-settings-group-start')
	})))
}

/**
 * One separator, after the first card, and the cards after it A-Z in the user's language
 */
function expectModulesSorted(list, language) {
	const at      = list.findIndex(card => card.separator),
		  modules = list.slice(at).map(card => card.text),
		  sorted  = [...modules].sort(new Intl.Collator(language).compare);

	expect(list.filter(card => card.separator).length, 'one separator').toBe(1);
	expect(at, 'core cards before the separator').toBeGreaterThan(0);
	expect(modules.length, 'module cards after it').toBeGreaterThan(1);
	expect(modules).toEqual(sorted)
}

test('System settings: core cards, a separator, the modules\' cards A-Z', async ({neuralLink, page}) => {
	test.setTimeout(120000);
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app);

	await settingsReady(app, dialogId);

	const list = await cardList(page, app, dialogId);

	// the core cards keep their fixed order: General first, Manage system tasks the last one before the separator
	expect(list[0].text).toBe('General');
	expect(list[list.findIndex(card => card.separator) - 1].text).toBe('Manage system tasks');
	expectModulesSorted(list, 'en')
});

test('My account: the modules\' cards A-Z under a separator', async ({neuralLink, page}) => {
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openMyAccount(app);

	const list = await until(async () => {
		const cards = await cardList(page, app, dialogId);
		return cards.some(card => card.separator) && cards
	}, 'the modules\' cards');

	expect(list[list.findIndex(card => card.separator) - 1].text).toBe('Groups');
	expectModulesSorted(list, 'en')
});
