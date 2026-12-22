// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Logic of the community auth and admin modules (card M08, docs/neo-test-coverage.md) that the e2e specs can't reach
// on a card instance: no LDAP / OAuth2 provider / CalDAV server, no serverclient domains, no multi_instance instances.
// The components are called on small stand-ins, as davclient.test.mjs does.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const mods = '../../../go/modules/community/',
	  {default: client}         = await import('../src/jmap/Client.mjs'),
	  {default: PasswordPrompt} = await import('../src/PasswordPrompt.mjs'),
	  {default: Dialog}         = await import('../src/form/Dialog.mjs'),
	  otp                       = await import(mods + 'otp/views/neo/otp.mjs'),
	  {default: OtpLoginPanel}  = await import(mods + 'otp/views/neo/view/OtpLoginPanel.mjs'),
	  {default: EnableDialog}   = await import(mods + 'otp/views/neo/view/EnableAuthenticatorDialog.mjs'),
	  {default: LdapDialog}     = await import(mods + 'ldapauthenticator/views/neo/view/ServerDialog.mjs'),
	  {default: ImapDialog}     = await import(mods + 'imapauthenticator/views/neo/view/ServerDialog.mjs'),
	  {default: emailAccount}   = await import(mods + 'oauth2client/views/neo/emailAccount.mjs'),
	  {addMailboxesCard}        = await import(mods + 'serverclient/views/neo/mailboxes.mjs'),
	  {default: Main}           = await import(mods + 'multi_instance/views/neo/view/Main.mjs'),
	  {default: InstanceDialog} = await import(mods + 'multi_instance/views/neo/view/InstanceDialog.mjs'),
	  {default: AccountsPanel}  = await import(mods + 'davclient/views/neo/view/AccountsPanel.mjs'),
	  {default: AccountDialog}  = await import(mods + 'davclient/views/neo/view/AccountDialog.mjs');

const saved = {call: client.call, get: client.get, set: client.set, user: client.user, ask: PasswordPrompt.ask, toast: Neo.toast,
		  windowOpen: Neo.Main.windowOpen, onConstructed: Dialog.prototype.onConstructed},
	  toasts = [],
	  opened = [];

// one describe: top-level hooks would be root hooks that stub Neo.toast for every test file of the run
describe('community auth and admin modules (card M08)', () => {
beforeEach(() => {
	toasts.length = opened.length = 0;
	Neo.toast = opts => toasts.push(opts);
	Neo.Main.windowOpen = opts => opened.push(opts)
});

afterEach(() => {
	Object.assign(client, {call: saved.call, get: saved.get, set: saved.set, user: saved.user});
	PasswordPrompt.ask = saved.ask;
	Neo.toast = saved.toast;
	Neo.Main.windowOpen = saved.windowOpen;
	Dialog.prototype.onConstructed = saved.onConstructed
});

/** A field stand-in: value, disabled, hidden, required */
const field = (value = null) => ({value, disabled: false, hidden: false, required: false});

/** A GO.form.BoolCheckBox stand-in: its value is always true, `checked` is the state (the dialogs read value once) */
const check = (checked = false) => ({value: true, checked: !!checked, disabled: false, hidden: false});

/**
 * Runs a dialog's onConstructed() on a stand-in without GO.form.Dialog's own, and returns the form listeners it adds
 */
function formListeners(proto, me) {
	const listeners = {};

	Dialog.prototype.onConstructed = () => {};
	me.form = {on: (name, fn) => typeof name === 'object' ? Object.assign(listeners, name) : (listeners[name] = fn)};
	me.on   = (name, fn) => listeners['dialog:' + name] = fn;
	proto.onConstructed.call(me);
	return listeners
}

describe('otp helpers (Module.js / Settings.js)', () => {
	it('isEnforced: only for a member of the enforced group', () => {
		assert.equal(otp.isEnforced({groups: [2, '7']}, {enforceForGroupId: 7}), true);
		assert.equal(otp.isEnforced({groups: [2]}, {enforceForGroupId: '7'}), false);
		assert.equal(otp.isEnforced({groups: [7]}, {}), false)
	});

	it('sentences: joins translations, adds a missing full stop, leaves out empty ones', () => {
		assert.equal(otp.sentences('One', '', 'Two!', ' Three. '), 'One. Two! Three.')
	});

	it('saveWithPassword: asks again after a wrong password, also when the server refuses the whole call', async () => {
		const asked = [], sent = [];
		const answers = ['bad', 'good'];

		PasswordPrompt.ask = async ({message}) => (asked.push(message), answers.shift());
		client.call = async (method, {update}) => {
			const data = Object.values(update)[0];
			sent.push(data.currentPassword ?? null);

			if (data.currentPassword === 'good') {
				return {updated: {5: {otp: {secret: 'S'}}}}
			}
			// OtpAuthenticator::internalValidate() throws Forbidden: the whole call fails
			throw Object.assign(new Error('Forbidden'), {type: 'forbidden'})
		};

		const result = await otp.saveWithPassword({userId: 5, data: {otp: {requestSecret: true}}, message: 'Give it', askFirst: true});

		assert.deepEqual(result, {otp: {secret: 'S'}});
		assert.deepEqual(sent, ['bad', 'good']);
		assert.deepEqual(asked, ['Give it.', 'The password was incorrect. Give it.'])
	});

	it('saveWithPassword: tries without a password first, asks when the server wants it; cancel gives null', async () => {
		let calls = 0;

		PasswordPrompt.ask = async () => null;
		client.call = async () => (calls++, {notUpdated: {5: {validationErrors: {currentPassword: {code: 1}}}}});

		assert.equal(await otp.saveWithPassword({userId: 5, data: {otp: null}, message: 'x'}), null);
		assert.equal(calls, 1)
	});

	it('saveWithPassword: a prompt that may not be closed asks again after Cancel', async () => {
		const answers = [null, 'pw'];

		PasswordPrompt.ask = async () => answers.shift();
		client.call = async () => ({updated: {5: null}});

		assert.deepEqual(await otp.saveWithPassword({userId: 5, data: {}, message: 'x', askFirst: true, closable: false}), {});
		assert.equal(answers.length, 0)
	});

	it('saveWithPassword: another error is thrown with its validation errors; other request errors are not a password question', async () => {
		client.call = async () => ({notUpdated: {5: {type: 'invalidProperties', validationErrors: {otp: {description: 'The verify code is not correct.'}}}}});
		await assert.rejects(otp.saveWithPassword({userId: 5, data: {}, message: 'x'}), e => !!e.validationErrors?.otp);

		client.call = async () => {throw Object.assign(new Error('down'), {type: 'serverFail'})};
		await assert.rejects(otp.saveWithPassword({userId: 5, data: {}, message: 'x'}), /down/)
	});

	it('saveWithPassword: an administrator\'s forbidden is a permission error, not a password question', async () => {
		client.user        = {id: 1, isAdmin: true};
		// fails at once: a regression would otherwise retry until the mocha timeout
		PasswordPrompt.ask = async () => {throw new Error('asked')};
		client.call        = async () => {throw Object.assign(new Error('Forbidden'), {type: 'forbidden'})};

		await assert.rejects(otp.saveWithPassword({userId: 5, data: {}, message: 'x'}), /Forbidden/)
	});

	it('enable: a cancelled password prompt leaves OTP off and the dialog open', async () => {
		const field  = {value: '123 456', error: null},
			  button = {disabled: false},
			  me     = {userId: 5, secret: 'S', enabled: false, isDestroyed: false, closed: false,
				  getReference: name => name === 'verify' ? field : button, close() {this.closed = true}};

		client.user        = {id: 5, isAdmin: false};
		PasswordPrompt.ask = async () => null;
		client.call        = async () => {throw Object.assign(new Error('Forbidden'), {type: 'forbidden'})};

		await EnableDialog.prototype.onSave.call(me);
		assert.equal(me.enabled, false);
		assert.equal(me.closed, false);
		assert.equal(button.disabled, false)
	});

	it('saveWithPassword: masks the given panel while a request runs, not after', async () => {
		const mask = {isLoading: false, isDestroyed: false};
		let during;

		client.call = async () => (during = mask.isLoading, {updated: {}});
		await otp.saveWithPassword({userId: 5, data: {}, message: 'x', mask});
		assert.equal(during, 'Loading...');
		assert.equal(mask.isLoading, false)
	});
});

describe('otp login step (OtpPanel.js)', () => {
	it('a pasted code loses its spaces; the server codes get their texts', async () => {
		const proto  = OtpLoginPanel.prototype,
			  parent = Object.getPrototypeOf(proto).getAuthenticatorData;

		Object.getPrototypeOf(proto).getAuthenticatorData = async () => ({otp_code: '123 456'});
		try {
			assert.deepEqual(await proto.getAuthenticatorData.call({}), {otp_code: '123456'})
		} finally {
			Object.getPrototypeOf(proto).getAuthenticatorData = parent
		}

		assert.equal(proto.errorText('otp_code', 10), 'Invalid code');
		assert.equal(proto.errorText('otp_code', 1), 'Code is required');
		assert.equal(proto.errorText('otp_code', 99), null)
	});
});

describe('LDAP ServerDialog (ServerForm.js)', () => {
	function dialog(values) {
		const switches = ['useAuthentication', 'createEmail', 'smtpUseUserCredentials', 'syncUsers', 'syncUsersDelete', 'syncGroups', 'syncGroupsDelete'],
			  refs     = Object.fromEntries([...switches.map(name => [name, check(values[name])]),
				  ...['username', 'password', 'imapFieldset', 'smtpFieldset', 'smtpUsername', 'smtpPassword', 'syncUsersMax', 'syncGroupsMax'].map(name => [name, field()])]);
		const me = {getReference: name => refs[name], syncVisibility: LdapDialog.prototype.syncVisibility};

		return {me, refs, listeners: formListeners(LdapDialog.prototype, me)}
	}

	it('a loaded profile sets the switches: authentication from the user name, e-mail accounts from the IMAP host', () => {
		const {refs, listeners} = dialog({});

		listeners.load({data: {username: 'cn=admin', imapHostname: ''}});
		assert.equal(refs.useAuthentication.checked, true);
		assert.equal(refs.createEmail.checked, false);
		assert.equal(refs.username.disabled, false);
		assert.equal(refs.imapFieldset.hidden, true);
		// switched off ones hide what depends on them (their value is true all the same)
		assert.equal(refs.syncUsersDelete.hidden, true);
		assert.equal(refs.smtpUsername.disabled, false)
	});

	it('saving without the switches clears the bind user and the IMAP host; "None" encryption is sent as null', () => {
		const {listeners} = dialog({useAuthentication: false, createEmail: false}),
			  data        = {username: 'x', password: 'y', imapHostname: 'imap.example', encryption: '', imapEncryption: 'ssl', smtpEncryption: ''};

		listeners.beforesave({data, isNew: true});
		assert.deepEqual(data, {username: '', password: '', imapHostname: '', encryption: null, imapEncryption: 'ssl', smtpEncryption: null})
	});

	it('an existing profile without an IMAP host keeps the field untouched when e-mail stays off', () => {
		const {listeners} = dialog({useAuthentication: true, createEmail: false}),
			  data        = {username: 'x'};

		listeners.load({data: {username: 'x', imapHostname: ''}});
		listeners.beforesave({data, isNew: false});
		assert.deepEqual(data, {username: 'x'})
	});
});

describe('IMAP ServerDialog (ServerForm.js)', () => {
	it('IMAP credentials for SMTP: the SMTP login is disabled and sent empty', () => {
		const refs = {smtpUseUserCredentials: check(true), smtpUsername: field('u'), smtpPassword: field('p')},
			  me   = {getReference: name => refs[name], syncSmtpCredentials: ImapDialog.prototype.syncSmtpCredentials},
			  listeners = formListeners(ImapDialog.prototype, me),
			  data = {smtpUsername: 'u', smtpPassword: 'p', imapEncryption: '', smtpEncryption: 'tls'};

		listeners.load();
		assert.equal(refs.smtpUsername.disabled, true);
		listeners.beforesave({data});
		assert.deepEqual(data, {smtpUsername: null, smtpPassword: null, imapEncryption: null, smtpEncryption: 'tls'});

		// off: the SMTP login of its own is editable and sent (the switch's value is true all the same)
		refs.smtpUseUserCredentials.checked = false;
		listeners.fieldChange({component: {name: 'smtpUseUserCredentials'}});
		assert.equal(refs.smtpPassword.disabled, false);
		const own = {smtpUsername: 'u', smtpPassword: 'p'};
		listeners.beforesave({data: own});
		assert.deepEqual(own, {smtpUsername: 'u', smtpPassword: 'p'})
	});
});

describe('oauth2client e-mail account (EmailOverrides.js)', () => {
	function accountDialog({accountId = null, combo = null} = {}) {
		const fields = {password: field(), email: field('me@gmail.example'), username: field(), host: field(), port: field(),
				  imap_encryption: field(), smtp_host: field(), smtp_port: field(), smtp_encryption: field()},
			  refs   = {oauth2ClientField: combo, oauth2RefreshButton: field()},
			  cards  = {};

		return {
			fields, refs, cards, accountId, formReady: true, applying: false, isDestroyed: false, windowId: 1,
			form         : {getField: async name => fields[name]},
			getReference : name => refs[name],
			setCardVisible: (name, visible) => cards[name] = visible
		}
	}

	it('a loaded account with a connection hides the Server card and shows "Refresh token"', async () => {
		const dialog = accountDialog({accountId: 3});

		await emailAccount.load({account: {oauth2_client_id: '4'}, dialog});
		assert.equal(dialog.cards.serverCard, false);
		assert.equal(dialog.refs.oauth2RefreshButton.hidden, false);
		assert.equal(dialog.fields.password.required, false);

		await emailAccount.load({account: {oauth2_client_id: 0}, dialog: accountDialog()});
	});

	it('a chosen connection fills the servers of its provider; a later choice wins', async () => {
		const dialog = accountDialog();

		client.get = async (entity, ids) => entity === 'Oauth2Client'
			? [{id: ids[0], defaultClientId: 1}]
			: [{imapHost: 'imap.gmail.com', imapPort: 993, imapEncryption: 'ssl', smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpEncryption: 'ssl'}];

		emailAccount.items(dialog)[0].listeners.change({value: {id: 4}});
		await dialog.oauth2Pending;
		assert.deepEqual([dialog.fields.username.value, dialog.fields.host.value, dialog.fields.port.value, dialog.fields.smtp_host.value],
			['me@gmail.example', 'imap.gmail.com', 993, 'smtp.gmail.com']);
		assert.equal(dialog.cards.serverCard, false);

		// no connection again: the Server card and a required password for a new account
		emailAccount.items(dialog)[0].listeners.change({value: null});
		await dialog.oauth2Pending;
		assert.equal(dialog.cards.serverCard, true);
		assert.equal(dialog.fields.password.required, true)
	});

	it('saving sends the chosen connection only; a new connection opens the provider window for a refresh token', async () => {
		const params = {oauth2_client_id: 'stale'},
			  dialog = accountDialog({combo: {getSubmitValue: () => null}});

		await emailAccount.beforeSave({params, dialog});
		assert.equal('oauth2_client_id' in params, false);

		dialog.refs.oauth2ClientField = {getSubmitValue: () => 4};
		await emailAccount.beforeSave({params, dialog});
		assert.equal(params.oauth2_client_id, 4);

		emailAccount.afterSave({accountId: 9, response: {needs_refresh_token: true}, dialog});
		assert.match(opened[0].url, /oauth2client\/gauth\.php\/authenticate\/9$/);
		assert.equal(toasts[0].title, 'Get a refresh token');

		// the Refresh token button: the same window for a saved account
		emailAccount.items({...dialog, accountId: 9})[1].handler();
		assert.match(opened[1].url, /authenticate\/9$/)
	});
});

describe('serverclient mailboxes of a new user (UserOverride.js)', () => {
	function wizard() {
		const listeners = {}, card = {refs: {}},
			  refs = {username: {value: '', on: (name, fn) => listeners.username = fn}, email: field(), recoveryEmail: field()};

		return {
			listeners, card, refs, appName: 'test', windowId: 1, isDestroyed: false, readyPromise: Promise.resolve(),
			getReference: name => refs[name],
			addCard({items: [{items}]}) {
				items.forEach((item, i) => card.refs[item.reference] = {checked: false, valueLabel: item.valueLabel, change: item.listeners.change,
					reset(v) {this.checked = v}});
				card.getReference = name => card.refs[name];
				return card
			},
			form: {on: (name, fn) => listeners['form:' + name] = fn},
			on  : (name, fn) => listeners[name] = fn
		}
	}

	it('no configured domains: no card', async () => {
		const dialog = wizard();

		client.call = async () => ({domains: []});
		await addMailboxesCard(dialog);
		assert.equal(dialog.card.getReference, undefined)
	});

	it('a checkbox per domain, the first checked; the e-mail follows the user name; the mailboxes are made after saving', async () => {
		const dialog = wizard(), calls = [];

		client.call = async (method, params) => (calls.push([method, params]), method.endsWith('/domains') ? {domains: ['a.example', 'b.example']} : {});
		await addMailboxesCard(dialog);

		assert.equal(dialog.card.refs['serverclient-0'].checked, true);
		assert.equal(dialog.card.refs['serverclient-1'].valueLabel, 'b.example');

		dialog.refs.username.value = 'piet';
		dialog.listeners.username();
		assert.equal(dialog.refs.email.value, 'piet@a.example');
		assert.equal(dialog.refs.recoveryEmail.value, 'piet@a.example');

		dialog.listeners['form:beforesave']({data: {password: 'pw'}});
		dialog.listeners.save({id: 12});
		assert.deepEqual(calls.at(-1), ['community/serverclient/Serverclient/setMailbox', {userId: 12, domains: ['a.example'], password: 'pw'}])
	});

	it('a failing domain list is reported, the wizard goes on without the card', async () => {
		const dialog = wizard();

		client.call = async () => {throw new Error('no server')};
		await addMailboxesCard(dialog);
		assert.equal(toasts[0].msg, 'no server')
	});
});

describe('multi_instance Main (MainPanel.js)', () => {
	function main(selected) {
		const refs = Object.fromEntries(['editButton', 'loginButton', 'activateButton', 'emailButton', 'deleteButton'].map(n => [n, field()])),
			  store = {load: async () => {}};

		refs.grid = {store, getSelectedRecords: () => selected};
		return {refs, appName: 'test', windowId: 1, isDestroyed: false, getReference: n => refs[n],
			getSelected: Main.prototype.getSelected, onSelectionChange: Main.prototype.onSelectionChange}
	}

	it('one selected instance enables all buttons; several only e-mail and delete', () => {
		const me = main([{id: 1, enabled: false}]);

		Main.prototype.onSelectionChange.call(me);
		assert.equal(me.refs.editButton.disabled, false);
		assert.equal(me.refs.activateButton.tooltip, 'Activate instance');

		const many = main([{id: 1}, {id: 2}]);
		Main.prototype.onSelectionChange.call(many);
		assert.deepEqual([many.refs.editButton.disabled, many.refs.emailButton.disabled, many.refs.deleteButton.disabled], [true, false, false])
	});

	it('"E-mail selected" lists the administrators once, quoted', () => {
		Main.prototype.emailSelected.call(main([{adminEmail: 'a@x', adminDisplayName: 'A "B"'}, {adminEmail: 'a@x', adminDisplayName: 'A "B"'}, {}]));
		assert.equal(toasts[0].msg, '"A \\"B\\"" <a@x>')
	});

	it('Login as administrator refuses a malformed host name before a token is made', async () => {
		const me = main([{id: 1, hostname: 'bad host'}]);
		let called = false;

		client.call = async () => (called = true, {});
		const original = Object.getOwnPropertyDescriptor(globalThis, 'self');

		globalThis.self = {location: {href: 'https://go.example/'}};
		try {
			await Main.prototype.loginAsAdmin.call(me)
		} finally {
			original ? Object.defineProperty(globalThis, 'self', original) : delete globalThis.self
		}
		assert.equal(called, false);
		assert.match(toasts[0].msg, /The hostname was malformed/)
	});

	it('Login as administrator shows why the server refused it, e.g. a disabled user 1, and opens nothing', async () => {
		const me       = main([{id: 1, hostname: 'one.example'}]),
			  message  = 'The primary administrator (user ID 1) of this instance is disabled.',
			  original = Object.getOwnPropertyDescriptor(globalThis, 'self');

		client.call = async () => { throw new Error(message) };
		globalThis.self = {location: {href: 'https://go.example/'}};
		try {
			await Main.prototype.loginAsAdmin.call(me)
		} finally {
			original ? Object.defineProperty(globalThis, 'self', original) : delete globalThis.self
		}
		assert.deepEqual(toasts.map(toast => toast.msg), [message]);
		assert.equal(me.loginPending, false);
		assert.equal(me.refs.loginButton.disabled, false)
	});

	it('(de)activate flips the selected instance and reloads', async () => {
		const me = main([{id: 7, enabled: true}]), sets = [];

		client.set = async (entity, args) => sets.push([entity, args]);
		await Main.prototype.toggleEnabled.call(me);
		assert.deepEqual(sets, [['Instance', {update: {7: {enabled: false}}}]]);
		assert.equal(me.isLoading, false)
	});

	/** The toolbar and grid configs of Main.construct(), the parent's construct() left out */
	function mainItems() {
		const parent = Object.getPrototypeOf(Main.prototype),
			  own    = Object.getOwnPropertyDescriptor(parent, 'construct'),
			  calls  = [],
			  me     = {};

		for (const method of ['edit', 'loginAsAdmin', 'toggleEnabled', 'emailSelected', 'deleteSelected', 'getSelected', 'toggleFilter']) {
			me[method] = (...args) => (calls.push(method + (args.length ? ':' + args[0] : '')), method === 'getSelected' ? [{id: 4}] : undefined)
		}
		parent.construct = function () {};
		try {
			Main.prototype.construct.call(me, {})
		} finally {
			own ? Object.defineProperty(parent, 'construct', own) : delete parent.construct
		}
		const [toolbar, grid] = me.items;

		return {calls, buttons: toolbar.items.filter(item => item?.reference), columns: Object.fromEntries(grid.columns.map(c => [c.dataField, c]))}
	}

	it('the list columns: sizes as GO shows them, dates, a deactivated host, the trial mark, escaped text', () => {
		const {columns} = mainItems(),
			  render    = (field, value, record = {}) => columns[field].renderer({value, record: {[field]: value, ...record}});

		assert.equal(render('storageQuota', null), '');
		assert.equal(render('storageQuota', 512), '512 bytes');
		assert.equal(render('storageQuota', 1.5 * 1024 ** 3), '1.5 GB');
		assert.equal(render('storageUsage', 2 * 1024 ** 5), '2048.0 TB');
		// dates: core GO.grid.DateColumn, short date-time with the full one as title
		for (const field of ['createdAt', 'lastLogin']) {
			assert.equal(columns[field].type, 'datecolumn');
			assert.equal(columns[field].shortDate, true);
			assert.equal(columns[field].renderer, undefined)
		}
		assert.equal(render('hostname', 'a.example', {enabled: false}), '<span class="go-deactivated">a.example</span>');
		assert.equal(render('hostname', 'a.example', {enabled: true}), '<span class="">a.example</span>');
		assert.equal(render('isTrial', true), '<i class="go-icon">check</i>');
		assert.equal(render('isTrial', false), '');
		assert.equal(render('adminDisplayName', '<b>Piet</b>'), '&lt;b&gt;Piet&lt;/b&gt;');
		assert.equal(render('userCount', 0), '0');
		assert.equal(render('version', undefined), '')
	});

	it('the toolbar buttons call their actions; Edit opens the first selected instance', () => {
		const {calls, buttons} = mainItems(),
			  button = reference => buttons.find(b => b.reference === reference);

		for (const reference of ['editButton', 'loginButton', 'activateButton', 'emailButton', 'deleteButton', 'showDisabled', 'showTrials']) {
			button(reference).handler()
		}
		assert.deepEqual(calls, ['getSelected', 'edit:4', 'loginAsAdmin', 'toggleEnabled', 'emailSelected', 'deleteSelected',
			'toggleFilter:showDisabled', 'toggleFilter:showTrials'])
	});
});

describe('multi_instance InstanceDialog (InstanceDialog.js, AllowedModulesPanel.js)', () => {
	function instanceDialog() {
		const refs = {modules: {records: null}, hostname: field()},
			  me   = {refs, getReference: n => refs[n], cards: {activeIndex: 0}, isDestroyed: false, showModules: InstanceDialog.prototype.showModules,
				  afterSave: InstanceDialog.prototype.afterSave, addCard: () => {}};

		return {me, listeners: formListeners(InstanceDialog.prototype, me)}
	}

	it('the quota is shown in GB and saved in bytes; the modules sorted by package and title; the host fixed once saved', () => {
		const {me, listeners} = instanceDialog(),
			  data = {id: 3, storageQuota: 2.5 * 1024 ** 3, allowedModules: [
				  {package: 'b', module: 'x', title: 'X', localizedPackage: 'B', allowed: true},
				  {package: 'a', module: 'z', title: 'Z', localizedPackage: 'A', allowed: false},
				  {package: 'a', module: 'y', title: 'Y', localizedPackage: 'A', allowed: true}]};

		listeners.beforeload({data});
		assert.equal(data.storageQuota, 2.5);
		listeners.load({data});
		assert.deepEqual(me.refs.modules.records.map(m => m.id), ['a/y', 'a/z', 'b/x']);
		assert.equal(me.refs.hostname.disabled, true);

		// a module switched on: the allowed list is sent
		me.modules[1].allowed = true;
		me.modulesChanged = true;
		const save = {storageQuota: 1};
		listeners.beforesave({data: save});
		assert.deepEqual(save, {storageQuota: 1024 ** 3, allowedModules: ['a/y', 'a/z', 'b/x']})
	});

	it('a new instance shows its Modules card after the first save, an edited one closes', async () => {
		const {me, listeners} = instanceDialog();
		let closed = false;

		me.form.load = async () => {};
		me.close = () => closed = true;
		await listeners['dialog:save']({data: {id: 4}, isNew: true});
		assert.equal(me.cards.activeIndex, 1);
		await listeners['dialog:save']({data: {id: 4}, isNew: false});
		assert.equal(closed, true)
	});
});

describe('davclient (GOUI davclient)', () => {
	it('the list shows the user\'s own accounts only, also for an administrator', async () => {
		const me = {}, parentLoad = Object.getPrototypeOf(AccountsPanel.prototype).load;

		client.user = {id: 42, isAdmin: true};
		Object.getPrototypeOf(AccountsPanel.prototype).load = async function () {return this.jmapFilter};
		try {
			assert.deepEqual(await AccountsPanel.prototype.load.call(me), {ownerId: 42})
		} finally {
			Object.getPrototypeOf(AccountsPanel.prototype).load = parentLoad
		}
	});

	it('a connected account shows its collections and "Save"; a failed one its error and "Connect"', () => {
		const refs = {lastError: field(), activeField: field(), saveButton: {text: ''}, collections: {records: null}},
			  me   = {getReference: n => refs[n], showCollections: AccountDialog.prototype.showCollections};

		AccountDialog.prototype.showAccount.call(me, {id: 1, collections: {9: {name: 'Home', uri: 'home'}}});
		assert.deepEqual([refs.saveButton.text, refs.activeField.hidden, refs.collections.records], ['Save', false, [{name: 'Home', uri: 'home', id: '9'}]]);

		AccountDialog.prototype.showAccount.call(me, {id: 1, lastError: 'Unauthorized'});
		assert.deepEqual([refs.saveButton.text, refs.activeField.hidden, refs.lastError.value], ['Connect', true, 'Unauthorized'])
	});

	it('after saving: a working account goes to its collections, a switched off one closes', async () => {
		const me = {cards: {activeIndex: 0}, form: {load: async () => {}}, isDestroyed: false, close() {this.closed = true}};

		client.get = async () => [{id: 1, active: true}];
		await AccountDialog.prototype.onAccountSaved.call(me, 1);
		assert.equal(me.cards.activeIndex, 1);

		client.get = async () => [{id: 1, active: false}];
		await AccountDialog.prototype.onAccountSaved.call(me, 1);
		assert.equal(me.closed, true)
	});

	it('Sync now of a collection reloads the account when the server synced it', async () => {
		const me = {form: {currentId: 3, load: async id => me.loaded = id}, isDestroyed: false};

		client.call = async (method, args) => (me.args = args, {collection: {id: 5}});
		await AccountDialog.prototype.syncCollection.call(me, {id: 5});
		assert.deepEqual(me.args, {accountId: 3, collectionId: 5});
		assert.equal(me.loaded, 3);
		assert.equal(me.isLoading, false)
	});
});
});

describe('authenticator server fields (authServerFields.mjs)', () => {
	it('a number field takes any port and no more: neo\'s NumberField stops at 100 by default', async () => {
		const {number} = await import('../src/systemsettings/authServerFields.mjs');

		assert.equal(number('imapPort', 'Port').maxValue, 65535);
		assert.equal(number('pct', 'Max', {maxValue: 100}).maxValue, 100)
	});
});
