/**
 * Notes scenarios for the differential runner `www/views/neo/e2e/diff/runtimeDiff.mjs` (docs/neo-runtime-diff.md):
 * every scenario is the same user story in the classic client (26 GOUI) and in neo, row numbers from FEATURES.md.
 *
 *   cd www/views/neo && ~/.claude/scripts/e2e-slot.sh node e2e/diff/runtimeDiff.mjs \
 *     --scenarios ../../go/modules/community/notes/views/neo/e2e/runtimeDiff.scenarios.mjs --url http://localhost:8030/
 *
 * Runs as its own user `rdtest` (made by `prepare()`, notes rights through its personal group only), so the books
 * it sees are exactly the seeded ones. Changes data: run it on a card instance, never on :8027 or a live one.
 */
import {webcrypto as crypto} from 'node:crypto';

export const module = {
	name    : 'notes',
	entities: ['Note', 'NoteBook', 'User'],
	ignore  : [{call: /^User\/setActiveItem /, client: 'neo', reason: 'intended: neo reports the open item for AI assistants (core ActiveItem, master bc12dd49e9); 26 GOUI never calls it'}],
	/**
	 * Payload differences with the same result: neo sends `type: 'html'` (the server default) and an empty multi-select
	 * custom field as [] where 26 sends null.
	 */
	equivalent(method, args) {
		// creates only: on an update, clearing a field and leaving it out are not the same
		if (method === 'Note/set') {
			for (const note of Object.values(args.create || {})) {
				if (note.type === 'html') delete note.type;
				for (const [k, v] of Object.entries(note.customFields || {})) {
					if (v === null || (Array.isArray(v) && !v.length)) delete note.customFields[k]
				}
			}
		}
		return args
	}
};

const PREFIX = 'RD ',
	  ENC_PW = 'secret1',
	  // go\core\util\Crypt::encrypt("<p>Legacy secret text</p>\nsecond line", "legacy1"): a 6.8 server-encrypted note
	  GOCRYPT = '{GOCRYPT2}def50200d3c4a6d007ae1a0b44cdc8295f6e84a34a3c85610fd57289bebc61f0cc31386a90ef50123be6126da2d2128a5bf6e699a2630aa8139584b6c5c2b5baab0a74081805c0f81615d1fa96e7f35140ad09fc884af56d8558438c00a51d4c4d2bc2842b090a2d5576bc3122df4ffab1bca7f2e0f688b557';

// the password is made per run by prepare(); the user exists only in the card database
export const users = {admin: 'admin_', user: {username: 'rdtest', password: null}};

const shared = {};

/** AES-GCM over SHA-256(password), iv hex + base64: the format of 26 GOUI `Encrypt.ts` */
async function encrypt(plaintext, password) {
	const iv  = crypto.getRandomValues(new Uint8Array(12)),
		  key = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password)),
			  {name: 'AES-GCM', iv}, false, ['encrypt']),
		  ct  = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, new TextEncoder().encode(plaintext)));

	return '{ENCRYPTED}' + Array.from(iv, b => b.toString(16).padStart(2, '0')).join('') + Buffer.from(ct).toString('base64')
}

async function decrypt(content, password) {
	const data = content.slice(11),
		  iv   = Uint8Array.from(data.slice(0, 24).match(/.{2}/g), h => parseInt(h, 16)),
		  key  = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password)),
			  {name: 'AES-GCM', iv}, false, ['decrypt']);

	return new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv}, key, Buffer.from(data.slice(24), 'base64')))
}

/**
 * Once per run: the user `rdtest` with a fresh password, notes rights (mayRead, mayChangeNoteBooks) for its personal
 * group, and two Note custom-field sets, one on a tab and one not.
 */
export async function prepare({api}) {
	users.user.password = 'Rd-' + crypto.randomUUID();

	const q = await api.call([['User/query', {filter: {text: 'rdtest'}}, 'q'], ['User/get', {'#ids': {resultOf: 'q', name: 'User/query', path: '/ids'}, properties: ['id', 'username', 'displayName']}, 'g']]);
	const existing = q.g.list.find(u => u.username === 'rdtest');
	// an rdtest this file did not make: don't take it over
	if (existing && existing.displayName !== 'RD Tester') {
		throw new Error('A user rdtest exists that this run did not make: use a clean card')
	}
	let userId = existing?.id;

	if (!userId) {
		const r = await api.call([['User/set', {create: {u: {username: 'rdtest', displayName: 'RD Tester', email: 'rdtest@example.com',
			password: users.user.password, enabled: true}}}, 's']]);
		userId = r.s.created.u.id
	} else {
		await api.call([['User/set', {update: {[userId]: {password: users.user.password, enabled: true}}}, 's']])
	}

	const groups = await api.call([['Group/query', {filter: {text: 'rdtest'}}, 'q'], ['Group/get', {'#ids': {resultOf: 'q', name: 'Group/query', path: '/ids'}}, 'g']]),
		  group  = groups.g.list.find(g => String(g.isUserGroupFor) === String(userId)) || groups.g.list.find(g => g.name === 'rdtest');

	if (!group) throw new Error('no personal group of rdtest');

	const modules = await api.call([['Module/query', {filter: {}}, 'q'], ['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'name', 'package']}, 'g']]),
		  notes   = modules.g.list.find(m => m.name === 'notes' && m.package === 'community');

	await api.call([['Module/set', {update: {[notes.id]: {['permissions/' + group.id]: {rights: {mayRead: true, mayChangeNoteBooks: true}}}}}, 's']]);

	const sets = await api.call([['FieldSet/query', {filter: {entities: ['Note']}}, 'q'], ['FieldSet/get', {'#ids': {resultOf: 'q', name: 'FieldSet/query', path: '/ids'}}, 'g']]);

	for (const [name, isTab, field] of [[PREFIX + 'Tab set', true, 'rdTabText'], [PREFIX + 'Inline set', false, 'rdInlineText']]) {
		let set = sets.g.list.find(s => s.name === name);

		if (!set) {
			const r = await api.call([['FieldSet/set', {create: {s: {name, entity: 'Note', isTab, acl: {[group.id]: 30}}}}, 's']]);
			set = r.s.created.s
		} else {
			await api.call([['FieldSet/set', {update: {[set.id]: {isTab, ['acl/' + group.id]: 30}}}, 's']])
		}
		// the field also when an earlier run made only the set
		const fields = await api.call([['Field/query', {filter: {fieldSetId: set.id}}, 'q'], ['Field/get', {'#ids': {resultOf: 'q', name: 'Field/query', path: '/ids'}, properties: ['databaseName']}, 'g']]);
		if (!fields.g.list.some(f => f.databaseName === field)) {
			await api.call([['Field/set', {create: {f: {fieldSetId: set.id, name: name.replace(' set', ' text'), databaseName: field, type: 'Text'}}}, 's']])
		}
	}

	shared.userId = String(userId);
	shared.groupId = String(group.id)
}

/**
 * Before every scenario and client: removes every book rdtest can see (made by an earlier run) and makes the same
 * books, notes and settings again. Returns `names` (id → name) for the runner's normalisation.
 */
export async function seed({api}) {
	const {admin, user} = api;

	await removeOwnBooks(api);

	const G = shared.groupId,
		  books = await admin.call([['NoteBook/set', {create: {
			  m: {name: PREFIX + 'Manage', acl: {[G]: 50}},
			  w: {name: PREFIX + 'Write', acl: {[G]: 30}},
			  r: {name: PREFIX + 'Read', acl: {[G]: 10}}
		  }}, 's']]),
		  B = Object.fromEntries(Object.entries(books.s.created).map(([k, v]) => [k, v.id]));

	const notes = await admin.call([['Note/set', {create: {
		alpha : {noteBookId: B.m, name: 'Alpha note', content: '<p>Alpha content</p>', customFields: {rdTabText: 'tab value', rdInlineText: 'inline value'}},
		beta  : {noteBookId: B.m, name: 'Beta note', type: 'markdown', content: '# Beta heading\n\nSome *markdown* text'},
		enc   : {noteBookId: B.m, name: 'Encrypted note', content: await encrypt('<p>Hidden text</p>', ENC_PW)},
		legacy: {noteBookId: B.m, name: 'Legacy note', content: GOCRYPT, password: 'set'},
		write : {noteBookId: B.w, name: 'Write note', content: '<p>Write content</p>'},
		read  : {noteBookId: B.r, name: 'Read note', content: '<p>Read content</p>'}
	}}, 's']]);

	await admin.call([['User/set', {update: {[shared.userId]: {notesSettings: {defaultNoteBookId: B.m, rememberLastItems: false,
		lastNoteBookIds: [B.m], defaultType: 'html'}}}}, 's']]);

	const N = Object.fromEntries(Object.entries(notes.s.created).map(([k, v]) => [k, v.id])),
		  // the server makes rdtest's own book ("RD Tester") when it first needs a default
		  all = await user.call([['NoteBook/query', {filter: {}}, 'q'], ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name']}, 'g']]);

	return {
		ids  : {books: B, notes: N, userId: shared.userId},
		names: {
			NoteBook: Object.fromEntries(all.g.list.map(b => [b.id, b.name])),
			Note    : {[N.alpha]: 'Alpha note', [N.beta]: 'Beta note', [N.enc]: 'Encrypted note', [N.legacy]: 'Legacy note',
				[N.write]: 'Write note', [N.read]: 'Read note'},
			User    : {[shared.userId]: 'rdtest'}
		}
	}
}


/**
 * End state: every book and note rdtest sees, by name (no ids), and its notes settings. Encrypted content is
 * decrypted with the known passwords, so two runs with different ciphertexts compare.
 */
export async function state({api, names}) {
	const r = await api.user.call([
		['NoteBook/query', {filter: {}, sort: [{property: 'name'}]}, 'bq'],
		['NoteBook/get', {'#ids': {resultOf: 'bq', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name', 'permissionLevel']}, 'bg'],
		['Note/query', {filter: {}, sort: [{property: 'name'}]}, 'nq'],
		['Note/get', {'#ids': {resultOf: 'nq', name: 'Note/query', path: '/ids'},
			properties: ['id', 'name', 'content', 'type', 'noteBookId', 'password', 'customFields']}, 'ng'],
		['User/get', {ids: [shared.userId], properties: ['notesSettings']}, 'ug']
	]);

	// a book or note made during the scenario: name it by its own name
	for (const b of r.bg.list) names.NoteBook[b.id] ??= b.name;
	for (const n of r.ng.list) names.Note[n.id] ??= n.name;

	const book = id => names.NoteBook[id] ?? '<book ' + id + '>',
		  notes = [];

	for (const n of r.ng.list) {
		let content = n.content;
		if (content?.startsWith('{ENCRYPTED}')) {
			content = '{ENCRYPTED:' + await decryptAny(content) + '}'
		} else if (content?.startsWith('{GOCRYPT')) {
			content = content === GOCRYPT ? '{GOCRYPT:unchanged}' : '{GOCRYPT:changed}'
		}
		notes.push({name: n.name, book: book(n.noteBookId), type: n.type, content, password: n.password || null,
			customFields: Object.fromEntries(Object.entries(n.customFields || {}).filter(([k]) => k.startsWith('rd')))})
	}

	const settings = r.ug.list[0].notesSettings;

	return {
		books   : r.bg.list.map(b => ({name: b.name, permissionLevel: b.permissionLevel})),
		notes,
		settings: {defaultNoteBook: book(settings.defaultNoteBookId), rememberLastItems: settings.rememberLastItems,
			lastNoteBooks: (settings.lastNoteBookIds || []).map(book).sort(), defaultType: settings.defaultType}
	}
}

async function decryptAny(content) {
	// which of the fixture passwords opens it, by label: no password in the evidence
	for (const [label, pw] of [['password 1', ENC_PW], ['password 2', 'newpw1']]) {
		try {
			return label + ': ' + await decrypt(content, pw)
		} catch {}
	}
	return '<unknown password>'
}

export async function cleanup({api}) {
	await removeOwnBooks(api)
}

/**
 * Deletes the books of this run only: made by rdtest, or named `RD …` and made by the run's admin (seeded). A book rdtest
 * can see that is neither (shared with Everyone by someone else) stops the run: it would show in both clients'
 * lists and is not ours to delete.
 */
async function removeOwnBooks({admin, user}) {
	const r = await user.call([['NoteBook/query', {filter: {}}, 'q'], ['NoteBook/get', {'#ids': {resultOf: 'q', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name', 'createdBy']}, 'g']]),
		  // ours: made by rdtest, or named `RD …` and made by the admin of this run (the seed)
		  own = r.g.list.filter(b => String(b.createdBy) === shared.userId || (b.name.startsWith(PREFIX) && String(b.createdBy) === String(admin.userId))),
		  foreign = r.g.list.filter(b => !own.includes(b));

	if (foreign.length) {
		throw new Error('rdtest sees books this run did not make (' + foreign.map(b => b.name).join(', ') + '): use a clean card')
	}
	if (own.length) {
		await admin.call([['NoteBook/set', {destroy: own.map(b => b.id)}, 'd']])
	}
}

// ------------------------------------------------------------------------------------------------------ drivers

/** lines of visible text, without material icon ligatures (`more_vert`, `add`) */
async function lines(locator) {
	const text = await locator.evaluateAll(els => els.map(el => el.innerText).join('\n'));
	return text.split('\n').map(l => l.trim()).filter(l => l && !/^[a-z_]+$/.test(l))
}

/**
 * Reads until two reads 700 ms apart agree (at most 8 s): neo updates lists by push, a moment after the call.
 * @param {Function} read async
 */
async function stable(read) {
	let last = JSON.stringify(await read());
	for (let i = 0; i < 12; i++) {
		await new Promise(resolve => setTimeout(resolve, 700));
		const now = JSON.stringify(await read());
		if (now === last) return JSON.parse(now);
		last = now
	}
	return JSON.parse(last)
}

/**
 * Waits until `read()` differs from `before` (at most 10 s), then until it is stable; reports the wait as info.
 */
async function changed(ctx, key, before, read) {
	const start = Date.now();
	while (Date.now() - start < 10000 && JSON.stringify(await read()) === JSON.stringify(before)) {
		await new Promise(resolve => setTimeout(resolve, 250))
	}
	const waited = Date.now() - start;
	ctx.info(key + 'UpdatedAfterMs', waited);
	return waited >= 10000 ? {unchangedAfter10s: before} : stable(read)
}

/** true when `text` shows up anywhere within `timeout` ms (toasts disappear again) */
function shows(page, text, timeout = 5000) {
	return page.getByText(text).first().waitFor({state: 'visible', timeout}).then(() => true, () => false)
}

const exact = text => new RegExp('^\\s*' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$');

/** true when the control or its menu item is disabled (classic `disabled`, neo `neo-disabled`) */
function isDisabled(locator) {
	return locator.evaluate(el => !!(el.disabled || el.closest('[disabled], .neo-disabled, .disabled, [aria-disabled=true]')))
}

/**
 * One API over both clients, so most stories are written once. Each method acts like a user (click, type, keys);
 * none calls a component method.
 */
function driver(ctx) {
	const page = ctx.page,
		  c = ctx.client === 'classic';

	const d = {
		west  : () => c ? page.locator('#notes .west') : page.locator('.go-notes > div:has(.go-check-list)'),
		center: () => c ? page.locator('#notes .center') : page.locator('.go-notes > div:has(.neo-grid-container)'),
		east  : () => c ? page.locator('#notes .east') : page.locator('.go-notes > div:has(.go-detail-scroller)'),

		async open() {
			await ctx.route('notes');
			await d.west().getByText('RD Manage', {exact: true}).waitFor({timeout: 30000});
			await ctx.wait(1500)
		},

		button(region, icon) {
			return region.locator('button, i.go-row-menu').filter({hasText: exact(icon)}).first()
		},

		bookRow(name) {
			return d.bookList().locator(c ? 'tr' : 'li').filter({has: page.getByText(name, {exact: true})}).first()
		},
		async clickBook(name) { await d.bookRow(name).getByText(name, {exact: true}).click(); await ctx.wait(1200) },
		async toggleBook(name) {
			await d.bookRow(name).locator(c ? 'input[type=checkbox], .check' : '.go-check').first().click();
			await ctx.wait(1200)
		},
		bookList() { return d.west().locator(c ? 'table.goui-table' : '.go-check-list').first() },
		async books() { return stable(() => lines(d.bookList().locator(c ? 'tr td:nth-child(2)' : 'li .go-check-list-text'))) },
		async checkedBooks() {
			return (await stable(() => lines(d.bookList().locator(c ? 'tr.selected td:nth-child(2)' : 'li.neo-selected .go-check-list-text')))).sort()
		},
		async selectAllBooks() {
			await d.west().locator(c ? 'menu input[type=checkbox]' : 'button.go-check').first().click();
			await ctx.wait(1200)
		},
		async bookMenu(name) {
			const row = d.bookRow(name);
			await row.hover();
			await d.button(row, 'more_vert').click();
			await ctx.wait(600)
		},

		rows() { return d.center().locator(c ? 'tr.data' : '.neo-grid-row') },
		// neo marks encrypted notes with a 🔒 before the name
		row(name) { return d.rows().filter({has: page.getByText(new RegExp('^\\s*(🔒\\s*)?' + name + '\\s*$', 'u'))}).first() },
		async gridNames() {
			// visible rows only: neo's virtual grid keeps hidden buffer rows with old content
			return stable(async () => (await d.rows().evaluateAll(rows => rows.filter(r => r.checkVisibility({visibilityProperty: true, opacityProperty: true})).map(r => [...r.querySelectorAll('td, .neo-grid-cell')]
				.map(cell => cell.innerText.trim()).find(Boolean) || ''))).map(n => n.replace(/^(lock|🔒)\s*/u, '')))
		},
		async clickRow(name, modifiers) { await d.row(name).click({modifiers}); await ctx.wait(1500) },
		async tableTitle() { return (await lines(d.center().locator(c ? 'menu.goui-toolbar' : '.neo-toolbar').first())).slice(0, 2) },

		/** name and content of the note in the detail (its first card), not the other cards */
		async detailContent() { return stable(() => lines(d.east().locator(c ? '.normalize.card' : '.go-detail-scroller .go-card').first())) },
		async detailLines() { return lines(d.east().locator(c ? '.scroll' : '.go-detail-scroller').first()) },

		menu() { return page.locator(c ? '.goui-dropdown:visible' : '.go-menu:visible').last() },
		menuItem(text) { return d.menu().locator(c ? 'button' : 'li').filter({hasText: exact(text.replace(/^/, ''))}).or(
			d.menu().locator(c ? 'button' : 'li').filter({hasText: new RegExp('^\\s*[a-z_]*\\s*' + text + '\\s*$')})).first() },
		async menuItems() {
			return d.menu().locator(c ? 'button' : 'li').evaluateAll(els => els.map(el => {
				const text = el.innerText.split('\n').map(l => l.trim()).filter(l => l && !/^[a-z_]+$/.test(l)).join(' ');
				return text + (el.disabled || el.closest('[disabled], .neo-disabled') || el.classList.contains('neo-disabled') ? ' (disabled)' : '')
			}).filter(t => t && t !== ' (disabled)'))
		},

		dialog() { return page.locator(c ? '.goui-window:visible' : '.neo-dialog:visible').last() },
		field(name) { return d.dialog().locator(`input[name="${name}"]`).first() },
		async save() { await d.dialog().locator('button').filter({hasText: exact('Save')}).click(); await ctx.wait(2000) },
		/** a note or book dialog (one with a name field) is open: not a password prompt or a confirm box */
		async dialogOpen() { return await page.locator(c ? '.goui-window:visible' : '.neo-dialog:visible').filter({has: page.locator('input[name=name]')}).count() > 0 },
		async closeDialog() { await d.button(d.dialog(), 'close').click(); await ctx.wait(800) },
		editor() { return d.dialog().locator('[contenteditable=true]:visible, textarea:visible').first() },
		/** puts the cursor in the editor and types (26's Markdown textarea is covered by its own layer: focus it) */
		async typeContent(text) {
			await d.editor().click({timeout: 3000}).catch(() => d.editor().focus());
			await ctx.page.keyboard.type(text)
		},
		typeButton() { return d.dialog().locator('button').filter({hasText: /^\s*(html|markdown)\s*$/}).first() },
		/** the editor type as the type switch shows it (both clients: its icon is the type), `hidden` without the switch */
		async editorKind() {
			return await d.typeButton().isVisible().catch(() => false) ? (await d.typeButton().innerText()).trim() : 'hidden'
		},
		/** types into the search field a search button opened */
		async search(region, text) {
			await d.button(region, 'search').click();
			await ctx.wait(700);
			const input = region.locator('input:visible:not([type=checkbox])').first();
			await input.fill(text);
			await ctx.wait(1500)
		},
		async tabs() { return lines(d.dialog().locator(c ? '.goui-cardmenu button' : '.neo-tab-header-button')) },

		/** the confirm / prompt box on top: its text, and answers it */
		async confirmText() {
			const box = page.locator(c ? '.goui-window.modal:visible, .goui-window:visible' : '.go-confirm-dialog:visible, .neo-dialog:visible').last();
			return (await lines(box)).filter(l => !/^(Yes|No|OK|Cancel)$/.test(l)).join(' ')
		},
		async answer(yes = true) {
			await page.locator('button:visible').filter({hasText: yes ? /^\s*(Yes|OK|Ok|Delete)\s*$/ : /^\s*(No|Cancel)\s*$/}).last().click();
			await ctx.wait(1500)
		},
		async prompt(value) {
			// the prompt's own window (the nearest box around its title with an input): a note dialog behind it has
			// password fields too
			const title = page.getByText(/^Enter password/).last(),
				  box = await title.count() ? title.locator('xpath=ancestor::*[.//input][1]') : page;
			await box.locator('input:visible').last().fill(value);
			await box.locator('button:visible').filter({hasText: /^\s*(OK|Ok)\s*$/}).last().click();
			await ctx.wait(1500)
		},
		/** the visible notification / alert texts */
		async messages() {
			return lines(page.locator(c ? '.goui-notifier:visible, .goui-window.modal:visible, .x-window:visible' : '.go-notification:visible, .neo-toast:visible, .go-confirm-dialog:visible, .neo-dialog:visible'))
		},
		/** the route, with ids replaced by note names (classic `note/<id>`, neo `notes/note/<id>`) */
		async route() {
			const hash = decodeURIComponent(new URL(page.url()).hash.slice(1)),
				  id = hash.match(/(\d+)$/)?.[1];
			let name = id && ctx.names.Note[id];
			if (id && !name) {
				const r = await ctx.api.user.call([['Note/get', {ids: [id], properties: ['name']}, 'g']]);
				name = r.g.list[0]?.name ?? '<gone>'
			}
			return (id ? hash.replace(/\d+$/, name) : hash).replace(/^notes\//, '')
		}
	};
	return d
}

// ---------------------------------------------------------------------------------------------------- scenarios

/** setup helpers: change rdtest's settings or rights before the login */
const settings = values => ({api, ids}) => api.admin.call([['User/set', {update: {[ids.userId]: {notesSettings: {
	...values, ...values.defaultNoteBookId ? {defaultNoteBookId: ids.books[values.defaultNoteBookId]} : {},
	...values.lastNoteBookIds ? {lastNoteBookIds: values.lastNoteBookIds.map(k => ids.books[k])} : {}}}}}, 's']]);

const observeList = async (ctx, d) => {
	ctx.observe('checkedBooks', await d.checkedBooks());
	ctx.observe('grid', await d.gridNames())
};

export const scenarios = [
	{
		id: 's01-open', title: 'Module opens: books, default book checked, its notes', rows: [1, 8, 9],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			ctx.observe('books', await d.books());
			await observeList(ctx, d)
		}
	},
	{
		id: 's02-deeplink', title: 'Route to a note outside the grid (Write note in RD Write)', rows: [2],
		async steps(ctx) {
			const d = driver(ctx);
			// a link to the note, opened in a new page load
			await ctx.goto((ctx.client === 'classic' ? '?webclient=classic#note/' : '?webclient=neo#notes/note/') + ctx.ids.notes.write);
			await d.east().getByText('Write content').waitFor({timeout: 20000});
			ctx.observe('detail', await d.detailContent())
		}
	},
	{
		id: 's03-remember', title: 'Remember last: starts in the last books, checking one stores it', rows: [9, 10, 64],
		setup: settings({rememberLastItems: true, lastNoteBookIds: ['w']}),
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await observeList(ctx, d);
			await d.toggleBook('RD Read');
			ctx.observe('checkedAfter', await d.checkedBooks())
		}
	},
	{
		id: 's04-remember-empty', title: 'Remember last with an empty saved list', rows: [9],
		setup: settings({rememberLastItems: true, lastNoteBookIds: []}),
		async steps(ctx) { const d = driver(ctx); await d.open(); await observeList(ctx, d) }
	},
	{
		id: 's05-check-books', title: 'Checking a second book filters the grid; title lists the books', rows: [11, 22],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			ctx.observe('title', await d.tableTitle());
			await d.toggleBook('RD Write');
			await observeList(ctx, d);
			ctx.observe('titleAfter', await d.tableTitle())
		}
	},
	{
		id: 's06-click-book-name', title: 'Clicking a book name (not its box)', rows: [11],
		async steps(ctx) { const d = driver(ctx); await d.open(); await d.clickBook('RD Write'); await observeList(ctx, d) }
	},
	{
		id: 's07-select-all', title: 'Select all books', rows: [12],
		async steps(ctx) { const d = driver(ctx); await d.open(); await d.selectAllBooks(); await observeList(ctx, d) }
	},
	{
		id: 's08-book-search', title: 'Search in the books', rows: [13],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.search(d.west(), 'Wri');
			ctx.observe('books', await d.books())
		}
	},
	{
		id: 's09-book-add', title: 'Add a book', rows: [14],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.button(d.west(), 'add').click();
			await ctx.wait(1000);
			const before = await d.books();
			await d.field('name').fill('RD New book');
			await d.save();
			ctx.observe('dialogOpen', await d.dialogOpen());
			ctx.observe('books', await changed(ctx, 'books', before, () => lines(d.bookList().locator(ctx.client === 'classic' ? 'tr td:nth-child(2)' : 'li .go-check-list-text'))))
		}
	},
	{
		id: 's10-book-menu-rights', title: 'Book ⋮ menu: Edit/Delete by level (write book, manage book)', rows: [15, 16],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.bookMenu('RD Write');
			ctx.observe('writeBookMenu', await d.menuItems());
			await ctx.page.keyboard.press('Escape');
			await ctx.wait(500);
			await d.bookMenu('RD Manage');
			ctx.observe('manageBookMenu', await d.menuItems())
		}
	},
	{
		id: 's11-book-edit', title: 'Edit a book through ⋮ Edit', rows: [15],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.bookMenu('RD Manage');
			await d.menuItem('Edit').click();
			await ctx.wait(1500);
			ctx.observe('nameValue', await d.field('name').inputValue());
			const before = await d.books();
			await d.field('name').fill('RD Renamed');
			await d.save();
			ctx.observe('books', await changed(ctx, 'books', before, () => d.books()))
		}
	},
	{
		id: 's12-book-delete', title: 'Delete a book through ⋮ Delete and confirm', rows: [16],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.bookMenu('RD Manage');
			await d.menuItem('Delete').click();
			await ctx.wait(1000);
			ctx.info('confirm', await d.confirmText());
			const before = await d.books();
			await d.answer(true);
			ctx.observe('books', await changed(ctx, 'books', before, () => lines(d.bookList().locator(ctx.client === 'classic' ? 'tr td:nth-child(2)' : 'li .go-check-list-text'))))
		}
	},
	{
		id: 's13-book-delete-no-right', title: 'Without mayChangeNoteBooks: Delete of a managed book disabled', rows: [66],
		setup: async ({api}) => {
			const m = await api.admin.call([['Module/query', {filter: {}}, 'q'], ['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'name', 'package']}, 'g']]),
				  notes = m.g.list.find(x => x.name === 'notes' && x.package === 'community');
			await api.admin.call([['Module/set', {update: {[notes.id]: {['permissions/' + shared.groupId]: {rights: {mayRead: true, mayChangeNoteBooks: false}}}}}, 's']])
		},
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.bookMenu('RD Manage');
			ctx.observe('manageBookMenu', await d.menuItems());
			ctx.observe('addBookButtonShown', await d.button(d.west(), 'add').isVisible())
		},
		// back to the normal rights for the next scenario
		async state(args) {
			const out = await state(args),
				  m = await args.api.admin.call([['Module/query', {filter: {}}, 'q'], ['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'name', 'package']}, 'g']]),
				  notes = m.g.list.find(x => x.name === 'notes' && x.package === 'community');
			await args.api.admin.call([['Module/set', {update: {[notes.id]: {['permissions/' + shared.groupId]: {rights: {mayRead: true, mayChangeNoteBooks: true}}}}}, 's']]);
			return out
		}
	},
	{
		id: 's14-search', title: 'Toolbar search: text, then name:value', rows: [21],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.search(d.center(), 'Beta');
			ctx.observe('text', await d.gridNames());
			await d.center().locator('input:visible').first().fill('name:Alpha');
			await ctx.wait(1500);
			ctx.observe('nameValue', await d.gridNames())
		}
	},
	{
		id: 's15-add-disabled', title: 'Add with no book checked, then with only the read-only book', rows: [23],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.toggleBook('RD Manage');
			ctx.observe('noneChecked', {checked: await d.checkedBooks(), addDisabled: await isDisabled(d.button(d.center(), 'add'))});
			await d.toggleBook('RD Read');
			ctx.observe('readChecked', {checked: await d.checkedBooks(), addDisabled: await isDisabled(d.button(d.center(), 'add'))});
			if (!await isDisabled(d.button(d.center(), 'add'))) {
				await d.button(d.center(), 'add').click();
				await ctx.wait(1500);
				ctx.observe('dialogBook', await d.field('noteBookId').inputValue())
			}
		}
	},
	{
		id: 's16-add-note', title: 'Add a note in the checked book: options, required name, save, selected after', rows: [23, 24, 45, 47],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.toggleBook('RD Write');
			await d.button(d.center(), 'add').click();
			await ctx.wait(1500);
			ctx.observe('dialogBook', await d.field('noteBookId').inputValue());
			await d.field('noteBookId').click();
			await ctx.page.keyboard.press('ArrowDown');
			await ctx.wait(1200);
			await ctx.shot('picker');
			// the book names shown outside the west list: the picker's options
			ctx.observe('bookOptions', await ctx.page.evaluate(() => [...document.querySelectorAll('body *')].filter(el =>
				el.childElementCount === 0 && /^RD /.test(el.textContent.trim()) && el.getBoundingClientRect().height > 0 &&
				!el.closest('.west, .go-check-list, input, .center, .neo-grid-container, .goui-cardmenu, .neo-tab-header-toolbar, label') &&
				!/(set|text)$|,/.test(el.textContent.trim())).map(el => el.textContent.trim()).sort()));
			// close the picker by clicking the name field (Escape closes the whole dialog, in both clients)
			await d.field('name').click();
			await ctx.wait(500);
			await d.save();
			ctx.observe('emptyNameDialogOpen', await d.dialogOpen());
			await d.field('name').fill('RD Added note');
			await d.typeContent('Added text');
			await d.save();
			ctx.observe('dialogOpen', await d.dialogOpen());
			ctx.observe('route', await d.route());
			ctx.observe('detail', await d.detailContent())
		}
	},
	{
		id: 's17-row-detail', title: 'Row click: detail, route, Markdown rendered', rows: [25, 32, 33],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.clickRow('Beta note');
			ctx.observe('route', await d.route());
			ctx.observe('detail', await d.detailContent());
			ctx.observe('markdownHeading', await d.east().locator('h1').filter({hasText: 'Beta heading'}).count())
		}
	},
	{
		id: 's18-dblclick', title: 'Double click edits', rows: [26],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.row('Alpha note').dblclick();
			await ctx.wait(2000);
			ctx.observe('dialogOpen', await d.dialogOpen());
			ctx.observe('name', await d.dialogOpen() ? await d.field('name').inputValue() : null)
		}
	},
	{
		id: 's19-delete-key', title: 'Delete key deletes the selection after confirm', rows: [27],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.clickRow('Alpha note');
			await d.row('Alpha note').focus().catch(() => {});
			await ctx.page.keyboard.press('Delete');
			await ctx.wait(1000);
			ctx.observe('asksToConfirm', !!(await d.confirmText())); ctx.info('confirm', await d.confirmText());
			await d.answer(true);
			ctx.observe('grid', await d.gridNames())
		}
	},
	{
		id: 's20-multi-delete', title: 'Multi-select toolbar: delete two notes', rows: [28],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.clickRow('Alpha note');
			await d.clickRow('Beta note', ['ControlOrMeta']);
			ctx.observe('toolbar', await d.tableTitle());
			await d.button(d.center(), 'delete').click();
			await ctx.wait(1000);
			ctx.observe('asksToConfirm', !!(await d.confirmText())); ctx.info('confirm', await d.confirmText());
			await d.answer(true);
			ctx.observe('grid', await d.gridNames())
		}
	},
	{
		id: 's21-more-menu', title: 'Grid ⋮ menu: Import, Export formats', rows: [30, 31],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.button(d.center(), 'more_vert').click();
			await ctx.wait(800);
			ctx.observe('menu', await d.menuItems());
			await d.menuItem('Export').hover();
			await ctx.wait(800);
			ctx.observe('exportMenu', await d.menuItems())
		}
	},
	{
		id: 's22-export-csv', title: 'Export CSV of the shown query', rows: [31],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.toggleBook('RD Write');
			await d.button(d.center(), 'more_vert').click();
			await ctx.wait(800);
			await d.menuItem('Export').hover();
			await ctx.wait(800);
			const download = ctx.page.waitForEvent('download', {timeout: 30000}).catch(() => null);
			await d.menuItem('Comma Separated Values').click();
			await ctx.wait(1500);
			await ctx.shot('export');
			// both clients ask for the columns first: tick "name", export
			const columns = ctx.page.locator(ctx.client === 'classic' ? '.x-window:visible, .goui-window:visible' : '.neo-dialog:visible').filter({hasText: 'Select columns'}).last();
			// 26 ticks the box from its label; in neo a click on the name only selects the row: tick the box itself
			if (ctx.client === 'classic') {
				await columns.getByText('name', {exact: true}).click()
			} else {
				await columns.locator('.neo-grid-row').filter({has: ctx.page.getByText('name', {exact: true})}).locator('.neo-grid-cell').first().click()
			}
			await ctx.wait(400);
			await columns.locator('button').filter({hasText: /^\s*Export\s*$/}).click();
			const file = await download;
			if (file) {
				const text = await (await file.createReadStream()).toArray().then(chunks => Buffer.concat(chunks).toString('utf8'));
				// which notes are in the file (content has line breaks: no line-based parsing)
				ctx.observe('csvNames', Object.values(ctx.names.Note).filter(n => text.includes(n)).sort());
				ctx.info('csvHeader', text.split('\n')[0].trim())
			} else {
				ctx.observe('csvNames', 'no download')
			}
		}
	},
	{
		id: 's23-detail-read', title: 'Detail of a read-only note: Edit and Delete disabled', rows: [35, 36],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.toggleBook('RD Read');
			await d.clickRow('Read note');
			ctx.observe('editDisabled', await isDisabled(d.button(d.east(), 'edit')));
			await d.button(d.east(), 'more_vert').click();
			await ctx.wait(800);
			ctx.observe('menu', await d.menuItems())
		}
	},
	{
		id: 's24-detail-delete', title: 'Detail ⋮ Delete with confirm', rows: [36],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.clickRow('Alpha note');
			await d.button(d.east(), 'more_vert').click();
			await ctx.wait(800);
			ctx.observe('menu', await d.menuItems());
			await d.menuItem('Delete').click();
			await ctx.wait(1000);
			ctx.observe('asksToConfirm', !!(await d.confirmText())); ctx.info('confirm', await d.confirmText());
			await d.answer(true);
			ctx.observe('grid', await d.gridNames());
			ctx.observe('route', await d.route())
		}
	},
	{
		id: 's25-detail-cards', title: 'Detail cards: custom fields (tab and inline set), comments, links, history', rows: [39, 40, 41, 42, 43],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.clickRow('Alpha note');
			await ctx.wait(1500);
			const text = (await d.detailLines()).join('\n');
			ctx.observe('cards', Object.fromEntries(['tab value', 'inline value', 'RD Tab set', 'RD Inline set', 'Comments', 'History', 'Files', 'Links']
				.map(k => [k, text.includes(k)])));
		}
	},
	{
		id: 's26-edit-note', title: 'Edit an existing note: type switch hidden, rename, save', rows: [35, 47, 50],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.clickRow('Alpha note');
			await d.button(d.east(), 'edit').click();
			await ctx.wait(2000);
			ctx.observe('typeSwitchShown', await d.button(d.dialog(), 'html').isVisible().catch(() => false));
			ctx.observe('editor', await d.editorKind());
			await d.field('name').fill('Alpha renamed');
			await d.save();
			ctx.observe('dialogOpen', await d.dialogOpen())
		}
	},
	{
		id: 's27-dialog-tabs', title: 'Note dialog: custom field sets as tabs', rows: [52],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.clickRow('Alpha note');
			await d.button(d.east(), 'edit').click();
			await ctx.wait(2000);
			ctx.observe('tabs', await d.tabs());
			ctx.observe('inlineFieldOnGeneral', await d.field('customFields.rdInlineText').isVisible().catch(() => false))
		}
	},
	{
		id: 's28-default-editor', title: 'New note uses the default editor from the settings (markdown)', rows: [48],
		setup: settings({defaultType: 'markdown'}),
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.button(d.center(), 'add').click();
			await ctx.wait(1500);
			ctx.observe('editor', await d.editorKind());
			await d.field('name').fill('RD Markdown note');
			await d.typeContent('# MD');
			await d.save()
		}
	},
	{
		id: 's29-switch-type', title: 'Switch HTML → Markdown of a new note asks first, then saves as markdown', rows: [49],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.button(d.center(), 'add').click();
			await ctx.wait(1500);
			await d.field('name').fill('RD Switched note');
			await d.typeContent('some html');
			const asked = shows(ctx.page, 'Switching the editor will clear the content');
			await d.button(d.dialog(), 'html').click();
			ctx.observe('asksToConfirm', await asked);
			await d.answer(true);
			ctx.observe('editor', await d.editorKind());
			await d.typeContent('**md**');
			await d.save()
		}
	},
	{
		id: 's30-discard', title: 'Closing a changed new note asks to discard', rows: [55],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.button(d.center(), 'add').click();
			await ctx.wait(1500);
			await d.field('name').fill('RD Unsaved');
			await d.closeDialog();
			ctx.observe('asked', await d.confirmText());
			await d.answer(true);
			ctx.observe('dialogOpen', await d.dialogOpen())
		}
	},
	{
		id: 's31-encrypt-new', title: 'Encrypt a new note: mismatch message, then saved encrypted', rows: [56, 57],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.button(d.center(), 'add').click();
			await ctx.wait(1500);
			ctx.observe('lockIconBefore', await d.dialog().locator('button').filter({hasText: /^\s*(lock|lock_open)\s*$/}).first().innerText());
			await d.field('name').fill('RD Secret');
			await d.typeContent('Top secret');
			await d.dialog().locator('button').filter({hasText: /^\s*(lock|lock_open)\s*$/}).first().click();
			await ctx.wait(600);
			ctx.observe('lockIconOn', await d.dialog().locator('button').filter({hasText: /^\s*(lock|lock_open)\s*$/}).first().innerText());
			const pw = d.dialog().locator('input[type=password]');
			await pw.nth(0).fill('newpw1');
			await pw.nth(1).fill('other');
			await pw.nth(1).press('Tab');
			await d.save();
			const mismatchShown = shows(ctx.page, 'Passwords do not match', 3000);
			await d.save();
			await ctx.shot('mismatch');
			ctx.observe('mismatch', {dialogOpen: await d.dialogOpen(), messageShown: await mismatchShown});
			await pw.nth(1).fill('newpw1');
			await d.save();
			ctx.observe('dialogOpen', await d.dialogOpen())
		}
	},
	{
		id: 's32-detail-encrypted', title: 'Open an encrypted note in the detail, enter the password', rows: [60],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.clickRow('Encrypted note');
			await ctx.wait(1000);
			ctx.observe('promptOnOpen', await ctx.page.locator('input[type=password]:visible').count() > 0);
			if (!await ctx.page.locator('input[type=password]:visible').count()) {
				await d.east().getByText('Click here to decrypt', {exact: false}).click();
				await ctx.wait(800)
			}
			await d.prompt(ENC_PW);
			ctx.observe('detail', await d.detailContent())
		}
	},
	{
		id: 's33-detail-wrong-pw', title: 'Encrypted note in the detail: wrong password', rows: [60],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.clickRow('Encrypted note');
			await ctx.wait(1000);
			if (!await ctx.page.locator('input[type=password]:visible').count()) {
				await d.east().getByText('Click here to decrypt', {exact: false}).click();
				await ctx.wait(800)
			}
			const shown = shows(ctx.page, 'Wrong password');
			await d.prompt('wrong');
			ctx.observe('wrongPasswordShown', await shown);
			ctx.observe('detailHasHidden', (await d.detailLines()).includes('Hidden text'))
		}
	},
	{
		id: 's34-legacy', title: 'Old server-encrypted note: password, Note/decrypt, read-only', rows: [62],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.clickRow('Legacy note');
			await ctx.wait(1000);
			ctx.observe('promptOnOpen', await ctx.page.locator('input[type=password]:visible').count() > 0);
			if (!await ctx.page.locator('input[type=password]:visible').count()) {
				await d.east().getByText('Click here to decrypt', {exact: false}).click().catch(() => {});
				await ctx.wait(800)
			}
			if (await ctx.page.locator('input[type=password]:visible').count()) {
				await d.prompt('legacy1')
			}
			ctx.observe('detail', await d.detailContent());
			ctx.observe('editDisabled', await isDisabled(d.button(d.east(), 'edit')))
		}
	},
	{
		id: 's35-edit-encrypted-unlock', title: 'Edit an encrypted note, turn the lock off, save unencrypted', rows: [58, 59],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			await d.row('Encrypted note').dblclick();
			await ctx.wait(1500);
			// a password prompt over the dialog (26 shows it a moment after the dialog)
			ctx.observe('asksPassword', await shows(ctx.page, 'Enter password to decrypt', 6000));
			await d.prompt(ENC_PW);
			// 26: asks a second time? (recorded, then answered)
			await ctx.shot('after-prompt');
			const again = await shows(ctx.page, 'Enter password to decrypt', 1500);
			ctx.observe('promptedAgain', again);
			if (again) await d.prompt(ENC_PW);
			ctx.observe('editorText', (await d.editor().innerText().catch(() => '')).trim());
			await d.dialog().locator('button').filter({hasText: /^\s*(lock|lock_open)\s*$/}).first().click();
			await ctx.wait(500);
			await d.save();
			ctx.observe('dialogOpen', await d.dialogOpen())
		}
	},
	{
		id: 's36-header-add', title: 'Header + → Note', rows: [3],
		async steps(ctx) {
			const d = driver(ctx);
			await d.open();
			// the global + is the rightmost "add" in the top bar (neo also has a workspace + on the left)
			const adds = ctx.page.locator('button:visible, .x-btn:visible').filter({hasText: exact('add')}),
				  boxes = await Promise.all((await adds.all()).map(async b => ({b, r: await b.boundingBox()})));
			await boxes.filter(x => x.r && x.r.y < 50).sort((x, y) => y.r.x - x.r.x)[0].b.click();
			await ctx.wait(1000);
			await ctx.shot('menu');
			await ctx.page.locator('.goui-dropdown:visible, .x-menu:visible, .go-menu:visible').last().getByText('Note', {exact: true}).click();
			await ctx.wait(1500);
			ctx.observe('dialogBook', await d.field('noteBookId').inputValue());
			await d.field('name').fill('RD Header note');
			await d.save()
		}
	},
	{
		id: 's38-settings', title: 'My account → Notes: default book, start in, default editor', rows: [7, 63, 64, 65],
		async steps(ctx) {
			const d = driver(ctx), page = ctx.page, c = ctx.client === 'classic';
			await d.open();
			await page.locator(c ? 'button.x-btn-text' : 'button.go-header-avatar').filter({hasText: 'RT'}).first().click();
			await ctx.wait(800);
			await page.getByText(/^My account$/).last().click();
			await ctx.wait(2500);
			await page.locator(c ? '.x-window:visible' : '.neo-dialog:visible').last().getByText('Notes', {exact: true}).first().click();
			await ctx.wait(1500);
			await ctx.shot('settings');
			ctx.observe('fields', (await lines(page.locator(c ? '.x-window:visible' : '.neo-dialog:visible').last())).filter(l => /note|book|editor|start|remember|html|markdown/i.test(l)))
		}
	},
	{
		id: 's39-phone-list', title: 'Phone: list of the default book, tap a note, back', rows: [44, 61, 67], phone: true,
		async steps(ctx) {
			const page = ctx.page;
			await ctx.route('notes');
			await ctx.wait(4000);
			ctx.observe('hasAlpha', await page.getByText('Alpha note').locator('visible=true').first().isVisible().catch(() => false));
			ctx.observe('encryptedContentShown', await page.getByText('Hidden text').count() + await page.getByText('{ENCRYPTED', {exact: false}).locator('visible=true').count());
			await page.getByText('Alpha note').locator('visible=true').first().click();
			await ctx.wait(2000);
			ctx.observe('detailShown', await page.getByText('Alpha content').locator('visible=true').last().isVisible().catch(() => false));
			ctx.observe('route', decodeURIComponent(new URL(page.url()).hash).replace(/\d+$/, id => ctx.names.Note[id] ?? id).replace(/^#notes\//, '#'))
		}
	}
];
