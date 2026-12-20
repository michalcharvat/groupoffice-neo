import {component, credentials, expect, expectReadableFloatedLabels, login, test, until} from './neuralLink.mjs';

// GO.form.DateTimeField is a GO.form.DateField outline with a time input: in a fieldRow beside an inline DateField and
// a combo (sf/projects Schedule row) its outline, label and triggers sit exactly like theirs, it types in the user's
// date and time formats (no native "dd.mm.yyyy" / "--:--" inputs), and it works with the label on top too. Driven on
// its dev demo (#dev/form/DateTime). NEO_SCREENSHOTS=<folder> saves the row in the light and the dark theme.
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

// the outline, the label and the triggers of each field of the row
const measure = row => row.evaluate(el => [...el.children].map(field => {
	const box   = field.querySelector('.neo-input-wrapper').getBoundingClientRect(),
		  label = field.querySelector('.neo-textfield-label').getBoundingClientRect();

	return {
		top       : box.top,
		height    : box.height,
		labelTop  : label.top,
		labelLeft : label.left - box.left,
		triggers  : [...field.querySelectorAll('.neo-field-trigger')].filter(t => t.offsetParent).length,
		inputTypes: [...field.querySelectorAll('input')].filter(i => i.offsetParent).map(i => i.type)
	}
}));

async function openDemo(neuralLink, page) {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/form/DateTime', windowId);

	const demoId  = await component(app, {className: 'GO.dev.demo.DateTime'}),
		  rowId   = await component(app, {reference: 'inlineRow'}, {rootId: demoId}),
		  fieldId = await component(app, {name: 'rowStart'}, {rootId: demoId});

	return {app, demoId, rowId, fieldId, row: page.locator('#' + rowId), field: page.locator('#' + fieldId)}
}

test('DateTimeField in a fieldRow: the same outline, label and triggers as DateField and a combo', async ({neuralLink, page}) => {
	const {app, demoId, row} = await openDemo(neuralLink, page);

	await page.locator('#' + demoId).getByText('setValues()', {exact: true}).click();
	await until(async () => (await measure(row))[1].inputTypes.length === 2, 'the date and time inputs');

	// the largest difference to its neighbours; the labels float for 150ms after setValues()
	const offset = async () => {
		const [date, dateTime, combo] = await measure(row);

		return Math.max(...[date, combo].flatMap(other => ['top', 'height', 'labelTop', 'labelLeft']
			.map(key => Math.abs(dateTime[key] - other[key]))))
	};

	await expect.poll(offset, {timeout: 2000}).toBeLessThanOrEqual(1);

	const [date, dateTime] = await measure(row);

	// clear and calendar, as DateField; text inputs, no browser date or time widget
	expect(dateTime.triggers).toBe(date.triggers);
	expect(dateTime.inputTypes).toEqual(['text', 'text']);
	await expectReadableFloatedLabels(page, demoId);
	await shot(page, 'datetimefield-row', row)
});

test('DateTimeField types in the user\'s formats, picks, clears, refuses a wrong time', async ({neuralLink, page}) => {
	const {app, fieldId, field} = await openDemo(neuralLink, page),
		  dateInput = field.locator('input.go-datetime-date'),
		  timeInput = field.locator('input.go-datetime-time'),
		  value     = async () => (await app.getComponent(fieldId, ['value'])).value;

	await app.setProperties(fieldId, {value: '2026-10-16T14:00:00Z'});

	// the date in the user's date format (DateField.show()), the time as the value's wall time
	const shown = await app.callMethod(fieldId, 'constructor.show', ['2026-10-16']),
		  wall  = (await value()).substring(11, 16);

	await expect(dateInput).toHaveValue(shown);
	expect(await timeInput.inputValue()).toMatch(new RegExp(`^\\d{1,2}[:.]${wall.substring(3)}`));

	// typed: a date in the user's format and "9:15"; the value keeps the other part
	await dateInput.fill(await app.callMethod(fieldId, 'constructor.show', ['2026-10-20']));
	await until(async () => (await value())?.startsWith('2026-10-20T' + wall), 'the typed date');
	await timeInput.fill('9:15');
	await until(async () => (await value())?.startsWith('2026-10-20T09:15'), 'the typed time');
	// leaving the field writes the time in the user's format
	await page.mouse.click(5, 5);
	await expect(timeInput).toHaveValue(/^0?9[:.]15/);
	expect((await app.callMethod(fieldId, 'getSubmitValue')).substring(0, 16)).toBe('2026-10-20T09:15');

	// the picker sets the day and keeps the time
	await field.locator('.fa-calendar-alt').click();
	await page.locator('.neo-dateselector [id$="__2026-10-22"]').click();
	await until(async () => (await value())?.startsWith('2026-10-22T09:15'), 'the picked day with its time');

	// a time that is no time: the value stays, the field is invalid until it is fixed
	await timeInput.fill('25:99');
	expect(await app.callMethod(fieldId, 'validate', [false])).toBe(false);
	await expect(field).toHaveClass(/neo-invalid/);
	await timeInput.fill('10:00');
	await until(async () => (await value())?.startsWith('2026-10-22T10:00'), 'the fixed time');
	expect(await app.callMethod(fieldId, 'validate', [false])).toBe(true);

	// the clear trigger empties both inputs
	await field.locator('.neo-trigger-clear').click();
	await until(async () => await value() === null, 'the cleared value');
	await expect(dateInput).toHaveValue('');
	await expect(timeInput).toHaveValue('')
});

test('DateTimeField with the label on top: one outline, the label above it', async ({neuralLink, page}) => {
	const {app, fieldId, field} = await openDemo(neuralLink, page);

	await app.setProperties(fieldId, {labelPosition: 'top', value: '2026-10-16T14:00:00Z'});

	try {
		// the label's bottom above the outline's top (the label moves after the config change)
		await expect.poll(() => field.evaluate(el => el.querySelector('.neo-input-wrapper').getBoundingClientRect().top
			- el.querySelector('.neo-textfield-label').getBoundingClientRect().bottom), {timeout: 2000}).toBeGreaterThanOrEqual(-1);
		await expect(field.locator('input.go-datetime-time')).toBeVisible();
		await expect(field.locator('.neo-input-wrapper')).toHaveCount(1)
	} finally {
		await app.setProperties(fieldId, {labelPosition: 'inline'})
	}
});
