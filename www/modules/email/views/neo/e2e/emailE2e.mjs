import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {attachPageSharedAppWorker, component, credentials, expect, login, openModule, records, until} from 'go-neo-e2e';

/**
 * Helpers of the e-mail, sieve and smime specs. They run on the Dovecot of `dovecot/` (container `go-dovecot` on the
 * network go-infra, started by `ensureDovecot()` when missing): any login with any password is a mailbox of its own,
 * with IMAP ACL, quota (100 MB), SORT, real TEXT search and ManageSieve (4190, no TLS), which GreenMail lacks. Mail
 * goes out through the shared go-mailpit. A spec works in an account of its own: `createAccount()` adds one for the
 * logged in user on a fresh login, `deleteAccount()` removes it again. Messages are put on the server by IMAP APPEND
 * from the go-cards container (`imap()`), which reaches go-infra; the host does not.
 */
export const HOST = 'go-dovecot';

let dovecot = false;

/**
 * Starts the container `go-dovecot` (built from `dovecot/`) when it is not running
 */
export function ensureDovecot() {
	if (dovecot) {
		return
	}

	let running = '';

	try {
		running = execFileSync('docker', ['inspect', '-f', '{{.State.Running}}', HOST], {stdio: ['ignore', 'pipe', 'ignore']}).toString().trim()
	} catch (e) {
		// not there
	}

	if (running === 'false') {
		execFileSync('docker', ['start', HOST], {stdio: 'ignore'})
	} else if (running !== 'true') {
		const platform = process.arch === 'arm64' ? 'linux/arm64' : 'linux/amd64';

		execFileSync('docker', ['build', '-q', '--platform', platform, '-t', HOST, fileURLToPath(new URL('dovecot', import.meta.url))]);

		try {
			execFileSync('docker', ['run', '-d', '--platform', platform, '--name', HOST, '--network', 'go-infra', HOST], {stdio: 'ignore'})
		} catch (e) {
			// another run started it meanwhile (the name is taken): use that one
		}
	}

	// wait for the IMAP greeting
	for (let i = 0; ; i++) {
		try {
			execFileSync('docker', ['exec', 'go-cards', 'php', '-r', `fsockopen('${HOST}', 143, $n, $e, 2) or exit(1);`], {stdio: 'ignore'});
			break
		} catch (e) {
			if (i > 20) {
				throw new Error(`${HOST} does not answer on IMAP`)
			}
			execFileSync('sleep', ['1'])
		}
	}

	dovecot = true
}

/**
 * Calls a legacy route with the page's session, through the running GO.jmap.Client of the App worker
 * @param {import('@playwright/test').Browser} browser
 * @param {import('@playwright/test').Page} page logged in
 * @param {String} route e.g. `email/account/submit`
 * @param {Object} [params]
 * @returns {Promise<Object>} the response; success: false throws its feedback
 */
export async function legacy(browser, page, route, params = {}) {
	const worker = await until(() => attachPageSharedAppWorker({browser, page}), 'the App worker');

	try {
		const result = await worker.evaluate(async ([route, params]) => {
			const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href);

			try {
				return {data: await client.legacy(route, params)}
			} catch (e) {
				return {error: e.message}
			}
		}, [route, params]);

		if ('error' in result) {
			throw new Error(`${route}: ${result.error}`)
		}

		return result.data
	} finally {
		// an attached session keeps the worker alive past a navigation
		await worker.close()
	}
}

/**
 * Adds an e-mail account of the logged in user on a Dovecot login of its own
 * @param {import('@playwright/test').Browser} browser
 * @param {import('@playwright/test').Page} page
 * @param {String} prefix unique, e.g. `e2e-read-${Date.now()}`; the address is `<prefix>@m05.test`; the mailbox gets
 *     Sent, Drafts, Trash and Spam
 * @returns {Promise<{id: Number, email: String}>}
 */
export async function createAccount(browser, page, prefix) {
	const email = `${prefix}@m05.test`;

	// the special folders of a mail server's new mailbox
	imap(email, ['Sent', 'Drafts', 'Trash', 'Spam'].map(mailbox => ({op: 'create', mailbox})));

	const {id} = await legacy(browser, page, 'email/account/submit', {
		name: prefix, email, host: HOST, port: 143, imap_encryption: '', username: email,
		password: 'x', smtp_host: 'go-mailpit', smtp_port: 1025, smtp_encryption: '', sieve_port: 4190, sieve_usetls: 0,
		sent: 'Sent', drafts: 'Drafts', trash: 'Trash', spam: 'Spam', save_sent: 1
	});

	return {id: +id, email}
}

/**
 * @param {import('@playwright/test').Browser} browser
 * @param {import('@playwright/test').Page} page
 * @param {Number} id
 */
export async function deleteAccount(browser, page, id) {
	id && await legacy(browser, page, 'email/account/delete', {id})
}

const IMAP_PHP = `<?php
$job = json_decode(getenv('IMAP_JOB'), true);
$s = fsockopen('go-dovecot', 143, $errno, $error, 10) or exit(json_encode(['error' => $error]));
$n = 0;
$cmd = function ($line, $literal = null) use ($s, &$n) {
	$tag = 'A' . (++$n);
	if ($literal !== null) {
		fwrite($s, "$tag $line {" . strlen($literal) . "+}\\r\\n" . $literal . "\\r\\n");
	} else {
		fwrite($s, "$tag $line\\r\\n");
	}
	$out = '';
	while (($l = fgets($s)) !== false) {
		$out .= $l;
		if (str_starts_with($l, "$tag ")) {
			if (!str_starts_with($l, "$tag OK")) {
				exit(json_encode(['error' => trim($line . ': ' . $l)]));
			}
			return $out;
		}
	}
	exit(json_encode(['error' => trim($line . ': no answer')]));
};
fgets($s);
$cmd('LOGIN "' . $job['user'] . '" "x"');
$results = [];
foreach ($job['ops'] as $op) {
	switch ($op['op']) {
		case 'create':
			$cmd('CREATE "' . $op['mailbox'] . '"');
			$cmd('SUBSCRIBE "' . $op['mailbox'] . '"');
			$results[] = true;
			break;
		case 'append':
			$cmd('APPEND "' . $op['mailbox'] . '" (' . $op['flags'] . ')', $op['raw']);
			$results[] = true;
			break;
		case 'list':
			preg_match_all('/^\\* LIST \\([^)]*\\) "[^"]*" "?([^"\\r\\n]*)"?/m', $cmd('LIST "" "*"'), $m);
			$results[] = $m[1];
			break;
		case 'lsub':
			preg_match_all('/^\\* LSUB \\([^)]*\\) "[^"]*" "?([^"\\r\\n]*)"?/m', $cmd('LSUB "" "*"'), $m);
			$results[] = $m[1];
			break;
		case 'getacl':
			preg_match('/^\\* ACL (?:"[^"]*"|\\S+) ([^\\r\\n]*)/m', $cmd('GETACL "' . $op['mailbox'] . '"'), $m);
			$results[] = $m[1] ?? '';
			break;
		case 'messages':
			$cmd('SELECT "' . $op['mailbox'] . '"');
			$out = $cmd('UID FETCH 1:* (FLAGS BODY.PEEK[HEADER.FIELDS (SUBJECT)])');
			$list = [];
			foreach (array_slice(preg_split('/^\\* \\d+ FETCH /m', $out), 1) as $chunk) {
				preg_match('/UID (\\d+)/', $chunk, $uid);
				preg_match('/FLAGS \\(([^)]*)\\)/', $chunk, $flags);
				preg_match('/Subject: ([^\\r\\n]*)/i', $chunk, $subject);
				$list[] = ['uid' => (int) $uid[1], 'flags' => empty($flags[1]) ? [] : explode(' ', $flags[1]), 'subject' => $subject[1] ?? ''];
			}
			$results[] = $list;
			break;
	}
}
echo json_encode(['results' => $results]);
`;

/**
 * Runs IMAP operations on a Dovecot login from the go-cards container
 * @param {String} user the login (the account's e-mail address)
 * @param {Object[]} ops `{op: 'create', mailbox}`, `{op: 'append', mailbox, raw, flags}`, `{op: 'list'}` (mailbox
 *     names), `{op: 'messages', mailbox}` (`[{uid, flags, subject}]`; a mailbox without messages answers NO)
 * @returns {Array} one result per operation
 */
export function imap(user, ops) {
	// the PHP side puts these into quoted IMAP strings and the flag list as they are
	const unsafe = /["\\\r\n]/;

	if ([user, ...ops.map(op => op.mailbox || '')].some(v => unsafe.test(v)) || ops.some(op => op.flags && !/^(\\?[A-Za-z$]+ ?)*$/.test(op.flags))) {
		throw new Error('IMAP: a login, mailbox or flag the helper does not quote')
	}

	ensureDovecot();

	const out  = execFileSync('docker', ['exec', '-i', '-e', 'IMAP_JOB=' + JSON.stringify({user, ops}), 'go-cards', 'php'], {input: IMAP_PHP}).toString(),
		  data = JSON.parse(out);

	if (data.error) {
		throw new Error('IMAP: ' + data.error)
	}

	return data.results
}

/**
 * A MIME message
 * @param {Object} message
 * @param {String} message.subject
 * @param {String} [message.from='Sender E2e <sender-e2e@m05.test>']
 * @param {String} message.to
 * @param {String} [message.cc]
 * @param {String} [message.text] a text/plain body
 * @param {String} [message.html] a text/html body (with `text`: multipart/alternative)
 * @param {{name: String, type: String, content: String}[]} [message.attachments]
 * @param {Object} [message.headers] more header lines, e.g. `{'X-Priority': '1'}`
 * @returns {String}
 */
export function mime({subject, from = 'Sender E2e <sender-e2e@m05.test>', to, cc, text, html, attachments = [], headers = {}}) {
	const crlf = s => s.replace(/\r?\n/g, '\r\n'),
		  b64  = s => Buffer.from(s).toString('base64').replace(/.{76}/g, '$&\r\n'),
		  part = (type, body) => `Content-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(body)}`,
		  bodies = [text !== undefined && part('text/plain', text), html !== undefined && part('text/html', html)].filter(Boolean);

	let body = bodies.length > 1
		? `Content-Type: multipart/alternative; boundary="alt"\r\n\r\n--alt\r\n${bodies.join('\r\n--alt\r\n')}\r\n--alt--`
		: bodies[0] || part('text/plain', '');

	if (attachments.length) {
		body = `Content-Type: multipart/mixed; boundary="mix"\r\n\r\n--mix\r\n${body}\r\n` + attachments.map(a =>
			`--mix\r\nContent-Type: ${a.type}; name="${a.name}"\r\nContent-Disposition: attachment; filename="${a.name}"\r\n` +
			`Content-Transfer-Encoding: base64\r\n\r\n${b64(a.content)}\r\n`).join('') + '--mix--'
	}

	return crlf([`From: ${from}`, `To: ${to}`, cc && `Cc: ${cc}`, `Subject: ${subject}`,
		`Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@m05.test>`,
		'MIME-Version: 1.0', ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join('\n')) + '\r\n' + body + '\r\n'
}

/**
 * Puts messages into a mailbox of the account
 * @param {String} user the account's e-mail address
 * @param {Object[]} messages `mime()` options, plus `flags` (e.g. `'\\Seen'`) and `mailbox` (default INBOX)
 */
export function appendMessages(user, messages) {
	imap(user, messages.map(({flags = '', mailbox = 'INBOX', ...message}) =>
		({op: 'append', mailbox, flags, raw: mime({to: user, ...message})})))
}

/**
 * The messages of a mailbox on the server: `[{uid, flags, subject}]`, [] for an empty or missing one
 * @param {String} user
 * @param {String} [mailbox='INBOX']
 * @returns {Object[]}
 */
export function serverMessages(user, mailbox = 'INBOX') {
	try {
		return imap(user, [{op: 'messages', mailbox}])[0]
	} catch (e) {
		return []
	}
}

/**
 * Logs in, adds the account with `messages` in its INBOX, opens the module and the account's INBOX by the tree
 * @returns {Promise<{account: {id: Number, email: String}, app: Object, viewId: String, gridId: String, panelId: String, prefix: String}>}
 * Delete `account` in `test.afterEach()` (`deleteAccount()`), also when the test fails: `onAccount` gets it as soon as it exists
 */
export async function openInbox({browser, neuralLink, page}, name, messages = [], onAccount = () => {}) {
	const prefix = `e2e-${name}-${Date.now()}`;

	await login(page, credentials('admin_'));
	const account = await createAccount(browser, page, prefix);

	onAccount(account);
	appendMessages(account.email, messages.map(m => ({...m, subject: m.subject && `${prefix} ${m.subject}`})));

	const app     = await neuralLink.connectToApp('go'),
		  viewId  = await openModule(app, 'email'),
		  treeId  = await component(app, {reference: 'tree'}, {rootId: viewId}),
		  gridId  = await component(app, {className: 'GO.legacy.email.view.MessagesGrid'}, {rootId: viewId}),
		  panelId = await component(app, {className: 'GO.legacy.email.message.MessagePanel'}, {rootId: viewId}),
		  tree    = page.locator('#' + treeId);

	// the new account in the tree: a click opens it, its INBOX shows the messages
	await app.callMethod(treeId, 'reload');
	const accountRow = tree.locator('.neo-list-item').filter({has: page.locator('.go-tree-label', {hasText: prefix})});

	await accountRow.locator('.go-tree-label').click();
	// the account's first folder: its INBOX
	const inbox = accountRow.locator('xpath=following-sibling::*[1]');

	// the tree renders again while the account's folders and counts arrive: click until the INBOX is open
	await expect(async () => {
		await inbox.locator('.go-tree-label', {hasText: 'Inbox'}).click({timeout: 2000});
		expect((await app.getComponent(viewId, ['accountId'])).accountId).toBe(account.id)
	}).toPass({timeout: 30000});
	await until(async () => (await records(app, gridId)).length === messages.length, 'the messages listed');

	return {account, app, viewId, gridId, panelId, prefix}
}

/**
 * The record of the message with this subject in the list
 */
export async function row(app, gridId, subject) {
	return (await records(app, gridId)).find(r => r.subject === subject)
}

/**
 * Clicks the item of the open menu whose label is exactly `text` (a plain hasText also matches an icon ligature:
 * "Delete" would hit "auto_delete Move old mails")
 * @param {import('@playwright/test').Page} page
 * @param {String} text
 * @param {Object} [options] of the click, e.g. `{timeout: 2000}`
 */
export async function menu(page, text, options = {}) {
	await page.locator('.go-menu .neo-list-item').filter({visible: true}).filter({has: page.getByText(text, {exact: true})}).first().click(options)
}

/**
 * The label of a folder of one account in a tree (the e-mail tree, the folder picker): its node is
 * `f:<accountId>:<mailbox>`, the item id `<treeId>__<node id>`, so another account's folder of that name never matches
 * @param {import('@playwright/test').Locator} scope the tree or a dialog around it
 * @param {Number} accountId
 * @param {String} mailbox
 * @returns {import('@playwright/test').Locator}
 */
export function folderLabel(scope, accountId, mailbox) {
	return scope.locator(`[id$="__f:${accountId}:${mailbox}"] .go-tree-label`)
}

/**
 * Picks a folder of the test account in the open GO.legacy.email.FolderPickerDialog: opens the account, clicks the folder, Ok
 * @param {import('@playwright/test').Page} page
 * @param {Object} app
 * @param {{id: Number, email: String}} account
 * @param {String} folder
 */
export async function pickFolder(page, app, account, folder) {
	const dialogId = await component(app, {className: 'GO.legacy.email.FolderPickerDialog'}),
		  dialog   = page.locator('#' + dialogId);

	await dialog.locator('.go-tree-label', {hasText: account.email}).click();
	await folderLabel(dialog, account.id, folder).click();
	await dialog.getByRole('button', {name: 'Ok'}).click();
	await until(async () => !(await app.queryComponent({className: 'GO.legacy.email.FolderPickerDialog'})).length, 'the folder picker closed')
}

/**
 * The sorted subjects of a mailbox on the server: `subjects(user)(mailbox)`
 */
export const subjects = user => (mailbox = 'INBOX') => serverMessages(user, mailbox).map(m => m.subject).sort();

export const MAILPIT = process.env.NEO_MAILPIT || 'http://localhost:8025';

/**
 * The messages in the shared mailpit sent to `to` with this subject
 */
export async function mailpit(page, to, subject) {
	const response = await page.request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}" subject:"${subject}"`)}`);

	return response.ok() ? (await response.json()).messages || [] : []
}

/**
 * Closes the open composer (its requestClose(), like the close button); waits until it is gone. With `button`
 * (`Save draft` or `Discard`) a changed composer must ask and gets that answer; without it an unchanged one may close
 * right away and a question is answered with Discard
 * @param {import('@playwright/test').Page} page
 * @param {Object} app
 * @param {String} composerId
 * @param {String|null} [button]
 */
export async function closeComposer(page, app, composerId, button = null) {
	const count = async className => (await app.queryComponent({className})).length,
		  // requestClose() resolves after the CloseDialog's answer: awaited only after the click
		  // a rejection is kept and thrown below, not left unhandled while the dialog is answered
		  closing = app.callMethod(composerId, 'requestClose').then(() => null, e => e);

	await until(async () => await count('GO.legacy.email.composer.CloseDialog') || !await count('GO.legacy.email.composer.ComposerWindow'), 'the composer asked or closed');

	const asked = !!await count('GO.legacy.email.composer.CloseDialog');

	if (button && !asked) {
		throw new Error('The composer closed without asking')
	}

	if (asked) {
		await page.locator('#' + await component(app, {className: 'GO.legacy.email.composer.CloseDialog'})).getByRole('button', {name: button || 'Discard'}).click()
	}

	const error = await closing;

	if (error) {
		throw error
	}

	await until(async () => !await count('GO.legacy.email.composer.ComposerWindow'), 'the composer closed')
}

/**
 * Waits for the load of a just opened composer (template, reply, forward, draft): its answer sets the recipients,
 * subject and body, so text typed before it is lost. The form's "Loading..." veil takes no clicks, but keyboard input
 * (`pressSequentially()`, `fill()`) reaches the fields under it
 * @param {Object} app
 * @param {String} composerId
 */
export async function composerLoaded(app, composerId) {
	const formId = await component(app, {reference: 'form'}, {rootId: composerId});

	await until(async () => (await app.getComponent(composerId, ['loadSeq'])).loadSeq > 0
		&& (await app.getComponent(formId, ['isLoading'])).isLoading === false, 'the composer loaded')
}
