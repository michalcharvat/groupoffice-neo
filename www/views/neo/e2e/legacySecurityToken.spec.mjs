import {credentials, expect, login, test} from './neuralLink.mjs';
import {attachPageSharedAppWorker} from '../node_modules/neo.mjs/test/playwright/sharedWorkerAppWorker.mjs';

// Legacy controllers (index.php?r=...) check security_token against the PHP session unless $config['debug'] is on.
// The login in place gives the session a new token: neo must send the one of the JMAP session, not the one rendered
// with the login page. Run against a card container with debug=false to see the check (docs/neo-testing.md).
test('legacy calls after a login in place pass the security token check, for each user in turn', async ({browser, page}) => {
	const tokens = [];

	for (const user of ['admin_', '']) {
		await login(page, credentials(user));

		const worker = await attachPageSharedAppWorker({browser, page});

		try {
			// the App worker's own Client instance (same module URL): what the shell sends. Relative to the worker's script
			// (node_modules/neo.mjs/src/worker/App.mjs), so with debug off it is the minified tree's copy (docs/neo-switch.md)
			const result = await worker.evaluate(async () => {
				const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href),
					  calls = {};

				for (const route of ['core/reminder/store', 'email/account/tree', 'summary/announcement/store']) {
					calls[route] = await client.legacy(route).then(() => 'ok', e => e.message)
				}

				// a GET URL (downloads, images) carries the same token
				const download = await (await fetch(client.legacyUrl('core/reminder/store'), {headers: {'X-Requested-With': 'XMLHttpRequest'}})).text();

				return {userId: client.session?.userId, token: client.constructor.securityToken(), calls, download}
			});

			expect(result.userId, 'the shell\'s client is logged in').toBeTruthy();
			expect(result.token).toBeTruthy();
			for (const [route, outcome] of Object.entries(result.calls)) {
				expect(outcome, route).toBe('ok')
			}
			expect(JSON.parse(result.download).success, result.download.slice(0, 200)).not.toBe(false);
			tokens.push(result.token)
		} finally {
			await worker.close()
		}

		// log out through the API so the next user logs in through the form again
		await page.evaluate(async () => {
			const {CSRFToken} = await (await fetch('/api/jmap.php')).json();
			await fetch('/api/auth.php', {method: 'DELETE', headers: {'X-CSRF-Token': CSRFToken}})
		})
	}

	expect(tokens[0] !== tokens[1], 'the second user gets a token of its own').toBe(true)
});
