import {defineConfig, devices} from '@playwright/test';
import path                    from 'node:path';
import {fileURLToPath}         from 'node:url';
import {cdpPort}               from './coverage.mjs';

/**
 * neo browser tests against a running GroupOffice (docs/neo-testing.md). GO_URL is the instance, e.g. a card
 * container: always http://localhost:<port>, the license refuses 127.0.0.1.
 *
 * Specs: `e2e/*.spec.mjs` and every module's `views/neo/e2e/*.spec.mjs` under `www/go/modules` and `www/modules` (legacy
 * modules, project `legacy`), plus the module
 * folders in NEO_E2E_MODULES (colon separated, e.g. the amd and sf checkouts). Specs import the fixture as
 * `go-neo-e2e` (alias in `e2e/tsconfig.json`), so they need no path back to this folder.
 */
const baseURL = process.env.GO_URL || 'http://localhost:8027/';

// the tests log in with real credentials: only to a local instance
if (new URL(baseURL).hostname !== 'localhost') {
	throw new Error(`GO_URL must be http://localhost:<port>/, got ${baseURL}`)
}

const moduleDirs = [['modules', fileURLToPath(new URL('../../../go/modules', import.meta.url))],
	['legacy', fileURLToPath(new URL('../../../modules', import.meta.url))],
	...(process.env.NEO_E2E_MODULES || '').split(':').filter(Boolean).map(dir => [path.basename(dir), dir])];

export default defineConfig({
	tsconfig: fileURLToPath(new URL('tsconfig.json', import.meta.url)),
	workers : 1,
	// a broken test frees its e2e slot soon; a test that needs longer sets test.setTimeout() itself
	timeout : 45_000,
	// per instance: parallel runs against other card containers keep their traces (`--output` overrides it)
	outputDir: `test-results/${new URL(baseURL).port || 80}`,
	reporter: [['list']],
	projects: [
		{name: 'neo', testDir: '.', testMatch: '*.spec.mjs'},
		...moduleDirs.map(([name, testDir]) => ({name, testDir, testMatch: '**/views/neo/e2e/*.spec.mjs',
			// worktrees inside the folder hold older copies of the same specs (matched on the absolute path, and a
			// card's own checkout is a worktree itself)
			testIgnore: new RegExp('^' + RegExp.escape(testDir) + '/(.*/)?(\\.claude|node_modules)/')}))
	],
	use     : {
		...devices['Desktop Chrome'],
		baseURL,
		viewport: {width: 1600, height: 1000},
		trace   : 'retain-on-failure',
		// a real WebRTC call (sf/webrtc): fake camera and microphone, getUserMedia() allowed without asking
		launchOptions: {args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
			// coverage of the SharedWorker App worker (e2e/coverage.mjs)
			...(process.env.NEO_COVERAGE ? [`--remote-debugging-port=${cdpPort()}`] : [])]}
	}
});
