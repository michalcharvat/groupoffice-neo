import {createHmac} from 'node:crypto';
import {apiSession, component, credentials, ensureModule, expect, login, openMyAccount, openSystemSettings, test, until} from 'go-neo-e2e';

// OTP authenticator in neo (FEATURES.md of this folder): the My account card (enable with the password prompt, the code
// checks, disable), the login step, the setup an administrator enforces for a group and its System settings card.
// Every test runs as a user of its own (made and deleted over the administrator's API), so a failed run never leaves
// OTP on a shared test user.

const prefix   = 'e2e-otp-' + Date.now() + '-',
	  password = 'E2e-Otp-Secret-' + Date.now();

let admin, otpModule;

test.beforeEach(async ({baseURL}) => {
	await ensureModule(baseURL, 'community', 'otp');
	admin = await apiSession(baseURL, credentials('admin_'));

	const [, [, {list: [module]}]] = await admin.call([['Module/query', {filter: {package: 'community', name: 'otp'}}, 'q'],
		['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'settings']}, 'g']]);

	otpModule = module
});

test.afterEach(async () => {
	try {
		// the module settings as they were, the users of this run gone
		await admin.call([['Module/set', {update: {[otpModule.id]: {settings: otpModule.settings}}}, 's']]);

		const [, [, {list}]] = await admin.call([['User/query', {filter: {text: prefix}}, 'q'],
			['User/get', {'#ids': {resultOf: 'q', name: 'User/query', path: '/ids'}, properties: ['id', 'username']}, 'g']]),
			  destroy = list.filter(user => user.username.startsWith(prefix)).map(user => user.id);

		destroy.length && await admin.call([['User/set', {destroy}, 'd']])
	} finally {
		await admin.dispose()
	}
});

/**
 * A user of this test
 * @returns {Promise<{id: String, username: String, password: String, groupId: String}>}
 */
async function makeUser(name) {
	const username = prefix + name,
		  [[, {created, notCreated}]] = await admin.call([['User/set', {create: {u: {username, displayName: username,
			  email: username + '@example.com', password}}}, 's']]);

	expect(notCreated, 'the test user').toBeFalsy();
	return {id: created.u.id, username, password, groupId: created.u.personalGroup.id}
}

/**
 * The RFC 6238 code of an authenticator app (SHA-1, 6 digits, 30 s)
 * @param {String} secret base32
 * @param {Number} [at] ms
 */
function totp(secret, at = Date.now()) {
	const bits = [...secret.replace(/=+$/, '').toUpperCase()].map(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join(''),
		  key  = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))),
		  counter = Buffer.alloc(8);

	counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));

	const hmac   = createHmac('sha1', key).update(counter).digest(),
		  offset = hmac[19] & 15;

	return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1e6).padStart(6, '0')
}

/** A six digit code that is not the current one */
// a code outside the window the server accepts (the slices around now)
const wrongCode = secret => {
	const now      = Date.now(),
		  accepted = [-60000, -30000, 0, 30000, 60000].map(offset => totp(secret, now + offset));
	return ['000000', '000001', '000002', '000003', '000004', '000005'].find(code => !accepted.includes(code))
};

/**
 * The otp state of a user, read by the administrator
 * @param {String} id
 */
async function otpOf(id) {
	const [[, {list: [user]}]] = await admin.call([['User/get', {ids: [id], properties: ['id', 'otp']}, 'g']]);
	return user.otp
}

/**
 * Answers the password prompt
 * @returns {Promise<String>} the prompt's id
 */
async function answerPrompt(page, app, value, message) {
	const promptId = await until(() => component(app, {className: 'GO.PasswordPrompt'}), 'the password prompt');

	message && await expect(page.locator('#' + promptId)).toContainText(message);
	await page.locator(`#${promptId} input[type=password]`).fill(value);
	await page.locator(`#${promptId} input[type=password]`).press('Enter');
	await until(async () => !(await app.queryComponent({id: promptId}, ['id'])).length, 'the prompt to close');
	return promptId
}

/**
 * The verify field of the open EnableAuthenticatorDialog: fills it and saves by Enter
 */
async function verify(page, app, dialogId, code) {
	const fieldId = await component(app, {reference: 'verify'}, {rootId: dialogId});

	await page.locator(`#${fieldId} input`).fill(code);
	await page.locator(`#${fieldId} input`).press('Enter');
	return fieldId
}

test('My account: enable asks the password (again when wrong), checks the code, disable asks it too', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	const user = await makeUser('account');

	await login(page, user);

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openMyAccount(app),
		  cardsId  = await component(app, {className: 'GO.tab.SettingsCards'}, {rootId: dialogId});

	await page.locator(`#${cardsId} > .neo-tab-header-toolbar`).getByText('Two Factor Authentication', {exact: true}).click();

	const panelId = await until(() => component(app, {className: 'GO.community.otp.view.OtpSettingsPanel'}, {rootId: dialogId}), 'the OTP card'),
		  panel   = page.locator('#' + panelId);

	await expect(panel.getByText('Disable OTP Authenticator')).toBeHidden();
	await panel.getByText('Enable OTP Authenticator', {exact: true}).click();

	// a plain user gives the password first; a wrong one is asked again with a remark
	await answerPrompt(page, app, 'wrong-' + Date.now(), 'Provide your current password before you can enable OTP Authenticator.');
	await answerPrompt(page, app, password, 'The password was incorrect.');

	const enableId = await until(() => component(app, {className: 'GO.community.otp.view.EnableAuthenticatorDialog'}), 'the enable dialog'),
		  enable   = page.locator('#' + enableId),
		  secret   = (await app.getComponent(await component(app, {name: 'secret'}, {rootId: enableId}), ['value'])).value;

	expect(secret).toMatch(/^[A-Z2-7]{32}$/);
	await expect(enable.locator('.go-otp-qr img')).toHaveAttribute('src', /blob=community%2Fotp%2Fqr&_dc=/);
	// not enforced: no administrator remark, "Setup later" at once
	await expect(enable.locator('.go-otp-info')).toBeHidden();
	expect((await app.getComponent(await component(app, {reference: 'laterButton'}, {rootId: enableId}), ['disabled'])).disabled).toBe(false);

	// the code is required, a wrong one refused, the right one (pasted with a space) enables OTP
	await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: enableId})).click();
	await expect(enable.getByText('Code is required', {exact: true})).toBeVisible();

	await verify(page, app, enableId, wrongCode(secret));
	await expect(enable.getByText('Invalid code', {exact: true})).toBeVisible({timeout: 20000});
	expect((await otpOf(user.id))?.isEnabled ?? false, 'still off after a wrong code').toBe(false);

	const code = totp(secret);
	await verify(page, app, enableId, code.slice(0, 3) + ' ' + code.slice(3));
	await until(async () => !(await app.queryComponent({id: enableId}, ['id'])).length, 'the enable dialog to close');
	await until(async () => (await otpOf(user.id))?.isEnabled === true, 'OTP enabled on the server');
	await expect(panel.getByText('Disable OTP Authenticator', {exact: true})).toBeVisible();
	await expect(panel.getByText('Enable OTP Authenticator', {exact: true})).toBeHidden();

	// disable: the password again, then OTP is gone and the card says so
	await panel.getByText('Disable OTP Authenticator', {exact: true}).click();
	await answerPrompt(page, app, password, 'When disabling OTP Authenticator this step will be removed from the login process.');
	await expect(page.locator('.neo-toast').getByText('OTP Authenticator disabled')).toBeVisible();
	await until(async () => !(await otpOf(user.id))?.isEnabled, 'OTP off on the server');
	await expect(panel.getByText('Enable OTP Authenticator', {exact: true})).toBeVisible()
});

test('Login: a user with OTP is asked for the code; a wrong one is refused, a spaced one signs in', async ({baseURL, neuralLink, page}) => {
	const user    = await makeUser('login'),
		  session = await apiSession(baseURL, user);
	let secret;

	try {
		// OTP on over the API, as the card does it
		const [[, {updated}]] = await session.call([['User/set', {update: {[user.id]: {otp: {requestSecret: true}, currentPassword: password}}}, 's']]);

		secret = updated[user.id].otp.secret;
		const [[, {notUpdated}]] = await session.call([['User/set', {update: {[user.id]: {otp: {secret, verify: totp(secret)}}}}, 's']]);
		expect(notUpdated).toBeFalsy()
	} finally {
		await session.dispose()
	}

	await page.goto('/');
	await page.locator('input[name=username]').fill(user.username);
	await page.locator('input[name=password]').fill(password);
	await page.locator('input[name=password]').press('Enter');

	const app     = await neuralLink.connectToApp('go'),
		  panelId = await until(() => component(app, {className: 'GO.community.otp.view.OtpLoginPanel'}), 'the OTP login step'),
		  panel   = page.locator('#' + panelId),
		  codeId  = await component(app, {name: 'otp_code'}, {rootId: panelId});

	await expect(panel).toContainText('Get the code from the OTP Authenticator app on your mobile device and fill it in below.');

	// empty: the field is required; a wrong code: the server refuses it
	await panel.getByText('Next', {exact: true}).click();
	await until(async () => !!(await app.getComponent(codeId, ['error'])).error, 'the code required');
	await page.locator(`#${codeId} input`).fill(wrongCode(secret));
	await page.locator(`#${codeId} input`).press('Enter');
	await until(async () => (await app.getComponent(codeId, ['error'])).error === 'Invalid code', 'Invalid code');

	const code = totp(secret);
	await page.locator(`#${codeId} input`).fill(code.slice(0, 3) + ' ' + code.slice(3));
	await page.locator(`#${codeId} input`).press('Enter');
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000})
});

test('Enforced for a group, with a count down: the setup asks the password and "Setup later" waits', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	const user = await makeUser('later');

	await admin.call([['Module/set', {update: {[otpModule.id]: {settings: {enforceForGroupId: user.groupId, block: false, countDown: 3}}}}, 's']]);
	await login(page, user);

	const app = await neuralLink.connectToApp('go');

	// the password first (the prompt can't be cancelled while a count down runs)
	await answerPrompt(page, app, password, 'Your system administrator requires you to setup two factor authentication.');

	const dialogId = await until(() => component(app, {className: 'GO.community.otp.view.EnableAuthenticatorDialog'}), 'the enforced setup'),
		  laterId  = await component(app, {reference: 'laterButton'}, {rootId: dialogId});

	await expect(page.locator(`#${dialogId} .go-otp-info`)).toContainText('Your system administrator requires you to setup two factor authentication');
	expect((await app.getComponent(laterId, ['disabled', 'text']))).toMatchObject({disabled: true, text: expect.stringMatching(/^Setup later \(\d\)$/)});

	// Escape does nothing while "Setup later" waits
	await page.keyboard.press('Escape');
	expect((await app.queryComponent({id: dialogId}, ['id'])).length).toBe(1);

	await until(async () => (await app.getComponent(laterId, ['disabled', 'text'])).disabled === false, 'the count down to end', 10000);
	expect((await app.getComponent(laterId, ['text'])).text).toBe('Setup later');
	await page.locator('#' + laterId).click();
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'Setup later to close it');
	expect((await otpOf(user.id))?.isEnabled ?? false).toBe(false)
});

test('Enforced and blocking: no "Setup later", no Escape; a right code finishes the setup', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	const user = await makeUser('block');

	await admin.call([['Module/set', {update: {[otpModule.id]: {settings: {enforceForGroupId: user.groupId, block: true, countDown: 0}}}}, 's']]);
	await login(page, user);

	const app = await neuralLink.connectToApp('go');

	await answerPrompt(page, app, password);

	const dialogId = await until(() => component(app, {className: 'GO.community.otp.view.EnableAuthenticatorDialog'}), 'the enforced setup');

	expect((await app.getComponent(await component(app, {reference: 'laterButton'}, {rootId: dialogId}), ['hidden'])).hidden).toBe(true);
	await page.keyboard.press('Escape');
	expect((await app.queryComponent({id: dialogId}, ['id'])).length).toBe(1);

	const secret = (await app.getComponent(await component(app, {name: 'secret'}, {rootId: dialogId}), ['value'])).value;

	await verify(page, app, dialogId, totp(secret));
	await until(async () => !(await app.queryComponent({id: dialogId}, ['id'])).length, 'the setup to close');
	await until(async () => (await otpOf(user.id))?.isEnabled === true, 'OTP enabled on the server')
});

test('System settings: the enforced group, "Block" switches the count down off, saved to the module', async ({neuralLink, page}) => {
	test.setTimeout(90000);
	await login(page, credentials('admin_'));

	const app      = await neuralLink.connectToApp('go'),
		  dialogId = await openSystemSettings(app, 'community-otp'),
		  panelId  = await until(() => component(app, {className: 'GO.community.otp.view.SystemSettingsPanel'}, {rootId: dialogId}), 'the OTP card'),
		  panel    = page.locator('#' + panelId),
		  saveId   = await component(app, {reference: 'saveButton'}, {rootId: dialogId}),
		  countId  = await component(app, {name: 'settings.countDown'}, {rootId: panelId}),
		  user     = await makeUser('group');

	await until(async () => (await app.getComponent(saveId, ['disabled'])).disabled === false, 'System settings loaded', 30000);

	const blockId = await component(app, {name: 'settings.block'}, {rootId: panelId}),
		  block   = page.locator(`#${blockId} .neo-checkbox-label`),
		  blocked = (await app.getComponent(blockId, ['checked'])).checked;

	await expect(block).toHaveText('Block Group-Office usage until setup is done');

	// block on: no count down
	blocked && await block.click();
	await until(async () => (await app.getComponent(countId, ['disabled'])).disabled === false, 'the count down usable without block');
	await page.locator(`#${countId} input`).fill('7');
	await block.click();
	await until(async () => (await app.getComponent(countId, ['disabled'])).disabled === true, 'the count down off with block');

	// the user's personal group as the enforced one: the combo finds it by name
	const groupId = await component(app, {name: 'settings.enforceForGroupId'}, {rootId: panelId});
	await page.locator(`#${groupId} input`).fill(user.username);
	await page.locator('.neo-list-item:visible', {hasText: user.username}).first().click();
	await until(async () => String((await app.getComponent(groupId, ['value'])).value?.id ?? (await app.getComponent(groupId, ['value'])).value) === String(user.groupId), 'the group picked');

	await page.locator('#' + saveId).click();
	await until(async () => {
		const [[, {list: [module]}]] = await admin.call([['Module/get', {ids: [otpModule.id], properties: ['settings']}, 'g']]);
		return String(module.settings.enforceForGroupId) === String(user.groupId) && module.settings.block === true
	}, 'the settings saved')
});
