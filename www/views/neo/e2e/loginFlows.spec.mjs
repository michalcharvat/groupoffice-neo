import {apiSession, component, credentials, expect, test, until} from './neuralLink.mjs';

// The login screen (GO.view.LoginView, go.login.*) as a user meets it: a wrong password, "Forgot login credentials?"
// with the recovery mail (shared mailpit of the go-cards instances) and its link, an invalid link, and the forced
// password change step (GO.login.ForcePasswordChangePanel). Each test makes its own user and deletes it.
const MAILPIT = process.env.NEO_MAILPIT || 'http://localhost:8025';

/**
 * A fresh user over the admin API; `dispose()` deletes it
 * @param {String} baseURL
 * @param {Object} [props] more User properties
 * @returns {Promise<{id: String, username: String, email: String, password: String, admin: Object, dispose: Function}>}
 */
async function makeUser(baseURL, props = {}) {
	const admin    = await apiSession(baseURL, credentials('admin_')),
		  stamp    = Date.now(),
		  username = 'e2e-c07-' + stamp,
		  email    = username + '@example.localhost',
		  password = 'Pw-c07-' + stamp,
		  [[, {created, notCreated}]] = await admin.call([['User/set', {create: {u: {
			  username, displayName: 'E2E C07 ' + stamp, email, recoveryEmail: email, password, ...props}}}, 's']]);

	expect(notCreated, 'user created').toBeFalsy();

	return {
		id: created.u.id, username, email, password, admin,
		async dispose() {
			try {
				const [[, {destroyed}]] = await admin.call([['User/set', {destroy: [created.u.id]}, 'd']]);
				expect(destroyed?.map(String), 'user deleted').toContain(String(created.u.id))
			} finally {
				await admin.dispose()
			}
		}
	}
}

/**
 * The login view (GO.view.LoginView) of the page
 * @param {Object} neuralLink
 * @returns {Promise<{app: Object, viewId: String, ref: Function}>}
 */
async function loginView(neuralLink, page) {
	// attached: a recovery link shows its own card, the login card stays in the DOM hidden
	await page.locator('input[name=username]').waitFor({state: 'attached', timeout: 30000});

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await component(app, {className: 'GO.view.LoginView'}),
		  ref    = reference => component(app, {reference}, {rootId: viewId});

	return {app, viewId, ref}
}

const text = async (app, id) => (await app.getComponent(id, ['text'])).text;

test('a wrong password is refused with the server\'s message, the right one logs in', async ({neuralLink, page, baseURL}) => {
	const user = await makeUser(baseURL);

	try {
		await page.goto('/');
		const {app, ref} = await loginView(neuralLink, page),
			  errorId    = await ref('error');

		await page.locator('input[name=username]').fill(user.username);
		await page.locator('input[name=password]').fill(user.password + 'x');
		await page.locator('input[name=password]').press('Enter');
		await until(async () => !(await app.getComponent(errorId, ['hidden'])).hidden, 'the error shows');
		expect(await text(app, errorId)).toBeTruthy();
		await expect(page.locator('.go-header-avatar')).toHaveCount(0);

		await page.locator('input[name=password]').fill(user.password);
		await page.locator('input[name=password]').press('Enter');
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000})
	} finally {
		await user.dispose()
	}
});

test('forgot credentials: the recovery mail\'s link sets a new password, a bad link and a mismatch are refused', async ({neuralLink, page, baseURL}) => {
	test.setTimeout(120000);
	const user = await makeUser(baseURL), mailIds = [];

	try {
		await page.goto('/');
		let {app, ref} = await loginView(neuralLink, page);

		// the forgot card, "Back" and again
		await page.locator('.go-login-forgot').click();
		await until(async () => await text(app, await ref('title')) === 'Forgot login credentials?', 'the forgot card');
		await page.getByRole('button', {name: 'Back'}).first().click();
		await until(async () => await text(app, await ref('title')) === 'Login required', 'back on the login card');
		await page.locator('.go-login-forgot').click();

		await page.locator('input[name=email]').fill(user.email);
		await page.locator('input[name=email]').press('Enter');
		const forgotMessage = await ref('forgotMessage');
		await until(async () => /An e-mail with instructions has been sent/.test(await text(app, forgotMessage)), 'the sent message');

		// the mail arrives at the user's address with the link
		const {hash, url} = await until(async () => {
			const search = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent('to:' + user.email)}`)).json(),
				  id     = search.messages?.[0]?.ID;

			if (!id) {
				return null
			}

			mailIds.push(id);
			const message = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json(),
				  match   = message.Text.match(/(\S*)#recover\/([a-f0-9]{40})/);
			return match && {url: match[1], hash: match[2]}
		}, 'the recovery mail', 60000);
		// the link opens GroupOffice (the host is the instance's configured URL, a clone's on go-cards)
		expect(url).toMatch(/^https?:\/\/[^/]+\/(.*\/)?$/);

		// the real link names the user; differing passwords are refused, then the new one is saved
		await page.goto('/#recover/' + hash + '-');
		await page.reload();
		({app, ref} = await loginView(neuralLink, page));
		const userId = await ref('recoverUser');
		await until(async () => (await text(app, userId)).includes(user.username), 'the recovering user shows');

		const newPassword = user.password + '-new',
			  message     = await ref('recoverMessage');
		await page.locator('input[name=newPassword]').fill(newPassword);
		await page.locator('input[name=confirmPassword]').fill(newPassword + 'x');
		await page.locator('input[name=confirmPassword]').press('Enter');
		await until(async () => await text(app, message) === "The passwords didn't match", 'the mismatch message');

		await page.locator('input[name=confirmPassword]').fill(newPassword);
		await page.locator('input[name=confirmPassword]').press('Enter');
		await until(async () => await text(app, message) === 'Your password was changed successfully', 'the success message');

		// Back: the login card; the server takes the new password, the old one no longer
		await page.getByRole('button', {name: 'Back'}).last().click();
		await until(async () => await text(app, await ref('title')) === 'Login required', 'back on the login card');
		const post = password => fetch(new URL('/api/auth.php', baseURL), {method: 'POST', headers: {'Content-Type': 'application/json'},
			body: JSON.stringify({username: user.username, password})});
		expect((await post(user.password)).status, 'old password refused').toBe(401);
		expect((await post(newPassword)).status, 'new password accepted').toBe(201);

		// last: every invalid hash counts against the server's 'recover' throttle (back-off after repeated failures)
		// an invalid link: no fields, the message
		await page.goto('/#recover/' + 'f'.repeat(40));
		await page.reload();
		({app, ref} = await loginView(neuralLink, page));
		const recoverMessage = await ref('recoverMessage');
		await until(async () => await text(app, recoverMessage) === 'This password recovery link is invalid', 'the invalid link message');
		expect((await app.getComponent(await ref('recoverButton'), ['hidden'])).hidden).toBe(true)
	} finally {
		await user.dispose();
		await Promise.all(mailIds.map(id => fetch(`${MAILPIT}/api/v1/messages`, {method: 'DELETE',
			headers: {'Content-Type': 'application/json'}, body: JSON.stringify({IDs: [id]})}).catch(() => {})))
	}
});

test('a forced password change asks a new password after login, a mismatch first', async ({neuralLink, page, baseURL}) => {
	const user = await makeUser(baseURL, {forcePasswordChange: true});

	try {
		await page.goto('/');
		const {app, ref} = await loginView(neuralLink, page);

		await page.locator('input[name=username]').fill(user.username);
		await page.locator('input[name=password]').fill(user.password);
		await page.locator('input[name=password]').press('Enter');

		const panelId = await component(app, {className: 'GO.login.ForcePasswordChangePanel'});
		await expect(page.getByText('A password change is required. Please enter a new password.')).toBeVisible();

		const newPassword = user.password + '-forced',
			  fields      = page.locator('#' + panelId);
		await fields.locator('input[name=password]').fill(newPassword);
		await fields.locator('input[name=confirmPassword]').fill(newPassword + 'x');
		await fields.getByRole('button', {name: 'Next'}).click();
		await expect(fields.getByText("The passwords didn't match")).toBeVisible();

		// Cancel goes back to an empty login form
		await fields.getByRole('button', {name: 'Cancel'}).click();
		await until(async () => await text(app, await ref('title')) === 'Login required', 'back on the login card');
		await expect(page.locator('input[name=username]')).toHaveValue('');

		// the hidden step keeps its inputs: the login form's own
		const form = page.locator('#' + await ref('loginForm'));
		await form.locator('input[name=username]').fill(user.username);
		await form.locator('input[name=password]').fill(user.password);
		await form.locator('input[name=password]').press('Enter');
		await expect(fields.locator('input[name=password]')).toHaveValue('');
		await fields.locator('input[name=password]').fill(newPassword);
		await fields.locator('input[name=confirmPassword]').fill(newPassword);
		await fields.getByRole('button', {name: 'Next'}).click();
		await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

		const [[, {list: [saved]}]] = await user.admin.call([['User/get', {ids: [user.id], properties: ['forcePasswordChange']}, 'g']]);
		expect(saved.forcePasswordChange, 'the flag is cleared').toBe(false)
	} finally {
		await user.dispose()
	}
});
