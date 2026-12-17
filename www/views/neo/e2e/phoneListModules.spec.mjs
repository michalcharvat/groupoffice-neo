import {attachPageSharedAppWorker, credentials, expect, login, openModule, test, until} from './neuralLink.mjs';

// The default phone list (GO.grid.GridPanel with navigateOnRowClick, tile from the columns) in every module the admin
// sees, at 390px: the module's GO.list.PhoneList shows, its first tile has a title, a tap opens the record (the hash
// changes or the detail replaces the list) and the page logs no error. A module without a phone list (no center grid)
// or without rows is skipped. Failures are soft: the annotations "phone list failed / skipped / passed" (and stdout)
// list the modules for the follow-up cards. NEO_PHONE_MODULES=notes,tasks limits the run (also to a module another
// one replaces in the menu, community tasks next to amd tasks).

// modules with their own tile (phoneList.tile): the slots their first tile must show besides the title
const TILE_SLOTS = {
	addressbook: ['leading'],
	tasks      : ['leading'],
	email      : ['leading', 'subtitle', 'trailing'],
	files      : ['leading', 'trailing'],
	history    : ['leading', 'subtitle', 'trailing'],
	maildomains: ['leading'],
	zpushadmin : ['leading', 'subtitle']
};

// history, a log: only an entry with changes opens (their dialog), the first one may have none. calendar: its agenda
// (GO.calendar.DayList) selects the tapped item, a double click opens it
const NO_OPEN = new Set(['history', 'calendar']);

test.use({viewport: {width: 390, height: 844}, hasTouch: true});

test('phone list: every module with a center grid shows titled tiles that open the record', async ({browser, neuralLink, page}, testInfo) => {
	test.setTimeout(30 * 60000);

	const errors = [];
	page.on('pageerror', e => errors.push(e.message));
	page.on('console', m => m.type() === 'error' && errors.push(m.text()));

	await login(page, credentials('admin_'));

	const worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker'),
		  only   = process.env.NEO_PHONE_MODULES?.split(','),
		  names  = (await worker.evaluate(async ([origin, getter]) =>
			  (await import(origin + '/views/neo/src/ModuleRegistry.mjs')).default[getter]().map(m => m.name),
		  [new URL(page.url()).origin, only ? 'getAvailable' : 'getShown'])).filter(name => !only || only.includes(name)),
		  app    = await neuralLink.connectToApp('go'),
		  result = {failed: [], skipped: [], passed: []};

	// a module without a list (or rows) is skipped, but not its errors
	const skip = text => errors.length ? result.failed.push(text + ', errors: ' + [...new Set(errors)].join(' | ')) && expect.soft(errors, text).toEqual([])
		: result.skipped.push(text);

	for (const name of names) {
		await test.step(name, async () => {
			errors.length = 0;

			let viewId;

			try {
				viewId = await openModule(app, name)
			} catch (e) {
				result.failed.push(`${name}: does not open (${e.message})`);
				expect.soft(e.message, name + ' opens').toBe('');
				return
			}

			// the shown phone list below the module's view (a list of another card stays mounted but hidden)
			const listId = await until(async () => {
				const lists = await app.queryComponent({ntype: 'go-phone-list'}, ['mounted', 'vnode']),
					  ids   = lists.filter(c => c.properties.mounted).map(c => c.id);

				for (const id of ids) {
					if (await page.locator('#' + id).isVisible() && await app.callMethod(viewId, 'down', [{id}])) {
						return id
					}
				}
			}, 'a phone list', 5000).catch(() => null);

			if (!listId) {
				skip(`${name}: no phone list`);
				return
			}

			const count = await until(async () => (await app.getComponent(listId, ['store.count']))['store.count'], 'rows', 10000).catch(() => 0);

			if (!count) {
				skip(`${name}: no rows`);
				return
			}

			const tile  = page.locator('#' + listId).locator('.go-list-tile').first(),
				  title = (await tile.locator('.go-list-tile-title').textContent({timeout: 5000}).catch(() => ''))?.trim(),
				  hash  = new URL(page.url()).hash;

			const failures = [];

			title || failures.push('empty title');

			for (const slot of TILE_SLOTS[name] || []) {
				await tile.locator('.go-list-tile-' + slot).isVisible() || failures.push('no ' + slot)
			}

			NO_OPEN.has(name) || await tile.tap().catch(e => failures.push('tap: ' + e.message));
			// opened: a route to the record, or (a module that shows its detail without one) the detail replaces the list
			NO_OPEN.has(name) || await expect.poll(async () => new URL(page.url()).hash !== hash || !await page.locator('#' + listId).isVisible()
, {timeout: 5000}).toBe(true)
				.catch(() => failures.push('a tap opens nothing (hash stays ' + hash + ', the list stays)'));

			errors.length && failures.push('errors: ' + [...new Set(errors)].join(' | '));

			(failures.length ? result.failed : result.passed).push(`${name}: ${failures.join('; ') || title}`);
			expect.soft(failures, name).toEqual([])
		})
	}

	testInfo.annotations.push(...['failed', 'skipped', 'passed'].map(type => ({type: 'phone list ' + type, description: result[type].join('\n')})));
	console.log(JSON.stringify(result, null, 2))
});
