import {webcrypto as crypto} from 'node:crypto';
import {cleanUp, component, expect, jmap, login, openDetail, openModule, records, test, until} from 'go-neo-e2e';

// Note encryption through the UI (FEATURES.md rows 56-62): the lock and the Save button of the dialog, the lock of the
// detail, the password prompt. The stored content is checked with GOUI's algorithm, so 26 can read what neo wrote.

const name = `e2e encrypted note ${Date.now()}`;

// go\core\util\Crypt::encrypt("<p>legacy secret text</p>", "legacy-pass"): an old server-encrypted note
const GOCRYPT = '{GOCRYPT2}def502002dc99000c3428963aa46140d9c2e5df6129563012a1a03df86032e3378d4b15f4ec5f3078068aa12d910ec6ef93901a832550ef2c8ed8225929d5aceeb09be580d9ffca64ccd62f9c9d5dd18d56493ba881c312a1eedece8c93fee50de382ddfcc306e1a6a075f7fed';

test.afterEach(({page}) => cleanUp(page, 'Note', 'name', name));

/*
 * GOUI Encrypt.aesGcmDecrypt / aesGcmEncrypt (views/goui/script/Encrypt.ts), step by step: AES-GCM, key = SHA-256 of the
 * password, "{ENCRYPTED}" + IV (12 bytes, hex) + base64 ciphertext.
 */
async function gouiKey(password, iv, usage) {
	const alg = {name: 'AES-GCM', iv};
	return [await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password)), alg, false, [usage]), alg]
}

async function gouiDecrypt(ciphertext, password) {
	ciphertext = ciphertext.slice('{ENCRYPTED}'.length);
	const [key, alg] = await gouiKey(password, new Uint8Array(ciphertext.slice(0, 24).match(/.{2}/g).map(b => parseInt(b, 16))), 'decrypt'),
		  ct = new Uint8Array(atob(ciphertext.slice(24)).match(/[\s\S]/g).map(ch => ch.charCodeAt(0)));
	return new TextDecoder().decode(await crypto.subtle.decrypt(alg, key, ct))
}

async function gouiEncrypt(plaintext, password) {
	const iv = crypto.getRandomValues(new Uint8Array(12)),
		  [key, alg] = await gouiKey(password, iv, 'encrypt'),
		  ct = Array.from(new Uint8Array(await crypto.subtle.encrypt(alg, key, new TextEncoder().encode(plaintext))));
	return '{ENCRYPTED}' + Array.from(iv).map(b => ('00' + b.toString(16)).slice(-2)).join('') + btoa(ct.map(b => String.fromCharCode(b)).join(''))
}

/** the stored content of a note */
async function storedContent(page, id) {
	const [[, {list: [note]}]] = await jmap(page, [['Note/get', {ids: [id], properties: ['content']}, 'g']]);
	return note.content
}

/**
 * Runs `action` and waits for a new toast (GO notify(), Neo.component.Toast) with `text`: one still shown from an
 * earlier step doesn't count
 */
async function newToast(page, text, action) {
	const toasts = page.locator('.neo-toast').filter({hasText: text}),
		  before = await toasts.evaluateAll(els => els.map(el => el.id));

	await action();
	await until(async () => (await toasts.evaluateAll(els => els.map(el => el.id))).some(id => !before.includes(id)), `a new toast "${text}"`)
}

/** answers the open GO.PasswordPrompt by typing the password and clicking Ok */
async function answerPrompt(app, page, password) {
	const promptId = await component(app, {className: 'GO.PasswordPrompt'}),
		  prompt   = page.locator('#' + promptId);

	await prompt.locator('input[type=password]').fill(password);
	await prompt.getByRole('button', {name: 'Ok', exact: true}).click();
	await until(async () => !(await app.queryComponent({id: promptId}, ['id'])).length, 'the password prompt to close')
}

/** the dialog's parts by reference, as DOM locators and component ids */
async function noteDialog(app, page) {
	const id  = await component(app, {className: 'GO.community.notes.view.NoteDialog'}),
		  ref = async reference => component(app, {reference}, {rootId: id}),
		  ids = {save: await ref('saveButton'), lock: await ref('encryptButton'), password: await ref('password'),
			  confirm: await ref('passwordConfirm'), fields: await ref('encryptFields'), content: await ref('content')};

	await until(async () => (await app.getComponent(ids.save, ['disabled'])).disabled === false, 'the note dialog ready');

	return {
		id, ids,
		el     : reference => page.locator('#' + ids[reference]),
		save   : () => page.locator('#' + ids.save).click(),
		lock   : () => page.locator('#' + ids.lock).click(),
		isOpen : async () => (await app.queryComponent({id}, ['id'])).length > 0,
		closed : () => until(async () => !(await app.queryComponent({id}, ['id'])).length, 'the note dialog to close after save'),
		content: async () => (await app.getComponent(ids.content, ['value'])).value || ''
	}
}

test('notes: encrypt a new note with the lock, read it in the detail and the dialog, turn the lock off', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes');

	await app.callMethod(viewId, 'initialLoad.then');

	// row 56: New, the lock shows the password and its confirmation
	await page.locator('#' + await component(app, {reference: 'newButton'}, {rootId: viewId})).click();

	let d = await noteDialog(app, page);

	expect((await app.getComponent(d.ids.fields, ['hidden'])).hidden).toBe(true);
	await page.locator(`#${d.id} input[name=name]`).fill(name);
	await page.locator(`#${d.id} [contenteditable=true]`).first().click();
	await page.keyboard.type('Top secret text');
	await d.lock();
	await until(async () => (await app.getComponent(d.ids.fields, ['hidden'])).hidden === false, 'the password fields');
	expect((await app.getComponent(d.ids.lock, ['icon'])).icon).toBe('lock');

	// without a password: required; a different confirmation: "Passwords do not match"; nothing saved
	await d.save();
	await until(async () => (await app.getComponent(d.ids.password, ['error'])).error, 'the password required');
	await d.el('password').locator('input').fill('pass-one');
	await d.el('confirm').locator('input').fill('pass-other');
	await d.save();
	await until(async () => (await app.getComponent(d.ids.confirm, ['error'])).error === 'Passwords do not match', '"Passwords do not match"');
	expect(await d.isOpen()).toBe(true);

	const [[, {ids: none}]] = await jmap(page, [['Note/query', {filter: {text: name}}, 'q']]);
	expect(none).toEqual([]);

	// row 57: saved encrypted in the browser, readable with GOUI's algorithm
	await d.el('confirm').locator('input').fill('pass-one');
	await d.save();
	await d.closed();

	const [[, {ids: [noteId]}]] = await jmap(page, [['Note/query', {filter: {text: name}}, 'q']]),
		  stored = await storedContent(page, noteId);

	expect(stored.startsWith('{ENCRYPTED}')).toBe(true);
	expect(stored).not.toContain('Top secret');
	expect(await gouiDecrypt(stored, 'pass-one')).toContain('Top secret text');

	// a second note, encrypted by GOUI with another password: the last password (pass-one) doesn't open it
	const [[, {ids: [bookId]}]] = await jmap(page, [['NoteBook/query', {filter: {permissionLevel: 40}}, 'q']]),
		  [[, {created: {b: {id: otherId}}}]] = await jmap(page, [['Note/set', {create: {
			  b: {name: name + ' goui', noteBookId: bookId, content: await gouiEncrypt('<p>Written by GOUI</p>', 'pass-two')}
		  }}, 's']]);

	// row 60: the detail shows a lock; a wrong password says so, the right one shows the text
	let detailId = await openDetail(app, 'notes/note/' + otherId);
	const detail = () => page.locator('#' + detailId);

	await until(async () => await detail().locator('.go-notes-decrypt').isVisible(), 'the lock in the detail');
	expect(await detail().innerText()).not.toContain('ENCRYPTED');

	await detail().locator('.go-notes-decrypt').click();
	await newToast(page, 'Wrong password', () => answerPrompt(app, page, 'nope'));
	expect(await detail().locator('.go-notes-decrypt').isVisible()).toBe(true);

	await detail().locator('.go-notes-decrypt').click();
	await answerPrompt(app, page, 'pass-two');
	await until(async () => (await detail().innerText()).includes('Written by GOUI'), 'the decrypted text in the detail');

	// row 58: the dialog opens with the last password (pass-two) without asking
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
	d = await noteDialog(app, page);
	await until(async () => (await d.content()).includes('Written by GOUI'), 'the text decrypted with the last password');
	expect(await page.locator('.go-password-prompt').count()).toBe(0);
	await app.callMethod(d.id, 'close');
	await until(async () => !(await d.isOpen()), 'the dialog to close');

	// the first note: the last password fails silently, the dialog asks; a wrong password is said, it asks again
	detailId = await openDetail(app, 'notes/note/' + noteId);
	await page.locator('#' + await component(app, {reference: 'editButton'}, {rootId: detailId})).click();
	await newToast(page, 'Wrong password', () => answerPrompt(app, page, 'nope'));
	await answerPrompt(app, page, 'pass-one');
	d = await noteDialog(app, page);
	await until(async () => (await d.content()).includes('Top secret text'), 'the text decrypted with the entered password');
	expect((await app.getComponent(d.ids.lock, ['icon'])).icon).toBe('lock');

	// row 59: the lock turned off, saved unencrypted
	await d.lock();
	await until(async () => (await app.getComponent(d.ids.fields, ['hidden'])).hidden === true, 'the password fields hidden');
	await d.save();
	await d.closed();

	const plain = await storedContent(page, noteId);
	expect(plain.startsWith('{ENCRYPTED}')).toBe(false);
	expect(plain).toContain('Top secret text');
	await until(async () => (await detail().innerText()).includes('Top secret text'), 'the plain text in the detail');
});

test('notes: an old server-encrypted note is decrypted by Note/decrypt and read-only', async ({neuralLink, page}) => {
	await login(page);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'notes'),
		  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

	await app.callMethod(viewId, 'initialLoad.then');

	// in a note book the grid shows
	const {'store.jmapFilter': {noteBookId: [bookId]}} = await app.getComponent(gridId, ['store.jmapFilter']),
		  [[, {created: {l: {id}}}]] = await jmap(page, [['Note/set', {create: {
			  l: {name: name + ' legacy', noteBookId: bookId, content: GOCRYPT, password: 'set'}
		  }}, 's']]);

	// row 62: read-only: a double click in the grid opens no dialog
	await app.callMethod(viewId, 'onSearch', [name + ' legacy']);

	const index = await until(async () => {
		const i = (await records(app, gridId)).findIndex(r => String(r.id) === String(id));
		return i > -1 ? String(i) : null
	}, 'the note in the grid');

	await page.locator(`#${gridId} [role=row][data-row-id="${index}"]`).dblclick();
	await page.waitForTimeout(1500);
	expect((await app.queryComponent({className: 'GO.community.notes.view.NoteDialog'}, ['id'])).length).toBe(0);

	// the detail: no edit, the lock asks, the server decrypts
	const detailId = await openDetail(app, 'notes/note/' + id),
		  detail   = page.locator('#' + detailId),
		  editId   = await component(app, {reference: 'editButton'}, {rootId: detailId});

	await until(async () => await detail.locator('.go-notes-decrypt').isVisible(), 'the lock in the detail');
	expect((await app.getComponent(editId, ['disabled'])).disabled).toBe(true);

	// {GOCRYPT2} can't be decrypted in the browser: the text comes from Note/decrypt (sent by the shared worker,
	// which page.waitForRequest() doesn't see)
	await detail.locator('.go-notes-decrypt').click();
	await answerPrompt(app, page, 'legacy-pass');
	await until(async () => (await detail.innerText()).includes('legacy secret text'), 'the decrypted text in the detail');
	expect(await storedContent(page, id)).toBe(GOCRYPT)
});

test.describe('phone', () => {
	test.use({viewport: {width: 390, height: 844}, hasTouch: true});

	test('notes on a phone: the tile of an encrypted note never shows its content', async ({neuralLink, page}) => {
		await login(page);

		const app    = await neuralLink.connectToApp('go'),
			  viewId = await openModule(app, 'notes'),
			  gridId = await component(app, {reference: 'grid'}, {rootId: viewId});

		await app.callMethod(viewId, 'initialLoad.then');

		// in a book the grid shows
		const {'store.jmapFilter': {noteBookId: [bookId]}} = await app.getComponent(gridId, ['store.jmapFilter']);

		const cipher = await gouiEncrypt('<p>Phone secret</p>', 'pass-three');

		await jmap(page, [['Note/set', {create: {e: {name: name + ' phone', noteBookId: bookId, content: cipher}}}, 's']]);

		// row 61: the tile says it is encrypted, no cipher text
		await app.callMethod(viewId, 'onSearch', [name + ' phone']);

		// the search leaves only this note: its tile is the list's text (the subtitle is outside the row's [role=row])
		const list = page.locator('#' + gridId);

		await until(async () => (await list.innerText()).includes(name + ' phone'), 'the tile of the note');
		expect(await list.innerText()).toContain('Content is encrypted');
		for (const hidden of ['ENCRYPTED', 'Phone secret', cipher.slice(11 + 24, 11 + 24 + 16)]) {
			expect(await list.innerText()).not.toContain(hidden)
		}
	})
});
