/**
 * Core data layer scenarios for the differential runner `runtimeDiff.mjs` (docs/neo-runtime-diff-core.md): the same
 * user actions in GO 26's client (`?webclient=classic`) and in neo, on carrier screens whose 26 client uses the ExtJS
 * data layer (`go.data.Store` / `go.data.EntityStore` / `go.Jmap`: address book, tasks, System settings users and
 * groups) and one on 26's GOUI data source (notes), to compare how each client speaks JMAP: query paging and total,
 * get, set with ifInState, push refetch, conflicts, errors and batching. `protocol.mjs` prints the requests of a run.
 *
 *   cd www/views/neo && ~/.claude/scripts/e2e-slot.sh env NEO_CREDENTIALS=<credentials.local> \
 *     node e2e/diff/runtimeDiff.mjs --scenarios e2e/diff/core.scenarios.mjs --url http://localhost:8035/
 *   node e2e/diff/protocol.mjs test-results/runtime-diff/core
 *
 * Runs as neotest (and neoadmin for System settings) on a card instance: the seed makes and deletes `RDC …` address
 * books, note books, task lists and groups shared with neotest. Never on :8026 / :8027 or a live instance.
 */

export const module = {
	name    : 'core',
	entities: ['Contact', 'AddressBook', 'Note', 'NoteBook', 'Task', 'TaskList', 'Group'],
	ignore  : [
		{call: /^User\/setActiveItem /, client: 'neo', reason: 'intended: neo reports the open item for AI assistants (core ActiveItem)'}
	]
};

export const users = {admin: 'admin_', user: ''};

export const PREFIX   = 'RDC ',
	  CONTACTS = 55,
	  shared   = {};

const pad = n => String(n).padStart(2, '0');

/** id of the personal group of a user (the group ACLs are given to) */
async function personalGroup(api, userId) {
	const r = await api.call([['Group/query', {filter: {}}, 'q'], ['Group/get', {'#ids': {resultOf: 'q', name: 'Group/query', path: '/ids'}, properties: ['id', 'name', 'isUserGroupFor']}, 'g']]);
	return String(r.g.list.find(g => String(g.isUserGroupFor) === String(userId)).id)
}

export async function prepare({api}) {
	shared.adminId = String(api.userId)
}

/**
 * Deletes what earlier runs made: every `RDC …` book, list and group the admin sees. shortcut: owned by name prefix,
 * fine on a card's own throwaway database (the runner refuses other hosts); record created ids if it ever runs on a
 * shared one.
 */
async function removeOwn({admin}) {
	const r = await admin.call([
		['AddressBook/query', {filter: {}}, 'aq'], ['AddressBook/get', {'#ids': {resultOf: 'aq', name: 'AddressBook/query', path: '/ids'}, properties: ['id', 'name']}, 'ag'],
		['NoteBook/query', {filter: {}}, 'nq'], ['NoteBook/get', {'#ids': {resultOf: 'nq', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name']}, 'ng'],
		['TaskList/query', {filter: {}}, 'tq'], ['TaskList/get', {'#ids': {resultOf: 'tq', name: 'TaskList/query', path: '/ids'}, properties: ['id', 'name']}, 'tg'],
		['Group/query', {filter: {}}, 'gq'], ['Group/get', {'#ids': {resultOf: 'gq', name: 'Group/query', path: '/ids'}, properties: ['id', 'name']}, 'gg']
	]);
	const mine = list => list.filter(x => x.name?.startsWith(PREFIX)).map(x => x.id),
		  calls = [['AddressBook', 'ag'], ['NoteBook', 'ng'], ['TaskList', 'tg'], ['Group', 'gg']]
			  .map(([e, k]) => [e, mine(r[k].list)]).filter(([, ids]) => ids.length)
			  .map(([e, ids], i) => [e + '/set', {destroy: ids}, 'd' + i]);
	calls.length && await admin.call(calls)
}

/**
 * Before every scenario and client: an address book with 55 contacts, a note book with 3 notes, a task list with
 * 3 tasks (all shared with neotest, manage) and a group, by name.
 */
export async function seed({api}) {
	const {admin, user} = api;

	await removeOwn(api);
	shared.userId ??= String(user.userId);
	shared.groupId ??= await personalGroup(admin, shared.userId);

	const acl = {[shared.groupId]: 50},
		  made = await admin.call([
			  ['AddressBook/set', {create: {b: {name: PREFIX + 'Book', acl}}}, 'ab'],
			  ['NoteBook/set', {create: {b: {name: PREFIX + 'Notes', acl}}}, 'nb'],
			  ['TaskList/set', {create: {b: {name: PREFIX + 'Tasks', role: 'list', acl}}}, 'tl'],
			  ['Group/set', {create: {g: {name: PREFIX + 'Group'}}}, 'gr']
		  ]),
		  bookId = made.ab.created.b.id, noteBookId = made.nb.created.b.id, taskListId = made.tl.created.b.id;

	const contacts = Object.fromEntries(Array.from({length: CONTACTS}, (_, i) => ['c' + pad(i + 1),
			  {addressBookId: bookId, firstName: 'RDC', lastName: 'Contact ' + pad(i + 1), jobTitle: 'Job ' + pad(i + 1)}])),
		  content = await admin.call([
			  ['Contact/set', {create: contacts}, 'c'],
			  ['Note/set', {create: Object.fromEntries(['Alpha', 'Beta', 'Gamma'].map(n => [n, {noteBookId, name: PREFIX + n, content: '<p>' + n + '</p>'}]))}, 'n'],
			  ['Task/set', {create: Object.fromEntries(['One', 'Two', 'Three'].map(n => [n, {tasklistId: taskListId, title: PREFIX + 'Task ' + n, start: '2026-12-01'}]))}, 't']
		  ]);

	// neotest subscribes to the list, so the tasks module shows it
	await user.call([['TaskList/set', {update: {[taskListId]: {isSubscribed: true}}}, 's']]).catch(() => {});

	const C = Object.fromEntries(Object.entries(content.c.created).map(([k, v]) => [k, v.id])),
		  N = Object.fromEntries(Object.entries(content.n.created).map(([k, v]) => [k, v.id])),
		  T = Object.fromEntries(Object.entries(content.t.created).map(([k, v]) => [k, v.id]));

	return {
		ids  : {bookId, noteBookId, taskListId, groupId: made.gr.created.g.id, contacts: C, notes: N, tasks: T},
		names: {
			AddressBook: {[bookId]: PREFIX + 'Book'},
			NoteBook   : {[noteBookId]: PREFIX + 'Notes'},
			TaskList   : {[taskListId]: PREFIX + 'Tasks'},
			Group      : {[made.gr.created.g.id]: PREFIX + 'Group'},
			Contact    : Object.fromEntries(Object.entries(C).map(([k, id]) => [id, 'Contact ' + k.slice(1)])),
			Note       : Object.fromEntries(Object.entries(N).map(([k, id]) => [id, k])),
			Task       : Object.fromEntries(Object.entries(T).map(([k, id]) => [id, 'Task ' + k])),
			User       : {[shared.userId]: 'neotest'}
		}
	}
}

/** what the seeded records hold now, by name */
export async function state({api}) {
	const r = await api.admin.call([
		['AddressBook/query', {filter: {}}, 'aq'], ['AddressBook/get', {'#ids': {resultOf: 'aq', name: 'AddressBook/query', path: '/ids'}, properties: ['id', 'name']}, 'ag'],
		['NoteBook/query', {filter: {}}, 'nq'], ['NoteBook/get', {'#ids': {resultOf: 'nq', name: 'NoteBook/query', path: '/ids'}, properties: ['id', 'name']}, 'ng'],
		['TaskList/query', {filter: {}}, 'tq'], ['TaskList/get', {'#ids': {resultOf: 'tq', name: 'TaskList/query', path: '/ids'}, properties: ['id', 'name']}, 'tg'],
		['Group/query', {filter: {}}, 'gq'], ['Group/get', {'#ids': {resultOf: 'gq', name: 'Group/query', path: '/ids'}, properties: ['id', 'name']}, 'gg']
	]);
	const id = (list, name) => list.find(x => x.name === name)?.id,
		  book = id(r.ag.list, PREFIX + 'Book'), notes = id(r.ng.list, PREFIX + 'Notes'), tasks = id(r.tg.list, PREFIX + 'Tasks');

	const d = await api.admin.call([
		['Contact/query', {filter: {addressBookId: [book]}, sort: [{property: 'name'}]}, 'cq'],
		['Contact/get', {'#ids': {resultOf: 'cq', name: 'Contact/query', path: '/ids'}, properties: ['name', 'jobTitle', 'department']}, 'cg'],
		['Note/query', {filter: {noteBookId: [notes]}, sort: [{property: 'name'}]}, 'nq'],
		['Note/get', {'#ids': {resultOf: 'nq', name: 'Note/query', path: '/ids'}, properties: ['name', 'content']}, 'ng'],
		['Task/query', {filter: {tasklistId: [tasks]}, sort: [{property: 'title'}]}, 'tq'],
		['Task/get', {'#ids': {resultOf: 'tq', name: 'Task/query', path: '/ids'}, properties: ['title', 'progress']}, 'tg']
	]);
	return {
		contacts: d.cg.list.map(c => [c.name, c.jobTitle, c.department].filter(Boolean).join(' | ')),
		notes   : d.ng.list.map(n => n.name + ' | ' + n.content),
		tasks   : d.tg.list.map(t => t.title + ' | ' + t.progress),
		groups  : r.gg.list.filter(g => g.name.startsWith(PREFIX)).map(g => g.name).sort()
	}
}

export async function cleanup({api}) {
	await removeOwn(api)
}

// ------------------------------------------------------------------------------------------------------ drivers

/** lines of visible text, without material icon ligatures */
export async function lines(locator) {
	const text = await locator.evaluateAll(els => els.filter(el => el.checkVisibility()).map(el => el.innerText).join('\n'));
	return text.split('\n').map(l => l.trim()).filter(l => l && !/^[a-z_]+$/.test(l))
}

/** reads until two reads 700 ms apart agree (at most 8 s): lists update by push a moment after a change */
export async function stable(read) {
	let last = JSON.stringify(await read());
	for (let i = 0; i < 12; i++) {
		await new Promise(resolve => setTimeout(resolve, 700));
		const now = JSON.stringify(await read());
		if (now === last) return JSON.parse(now);
		last = now
	}
	return JSON.parse(last)
}

/** waits until `read()` differs from `before` (at most `ms`), then until it is stable */
export async function changed(ctx, key, before, read, ms = 12000) {
	const start = Date.now();
	while (Date.now() - start < ms && JSON.stringify(await read()) === JSON.stringify(before)) {
		await new Promise(resolve => setTimeout(resolve, 250))
	}
	ctx.info(key + 'UpdatedAfterMs', Date.now() - start);
	return Date.now() - start >= ms ? {unchangedAfter: ms} : stable(read)
}

export const exact = text => new RegExp('^\\s*' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$');

/** address book screen of both clients */
export function addressbook(ctx) {
	const page = ctx.page, c = ctx.client === 'classic';

	const d = {
		grid: () => c ? page.locator('.x-grid3:visible').filter({has: page.locator('.x-grid3-row')}).first() : page.locator('.neo-grid-container:visible').first(),
		rows: () => d.grid().locator(c ? '.x-grid3-row' : '.neo-grid-row'),
		row : name => d.rows().filter({hasText: name}).first(),

		async open() {
			await ctx.route('addressbook');
			// the tree node: classic also has a hidden "Address book" grid column with the name
			const node = page.getByText(PREFIX + 'Book', {exact: true}).locator('visible=true').first();
			await node.waitFor({timeout: 30000});
			await node.click();
			await d.rows().filter({hasText: /RDC Contact/}).first().waitFor({timeout: 15000});
			// both clients keep the user's sort: an earlier run may have left it descending
			if ((await d.names())[0] !== 'RDC Contact 01') {
				ctx.info('sortRestoredOnOpen', true);
				await d.sortByName()
			}
			await ctx.wait(1500)
		},
		/** the RDC contact names of the visible rows, in order */
		async names() {
			return stable(async () => (await d.rows().evaluateAll(rows => rows.filter(r => r.checkVisibility({visibilityProperty: true, opacityProperty: true}))
				.map(r => r.innerText))).map(t => t.match(/RDC Contact \d+|Contact \d+ RDC|RDC [\w ]+/)?.[0]).filter(Boolean))
		},
		/** "55 items" / total shown by the client */
		async total() {
			const text = (await lines(page.locator(c ? '.x-panel:visible' : '.neo-toolbar:visible, .neo-panel:visible'))).join(' ');
			return text.match(/(\d+) items?/)?.[1] ?? null
		},
		async selected() {
			return (await d.rows().evaluateAll((rows, cls) => rows.filter(r => r.classList.contains(cls) && r.checkVisibility()).map(r => r.innerText), c ? 'x-grid3-row-selected' : 'neo-selected'))
				.map(t => t.match(/RDC Contact \d+|Contact \d+/)?.[0]).filter(Boolean)
		},
		async scrollToEnd() {
			// the wheel over the grid, as a user scrolls (it scrolls what is under the mouse)
			const box = await d.grid().boundingBox();
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
			for (let i = 0; i < 8; i++) {
				await page.mouse.wheel(0, 2500);
				await ctx.wait(800)
			}
			await ctx.wait(1500)
		},
		async sortByName() {
			// neo: the sorted column's header (its label is not always drawn after a reload)
			await page.locator(c ? '.x-grid3-hd-name:visible' : '.neo-grid-header-button.neo-sort-asc:visible, .neo-grid-header-button.neo-sort-desc:visible').first().click();
			await ctx.wait(2500)
		},
		async search(text) {
			// the grid toolbar's search, not the header's global search
			const button = c ? page.locator('.x-toolbar:visible button.ic-search').first()
				: page.locator('.neo-toolbar:visible .neo-button:not(.go-header-button)').filter({hasText: exact('search')}).first();
			await button.click();
			await ctx.wait(700);
			const input = page.locator(c ? '.x-toolbar:visible input[name=text]' : '.neo-toolbar:visible input').locator('visible=true').last();
			// typed: the search fields react to key events (26's field slides in: focus, not click)
			await input.focus();
			await page.keyboard.type(text, {delay: 50});
			await page.keyboard.press('Enter');
			await ctx.wait(3000)
		},
		async openContact(id) {
			await ctx.route(c ? 'contact/' + id : 'addressbook/contact/' + id);
			await ctx.wait(2500)
		},
		dialog: () => page.locator(c ? '.x-window:visible' : '.neo-dialog:visible').last(),
		async edit(name) {
			await d.row(name).dblclick();
			await d.dialog().locator('input[name=jobTitle]').waitFor({timeout: 15000});
			await ctx.wait(1500)
		},
		async save() {
			await d.dialog().locator('button').filter({hasText: exact('Save')}).last().click();
			await ctx.wait(3000)
		},
		/** what the client tells the user (toasts, alerts, message boxes) */
		async messages() {
			return lines(page.locator(c ? '.x-window.x-window-dlg:visible, .x-tip:visible, .go-notifier:visible, .x-window:visible .x-window-header-text' : '.go-notification:visible, .neo-toast:visible, .go-confirm-dialog:visible, .neo-dialog:visible .neo-header-text'))
		}
	};
	return d
}

// ---------------------------------------------------------------------------------------------------- scenarios

/** the API session of the "other user": neoadmin, who edits the same records from another browser */
const other = ctx => ctx.api.admin;

export const scenarios = [
	{
		id: 'c01-ab-open', title: 'Address book: open a book (query, get, paging size, total)', rows: ['data/Store.js', 'data/EntityStore.js', 'Jmap.js'],
		async steps(ctx) {
			const d = addressbook(ctx);
			await d.open();
			ctx.observe('first', (await d.names()).slice(0, 5));
			ctx.observe('total', await d.total())
		}
	},
	{
		id: 'c02-ab-page', title: 'Address book: scroll to the end loads the next page', rows: ['data/Store.js', 'panels/ScrollLoader.js'],
		async steps(ctx) {
			const d = addressbook(ctx);
			await d.open();
			await d.scrollToEnd();
			ctx.observe('last', (await d.names()).slice(-3));
			ctx.observe('total', await d.total())
		}
	},
	{
		id: 'c03-ab-sort', title: 'Address book: sort by name descending (header)', rows: ['data/Store.js'],
		async steps(ctx) {
			const d = addressbook(ctx);
			await d.open();
			await d.sortByName();
			const first = (await d.names())[0];
			// the header toggles: sorted ascending by default, one click descends; some clients start unsorted
			if (first === 'RDC Contact 01') await d.sortByName();
			ctx.observe('first', (await d.names()).slice(0, 3));
			// back to ascending for the next scenarios (the sort is kept per user); not compared
			for (let i = 0; i < 2 && (await d.names())[0] !== 'RDC Contact 01'; i++) await d.sortByName();
			ctx.info('restoredFirst', (await d.names())[0])
		}
	},
	{
		id: 'c05-ab-edit', title: 'Address book: edit a contact in its dialog, save (set, ifInState, reload, selection)', rows: ['data/EntityStore.js', 'data/Store.js'],
		async steps(ctx) {
			const d = addressbook(ctx);
			await d.open();
			await d.row('Contact 03').click();
			await ctx.wait(1500);
			await d.edit('Contact 03');
			await d.dialog().locator('input[name=jobTitle]').fill('Edited job');
			await d.save();
			ctx.observe('dialogOpen', await d.dialog().locator('input[name=jobTitle]').count() > 0);
			ctx.observe('selected', await d.selected());
			ctx.observe('rowText', (await stable(() => lines(d.row('Contact 03')))).filter(l => /job/i.test(l)));
			ctx.observe('messages', await d.messages())
		}
	},
	{
		id: 'c06-ab-create', title: 'Address book: create a contact (+), the list shows it', rows: ['data/EntityStore.js', 'data/Store.js'],
		async steps(ctx) {
			const d = addressbook(ctx), page = ctx.page;
			await d.open();
			// the + button of the grid toolbar (its own split menu: the main part adds a contact)
			// the + of the grid's toolbar (the one with the search button), not the header's
			const add = page.locator(ctx.client === 'classic' ? '.x-btn.primary:visible button.ic-add' : '.neo-button.neo-button-primary:visible').filter({hasText: ctx.client === 'classic' ? undefined : /^add/}).first();
			await add.click();
			await ctx.wait(1500);
			const menuItem = page.locator(ctx.client === 'classic' ? '.x-menu-item:visible' : '.go-menu:visible li').filter({hasText: /^\s*\S*\s*Contact\s*$/}).first();
			await menuItem.click({timeout: 3000}).catch(() => {});
			await d.dialog().locator('input[name=name]').waitFor({timeout: 15000});
			await ctx.wait(1000);
			// typed like a user: the name field splits it into its parts (a fill() makes 26's name field fail)
			await d.dialog().locator('input[name=name]').click();
			await page.keyboard.type('RDC Newperson');
			// out of the name field with the mouse (Tab in 26's name parts raised "An unexpected error occurred")
			await d.dialog().locator('input[name=jobTitle]').click();
			await ctx.wait(800);
			await d.dialog().locator('input[name=jobTitle]').fill('New job');
			await d.save();
			ctx.observe('dialogOpen', await d.dialog().locator('input[name=jobTitle]').count() > 0);
			ctx.observe('listed', (await stable(() => d.names())).filter(n => /Newperson/.test(n)));
			ctx.observe('total', await d.total())
		}
	},
	{
		id: 'c07-ab-delete', title: 'Address book: delete a contact (Delete key, confirm)', rows: ['data/EntityStore.js', 'data/Store.js'],
		async steps(ctx) {
			const d = addressbook(ctx), page = ctx.page;
			await d.open();
			await d.row('Contact 02').click();
			await ctx.wait(1500);
			await page.keyboard.press('Delete');
			await ctx.wait(1000);
			await page.locator('button:visible').filter({hasText: /^\s*(Yes|OK|Delete)\s*$/}).last().click();
			await ctx.wait(3000);
			ctx.observe('first', (await d.names()).slice(0, 3));
			ctx.observe('total', await d.total());
			ctx.observe('selected', await d.selected())
		}
	},
	{
		id: 'c08-ab-push', title: 'Address book: another session updates, creates and deletes contacts while the list is shown', rows: ['Jmap.js', 'data/EntityStore.js', 'data/StoreTrait.js'],
		async steps(ctx) {
			const d = addressbook(ctx), C = ctx.ids.contacts;
			await d.open();
			await d.row('Contact 03').click();
			await ctx.wait(2000);
			const before = await d.names();
			ctx.info('pushAt', Date.now());
			await other(ctx).call([['Contact/set', {
				create : {n: {addressBookId: ctx.ids.bookId, firstName: 'RDC', lastName: 'Contact 00 pushed', jobTitle: 'Pushed'}},
				update : {[C.c03]: {jobTitle: 'Changed elsewhere'}},
				destroy: [C.c04]
			}, 's']]);
			const after = await changed(ctx, 'list', before, () => d.names(), 30000);
			ctx.observe('first', Array.isArray(after) ? after.slice(0, 5) : after);
			ctx.observe('rowText', (await stable(() => lines(d.row('Contact 03')))).filter(l => /elsewhere|Job/i.test(l)));
			ctx.observe('total', await d.total());
			ctx.observe('selected', await d.selected())
		}
	},
	{
		id: 'c09-ab-conflict', title: 'Address book: a stale dialog saves after another session changed the contact', rows: ['data/EntityStore.js', 'Jmap.js'],
		async steps(ctx) {
			const d = addressbook(ctx);
			await d.open();
			await d.edit('Contact 05');
			// another session changes the same contact while the dialog is open
			await other(ctx).call([['Contact/set', {update: {[ctx.ids.contacts.c05]: {jobTitle: 'Changed elsewhere'}}}, 's']]);
			// 26's dialog asks "The entity has been modified by someone else. Discard your changes and load ...?"
			const warning = ctx.page.getByText(/modified by someone else/).first();
			const warned = await warning.waitFor({timeout: 15000}).then(() => true, () => false);
			ctx.observe('warnedWhileEditing', warned);
			if (warned) {
				await ctx.page.locator('button:visible').filter({hasText: exact('No')}).last().click();
				await ctx.wait(1000)
			}
			await d.dialog().locator('input[name=jobTitle]').fill('Stale edit');
			await d.save();
			ctx.observe('dialogOpen', await d.dialog().locator('input[name=jobTitle]').count() > 0);
			ctx.observe('messages', await d.messages())
		}
	},
	{
		id: 'c10-ab-conflict-list', title: 'Address book: a stale list (push missed) saves an edit of another contact', rows: ['data/EntityStore.js', 'Jmap.js'],
		async steps(ctx) {
			const d = addressbook(ctx);
			await d.open();
			await d.edit('Contact 06');
			// another session changes another contact of the type: the client's state is stale by a record it does not edit
			await other(ctx).call([['Contact/set', {update: {[ctx.ids.contacts.c07]: {department: 'Other change'}}}, 's']]);
			// saved before the push of that change can arrive (push checks run every 1-20 s)
			await ctx.wait(300);
			await d.dialog().locator('input[name=jobTitle]').fill('Edit after another change');
			await d.save();
			ctx.observe('dialogOpen', await d.dialog().locator('input[name=jobTitle]').count() > 0);
			ctx.observe('messages', await d.messages())
		}
	},
	{
		id: 'c11-ab-hidden', title: 'Address book: another session changes a contact while the module is hidden, then the user comes back', rows: ['data/StoreTrait.js', 'Jmap.js'],
		async steps(ctx) {
			const d = addressbook(ctx), C = ctx.ids.contacts;
			await d.open();
			await d.row('Contact 03').click();
			await ctx.wait(1500);
			await ctx.route('notes');
			await ctx.wait(3000);
			ctx.info('hiddenPushAt', Date.now());
			await other(ctx).call([['Contact/set', {update: {[C.c03]: {jobTitle: 'Changed while hidden'}}, destroy: [C.c04]}, 's']]);
			await ctx.wait(5000);
			ctx.info('backAt', Date.now());
			await ctx.page.locator(ctx.client === 'classic' ? '.go-module-tabs a, .x-tab-strip-text' : '.go-module-button').filter({hasText: /^\s*Address book\s*$/}).first().click();
			await ctx.wait(3000);
			ctx.observe('first', (await d.names()).slice(0, 4));
			ctx.observe('rowText', (await stable(() => lines(d.row('Contact 03')))).filter(l => /hidden|Job/i.test(l)));
			ctx.observe('selected', await d.selected())
		}
	},
	{
		id: 'c12-ab-scrolled-push', title: 'Address book: a push while the list is scrolled to its second page', rows: ['data/StoreTrait.js', 'data/Store.js'],
		async steps(ctx) {
			const d = addressbook(ctx), C = ctx.ids.contacts;
			await d.open();
			await d.scrollToEnd();
			await d.row('Contact 50').click();
			await ctx.wait(1500);
			const before = await d.names(),
				  // the grid's scrolled element (classic: its scroller, neo: its vertical scrollbar), in pixels
				  scrollTop = () => d.grid().evaluate(grid => Math.max(0, ...[grid, ...grid.querySelectorAll('*')].map(el => el.scrollTop)));
			const topBefore = await scrollTop();
			ctx.info('visibleBefore', before);
			ctx.info('pushAt', Date.now());
			await other(ctx).call([['Contact/set', {update: {[C.c50]: {jobTitle: 'Changed while scrolled'}}}, 's']]);
			await ctx.wait(6000);
			const after = await d.names();
			ctx.info('visibleAfter', after);
			ctx.info('scrollTop', {before: topBefore, after: await scrollTop()});
			ctx.observe('scrollKept', after.includes('RDC Contact 50'));
			// the push reload keeps the scroll offset (within a row's height of rounding)
			ctx.observe('scrollTopKept', topBefore > 0 && Math.abs(await scrollTop() - topBefore) < 40);
			ctx.observe('rowText', (await stable(() => lines(d.row('Contact 50')))).filter(l => /scrolled|Job/i.test(l)));
			ctx.observe('selected', await d.selected())
		}
	},
	{
		id: 'c13-ab-photo', title: 'Address book: upload a contact photo in the dialog (upload.php, blob id in the set)', rows: ['Uploader.js', 'Jmap.js', 'form/ImageField.js'],
		async steps(ctx) {
			const d = addressbook(ctx), page = ctx.page,
				  // a 1x1 PNG
				  file = {name: 'rdc-photo.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')};
			await d.open();
			await d.edit('Contact 08');
			const chooser = page.waitForEvent('filechooser', {timeout: 15000});
			await d.dialog().locator(ctx.client === 'classic' ? '.avatar' : '.go-imagefield').first().click();
			// 26 opens a menu: Upload / Clear
			ctx.client === 'classic' && await page.locator('.x-menu-item:visible').filter({hasText: 'Upload'}).first().click();
			await (await chooser).setFiles(file);
			await ctx.wait(3000);
			await d.save();
			ctx.observe('dialogOpen', await d.dialog().locator('input[name=jobTitle]').count() > 0);
			const r = await ctx.api.user.call([['Contact/get', {ids: [ctx.ids.contacts.c08], properties: ['photoBlobId']}, 'g']]);
			ctx.observe('hasPhoto', !!r.g.list[0]?.photoBlobId)
		}
	},
	{
		id: 'c20-notes-conflict', title: 'Notes (26: GOUI data source): a stale note dialog saves after another session changed the note', rows: ['data/EntityStore.js', 'Jmap.js'],
		async steps(ctx) {
			const page = ctx.page, c = ctx.client === 'classic';
			await ctx.route('notes');
			const book = page.getByText(PREFIX + 'Notes', {exact: true}).locator('visible=true').first();
			await book.waitFor({timeout: 30000});
			await book.click();
			await ctx.wait(2000);
			const row = page.locator(c ? 'tr.data' : '.neo-grid-row').filter({hasText: PREFIX + 'Alpha'}).locator('visible=true').first();
			await row.dblclick();
			const dialog = page.locator(c ? '.goui-window:visible' : '.neo-dialog:visible').last();
			await dialog.locator('input[name=name]').waitFor({timeout: 15000});
			await ctx.wait(1500);
			await other(ctx).call([['Note/set', {update: {[ctx.ids.notes.Alpha]: {content: '<p>Changed elsewhere</p>'}}}, 's']]);
			await ctx.wait(4000);
			await dialog.locator('input[name=name]').fill(PREFIX + 'Alpha stale');
			await dialog.locator('button').filter({hasText: exact('Save')}).last().click();
			await ctx.wait(3000);
			ctx.observe('dialogOpen', await page.locator(c ? '.goui-window:visible' : '.neo-dialog:visible').filter({has: page.locator('input[name=name]')}).count() > 0);
			ctx.observe('messages', await lines(page.locator(c ? '.goui-notifier:visible, .goui-window.modal:visible, .x-window:visible' : '.go-notification:visible, .neo-toast:visible, .go-confirm-dialog:visible')))
		}
	},
	{
		id: 'c30-groups-rename', user: 'admin_', title: 'System settings, groups: rename a group in its dialog (set, ifInState, list reload)', rows: ['data/EntityStore.js', 'data/Store.js'],
		async steps(ctx) {
			const page = ctx.page, c = ctx.client === 'classic';
			await ctx.route('systemsettings/groups');
			const row = page.locator(c ? '.x-grid3-row' : '.neo-grid-row').filter({hasText: PREFIX + 'Group'}).locator('visible=true').first();
			await row.waitFor({timeout: 30000});
			await ctx.wait(1500);
			await row.dblclick();
			const dialog = page.locator(c ? '.x-window:visible' : '.neo-dialog:visible').last();
			await dialog.locator('input[name=name]').waitFor({timeout: 15000});
			await ctx.wait(1500);
			await dialog.locator('input[name=name]').fill(PREFIX + 'Group renamed');
			await dialog.locator('button').filter({hasText: exact('Save')}).last().click();
			await ctx.wait(4000);
			ctx.observe('listed', (await stable(() => lines(page.locator(c ? '.x-grid3-row:visible' : '.neo-grid-row:visible')))).filter(l => l.startsWith(PREFIX)))
		}
	},
	{
		id: 'c31-groups-duplicate', user: 'admin_', title: 'System settings, groups: a new group with a taken name (notCreated, how it is shown)', rows: ['data/EntityStore.js', 'Jmap.js'],
		async steps(ctx) {
			const page = ctx.page, c = ctx.client === 'classic';
			await ctx.route('systemsettings/groups');
			await page.locator(c ? '.x-grid3-row' : '.neo-grid-row').filter({hasText: PREFIX + 'Group'}).locator('visible=true').first().waitFor({timeout: 30000});
			await ctx.wait(1500);
			const add = c ? page.locator('.x-btn:visible button.ic-add').last() : page.locator('.neo-button:visible').filter({hasText: /^\s*add\s*$/}).last();
			await add.click();
			const dialog = page.locator(c ? '.x-window:visible' : '.neo-dialog:visible').last();
			await dialog.locator('input[name=name]').waitFor({timeout: 15000});
			await ctx.wait(1000);
			await dialog.locator('input[name=name]').fill(PREFIX + 'Group');
			await dialog.locator('button').filter({hasText: exact('Save')}).last().click();
			await ctx.wait(3000);
			ctx.observe('dialogOpen', await page.locator(c ? '.x-window:visible' : '.neo-dialog:visible').filter({has: page.locator('input[name=name]')}).count() > 0);
			ctx.observe('messages', await lines(page.locator(c ? '.x-window-dlg:visible, .x-form-invalid-msg:visible, .x-form-invalid-icon:visible, .go-notifier:visible' : '.go-notification:visible, .neo-toast:visible, .go-confirm-dialog:visible, .neo-invalid:visible, .neo-textfield-error:visible')))
		}
	},
	{
		id: 'c40-tasks-complete', title: 'Tasks: tick a task complete in the list (set update from the grid)', rows: ['data/Store.js', 'data/EntityStore.js'],
		async steps(ctx) {
			const page = ctx.page, c = ctx.client === 'classic';
			await ctx.route('tasks');
			const list = page.getByText(PREFIX + 'Tasks', {exact: true}).locator('visible=true').first();
			await list.waitFor({timeout: 30000});
			await list.click();
			await ctx.wait(2500);
			const row = page.locator(c ? '.x-grid3-row' : '.neo-grid-row').filter({hasText: PREFIX + 'Task One'}).locator('visible=true').first();
			await row.waitFor({timeout: 15000});
			await row.locator(c ? '.x-grid3-check-col, .x-grid3-check-col-on, input[type=checkbox]' : '.go-check, input[type=checkbox], .neo-checkbox').first().click();
			await ctx.wait(4000);
			ctx.observe('rows', (await stable(() => lines(page.locator(c ? '.x-grid3-row:visible' : '.neo-grid-row:visible')))).filter(l => l.startsWith(PREFIX)))
		}
	}
];
