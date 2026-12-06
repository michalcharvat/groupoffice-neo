import {defineConfig, devices} from '@playwright/test';

/**
 * neo browser tests against a running GroupOffice (docs/neo-neural-link.md). GO_URL is the instance, e.g. a card
 * container: always http://localhost:<port>, the license refuses 127.0.0.1.
 */
const baseURL = process.env.GO_URL || 'http://localhost:8027/';

// the tests log in with real credentials: only to a local instance
if (new URL(baseURL).hostname !== 'localhost') {
	throw new Error(`GO_URL must be http://localhost:<port>/, got ${baseURL}`)
}

export default defineConfig({
	testDir : '.',
	testMatch: '**/*.spec.mjs',
	workers : 1,
	timeout : 90_000,
	reporter: [['list']],
	use     : {
		...devices['Desktop Chrome'],
		baseURL,
		viewport: {width: 1600, height: 1000},
		trace   : 'retain-on-failure'
	}
});
