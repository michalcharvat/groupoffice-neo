/**
 * Core component scenarios for the differential runner `runtimeDiff.mjs` (docs/neo-runtime-diff-core.md, part
 * "Components"): the same user actions in GO 26's client (`?webclient=classic`) and in neo on carrier screens that use
 * the core component in both clients: address book (grid, dialog, detail panel, links, comments, files, custom fields,
 * share panel, search, filters, batch edit, import/export), tasks (check list of lists), System settings users (row
 * menu). Data and seed are the data-layer card's (`core.scenarios.mjs`).
 *
 *   cd www/views/neo && ~/.claude/scripts/e2e-slot.sh env NEO_CREDENTIALS=<credentials.local> \
 *     node e2e/diff/runtimeDiff.mjs --scenarios e2e/diff/components.scenarios.mjs --url http://localhost:8033/
 *
 * Runs as neotest (neoadmin for System settings) on a card instance only. Never on :8026 / :8027 or a live instance.
 */
import {addressbook, cleanup as coreCleanup, exact, lines, PREFIX, seed as coreSeed, stable} from './core.scenarios.mjs';

export {prepare, state, users} from './core.scenarios.mjs';

export const module = {
	name    : 'core-components',
	entities: ['Contact', 'AddressBook', 'Note', 'NoteBook', 'Task', 'TaskList', 'Link', 'Comment', 'EntityFilter', 'User', 'Group'],
	ignore  : [
		{call: /^User\/setActiveItem /, client: 'neo', reason: 'intended: neo reports the open item for AI assistants (core ActiveItem)'},
		{call: /^Task\/countMine /, client: 'classic', reason: 'badge count of the tasks module tab, on a timer: not part of the scenario'},
		{call: /^Task\/countMine /, client: 'neo', reason: 'badge count of the tasks module tab, on a timer: not part of the scenario'}
	],
	/** same result, other payload: 26's contact dialog sends `groups: []`, neo `id: null` in new FormGroup rows; link ids named by their entity */
	equivalent(method, args, client) {
		// `groups: []` only from 26's contact dialog (it sends it unchanged); neo's empty groups stay compared
		const strip = v => Array.isArray(v) ? v.map(strip) : v && typeof v === 'object'
			? Object.fromEntries(Object.entries(v).filter(([k, x]) => !(k === 'id' && x === null) && !(client === 'classic' && method === 'Contact/set' && k === 'groups' && Array.isArray(x) && !x.length)).map(([k, x]) => [k, strip(x)])) : v;
		const linkIds = r => {
			if (!r || typeof r !== 'object') return r;
			const o = {...r};
			for (const side of ['from', 'to']) if (o[side + 'Entity'] && o[side + 'Id'] !== undefined) {
				o[side + o[side + 'Entity'] + 'Id'] = o[side + 'Id'];
				delete o[side + 'Id']
			}
			if (o.entity && o.entityId !== undefined) { o[o.entity.charAt(0).toLowerCase() + o.entity.slice(1) + 'Id'] = o.entityId; delete o.entityId }
			return o
		};
		for (const k of ['create', 'update']) if (args[k]) args[k] = Object.fromEntries(Object.entries(args[k]).map(([id, r]) => [id, linkIds(strip(r))]));
		// user settings: 26 repeats the id in the update and guards it with ifInState, neo does neither (listed in the report)
		if (method === 'User/set') {
			delete args.ifInState;
			for (const [id, r] of Object.entries(args.update ?? {})) String(r?.id) === String(id) && delete r.id
		}
		return args
	}
};

/**
 * What the run makes outside the seeded books: the user's own `RDC …` saved filters and the `RDC Linked note` notes
 * (l02 saves them in the user's default note book, which the seed does not delete).
 */
async function removeFilters(user) {
	const r = await user.call([
			  ['EntityFilter/query', {filter: {}}, 'q'], ['EntityFilter/get', {'#ids': {resultOf: 'q', name: 'EntityFilter/query', path: '/ids'}, properties: ['id', 'name', 'createdBy']}, 'g'],
			  ['Note/query', {filter: {text: PREFIX + 'Linked note'}}, 'nq'], ['Note/get', {'#ids': {resultOf: 'nq', name: 'Note/query', path: '/ids'}, properties: ['id', 'name', 'createdBy']}, 'ng']
		  ]).catch(() => null),
		  mine = list => list?.filter(x => x.name?.startsWith(PREFIX) && String(x.createdBy) === String(user.userId)).map(x => x.id) ?? [],
		  filters = mine(r?.g.list), notes = mine(r?.ng.list).filter((id, i) => r.ng.list.find(n => n.id === id).name === PREFIX + 'Linked note');
	const calls = [filters.length && ['EntityFilter/set', {destroy: filters}, 'd'], notes.length && ['Note/set', {destroy: notes}, 'n']].filter(Boolean);
	calls.length && await user.call(calls)
}

/** the data-layer seed, plus a link Contact 03 → note Alpha, a comment of neotest on Contact 03 and a second task list */
export async function seed({api}) {
	const s = await coreSeed({api});
	await removeFilters(api.user);
	const {contacts: C, notes: N} = s.ids,
		  r = await api.admin.call([
			  ['Link/set', {create: {l: {fromEntity: 'Contact', fromId: C.c03, toEntity: 'Note', toId: N.Alpha}}}, 'l']
		  ]);
	// the comment and the second list are neotest's own
	const c = await api.user.call([
		['Comment/set', {create: {c: {entity: 'Contact', entityId: C.c03, text: '<p>RDC seeded comment</p>'}}}, 'c'],
		['TaskList/set', {create: {b: {name: PREFIX + 'Tasks 2', role: 'list', isSubscribed: true}}}, 't']
	]);
	s.names.TaskList[c.t.created?.b?.id] = PREFIX + 'Tasks 2';
	s.ids.linkId = r.l?.created?.l?.id;
	s.ids.commentId = c.c.created?.c?.id;
	s.names.Link = {[s.ids.linkId]: 'Contact 03 → Alpha'};
	s.names.Comment = {[s.ids.commentId]: 'seeded comment'};
	// tasks settings name lists `lastTasklistIds`
	s.names.Tasklist = s.names.TaskList;
	return s
}

export async function cleanup({api}) {
	await removeFilters(api.user);
	await coreCleanup({api})
}

// ------------------------------------------------------------------------------------------------------ drivers

/** an icon button by its material name (neo: the ligature text; classic: the `ic-` class or a GOUI ligature) */
function icon(ctx, name, scope = ctx.page) {
	return ctx.client === 'classic'
		? scope.locator(`button.ic-${name.replaceAll('_', '-')}, .goui-button:has(> i.icon:text-is("${name}"))`).locator('visible=true')
		// neo: the ligature, optionally with a count badge ("link 1")
		: scope.locator('.neo-button').filter({hasText: new RegExp('^\\s*' + name + '(\\s*\\d+)?\\s*$')}).locator('visible=true')
}

/** menu item / button text with an optional leading icon ligature ("delete Delete") */
const label = text => typeof text === 'string' ? new RegExp('^\\s*([a-z0-9_]+\\s*)?' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$') : text;

/** the icon element nearest to the vertical centre of `anchor` (a kebab of a tree node, a list row, a comment) */
async function iconNear(ctx, anchor, name, maxDist = 30) {
	await anchor.hover();
	await ctx.wait(400);
	const box = await anchor.boundingBox(),
		  tool = name === 'expand_less' ? ', .x-tool-toggle, .x-tool-collapse-north, .x-tool-up' : '',
		  sel = ctx.client === 'classic' ? `button.ic-${name.replaceAll('_', '-')}, i.icon, .icon, .goui-button${tool}` : '.neo-button, .neo-icon, .go-icon',
		  all = ctx.page.locator(sel).filter({hasText: ctx.client === 'classic' ? undefined : exact(name)}).locator('visible=true'),
		  n = await all.count();
	let best = null, dist = Infinity;
	for (let i = 0; i < n; i++) {
		const el = all.nth(i);
		if (ctx.client === 'classic' && !(await el.evaluate((e, nm) => e.innerText.trim() === nm || e.className.includes('ic-' + nm.replaceAll('_', '-')) || (nm === 'expand_less' && /x-tool/.test(e.className)), name))) continue;
		const b = await el.boundingBox();
		if (!b || b.x < box.x - 20) continue;
		const d = Math.abs((b.y + b.height / 2) - (box.y + box.height / 2));
		if (d < dist) { dist = d; best = el }
	}
	if (!best || dist > maxDist) throw new Error(`no ${name} near ${await anchor.innerText()}`);
	return best
}

/** visible menu items (ExtJS, GOUI and neo menus) */
const menu = ctx => ctx.page.locator('.x-menu:visible, .goui-menu:visible, .goui-dropdown:visible, .go-menu:visible, .neo-menu-list:visible').last();
const menuItems = async ctx => (await lines(ctx.page.locator('.x-menu:visible, .goui-menu:visible, .goui-dropdown:visible, .go-menu:visible, .neo-menu-list:visible')));
async function pick(ctx, text) {
	await ctx.page.locator('.x-menu-item, .goui-menu .goui-button, .goui-dropdown .goui-button, .neo-menu-list li')
		.filter({hasText: label(text)}).locator('visible=true').first().click();
	await ctx.wait(1200)
}

/** opens a submenu: hover (ExtJS opens it on hover and closes the menu on a click), click only if nothing opened */
async function openSub(ctx, text) {
	const item = ctx.page.locator('.x-menu-item, .goui-menu .goui-button, .goui-dropdown .goui-button, .neo-menu-list li').filter({hasText: label(text)}).locator('visible=true').first(),
		  before = (await menuItems(ctx)).length;
	await item.hover();
	await ctx.wait(1200);
	if ((await menuItems(ctx)).length <= before) {
		await item.click();
		await ctx.wait(1200)
	}
}

/** the open dialog (ExtJS window, GOUI window or neo dialog) */
const dialog = ctx => ctx.page.locator(ctx.client === 'classic' ? '.x-window:visible:not(.x-window-dlg), .goui-window:visible' : '.neo-dialog:visible').last();

/** what the client tells the user: message boxes, toasts, invalid field texts */
const messages = ctx => lines(ctx.page.locator(ctx.client === 'classic'
	? '.x-window-dlg:visible .x-window-body, .x-window-dlg:visible .x-window-header-text, .go-error-dialog:visible .x-window-body, .go-notifier:visible, .goui-notifier:visible, .x-form-invalid-msg:visible, .x-tip:visible'
	: '.go-notification:visible, .neo-toast:visible, .go-confirm-dialog:visible, .neo-invalid .neo-textfield-error:visible, .neo-textfield-error:visible'));

async function confirmYes(ctx) {
	await ctx.page.locator('button:visible, .neo-button:visible').filter({hasText: /^\s*(Yes|OK|Ok|Delete)\s*$/}).last().click();
	await ctx.wait(2500)
}

const button = (ctx, text, scope = ctx.page) => scope.locator('button, .neo-button, .x-btn').filter({hasText: label(text)}).locator('visible=true').last();

/** the detail panel's text (the east panel), by visible section heading */
async function detailHeadings(ctx) {
	return lines(ctx.page.locator(ctx.client === 'classic' ? '.go-detail-view .x-panel-header-text:visible, .go-detail-view .x-panel-header:visible span, .go-detail-view h3:visible' : '.go-detail-card .neo-header-text:visible, .go-detail-view .neo-header-text:visible'))
}

/** the contact detail (the east panel) as lines: what the user can read */
const detail = ctx => ctx.page.locator(ctx.client === 'classic' ? '.go-detail-view:visible' : '.go-detail-view:visible, .go-detail-panel:visible').last();

/** the visible element of `locator` nearest to the centre of `anchor` */
async function nearest(anchor, locator) {
	const a = await anchor.boundingBox(), n = await locator.count();
	let best = null, dist = Infinity;
	for (let i = 0; i < n; i++) {
		const b = await locator.nth(i).boundingBox();
		if (!b) continue;
		const d = Math.hypot(b.x + b.width / 2 - a.x - a.width / 2, b.y + b.height / 2 - a.y - a.height / 2);
		if (d < dist) { dist = d; best = locator.nth(i) }
	}
	return best
}

/** the grid toolbar's search (the one next to the grid's + button), typed like a user */
async function gridSearch(ctx, text) {
	const page = ctx.page, c = ctx.client === 'classic',
		  add = page.locator(c ? '.x-btn.primary:visible' : '.neo-button.neo-button-primary:visible').first(),
		  search = await nearest(add, c ? page.locator('button.ic-search').locator('visible=true') : page.locator('.neo-button').filter({hasText: exact('search')}).locator('visible=true'));
	await search.click();
	await ctx.wait(800);
	const input = await nearest(search, page.locator(c ? '.x-toolbar input[type=text], .x-toolbar input:not([type])' : '.neo-toolbar input').locator('visible=true'));
	await input.focus();
	await page.keyboard.press('ControlOrMeta+A');
	await page.keyboard.press('Backspace');
	text && await page.keyboard.type(text, {delay: 50});
	await page.keyboard.press('Enter');
	await ctx.wait(3000);
	return input
}

/** expands the detail's Files section when an earlier run left it collapsed (the state is kept per user) */
async function expandFiles(ctx) {
	const page = ctx.page, c = ctx.client === 'classic',
		  head = c ? page.locator('.x-panel-header').filter({has: page.locator('.x-panel-header-text', {hasText: exact('Files')})}).locator('visible=true').last()
			  : page.locator('.go-detail-card-header').filter({has: page.locator('h3', {hasText: exact('Files')})}).locator('visible=true').last(),
		  collapsed = c ? await head.evaluate(h => h.parentElement.classList.contains('x-panel-collapsed'))
			  : /expand_more/.test(await head.locator('[data-ref=collapseButton]').innerText());
	if (collapsed) {
		ctx.info('filesExpandedFirst', true);
		await head.locator(c ? '.x-tool-toggle' : '[data-ref=collapseButton]').click();
		await ctx.wait(1000)
	}
}

async function openContact(ctx, name = 'Contact 03') {
	const d = addressbook(ctx);
	await d.open();
	await d.row(name).click();
	await ctx.wait(2500);
	return d
}

/** the route with ids as names (#contact/526 → #contact/Contact 03) */
function routeName(ctx) {
	const hash = decodeURIComponent(new URL(ctx.page.url()).hash);
	return hash.replace(/\d+/g, id => ctx.names.Contact?.[id] ?? ctx.names.AddressBook?.[id] ?? ctx.names.Note?.[id] ?? id)
}

// ---------------------------------------------------------------------------------------------------- scenarios

export const scenarios = [
	// ---------------------------------------------------------------- GridPanel / GridTrait
	{
		id: 'g01-grid-multiselect', title: 'Grid: Ctrl+click and Shift+click select several rows; the detail and route', rows: ['grid/GridPanel.js', 'grid/GridTrait.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 03');
			await d.row('Contact 05').click({modifiers: ['ControlOrMeta']});
			await ctx.wait(800);
			await d.row('Contact 08').click({modifiers: ['Shift']});
			await ctx.wait(2000);
			ctx.observe('selected', await d.selected());
			ctx.observe('route', routeName(ctx))
		}
	},
	{
		id: 'g02-grid-keyboard', title: 'Grid: arrow keys move the selection, the detail follows', rows: ['grid/GridPanel.js', 'grid/GridTrait.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 03');
			await ctx.page.keyboard.press('ArrowDown');
			await ctx.wait(400);
			await ctx.page.keyboard.press('ArrowDown');
			await ctx.wait(3000);
			ctx.observe('selected', await d.selected());
			ctx.observe('route', routeName(ctx));
			ctx.observe('detailName', (await lines(detail(ctx))).find(l => /RDC Contact \d+/.test(l)) ?? null);
			await ctx.page.keyboard.press('Enter');
			await ctx.wait(2500);
			ctx.observe('enterOpensDialog', await ctx.page.locator('input[name=jobTitle]').locator('visible=true').count() > 0)
		}
	},
	{
		id: 'g03-grid-delete-many', title: 'Grid: delete two selected rows with the Delete key (question, end state)', rows: ['grid/GridPanel.js', 'grid/GridTrait.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 03');
			await d.row('Contact 05').click({modifiers: ['ControlOrMeta']});
			await ctx.wait(1000);
			await ctx.page.keyboard.press('Delete');
			await ctx.wait(1200);
			ctx.observe('question', await messages(ctx));
			await confirmYes(ctx);
			ctx.observe('first', (await d.names()).slice(0, 5));
			ctx.observe('total', await d.total());
			ctx.observe('route', routeName(ctx))
		}
	},
	{
		id: 'g04-grid-select-all', title: 'Grid: Ctrl+A selects all rows, the toolbar says how many', rows: ['grid/GridTrait.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 03');
			await ctx.page.keyboard.press('ControlOrMeta+A');
			await ctx.wait(1500);
			ctx.observe('selectedCount', (await d.selected()).length);
			ctx.observe('toolbar', (await lines(ctx.page.locator(ctx.client === 'classic' ? '.x-toolbar:visible' : '.neo-toolbar:visible'))).filter(l => /selected/i.test(l)))
		}
	},
	// ---------------------------------------------------------------- form.Dialog
	{
		id: 'f01-dialog-required', title: 'Dialog: save a new contact without a name (validation, nothing sent)', rows: ['form/Dialog.js'],
		async steps(ctx) {
			const d = addressbook(ctx), page = ctx.page;
			await d.open();
			await page.locator(ctx.client === 'classic' ? '.x-btn.primary:visible button.ic-add' : '.neo-button.neo-button-primary:visible').filter({hasText: ctx.client === 'classic' ? undefined : /^add/}).first().click();
			await ctx.wait(1200);
			await pick(ctx, /^\s*\S*\s*Contact\s*$/).catch(() => {});
			await dialog(ctx).locator('input[name=jobTitle]').waitFor({timeout: 15000});
			await dialog(ctx).locator('input[name=jobTitle]').fill('No name');
			await button(ctx, 'Save', dialog(ctx)).click();
			await ctx.wait(2500);
			ctx.observe('dialogOpen', await ctx.page.locator('input[name=jobTitle]').locator('visible=true').count() > 0);
			ctx.observe('messages', await messages(ctx))
		}
	},
	{
		id: 'f02-dialog-dirty-close', title: 'Dialog: change a field, press Escape (does it ask, is anything saved)', rows: ['form/Dialog.js', 'Window.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 04');
			await d.edit('Contact 04');
			await dialog(ctx).locator('input[name=jobTitle]').fill('Changed, then closed');
			await ctx.page.keyboard.press('Escape');
			await ctx.wait(1500);
			// 26 asks with a native confirm (answered Cancel by the runner), neo with its own dialog
			ctx.observe('question', [...ctx.dialogs.map(t => t.replace(/^confirm: /, '')), ...await messages(ctx)]);
			// answer "No" (26: the runner answered its native confirm with Cancel)
			const no = ctx.page.locator('.go-confirm-dialog:visible .neo-button, .neo-dialog:visible .neo-button').filter({hasText: label('No')});
			(await no.count()) && await no.last().click();
			await ctx.wait(800);
			ctx.observe('dialogOpen', await ctx.page.locator('input[name=jobTitle]').locator('visible=true').count() > 0)
		}
	},
	{
		id: 'f03-dialog-ctrl-enter', title: 'Dialog: Ctrl+Enter in a text field saves', rows: ['form/Dialog.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 04');
			await d.edit('Contact 04');
			const f = dialog(ctx).locator('input[name=jobTitle]');
			await f.fill('Saved with Ctrl+Enter');
			await f.press('Control+Enter');
			await ctx.wait(3000);
			ctx.observe('dialogOpen', await ctx.page.locator('input[name=jobTitle]').locator('visible=true').count() > 0);
			ctx.observe('messages', await messages(ctx))
		}
	},
	{
		id: 'f04-dialog-enter', title: 'Dialog: Enter in a text field (submit or nothing)', rows: ['form/Dialog.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 04');
			await d.edit('Contact 04');
			const f = dialog(ctx).locator('input[name=jobTitle]');
			await f.fill('Saved with Enter');
			await f.press('Enter');
			await ctx.wait(3000);
			ctx.observe('dialogOpen', await ctx.page.locator('input[name=jobTitle]').locator('visible=true').count() > 0)
		}
	},
	{
		id: 'f05-dialog-formgroup', title: 'Dialog: add an e-mail address row (FormGroup) and save', rows: ['form/FormGroup.js', 'form/Dialog.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 04');
			await d.edit('Contact 04');
			await button(ctx, 'Add e-mail address', dialog(ctx)).click();
			await ctx.wait(1000);
			const email = dialog(ctx).locator('input[name=email]').locator('visible=true').last();
			await email.fill('rdc04@example.com');
			await ctx.wait(500);
			await button(ctx, 'Save', dialog(ctx)).click();
			await ctx.wait(3000);
			ctx.observe('dialogOpen', await ctx.page.locator('input[name=jobTitle]').locator('visible=true').count() > 0);
			ctx.observe('detailHasEmail', (await lines(detail(ctx))).some(l => l.includes('rdc04@example.com')))
		},
		async state({api, seeded}) {
			const r = await api.admin.call([['Contact/get', {ids: [seeded.ids.contacts.c04], properties: ['jobTitle', 'emailAddresses']}, 'g']]);
			return r.g.list.map(c => ({jobTitle: c.jobTitle, emails: c.emailAddresses.map(e => e.type + ' ' + e.email)}))
		}
	},
	// ---------------------------------------------------------------- detail.Panel
	{
		id: 'd01-detail-open', title: 'Detail: what the contact detail shows (sections, toolbar)', rows: ['detail/Panel.js'],
		async steps(ctx) {
			await openContact(ctx, 'Contact 03');
			ctx.observe('text', (await lines(detail(ctx))).filter(l => !/^\d\d-\d\d-\d{4}/.test(l)));
			ctx.observe('route', routeName(ctx))
		}
	},
	{
		id: 'd02-detail-edit', title: 'Detail: the edit button opens the dialog of this contact', rows: ['detail/Panel.js', 'form/Dialog.js'],
		async steps(ctx) {
			await openContact(ctx, 'Contact 03');
			await icon(ctx, 'edit').last().click();
			await dialog(ctx).locator('input[name=jobTitle]').waitFor({timeout: 15000});
			await ctx.wait(1000);
			ctx.observe('jobTitle', await dialog(ctx).locator('input[name=jobTitle]').inputValue())
		}
	},
	{
		id: 'd03-detail-delete', title: 'Detail: delete from the detail\'s more menu (question, route and selection after)', rows: ['detail/Panel.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 06');
			await (await nearest(icon(ctx, 'edit').last(), icon(ctx, 'more_vert'))).click();
			await ctx.wait(1000);
			await pick(ctx, 'Delete');
			ctx.observe('question', await messages(ctx));
			await confirmYes(ctx);
			ctx.observe('route', routeName(ctx));
			ctx.observe('selected', await d.selected());
			ctx.observe('detailText', (await lines(detail(ctx))).filter(l => /RDC/.test(l)).slice(0, 3))
		}
	},
	{
		id: 'd04-detail-collapse', title: 'Detail: a collapsed section stays collapsed on the next contact', rows: ['detail/Panel.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 03'), c = ctx.client === 'classic', page = ctx.page;
			// the Files section's header: collapsed state and its toggle
			const head = () => c ? page.locator('.x-panel-header').filter({has: page.locator('.x-panel-header-text', {hasText: exact('Files')})}).locator('visible=true').last()
				: page.locator('.go-detail-card-header').filter({has: page.locator('h3', {hasText: exact('Files')})}).locator('visible=true').last();
			const collapsed = async () => c ? head().evaluate(h => h.parentElement.classList.contains('x-panel-collapsed'))
				: /expand_more/.test(await head().locator('[data-ref=collapseButton]').innerText());
			const toggle = async () => { await head().locator(c ? '.x-tool-toggle' : '[data-ref=collapseButton]').click(); await ctx.wait(1000) };
			// the state is kept per user: an earlier run may have left it collapsed
			if (await collapsed()) { ctx.info('expandedFirst', true); await toggle() }
			await toggle();
			ctx.observe('collapsedAfterClick', await collapsed());
			await d.row('Contact 07').click();
			await ctx.wait(2500);
			ctx.observe('collapsedOnNextContact', await collapsed());
			await ctx.goto(page.url());
			await page.locator(c ? '.x-panel-header-text' : '.go-detail-card-header h3').filter({hasText: exact('Files')}).locator('visible=true').last().waitFor({timeout: 30000});
			await ctx.wait(2000);
			ctx.observe('collapsedAfterReload', await collapsed());
			// leave it expanded for the next scenarios; not compared
			if (await collapsed()) await toggle()
		}
	},
	{
		id: 'd05-detail-classic-route', title: 'Detail: a 26 deep link (#contact/<id>, as in mails and notifications) opens the contact', rows: ['detail/Panel.js', 'Router.js'],
		async steps(ctx) {
			await addressbook(ctx).open();
			await ctx.route('contact/' + ctx.ids.contacts.c09);
			await ctx.wait(4000);
			ctx.observe('detailName', (await lines(detail(ctx))).find(l => /RDC Contact \d+/.test(l)) ?? null);
			ctx.observe('route', routeName(ctx))
		}
	},
	// ---------------------------------------------------------------- Links
	{
		id: 'l01-links-shown', title: 'Links: the detail lists the linked note, the link browser lists it', rows: ['links/LinksDetailPanel.js', 'links/LinkBrowser.js'],
		async steps(ctx) {
			await openContact(ctx, 'Contact 03');
			ctx.observe('detailHasNote', (await lines(detail(ctx))).some(l => l.includes('RDC Alpha')));
			await icon(ctx, 'link').first().click();
			await ctx.wait(2500);
			ctx.observe('browserLists', (await lines(dialog(ctx))).filter(l => /RDC/.test(l)))
		}
	},
	{
		id: 'l02-links-create-item', title: 'Links: create a new linked note from the add-link menu', rows: ['links/CreateLinkButton.js', 'form/Dialog.js'],
		async steps(ctx) {
			await openContact(ctx, 'Contact 03');
			await icon(ctx, 'add_link').last().click();
			await ctx.wait(1000);
			await pick(ctx, /^\s*(sticky_note_2\s*)?Note\s*$/);
			await ctx.wait(1500);
			const name = dialog(ctx).locator('input[name=name]').first();
			await name.waitFor({timeout: 15000});
			await name.fill(PREFIX + 'Linked note');
			ctx.observe('dialogText', (await lines(dialog(ctx))).filter(l => /book|RDC/i.test(l)).slice(0, 5));
			await button(ctx, 'Save', dialog(ctx)).click();
			await ctx.wait(4000);
			ctx.observe('dialogOpen', await dialog(ctx).locator('input[name=name]').count() > 0);
			ctx.observe('detailHasNote', await stable(async () => (await lines(detail(ctx))).filter(l => /RDC (Alpha|Linked note)/.test(l))))
		}
	},
	{
		id: 'l03-links-existing', title: 'Links: link an existing item ("Existing item", search, pick)', rows: ['links/CreateLinkWindow.js', 'links/LinkBrowser.js'],
		async steps(ctx) {
			const page = ctx.page;
			await openContact(ctx, 'Contact 03');
			await icon(ctx, 'add_link').last().click();
			await ctx.wait(1000);
			await pick(ctx, 'Existing item');
			await ctx.wait(1500);
			const input = dialog(ctx).locator('input[type=text], input[type=search], input:not([type])').locator('visible=true').first();
			await input.click();
			await input.fill('RDC Beta');
			await input.press('Enter');
			await ctx.wait(3000);
			const hit = dialog(ctx).getByText(/RDC Beta/).locator('visible=true').first();
			ctx.observe('found', await hit.count() > 0);
			await hit.click();
			await ctx.wait(800);
			ctx.observe('dialogTitleAndButtons', (await lines(dialog(ctx))).filter(l => /^(Create link|Add link|Ok|OK|Add|Cancel)$/.test(l)));
			const ok = dialog(ctx).locator('button, .neo-button').filter({hasText: /^\s*(Ok|OK|Add)\s*$/}).locator('visible=true').last();
			(await ok.count()) && await ok.click().catch(() => {});
			await ctx.wait(3000);
			await ctx.wait(2000);
			ctx.observe('detailNotes', await stable(async () => (await lines(detail(ctx))).filter(l => /RDC (Alpha|Beta)/.test(l))))
		}
	},
	{
		id: 'l04-links-remove', title: 'Links: remove the link from the detail', rows: ['links/LinksDetailPanel.js'],
		async steps(ctx) {
			await openContact(ctx, 'Contact 03');
			const item = detail(ctx).getByText('RDC Alpha').locator('visible=true').first();
			const del = await iconNear(ctx, item, 'delete', 40).catch(() => iconNear(ctx, item, 'more_vert', 40));
			await del.click();
			await ctx.wait(1000);
			if ((await menuItems(ctx)).length) await pick(ctx, /Delete|Unlink|Remove/);
			ctx.observe('question', await messages(ctx));
			await confirmYes(ctx).catch(() => {});
			ctx.observe('detailHasNote', await stable(async () => (await lines(detail(ctx))).some(l => l.includes('RDC Alpha'))))
		}
	},
	// ---------------------------------------------------------------- Comments
	{
		id: 'm01-comment-add', title: 'Comments: add a comment in the detail', rows: ['modules/comments CommentsDetailPanel', 'comments/Composer'],
		async steps(ctx) {
			await openContact(ctx, 'Contact 03');
			const editor = detail(ctx).locator('[contenteditable=true]').locator('visible=true').first();
			await editor.click();
			await ctx.page.keyboard.type('RDC new comment', {delay: 30});
			await button(ctx, 'Add comment').click();
			await ctx.wait(3000);
			ctx.observe('comments', await stable(async () => (await lines(detail(ctx))).filter(l => /RDC (new|seeded) comment/.test(l))));
			ctx.observe('editorEmpty', (await editor.innerText()).trim() === '')
		}
	},
	{
		id: 'm02-comment-delete', title: 'Comments: delete own comment from its context menu (right click)', rows: ['modules/comments CommentsDetailPanel'],
		async steps(ctx) {
			await openContact(ctx, 'Contact 03');
			await expandFiles(ctx);
			// 26 (GOUI CommentList) opens Edit / Delete with a right click on the comment, it has no ⋮
			const c = detail(ctx).getByText('RDC seeded comment').locator('visible=true').first();
			await c.click({button: 'right'});
			await ctx.wait(1000);
			ctx.observe('rightClickMenu', await menuItems(ctx));
			// neo: a ⋮ in the comment's header instead
			if (!(await menuItems(ctx)).length) {
				await ctx.page.keyboard.press('Escape');
				await (await iconNear(ctx, c, 'more_vert', 60)).click();
				await ctx.wait(1000);
				ctx.info('kebabMenu', await menuItems(ctx))
			}
			await pick(ctx, 'Delete');
			ctx.observe('question', await messages(ctx));
			await confirmYes(ctx);
			ctx.observe('comments', await stable(async () => (await lines(detail(ctx))).filter(l => /RDC (new|seeded) comment/.test(l))))
		}
	},
	// ---------------------------------------------------------------- Files
	{
		id: 'fi01-files-upload', title: 'Files: upload a file in the detail\'s Files section', rows: ['modules/files FilesDetailPanel'],
		async steps(ctx) {
			const page = ctx.page;
			await openContact(ctx, 'Contact 09');
			await expandFiles(ctx);
			const chooser = page.waitForEvent('filechooser', {timeout: 15000});
			chooser.catch(() => {});
			await button(ctx, 'Upload').click();
			await (await chooser).setFiles({name: 'rdc-file.txt', mimeType: 'text/plain', buffer: Buffer.from('RDC file')});
			await ctx.wait(6000);
			ctx.observe('listed', await stable(async () => (await lines(detail(ctx))).filter(l => /rdc-file/.test(l))))
		}
	},
	{
		id: 'fi02-files-browse', title: 'Files: "Browse files" of a contact without a folder', rows: ['modules/files FilesDetailPanel'],
		async steps(ctx) {
			await openContact(ctx, 'Contact 10');
			await expandFiles(ctx);
			await button(ctx, 'Browse files').click();
			await ctx.wait(4000);
			ctx.observe('opened', (await lines(dialog(ctx))).slice(0, 3));
			ctx.observe('route', routeName(ctx))
		}
	},
	// ---------------------------------------------------------------- custom fields
	{
		id: 'cf01-customfield-dialog', title: 'Custom fields: set a date custom field in the dialog, the detail shows it', rows: ['customfields/*', 'form/Dialog.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 11');
			await d.edit('Contact 11');
			const f = dialog(ctx).locator('.x-form-item, .neo-field, .neo-datefield').filter({hasText: 'Action date'}).locator('input').locator('visible=true').first();
			await f.click();
			await f.fill('');
			await ctx.page.keyboard.type('24-12-2026', {delay: 30});
			await ctx.page.keyboard.press('Tab');
			await ctx.wait(500);
			await button(ctx, 'Save', dialog(ctx)).click();
			await ctx.wait(3500);
			ctx.observe('dialogOpen', await ctx.page.locator('input[name=jobTitle]').locator('visible=true').count() > 0);
			ctx.observe('detailHasDate', (await lines(detail(ctx))).some(l => /24-12-2026|24\.12\.2026|12\/24\/2026/.test(l)) ||
				await detail(ctx).locator('input').evaluateAll(els => els.some(e => /24-12-2026/.test(e.value))))
		}
	},
	// ---------------------------------------------------------------- SharePanel
	{
		id: 's01-share-add-group', title: 'Share panel: give a group read access in the address book dialog', rows: ['permissions/SharePanel.js'],
		async steps(ctx) {
			const page = ctx.page;
			await addressbook(ctx).open();
			const node = page.getByText(PREFIX + 'Book', {exact: true}).locator('visible=true').first();
			await (await iconNear(ctx, node, 'more_vert')).click();
			await ctx.wait(1000);
			ctx.observe('nodeMenu', await menuItems(ctx));
			await pick(ctx, 'Edit');
			await ctx.wait(2000);
			const tab = dialog(ctx).locator('.x-tab-strip-text, .neo-tab-button, .neo-button').filter({hasText: /^\s*(Permissions|Share|Sharing)\s*$/}).first();
			(await tab.count()) && await tab.click();
			await ctx.wait(1500);
			ctx.observe('shareRows', (await lines(dialog(ctx))).filter(l => /RDC|neo|Everyone|Admin|Read|Write|Manage|Delete|Create/i.test(l)).slice(0, 20));
			await ctx.shot('share')
		}
	},
	// ---------------------------------------------------------------- tbsearch
	{
		id: 't01-search-grid', title: 'Search: the grid toolbar search filters the contacts; clearing restores them', rows: ['toolbar/SearchButton.js', 'SearchField'],
		async steps(ctx) {
			const d = addressbook(ctx);
			await d.open();
			const input = await gridSearch(ctx, 'Contact 1');
			ctx.observe('found', (await d.names()).slice(0, 12));
			ctx.observe('total', await d.total());
			// cleared in the same field (the button is covered by the open field)
			await input.focus();
			await ctx.page.keyboard.press('ControlOrMeta+A');
			await ctx.page.keyboard.press('Backspace');
			await ctx.page.keyboard.press('Enter');
			await ctx.wait(3000);
			ctx.observe('cleared', (await d.names()).slice(0, 3));
			ctx.observe('totalCleared', await d.total())
		}
	},
	// ---------------------------------------------------------------- filter panel
	{
		id: 'fp01-filter-create', title: 'Filters: add a saved filter (name contains) and apply it', rows: ['filter/FilterGrid.js', 'filter/FilterDialog.js'],
		async steps(ctx) {
			const page = ctx.page;
			await addressbook(ctx).open();
			const head = page.getByText('Filters', {exact: true}).locator('visible=true').first();
			await (await iconNear(ctx, head, 'add')).click();
			await ctx.wait(1200);
			(await menuItems(ctx)).length && await pick(ctx, /filter/i).catch(() => {});
			await ctx.wait(1500);
			ctx.observe('dialogText', (await lines(dialog(ctx))).slice(0, 12));
			await ctx.shot('filterdialog')
		}
	},
	// ---------------------------------------------------------------- NavGrid / CheckList
	{
		id: 'n01-checklist-tasks', title: 'Check list (tasks lists): click a list name (only it), tick a second list, click the first name again', rows: ['NavGrid.js'],
		async steps(ctx) {
			const page = ctx.page, c = ctx.client === 'classic';
			await ctx.route('tasks');
			const name = n => page.getByText(n, {exact: true}).locator('visible=true').first(),
				  rowOf = n => page.locator(c ? '.x-grid3-row' : '.neo-grid-row, .neo-list-item').filter({has: name(n)}).first(),
				  checked = async () => (await page.locator(c ? '.x-grid3-row' : '.neo-grid-row, .neo-list-item').filter({hasText: /RDC Tasks/}).evaluateAll((rows, cl) => rows.filter(r => r.checkVisibility() &&
					  (cl ? r.classList.contains('x-grid3-row-selected') || !!r.querySelector('.x-grid3-check-col-on, input:checked') : !!r.querySelector('.neo-checked, input:checked, [aria-checked=true]') || r.classList.contains('neo-selected')))
					  .map(r => r.innerText.replace(/more_vert|check_box(_outline_blank)?/g, '').trim()), c)).sort(),
				  rows = async () => (await stable(() => lines(page.locator(c ? '.x-grid3-row:visible' : '.neo-grid-row:visible')))).filter(l => l.startsWith(PREFIX + 'Task '));
			await name(PREFIX + 'Tasks').waitFor({timeout: 30000});
			await name(PREFIX + 'Tasks').click();
			await ctx.wait(2500);
			ctx.observe('afterNameClick', await checked());
			ctx.observe('rows1', await rows());
			// the second list's checkbox: adds it
			// 26: the coloured check box left of the name (a cell without its own control class)
			if (c) {
				const b = await name(PREFIX + 'Tasks 2').boundingBox();
				await page.mouse.click(b.x - 22, b.y + b.height / 2)
			} else {
				await rowOf(PREFIX + 'Tasks 2').locator('input[type=checkbox], .neo-checkbox, .go-check').first().click()
			}
			await ctx.wait(2500);
			ctx.observe('afterTick', await checked());
			// the first list's name again: only that list (26 NavGrid), not a toggle
			await name(PREFIX + 'Tasks').click();
			await ctx.wait(2500);
			ctx.observe('afterSecondNameClick', await checked());
			ctx.observe('rows2', await rows())
		}
	},
	// ---------------------------------------------------------------- menus / RowActions
	{
		id: 'r01-rowmenu-users', user: 'admin_', title: 'Row menu: right click on a user in System settings, users (26 has no ⋮ there)', rows: ['grid/RowActions', 'menu'],
		async steps(ctx) {
			const page = ctx.page;
			await ctx.route('systemsettings/users');
			const row = page.locator(ctx.client === 'classic' ? '.x-grid3-row' : '.neo-grid-row').filter({hasText: 'neotest'}).locator('visible=true').first();
			await row.waitFor({timeout: 30000});
			await ctx.wait(1500);
			// 26's users grid has no ⋮: its row menu opens with a right click
			await row.click({button: 'right'});
			await ctx.wait(1200);
			ctx.observe('contextMenu', await menuItems(ctx));
			await ctx.page.keyboard.press('Escape');
			await ctx.wait(600);
			const kebab = await iconNear(ctx, row, 'more_vert', 40).catch(() => null);
			if (kebab) { await kebab.click(); await ctx.wait(1000); ctx.info('kebabMenu', await menuItems(ctx)) }
		}
	},
	{
		id: 'r02-multiselect-toolbar', title: 'Grid: two rows selected switch the grid toolbar to "2 selected" with its actions', rows: ['grid/GridTrait.js'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 12'), page = ctx.page, c = ctx.client === 'classic';
			await d.row('Contact 13').click({modifiers: ['ControlOrMeta']});
			await ctx.wait(1500);
			const label = page.getByText('2 selected', {exact: true}).locator('visible=true').first();
			ctx.observe('label', await label.count() ? await label.innerText() : null);
			// the actions' tooltips: hover each icon button of that toolbar
			const bar = c ? page.locator('.x-toolbar').filter({has: label}).first() : page.locator('.neo-toolbar').filter({has: label}).first(),
				  buttons = bar.locator(c ? 'button' : '.neo-button').locator('visible=true'),
				  tips = [];
			for (let i = 0; i < await buttons.count(); i++) {
				const b = buttons.nth(i);
				tips.push(await b.evaluate(e => e.getAttribute('aria-label') || e.getAttribute('title') || e.closest('[ext\\:qtip]')?.getAttribute('ext:qtip') || e.closest('table')?.getAttribute('ext:qtip') || e.innerText.trim()))
			}
			ctx.info('buttons', tips);
			ctx.observe('detailShows', (await lines(detail(ctx))).find(l => /RDC Contact \d+/.test(l)) ?? null)
		}
	},
	// ---------------------------------------------------------------- BatchEdit
	{
		id: 'b01-batch-edit', title: 'Batch edit: set the job title of two selected contacts', rows: ['BatchEditDialog'],
		async steps(ctx) {
			const d = await openContact(ctx, 'Contact 12'), page = ctx.page, c = ctx.client === 'classic';
			await d.row('Contact 13').click({modifiers: ['ControlOrMeta']});
			await ctx.wait(1500);
			const label = page.getByText('2 selected', {exact: true}).locator('visible=true').first();
			await (await nearest(label, c ? page.locator('button.ic-edit').locator('visible=true') : page.locator('.neo-button').filter({hasText: exact('edit_note')}).locator('visible=true'))).click();
			await ctx.wait(2500);
			ctx.observe('dialogText', (await lines(dialog(ctx))).slice(0, 6));
			await ctx.shot('batch');
			// a field is changed only when its checkbox is ticked: tick it, then type (the custom field "ZZ Audit text")
			const lbl = dialog(ctx).getByText('ZZ Audit text', {exact: true}).locator('visible=true').first();
			// 26: the checkbox; neo: its label (the checkbox input itself is visually hidden)
			const box = ctx.client === 'classic' ? await nearest(lbl, dialog(ctx).locator('input[type=checkbox], .x-form-checkbox, .x-form-cb-label').locator('visible=true')) : lbl;
			await box?.click().catch(() => {});
			await ctx.wait(500);
			const f = await nearest(lbl, dialog(ctx).locator('input[type=text], input:not([type])').locator('visible=true'));
			await f?.click().catch(() => {});
			await f?.fill('Batch text').catch(() => {});
			await ctx.wait(800);
			await ctx.shot('batchfilled');
			await button(ctx, 'Save', dialog(ctx)).click().catch(() => button(ctx, 'Apply', dialog(ctx)).click());
			await ctx.wait(4000);
			ctx.observe('messages', await messages(ctx))
		},
		async state({api, seeded}) {
			const C = seeded.ids.contacts, r = await api.admin.call([['Contact/get', {ids: [C.c12, C.c13, C.c14], properties: ['name', 'customFields']}, 'g']]);
			return r.g.list.map(c => c.name + ' | ' + Object.entries(c.customFields ?? {}).filter(([, v]) => typeof v === 'string' && v).map(([k, v]) => k + '=' + v).join(',')).sort()
		}
	},
	// ---------------------------------------------------------------- import / export
	{
		id: 'e01-export-csv', title: 'Export: the grid more menu exports the contacts as CSV', rows: ['export', 'ExportDialog'],
		async steps(ctx) {
			const page = ctx.page;
			await addressbook(ctx).open();
			await icon(ctx, 'more_vert').first().click();
			await ctx.wait(1000);
			await openSub(ctx, 'Export');
			await ctx.wait(1000);
			ctx.observe('formats', await menuItems(ctx));
			await pick(ctx, /Comma separated|CSV/i);
			await ctx.wait(2000);
			ctx.observe('dialogText', (await lines(dialog(ctx))).slice(0, 10));
			// all columns: 26 has a "Select all" check box, neo a button
			const all = dialog(ctx).getByText('Select all', {exact: true}).locator('visible=true').first();
			await all.click();
			await ctx.wait(800);
			const ok = dialog(ctx).locator('button, .neo-button').filter({hasText: /^\s*(Export|Download|Ok|OK)\s*$/}).locator('visible=true').last();
			const download = page.waitForEvent('download', {timeout: 20000}).catch(() => null);
			await ok.click();
			await ctx.wait(3000);
			ctx.observe('afterExport', [...await messages(ctx), ...(await lines(ctx.page.locator('.x-window:visible .x-window-header-text, .goui-window:visible h3, .neo-dialog:visible .neo-header-text')))]);
			const dl = await download;
			ctx.observe('file', dl ? dl.suggestedFilename().replace(/[\d-]+/g, '#') : null)
		}
	},
	{
		id: 'e02-import-csv', title: 'Import: upload a CSV, the mapping dialog', rows: ['import'],
		async steps(ctx) {
			const page = ctx.page;
			await addressbook(ctx).open();
			await icon(ctx, 'more_vert').first().click();
			await ctx.wait(1000);
			// neo asks for the address book first (its Import button opens the file chooser); 26 may open the chooser at once
			let chooser = page.waitForEvent('filechooser', {timeout: 6000});
			chooser.catch(() => {});
			await openSub(ctx, 'Import');
			const direct = await chooser.catch(() => null);
			ctx.observe('importDialog', direct ? 'file chooser at once' : (await lines(dialog(ctx))).slice(0, 6));
			if (!direct) {
				chooser = page.waitForEvent('filechooser', {timeout: 15000});
				chooser.catch(() => {});
				await button(ctx, 'Import', dialog(ctx)).click()
			} else chooser = Promise.resolve(direct);
			await (await chooser).setFiles({name: 'rdc-import.csv', mimeType: 'text/csv', buffer: Buffer.from('First name,Last name,Job title\nRDC,Imported 01,Imported job\n')});
			await ctx.wait(4000);
			ctx.observe('dialogText', (await lines(dialog(ctx))).slice(0, 14));
			await ctx.shot('mapping')
		}
	}
];
