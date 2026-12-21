import {component, expect, jmap, until} from './neuralLink.mjs';

// Helpers of the System settings specs (systemSettingsCore, systemSettingsLists)

/**
 * The core module: id and settings
 * @param {Object} page
 * @returns {Promise<{id: String, settings: Object}>}
 */
export async function coreModule(page) {
	const [, [, {list: [core]}]] = await jmap(page, [['Module/query', {filter: {name: 'core', package: 'core'}}, 'q'],
		['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'settings']}, 'g']]);

	return core
}

/**
 * Sets core settings back
 * @param {Object} page
 * @param {Object} settings
 */
export async function setCoreSettings(page, settings) {
	const {id} = await coreModule(page);

	const [[, {notUpdated}]] = await jmap(page, [['Module/set', {update: {[id]: {settings}}}, 's']]);

	expect(notUpdated, 'core settings put back').toBeFalsy()
}

/**
 * Waits until System settings loaded its shown card (the Save button is enabled then)
 * @param {Object} app
 * @param {String} dialogId
 * @param {Number} [timeout=30000]
 */
export async function settingsReady(app, dialogId, timeout = 30000) {
	const saveId = await component(app, {reference: 'saveButton'}, {rootId: dialogId});

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'System settings loaded', timeout);
	return saveId
}

/**
 * Waits until the DOM under `id` had no change for 200 ms: a card that just loaded may still have its values on the way
 * to the inputs, and typing before they land is overwritten (users never type that fast)
 * @param {Object} page
 * @param {String} id
 */
export async function domQuiet(page, id) {
	await page.evaluate(id => new Promise(resolve => {
		let timer = setTimeout(done, 200);
		const observer = new MutationObserver(() => {clearTimeout(timer); timer = setTimeout(done, 200)});

		function done() {observer.disconnect(); resolve()}

		observer.observe(document.getElementById(id) || document.body, {childList: true, subtree: true, attributes: true, characterData: true})
	}), id)
}

/**
 * Clicks a card in the card list of System settings like a user and returns the id of its panel, once it loaded
 * @param {Object} page
 * @param {Object} app
 * @param {String} dialogId
 * @param {String} title the card's name in the list
 * @param {String} className the card panel's class
 * @returns {Promise<String>}
 */
export async function openCard(page, app, dialogId, title, className) {
	const cardsId = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId});

	await page.locator(`#${cardsId} > .neo-tab-header-toolbar`).getByText(title, {exact: true}).click();

	const panelId = await until(() => component(app, {className}, {rootId: dialogId}), 'the card ' + title),
		  cardId  = (await app.callMethod(panelId, 'up', [{className: 'GO.tab.DeferredCard'}]))?.id;

	// a card loads when it first shows (GO.tab.DeferredCard): its panel is published once loaded
	cardId && await until(async () => (await app.getComponent(cardId, ['panel'])).panel, 'the card ' + title + ' loaded');
	await domQuiet(page, dialogId);
	return panelId
}

/**
 * A dialog's button by its text
 * @param {Object} page
 * @param {String} dialogId
 * @param {String} text
 */
export function dialogButton(page, dialogId, text) {
	return page.locator(`#${dialogId} .go-dialog-buttons .neo-button`, {hasText: text})
}

/**
 * Is the component still there?
 * @param {Object} app
 * @param {String} id
 */
export async function exists(app, id) {
	return (await app.queryComponent({id}, ['id'])).length > 0
}
