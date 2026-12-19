import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {clickRow, component, confirm, expect, records, test, until} from 'go-neo-e2e';
import {composerLoaded, deleteAccount, folderLabel, legacy, MAILPIT, mailpit, menu, openInbox, row, subjects} from '../../../../email/views/neo/e2e/emailE2e.mjs';

// S/MIME (smime FEATURES.md): the account dialog's "SMIME settings" card (upload a PKCS#12 certificate, always sign,
// download, delete), a signed message from the composer and its "digitally signed" bar with Verify, and the public
// certificates of the e-mail menu (import, details, delete). In an e-mail account of its own on the Dovecot of
// emailE2e.mjs.

let account = null;

test.afterEach(async ({browser, page}) => {
	await deleteAccount(browser, page, account?.id);
	account = null
});

/**
 * A self-signed e-mail certificate for `email`, made by PHP's OpenSSL in go-cards (the server reads what it makes)
 * @returns {{p12: Buffer, pem: String}} the PKCS#12 with key (password "secret") and the certificate as PEM
 */
function certificate(email) {
	const php = `
$key = openssl_pkey_new(['private_key_bits' => 2048]);
$conf = tempnam(sys_get_temp_dir(), 'ssl');
file_put_contents($conf, "[req]\\ndistinguished_name=dn\\n[dn]\\n[ext]\\nsubjectAltName=email:${email}\\nkeyUsage=digitalSignature,keyEncipherment\\nextendedKeyUsage=emailProtection\\n");
$csr = openssl_csr_new(['commonName' => 'E2e', 'emailAddress' => '${email}'], $key, ['config' => $conf]);
$cert = openssl_csr_sign($csr, null, $key, 30, ['config' => $conf, 'x509_extensions' => 'ext']);
unlink($conf);
openssl_pkcs12_export($cert, $p12, $key, 'secret');
openssl_x509_export($cert, $pem);
echo json_encode(['p12' => base64_encode($p12), 'pem' => $pem]);`;

	if (!/^[\w.@-]+$/.test(email)) {
		throw new Error('an address the PHP code does not quote')
	}

	const {p12, pem} = JSON.parse(execFileSync('docker', ['exec', '-i', 'go-cards', 'php'], {input: '<?php' + php}).toString());

	return {p12: Buffer.from(p12, 'base64'), pem}
}

test('smime: upload a certificate, always sign, a signed message shows the signed bar and verifies', async ({browser, neuralLink, page}) => {
	test.setTimeout(90000);

	const {app, viewId, gridId, panelId, prefix} = await openInbox({browser, neuralLink, page}, 'smime', [], a => account = a),
		  p12File = test.info().outputPath('cert.p12');

	writeFileSync(p12File, certificate(account.email).p12);

	// the account dialog by the tree menu, its SMIME card
	const tree = page.locator('#' + await component(app, {reference: 'tree'}, {rootId: viewId}));

	await tree.locator('.go-tree-label', {hasText: prefix}).first().click({button: 'right'});
	await menu(page, 'Properties');

	const dialogId = await component(app, {className: 'GO.legacy.email.account.AccountDialog'}),
		  dialog   = page.locator('#' + dialogId);

	await dialog.locator('.neo-tab-header-toolbar').getByText('SMIME settings', {exact: true}).click();

	const panelCertsId = await component(app, {className: 'GO.legacy.smime.CertificatesPanel'}, {rootId: dialogId}),
		  alwaysId     = await component(app, {name: 'always_sign'}, {rootId: dialogId}),
		  always       = page.locator(`#${alwaysId} input[type=checkbox]`);

	// no certificate: "Always sign" can't be checked
	await expect(always).toBeDisabled();
	await page.locator('#' + await component(app, {reference: 'uploadButton'}, {rootId: panelCertsId})).click();

	const uploadId = await component(app, {className: 'GO.legacy.smime.UploadDialog'});

	await page.locator(`#${uploadId} input[type=file]`).setInputFiles(p12File);
	await until(async () => (await app.getComponent(await component(app, {name: 'cert'}, {rootId: uploadId}), ['value'])).value?.id, 'the file uploaded');
	await page.locator(`#${await component(app, {name: 'smime_password'}, {rootId: uploadId})} input`).fill('secret');
	await page.locator(`#${uploadId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
	await until(async () => !(await app.queryComponent({className: 'GO.legacy.smime.UploadDialog'})).length, 'the upload dialog closed');

	// listed and on the server; now "Always sign" can be checked
	await expect(page.locator(`#${panelCertsId} .neo-grid-row`).filter({visible: true})).toHaveCount(1);
	expect((await legacy(browser, page, 'smime/certificate/store', {account_id: account.id})).results.length).toBe(1);
	await expect(always).toBeEnabled();
	await page.locator(`#${alwaysId} .neo-checkbox-label`).click();
	await expect(always).toBeChecked();
	await dialog.locator('.go-dialog-buttons .neo-button', {hasText: 'Save'}).click();
	await until(async () => !(await app.queryComponent({className: 'GO.legacy.email.account.AccountDialog'})).length, 'the account dialog closed');

	// a new message is signed: sending asks the certificate password once
	await page.locator('#' + await component(app, {reference: 'composeButton'}, {rootId: viewId})).click();
	const composerId = await component(app, {className: 'GO.legacy.email.composer.ComposerWindow'}),
		  ref        = reference => component(app, {reference}, {rootId: composerId}),
		  subject    = `${prefix} signed`,
		  to         = `to-${prefix}@m05.test`;

	await composerLoaded(app, composerId);
	await page.locator(`#${await ref('toField')} input`).pressSequentially(to + ';');
	await page.locator(`#${await ref('subjectField')} input`).fill(subject);
	await page.locator(`#${await ref('htmlField')} [contenteditable]`).first().click();
	await page.keyboard.type('Signed text');

	// the options menu shows Sign checked
	await page.locator('#' + await ref('optionsButton')).click();
	await expect(page.locator('.go-menu .neo-list-item', {hasText: 'Sign with SMIME'}).filter({visible: true}))
		// checked items show the check_box icon (GO.menu.List has no menuitemcheckbox / aria-checked)
		.toHaveText(/^\s*check_box\s*Sign with SMIME/);
	await page.keyboard.press('Escape');

	await page.locator('#' + await ref('sendButton')).click();
	const promptId = await component(app, {className: 'GO.PasswordPrompt'});

	await page.locator(`#${promptId} input`).fill('secret');
	await page.locator('#' + promptId).getByRole('button', {name: 'Ok'}).click();
	await until(async () => !(await app.queryComponent({className: 'GO.legacy.email.composer.ComposerWindow'})).length, 'sent', 30000);

	let sent;

	await until(async () => (sent = (await mailpit(page, to, subject))[0]), 'the signed message in mailpit', 30000);
	const raw = await (await page.request.get(`${MAILPIT}/api/v1/message/${sent.ID}/raw`)).text();

	expect(raw).toMatch(/multipart\/signed|application\/(x-)?pkcs7-mime/);

	// the copy in Sent shows the signed bar; Verify shows the certificate
	await until(() => subjects(account.email)('Sent').includes(subject), 'the copy in Sent');
	await folderLabel(tree, account.id, 'Sent').click();
	await until(async () => !!(await row(app, gridId, subject)), 'the Sent message listed');
	await clickRow(page, app, gridId, (await row(app, gridId, subject)).id);

	const bar = page.locator(`#${panelId} .go-smime-bar`);

	await expect(bar).toBeVisible();
	await bar.locator('.neo-button').click();
	await expect(bar).toHaveClass(/go-smime-(valid|invalid|mismatch)/);
	expect((await records(app, gridId)).length).toBe(1)
});

test('smime: public certificates: import a certificate for an address, its details, delete it', async ({browser, neuralLink, page}) => {
	const {app, viewId, prefix} = await openInbox({browser, neuralLink, page}, 'pubcert', [], a => account = a),
		  email   = `pub-${prefix}@m05.test`,
		  pemFile = test.info().outputPath('public.crt');

	writeFileSync(pemFile, certificate(email).pem);

	await page.locator('#' + await component(app, {reference: 'moreButton'}, {rootId: viewId})).click();
	await menu(page, 'Public SMIME certificates');

	const dialogId = await component(app, {className: 'GO.legacy.smime.PublicCertsDialog'}),
		  dialog   = page.locator('#' + dialogId);

	await dialog.locator('.neo-button', {hasText: 'Import'}).click();
	const importId = await component(app, {className: 'GO.legacy.smime.ImportDialog'});

	await page.locator(`#${importId} input[type=file]`).setInputFiles(pemFile);
	await until(async () => (await app.getComponent(await component(app, {name: 'cert'}, {rootId: importId}), ['value'])).value?.id, 'the file uploaded');
	await page.locator(`#${await component(app, {name: 'email'}, {rootId: importId})} input`).fill(email);
	await page.locator(`#${importId} .go-dialog-buttons .neo-button`, {hasText: 'Save'}).click();
	await until(async () => !(await app.queryComponent({className: 'GO.legacy.smime.ImportDialog'})).length, 'the import dialog closed');

	const rowLocator = dialog.locator('.neo-grid-row', {hasText: email}).filter({visible: true});

	await expect(rowLocator).toHaveCount(1);
	expect((await legacy(browser, page, 'smime/publicCertificate/store', {query: email})).results.map(r => r.email)).toContain(email);

	// the details window shows the certificate
	await rowLocator.locator('.go-icon', {hasText: 'info'}).click();
	const detailId = await component(app, {className: 'GO.legacy.smime.CertificateDetailWindow'});

	await expect(page.locator('#' + detailId)).toContainText(email);
	await app.callMethod(detailId, 'close');

	// Delete asks, then it is gone on the server too
	await rowLocator.locator('.go-icon', {hasText: 'delete'}).click();
	await confirm(app);
	await expect(rowLocator).toHaveCount(0);
	await until(async () => !(await legacy(browser, page, 'smime/publicCertificate/store', {query: email})).results.length, 'deleted on the server');
	await app.callMethod(dialogId, 'close')
});
