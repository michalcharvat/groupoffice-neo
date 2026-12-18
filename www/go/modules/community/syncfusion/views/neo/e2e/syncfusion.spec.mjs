import http from 'node:http';
import {component, confirm, credentials, jmap, openSystemSettings, test, until} from 'go-neo-e2e';
import {expect, listed, menuItem, openFiles, putFile, row, workFolder} from '../../../../../../../modules/files/views/neo/e2e/filesHelpers.mjs';

// Syncfusion: the System settings card, and the editor window of the files menu's "Edit with Syncfusion" for a
// document (ej2 in an iframe) and a spreadsheet (ej2 in the page), its save (Ctrl+S) and its close question.
// The real ej2 library (CDN) and the Docker conversion services are replaced: a stub service on this host (the GO
// container reaches it as host.docker.internal; Docker Desktop forwards that to the host's loopback) converts, and the CDN URL serves a fake `ej` that records what the
// module asks of it. The module's settings are restored at the end.

const FAKE_EJ = `(() => {
	const log = window.top.__sfLog = window.top.__sfLog || [];
	class DocumentEditorContainer {
		static Inject() {}
		constructor(options) {
			const me = this;
			me.options = options;
			me.documentEditor = {
				handlers: {},
				open: json => log.push({open: JSON.parse(json)}),
				addEventListener(name, fn) {this.handlers[name] = fn},
				saveAsBlob: format => {log.push({saveAsBlob: format}); return Promise.resolve(new Blob(['edited by stub ' + format]))}
			}
		}
		appendTo(el) {
			const me = this;
			el.innerHTML = '<div class="stub-doc" contenteditable="true">stub document</div>';
			el.querySelector('.stub-doc').addEventListener('input', () => me.options.contentChange && me.options.contentChange());
			el.ownerDocument.addEventListener('keydown', e => me.documentEditor.handlers.keyDown && me.documentEditor.handlers.keyDown({event: e}));
			me.options.created && me.options.created();
			log.push({created: 'document', restrictEditing: me.options.restrictEditing})
		}
		destroy() {log.push({destroy: 'document'})}
	}
	class Spreadsheet {
		constructor(options) {this.options = options}
		appendTo(selector) {
			const el = document.querySelector(selector);
			el.innerHTML = '<div class="stub-sheet" contenteditable="true">stub sheet</div>';
			el.querySelector('.stub-sheet').addEventListener('input', () => this.options.actionComplete && this.options.actionComplete());
			this.options.created && this.options.created();
			log.push({created: 'spreadsheet', allowEditing: this.options.allowEditing, openUrl: this.options.openUrl})
		}
		openFromJson({file}) {log.push({openFromJson: file})}
		saveAsJson() {return Promise.resolve({jsonObject: {Workbook: {sheets: [{name: 'Stub'}]}}})}
		resize() {}
		addFileMenuItems() {}
		hideFileMenuItems() {}
		destroy() {log.push({destroy: 'spreadsheet'})}
	}
	window.ej = {
		base: {registerLicense: key => log.push({license: key}), L10n: {load() {}}},
		documenteditor: {DocumentEditorContainer, Ribbon: {}},
		spreadsheet: {Spreadsheet}
	};
})();`;

/** The conversion services: Import (document → SFDT), Open (spreadsheet → JSON), Save (JSON → file); a file named
 * broken* fails */
function startService() {
	const requests = [],
		  server   = http.createServer((req, res) => {
			  let body = '';
			  // only the converter's routes, and no more than a test file
			  if (req.method !== 'POST' || !/\/(Import|Open|Save)$/.test(req.url)) {
				  return res.writeHead(404).end()
			  }
			  req.on('data', chunk => body.length < 1e6 ? body += chunk : req.destroy());
			  req.on('end', () => {
				  requests.push({url: req.url, auth: req.headers.authorization || '', token: req.headers['x-service-token'] || '', body});
				  if (body.includes('filename="broken')) {
					  res.writeHead(500).end('broken');
				  } else if (req.url.endsWith('/Import')) {
					  res.writeHead(200, {'Content-Type': 'application/json'}).end(JSON.stringify({sections: [{text: 'from stub service'}]}));
				  } else if (req.url.endsWith('/Open')) {
					  res.writeHead(200, {'Content-Type': 'application/json'}).end(JSON.stringify({Workbook: {sheets: [{name: 'Opened'}]}}));
				  } else {
					  res.writeHead(200, {'Content-Type': 'application/octet-stream'}).end('XLSXSTUB');
				  }
			  })
		  });

	return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({server, requests, port: server.address().port})))
}

const moduleSettings = async page => {
	const [, [, {list: [mod]}]] = await jmap(page, [['Module/query', {filter: {package: 'community', name: 'syncfusion'}}, 'q'],
		['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'settings']}, 'g']]);
	return mod
};

/**
 * Points the module at the stub service (the editor tests don't depend on the settings test); returns the restore
 */
async function useService(page, port) {
	const mod  = await moduleSettings(page),
		  base = `http://host.docker.internal:${port}/api`;
	await jmap(page, [['Module/set', {update: {[mod.id]: {settings: {librarySource: 'cdn', cdnUrl: '', licenseKey: 'e2e-license',
		documentServiceUrl: base + '/documenteditor', spreadsheetServiceUrl: base + '/spreadsheet', serviceSecret: 'e2e-secret-0123456789abcdef0123456789'}}}}, 's']]);
	return () => restoreSettings(page, mod)
}

/**
 * Puts the settings of before back. The JWT secret is write-only (never read back), so it returns to its default,
 * empty: these specs run on test instances only, which have no secret.
 */
async function restoreSettings(page, mod) {
	const [[, result]] = await jmap(page, [['Module/set', {update: {[mod.id]: {settings: {...mod.settings, serviceSecret: ''}}}}, 's']]);
	expect(result.notUpdated, 'the syncfusion settings restored').toBeFalsy()
}

test.describe('syncfusion', () => {
	let service;

	test.beforeAll(async () => {service = await startService()});
	test.afterAll(async () => service.server.close());

	test.beforeEach(async ({context}) => {
		await context.route('https://cdn.syncfusion.com/**', route => route.request().url().endsWith('.js')
			? route.fulfill({contentType: 'application/javascript', body: FAKE_EJ})
			: route.fulfill({contentType: 'text/css', body: ''}))
	});

	test('settings card: library source, service URLs and secret are saved', async ({browser, neuralLink, page}) => {
		test.setTimeout(120000);
		const f = await openFiles({browser, neuralLink, page}, credentials('admin_')),
			  {app} = f;
		const before = await moduleSettings(page);

		try {
			const dialogId = await openSystemSettings(app, 'syncfusion'),
				  panelId  = await component(app, {className: 'GO.community.syncfusion.view.SystemSettingsPanel'}, {rootId: dialogId}),
				  field    = name => component(app, {name: 'settings.' + name}, {rootId: panelId}),
				  sourceId = await field('librarySource'),
				  cdnId    = await field('cdnUrl'),
				  hintId   = await component(app, {reference: 'localHint'}, {rootId: panelId}),
				  pick     = async text => {
					  await page.locator(`#${sourceId}-trigger-picker`).click();
					  await page.locator(`#${sourceId}__picker`).getByRole('option', {name: text, exact: true}).click()
				  };

			// Local hides the CDN URL and explains where the files go; CDN shows it again
			await pick('Local (lib/ directory)');
			await until(async () => (await app.getComponent(cdnId, ['hidden'])).hidden && !(await app.getComponent(hintId, ['hidden'])).hidden, 'the local hint');
			await pick('CDN (recommended)');
			await until(async () => !(await app.getComponent(cdnId, ['hidden'])).hidden && (await app.getComponent(hintId, ['hidden'])).hidden, 'the CDN URL');

			const base = `http://host.docker.internal:${service.port}/api`;
			for (const [name, value] of [['licenseKey', 'e2e-license'], ['cdnUrl', 'https://cdn.syncfusion.com/ej2/32.1.19/'],
				['documentServiceUrl', base + '/documenteditor'], ['spreadsheetServiceUrl', base + '/spreadsheet'], ['serviceSecret', 'e2e-secret-0123456789abcdef0123456789']]) {
				const id = await field(name);
				await page.locator(`#${id} input`).fill(value);
				await until(async () => (await app.getComponent(id, ['value'])).value === value, name + ' typed')
			}

			await page.locator('#' + await component(app, {reference: 'saveButton'}, {rootId: dialogId})).click();
			await until(async () => (await moduleSettings(page)).settings.documentServiceUrl === base + '/documenteditor', 'the settings saved');
			expect((await moduleSettings(page)).settings).toMatchObject({librarySource: 'cdn', licenseKey: 'e2e-license', spreadsheetServiceUrl: base + '/spreadsheet'});
		} finally {
			await restoreSettings(page, before);
			await f.worker.close()
		}
	});

	test('document: open through the service, save with Ctrl+S, .doc saves as a new .docx, the close question', async ({browser, neuralLink, page}) => {
		test.setTimeout(150000);
		const f = await openFiles({browser, neuralLink, page}, credentials('admin_')),
			  {app, viewId, gridId, homeId, legacy, worker} = f,
			  work = await workFolder(legacy, homeId, 'sfdoc'),
			  restore = await useService(page, service.port),
			  log  = () => page.evaluate(() => window.__sfLog || []),
			  editWith = async fileId => {
				  await (await row(page, app, gridId, 'f:' + fileId)).click({button: 'right'});
				  await menuItem(page, 'Edit with Syncfusion').click();
				  return until(async () => (await app.queryComponent({className: 'GO.community.syncfusion.view.EditorWindow'}, ['mounted'])).find(c => c.properties.mounted)?.id, 'the editor window')
			  },
			  size = async name => (await legacy('files/folder/list', {folder_id: work.id, skip_fs_sync: 1})).results.find(r => r.name === name)?.size;

		try {
			const letter = await putFile(worker, legacy, work.id, 'letter.docx', 'original docx'),
				  old    = await putFile(worker, legacy, work.id, 'old.doc', 'original doc');
			await app.callMethod(viewId, 'openFolder', [work.id]);
			await listed(app, gridId, 'old.doc');

			// open: the service converted the file (with the secret), the fake editor got its SFDT and the license
			const winId = await editWith(letter);
			await until(async () => (await app.getComponent(winId, ['title'])).title === 'letter.docx - Syncfusion', 'the title');
			await until(async () => (await log()).some(e => e.open?.sections?.[0]?.text === 'from stub service'), 'the SFDT in the editor');
			const imported = service.requests.find(r => r.url.endsWith('/Import') && r.body.includes('original docx'));
			expect(imported.auth).toMatch(/^Bearer /);
			expect(imported.token).toBe('e2e-secret-0123456789abcdef0123456789');
			expect((await log()).some(e => e.license === 'e2e-license')).toBe(true);
			expect((await log()).find(e => e.created === 'document').restrictEditing).toBe(false);

			// type, Ctrl+S: the export replaces the file, the files grid shows the new size
			const doc = page.frameLocator(`#${winId}__editor iframe`).locator('.stub-doc');
			await doc.click();
			await doc.pressSequentially(' more');
			await doc.press('ControlOrMeta+s');
			await until(async () => await size('letter.docx') === 'edited by stub Docx'.length, 'the file saved');
			await until(async () => (await f.app.callMethod(gridId, 'store.get', ['f:' + letter]))?.size === 'edited by stub Docx'.length, 'the grid refreshed');

			// changed again: closing asks; No keeps the window, Yes closes it and destroys the editor
			await doc.pressSequentially(' again');
			await page.locator('#' + winId).getByRole('button', {name: 'Close', exact: true}).click();
			const askId = await component(app, {className: 'GO.view.ConfirmDialog'});
			await expect(page.locator('#' + askId)).toContainText('Unsaved changes will be lost. Close anyway?');
			await confirm(app, false);
			expect((await app.queryComponent({id: winId}, ['mounted']))[0]?.properties.mounted).toBe(true);
			await page.locator('#' + winId).getByRole('button', {name: 'Close', exact: true}).click();
			await confirm(app, true);
			await until(async () => (await log()).some(e => e.destroy === 'document'), 'the editor destroyed');

			// .doc: Ctrl+S saves a new old.docx beside it, the window edits that file from now on
			const opened = (await log()).filter(e => e.open).length,
				  docWin = await editWith(old);
			await until(async () => (await log()).filter(e => e.open).length > opened, 'the .doc opened');
			const docFrame = page.frameLocator(`#${docWin}__editor iframe`).locator('.stub-doc');
			await docFrame.click();
			await docFrame.press('ControlOrMeta+s');
			await until(async () => await size('old.docx') === 'edited by stub Docx'.length, 'old.docx created');
			expect(await size('old.doc')).toBe('original doc'.length);
			await until(async () => (await app.getComponent(docWin, ['title'])).title === 'old.docx - Syncfusion', 'the title follows the new file');
			await page.locator('#' + docWin).getByRole('button', {name: 'Close', exact: true}).click();
		} finally {
			await restore();
			await work.remove();
			await worker.close()
		}
	});

	test('spreadsheet: open, save through the service, a file the service fails on closes with the error', async ({browser, neuralLink, page}) => {
		test.setTimeout(150000);
		const f = await openFiles({browser, neuralLink, page}, credentials('admin_')),
			  {app, viewId, gridId, homeId, legacy, worker} = f,
			  work = await workFolder(legacy, homeId, 'sfxls'),
			  restore = await useService(page, service.port),
			  log  = () => page.evaluate(() => window.__sfLog || []),
			  size = async name => (await legacy('files/folder/list', {folder_id: work.id, skip_fs_sync: 1})).results.find(r => r.name === name)?.size;

		try {
			const sheet  = await putFile(worker, legacy, work.id, 'sheet.xlsx', 'original xlsx'),
				  broken = await putFile(worker, legacy, work.id, 'broken.xlsx', 'cannot convert');
			await app.callMethod(viewId, 'openFolder', [work.id]);
			await listed(app, gridId, 'sheet.xlsx');

			await (await row(page, app, gridId, 'f:' + sheet)).click({button: 'right'});
			await menuItem(page, 'Edit with Syncfusion').click();
			const winId = await component(app, {className: 'GO.community.syncfusion.view.EditorWindow'});
			await until(async () => (await log()).some(e => e.openFromJson?.Workbook?.sheets?.[0]?.name === 'Opened'), 'the workbook in the spreadsheet');
			const created = (await log()).find(e => e.created === 'spreadsheet');
			expect(created).toMatchObject({allowEditing: true, openUrl: `http://host.docker.internal:${service.port}/api/spreadsheet/Open`});

			// Ctrl+S in the sheet: the JSON goes to the service's Save, its file replaces sheet.xlsx
			const cell = page.locator(`#${winId}__editor .stub-sheet`);
			await cell.click();
			await cell.pressSequentially('x');
			await cell.press('ControlOrMeta+s');
			await until(async () => await size('sheet.xlsx') === 'XLSXSTUB'.length, 'the spreadsheet saved');
			expect(service.requests.some(r => r.url.endsWith('/Save') && r.body.includes('Stub'))).toBe(true);
			await page.locator('#' + winId).getByRole('button', {name: 'Close', exact: true}).click();
			await until(async () => (await log()).some(e => e.destroy === 'spreadsheet'), 'closed without a question (saved)');

			// the service fails: the error shows and the window closes
			await (await row(page, app, gridId, 'f:' + broken)).click({button: 'right'});
			await menuItem(page, 'Edit with Syncfusion').click();
			await expect(page.getByText('Failed to convert spreadsheet via Docker service.')).toBeVisible();
			await until(async () => !(await app.queryComponent({className: 'GO.community.syncfusion.view.EditorWindow'}, ['mounted'])).some(c => c.properties.mounted), 'the window closed');
		} finally {
			await restore();
			await work.remove();
			await worker.close()
		}
	});
});
