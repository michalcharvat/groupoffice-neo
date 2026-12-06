import {test as base, expect} from '@playwright/test';
import fs                     from 'node:fs';
import {runDedicatedWorkerNeuralLink} from '../node_modules/neo.mjs/test/playwright/dedicatedWorkerNeuralLink.mjs';

const CONFIG_START = 'globalThis.Neo = {config: {';

/**
 * Playwright fixtures for neo browser tests that read the running app through the Neural Link
 * (docs/neo-neural-link.md).
 *
 * `neuralLink` is neo.mjs's own off-socket fixture: the App worker boots the Neural Link registry without a
 * WebSocket (`allowAiClientInTests`) and the test calls it through `Neo.ai.Client#handleTestRequest`, on GO's
 * SharedWorker through CDP. neo.mjs routes `neo-config.json`, which GO does not have: GO prints `Neo.config`
 * into the page (`www/go/core/webclient/Neo.php`), so the flag is added to that page here, in the test browser
 * only. The server never sets it and `useAiClient` is not needed.
 */
export const test = base.extend({
	neuralLink: async ({browser, context, page}, use) => {
		await context.route('**/*', async route => {
			const request = route.request();

			if (!request.isNavigationRequest()) {
				return route.fallback()
			}

			// a redirect goes back to the browser, which follows it through this route again
			const response = await route.fetch({maxRedirects: 0});

			if (!response.ok() || !response.headers()['content-type']?.includes('text/html')) {
				return route.fulfill({response})
			}

			const {'content-length': length, ...headers} = response.headers();

			await route.fulfill({
				response,
				headers,
				body: (await response.text()).replace(CONFIG_START, CONFIG_START + '"allowAiClientInTests":true,')
			})
		});

		await runDedicatedWorkerNeuralLink({browser, context, page}, use)
	}
});

/**
 * Reads `username` and `password` from the credentials file: `NEO_CREDENTIALS`, by default
 * `www/views/neo/test/credentials.local` (key=value lines, not in git).
 * @returns {{username: String, password: String}}
 */
export function credentials() {
	const file   = process.env.NEO_CREDENTIALS || new URL('../test/credentials.local', import.meta.url),
		  values = Object.fromEntries(fs.readFileSync(file, 'utf8').split('\n')
			  .map(line => line.match(/^\s*([\w.]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2]]));

	return {username: values.username, password: values.password}
}

/**
 * Opens GO, logs in through the login form and waits until the form is gone. Connect the Neural Link after it:
 * the fixture lets go of the App worker whenever the page navigates.
 * @param {Object} page A Playwright `Page`
 * @param {{username: String, password: String}} [login]
 */
export async function login(page, {username, password} = credentials()) {
	await page.goto('/');
	await page.locator('input[name=username]').fill(username);
	await page.locator('input[name=password]').fill(password);
	await page.locator('input[name=password]').press('Enter');
	await expect(page.locator('input[name=password]')).toHaveCount(0, {timeout: 30000})
}

export {expect};
