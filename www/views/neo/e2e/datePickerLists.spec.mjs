import {component, expect, login, openModule, test} from './neuralLink.mjs';

// GO.component.DatePicker (GOUI DatePicker): the month name opens the 12 months and the year a scrolling list of
// years to jump without paging; the ISO week numbers show in front unless showWeekNbs is false (the calendar's side
// picker, as in GOUI). Driven on the calendar's side picker. NEO_SCREENSHOTS=<folder> saves the lists and the week
// numbers in the light and the dark theme.
const shot = async (page, name, locator) => {
	if (!process.env.NEO_SCREENSHOTS) {
		return
	}

	for (const theme of ['light', 'dark']) {
		await page.evaluate(dark => document.body.classList.toggle('dark', dark), theme === 'dark');
		await locator.screenshot({path: `${process.env.NEO_SCREENSHOTS}/${name}-${theme}.png`})
	}

	await page.evaluate(() => document.body.classList.remove('dark'))
};

test('DatePicker: the month and year lists jump to a month, week numbers show unless turned off', async ({neuralLink, page}) => {
	await login(page);

	const app      = await neuralLink.connectToApp('go'),
		  viewId   = await openModule(app, 'calendar'),
		  pickerId = (await app.callMethod(viewId, 'initialLoad.then'), await component(app, {reference: 'picker'}, {rootId: viewId})),
		  picker   = page.locator(`#${pickerId}`),
		  title    = list => picker.locator(`.go-datepicker-title[data-list=${list}]`);

	await expect(picker).toBeVisible();

	// the month name: 12 months, a click shows that month of the shown year
	const year = (await title('years').locator('span').innerText()).trim();

	await title('months').click();
	await expect(picker.locator('.go-datepicker-months .go-datepicker-item')).toHaveCount(12);
	await shot(page, 'datepicker-months', picker);
	// the items are buttons: the keyboard picks too
	await picker.locator('.go-datepicker-months .go-datepicker-item[data-month="3"]').focus();
	await page.keyboard.press('Enter');
	await expect(picker.locator('.go-datepicker-list')).toHaveCount(0);
	await expect(picker.locator(`td[data-date="${year}-03-15"]:not(.other)`)).toBeVisible();

	// the year: -100..+50 years, scrolled to the shown one; a click shows the shown month in that year
	await title('years').click();
	await expect(picker.locator('.go-datepicker-years .go-datepicker-item')).toHaveCount(150);
	await expect(picker.locator('.go-datepicker-years .go-datepicker-item.selected')).toHaveText(year);
	await expect(picker.locator('.go-datepicker-years .go-datepicker-item.selected')).toBeInViewport();
	await shot(page, 'datepicker-years', picker);
	await picker.locator('.go-datepicker-years .go-datepicker-item[data-year="1990"]').scrollIntoViewIfNeeded();
	await picker.locator('.go-datepicker-years .go-datepicker-item[data-year="1990"]').click();
	await expect(picker.locator('td[data-date="1990-03-15"]:not(.other)')).toBeVisible();
	await expect(title('years').locator('span')).toHaveText('1990');

	// reopened, the list centres the shown year 1990, not this year
	await title('years').click();
	await expect(picker.locator('.go-datepicker-years .go-datepicker-item.selected')).toHaveText('1990');
	await expect(picker.locator('.go-datepicker-years .go-datepicker-item.selected')).toBeInViewport();
	await expect(title('years')).toBeInViewport();
	await title('years').click();

	// the keyboard: Tab from › reaches the one day with tabindex 0, the arrows move it (paging the month), Enter and
	// Space pick and the focus stays; the browser default of the keys (scrolling) is cancelled
	await expect(picker.locator('td.go-datepicker-day[tabindex="0"]')).toHaveCount(1);
	await expect(picker.locator('td.go-datepicker-day[tabindex="-1"]')).toHaveCount(41);
	await page.evaluate(() => window.addEventListener('keydown', e => (window.e2eDefaultPrevented ??= []).push(e.defaultPrevented)));
	await picker.locator('.go-datepicker-nav[data-step="1"]').focus();
	await page.keyboard.press('Tab');
	await expect(picker.locator('td.go-datepicker-day[tabindex="0"]')).toBeFocused();
	await picker.locator('td[data-date="1990-03-31"]').focus();
	await page.keyboard.press('ArrowRight');
	await expect(picker.locator('td[data-date="1990-04-01"]')).toBeFocused();
	await expect(title('months').locator('span')).not.toHaveText(/^Mar/i);
	await page.keyboard.press('ArrowUp');
	await expect(picker.locator('td[data-date="1990-03-25"]')).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(picker.locator('td[data-date="1990-03-25"].selected')).toBeVisible();
	await expect(picker.locator('td[data-date="1990-03-25"]')).toBeFocused();
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press(' ');
	await expect(picker.locator('td[data-date="1990-03-24"].selected')).toBeVisible();
	await expect(picker.locator('td[data-date="1990-03-24"]')).toBeFocused();
	expect(await page.evaluate(() => window.e2eDefaultPrevented)).toEqual([false, true, true, true, true, true], 'Tab moves on, the day keys scroll nothing');
	await expect(picker.locator('td[data-date="1990-03-24"]')).toHaveAttribute('aria-label', /1990/);

	// the calendar turns the week numbers off (GOUI Main.ts); a picker with the default shows them
	await expect(picker.locator('.go-datepicker-weeknb')).toHaveCount(0);

	const {parentId} = await app.getComponent(pickerId, ['parentId']);

	await app.createComponent(parentId, {className: 'GO.component.DatePicker', reference: 'e2eWeekNbs', flex: 'none'});

	const weeksId = await component(app, {reference: 'e2eWeekNbs'}, {rootId: viewId});

	try {
		const weeks = page.locator(`#${weeksId}`);

		await expect(weeks.locator('.go-datepicker-weeknb')).toHaveCount(6);
		await expect(weeks.locator('.go-datepicker-weeknb').first()).toHaveText(/^\d{1,2}$/);
		await weeks.scrollIntoViewIfNeeded();
		await shot(page, 'datepicker-weeknbs', weeks)
	} finally {
		await app.callMethod(weeksId, 'destroy')
	}
});
