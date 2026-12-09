import {attachPageSharedAppWorker} from '../node_modules/neo.mjs/test/playwright/sharedWorkerAppWorker.mjs';
import {credentials, expect, test, until} from './neuralLink.mjs';

// ModuleRegistry `calendarDayDecorators` (community/calendar CalendarAdapter, for sf/openweather's forecast). No core
// module registers one, so the App worker registers a test module before the login with two decorators: one answers
// an icon, a picture of its own module's views and a picture outside them (falls back to its icon) for the 2nd, 3rd
// and 4th day of the shown range, the other always fails. NEO_SCREENSHOTS=<folder> saves the week head and the month
// in the light and the dark theme.
const PICTURE = '/go/modules/community/addressbook/views/extjs3/themes/default/resources/addressbook.png';

/**
 * Logs in after registering the module 'e2edeco' (folder addressbook: its pictures are its own) in the App worker
 */
async function loginWithDecorator(browser, page, {username, password}) {
	await page.goto('/');
	await page.locator('input[name=username]').waitFor();

	const worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

	// the same URL as the modules' relative imports: the same singleton
	await worker.evaluate(async ({origin, picture}) => {
		const {default: registry} = await import(origin + '/views/neo/src/ModuleRegistry.mjs'),
			  ymd = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'),
			  day = (start, n) => ymd(new Date(start.getFullYear(), start.getMonth(), start.getDate() + n));

		globalThis.e2eDecoRanges = [];

		registry.register({
			package   : 'community',
			name      : 'e2edeco',
			module    : 'addressbook',
			capability: 'go:community:calendar',
			calendarDayDecorators: [{
				id  : 'e2e',
				load: async ({start, end}) => {
					globalThis.e2eDecoRanges.push([ymd(start), ymd(end)]);

					return {
						[day(start, 1)]: {icon: 'wb_sunny', text: '21°', tooltip: 'Sunny e2e'},
						[day(start, 2)]: {iconUrl: origin + picture, text: 'pic', tooltip: 'Picture e2e'},
						[day(start, 3)]: {iconUrl: origin + '/api/download.php?blob=x', icon: 'cloud', text: '<b>x</b>', tooltip: 'Fallback e2e'}
					}
				}
			}, {
				id  : 'broken',
				load: async () => {throw new Error('e2e broken decorator')}
			}]
		})
	}, {origin: new URL(page.url()).origin, picture: PICTURE});

	await page.locator('input[name=username]').fill(username);
	await page.locator('input[name=password]').fill(password);
	await page.locator('input[name=password]').press('Enter');
	await expect(page.locator('.go-header-avatar')).toBeVisible({timeout: 30000});

	return worker
}

async function shoot(page, locator, name) {
	if (!process.env.NEO_SCREENSHOTS) {
		return
	}

	await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-light.png`});
	await page.evaluate(() => document.body.classList.add('dark'));
	await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-dark.png`});
	await page.evaluate(() => document.body.classList.remove('dark'))
}

/**
 * The last range the decorator was asked for that matches
 * @param {Function} match ([start, end]) => Boolean
 */
async function lastRange(worker, match, message) {
	return until(async () => (await worker.evaluate(() => globalThis.e2eDecoRanges)).findLast(match), message)
}

const addDays = (date, n) => {
	const d = new Date(date + 'T12:00:00Z');
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().substring(0, 10)
};

/**
 * The three decorated days of a range under the given cell selector
 */
async function expectDecorations(page, cell, start) {
	const sunny = page.locator(cell(addDays(start, 1))).locator('.go-cal-day-deco'),
		  pic   = page.locator(cell(addDays(start, 2))).locator('.go-cal-day-deco'),
		  fall  = page.locator(cell(addDays(start, 3))).locator('.go-cal-day-deco');

	// one decoration per day: the broken decorator adds none
	await expect(sunny).toHaveCount(1);
	await expect(sunny).toHaveText(/wb_sunny\s*21°/);
	await expect(sunny).toHaveAttribute('title', 'Sunny e2e');
	await expect(sunny.locator('i.go-icon')).toHaveText('wb_sunny');

	await expect(pic.locator('img')).toHaveAttribute('src', new RegExp(PICTURE.replace(/[.]/g, '\\.') + '$'));
	await expect.poll(() => pic.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
	await expect(pic).toHaveAttribute('title', 'Picture e2e');

	// a picture outside the module's views: its icon; text as text, not HTML
	await expect(fall.locator('img')).toHaveCount(0);
	await expect(fall.locator('i.go-icon')).toHaveText('cloud');
	await expect(fall.locator('b')).toHaveCount(0);
	await expect(fall).toContainText('<b>x</b>');

	// the first day has none
	await expect(page.locator(cell(start)).locator('.go-cal-day-deco')).toHaveCount(0)
}

// the login page's language is the browser's: a user of another language gets a new page and App worker after the
// login (apps/go/app.mjs), without the module registered here. neoadmin is 'en', neotest 'en_gb'.
for (const [role, prefix, locale] of [['admin', 'admin_', 'en-US'], ['user', '', 'en-GB']]) test.describe(role, () => {
	test.use({locale});

	test(`${role}: calendar day decorators show in the week head and the month day cells, a failing one breaks nothing`, async ({browser, page}) => {
		const worker = await loginWithDecorator(browser, page, credentials(prefix));

		// week: the head of the shown days
		await page.evaluate(() => location.hash = '#calendar/week/2026-12-09');
		const [weekStart] = await lastRange(worker, ([s, e]) => s.startsWith('2026-12-0') && addDays(s, 7) === e, 'the week range');

		const week = page.locator('.go-cal.week:visible');
		await expect(week.locator('> ul:first-child > li[data-date]')).toHaveCount(8);
		await expectDecorations(page, date => `.go-cal.week:visible > ul:first-child > li[data-date="${date}"][data-action="dayClick"]`, weekStart);
		await shoot(page, week.locator('> ul:first-child'), `calendar-deco-week-${role}`);

		// month: the day cells, left of the day number
		await page.evaluate(() => location.hash = '#calendar/month/2027-01-01');
		const [monthStart] = await lastRange(worker, ([s, e]) => s >= '2026-12-27' && s <= '2027-01-01' && e > '2027-01-31', 'the month range');

		await expectDecorations(page, date => `.go-cal.month:visible ol > li[data-date="${date}"]`, monthStart);
		await shoot(page, page.locator('.go-cal.month:visible'), `calendar-deco-month-${role}`)
	})
});
