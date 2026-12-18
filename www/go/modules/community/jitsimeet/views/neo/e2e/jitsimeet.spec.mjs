import {createHmac} from 'node:crypto';
import {component, credentials, expect, jmap, login, openModule, openSystemSettings, test, until} from 'go-neo-e2e';
import {openCard, settingsReady} from 'go-neo-e2e/settings';

// Jitsi Meet (docs/neo-test-coverage.md, card M07): its System settings card and the "Online meeting" button it adds
// to the calendar's event dialog. Each test puts the module settings back.

const DEFAULTS = {videoUri: 'https://meet.jit.si/', videoJwtEnabled: false, videoJwtAppId: '', videoJwtSecret: ''};

async function jitsi(page) {
	const [, [, {list: [module]}]] = await jmap(page, [['Module/query', {filter: {package: 'community', name: 'jitsimeet'}}, 'q'],
		['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'settings']}, 'g']]);

	return module
}

/**
 * The settings to put back after a test. Skips the test on an instance with JWT on: its secret is write only, so it
 * could not be put back.
 */
async function settingsBefore(page) {
	const {settings} = await jitsi(page);

	test.skip(!!settings.videoJwtEnabled, 'JWT is on here: its secret could not be restored');
	return {...DEFAULTS, videoUri: settings.videoUri || DEFAULTS.videoUri, videoJwtAppId: settings.videoJwtAppId || ''}
}

async function setSettings(page, settings) {
	const {id} = await jitsi(page),
		  [[, {notUpdated}]] = await jmap(page, [['Module/set', {update: {[id]: {settings}}}, 's']]);

	expect(notUpdated, 'jitsimeet settings').toBeFalsy()
}

test('jitsimeet: the System settings card loads and saves the server and the JWT settings, the secret is write only', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go'),
		  uri = `https://meet${Date.now()}.example/`;

	const before = await settingsBefore(page);

	await setSettings(page, {...DEFAULTS, videoUri: 'https://before.example/'});

	try {
		const dialogId = await openSystemSettings(app),
			  saveId   = await settingsReady(app, dialogId, 90000),
			  panelId  = await openCard(page, app, dialogId, 'Jitsi Meet', 'GO.community.jitsimeet.view.SystemSettingsPanel'),
			  field    = async name => page.locator(`#${await component(app, {name: 'settings.' + name}, {rootId: panelId})} input`);

		await expect(page).toHaveURL(/#systemsettings\/community-jitsimeet$/);
		// loaded from the server
		await expect(await field('videoUri')).toHaveValue('https://before.example/');

		await (await field('videoUri')).fill(uri);
		await page.locator('#' + await component(app, {name: 'settings.videoJwtEnabled'}, {rootId: panelId})).locator('.neo-checkbox-label').click();
		await (await field('videoJwtAppId')).fill('e2e-app');
		await (await field('videoJwtSecret')).fill('e2e-secret');
		await page.locator('#' + saveId).click();
		await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'System settings to close after save');

		const {settings} = await until(async () => {
			const module = await jitsi(page);
			return module.settings.videoUri === uri && module
		}, 'the saved server URL');

		expect(settings.videoJwtEnabled).toBe(true);
		expect(settings.videoJwtAppId).toBe('e2e-app');
		// the secret goes to the server, never back to the browser
		expect(settings.videoJwtSecret ?? null).toBeNull()
	} finally {
		await setSettings(page, before)
	}
});

test('jitsimeet: "Online meeting" in a new event sets the location to a room on the server, signed with a JWT when required', async ({neuralLink, page}) => {
	test.setTimeout(180000);
	await login(page, credentials('admin_'));

	const app = await neuralLink.connectToApp('go'),
		  uri = 'https://meet-e2e.example/';

	const before = await settingsBefore(page);

	await setSettings(page, {...DEFAULTS, videoUri: uri});

	try {
		const viewId = await openModule(app, 'calendar');

		await app.callMethod(viewId, 'initialLoad.then');

		/**
		 * Opens a new event, types a description, clicks the video button; returns location and description
		 */
		const meeting = async () => {
			await app.callMethod(viewId, 'onNew');

			const dialogId   = await component(app, {className: 'GO.community.calendar.EventDialog'}),
				  locationId = await component(app, {reference: 'locationField'}, {rootId: dialogId}),
				  descId     = await component(app, {name: 'description'}, {rootId: dialogId});

			await app.setProperties(descId, {value: 'Agenda'});
			const buttonId = await component(app, {icon: 'video_call'}, {rootId: dialogId});
			await page.locator('#' + buttonId).click();

			const location = await until(async () => (await app.getComponent(locationId, ['value'])).value, 'the meeting URL as location'),
				  {value: description} = await app.getComponent(descId, ['value']);

			await app.callMethod(dialogId, 'close');
			return {location, description}
		};

		// no JWT: the server URL and a random room
		const plain = await meeting();

		expect(plain.location).toMatch(new RegExp('^' + RegExp.escape(uri) + '[0-9a-f]{16}$'));
		// GOUI's join text after the existing description, with the URL
		expect(plain.description).toBe(`Agenda\n\n--------------------------------\nJoin the online meeting now:\n\n${plain.location}\n--------------------------------\n\n`);
		expect((await meeting()).location, 'a new room each time').not.toBe(plain.location);

		// with JWT: the room carries a token the server signed with the secret
		await setSettings(page, {videoJwtEnabled: true, videoJwtAppId: 'e2e-app', videoJwtSecret: 'e2e-secret'});

		const signed = (await meeting()).location,
			  [, room, jwt] = signed.match(new RegExp('^' + RegExp.escape(uri) + '([0-9a-f]{16})\\?jwt=(.+)$')),
			  [header, payload, signature] = jwt.split('.');

		expect(JSON.parse(Buffer.from(payload, 'base64url'))).toMatchObject({aud: 'e2e-app', iss: 'e2e-app', room, sub: 'meet-e2e.example'});
		expect(signature).toBe(createHmac('sha256', 'e2e-secret').update(header + '.' + payload).digest('base64url'))
	} finally {
		await setSettings(page, before)
	}
});
