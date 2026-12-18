import {credentials, test, until} from 'go-neo-e2e';
import {expect, menuItem, openFiles, putFile, row, workFolder} from '../../../../../../../modules/files/views/neo/e2e/filesHelpers.mjs';

// PDF editor: the files module's "Open with" of a PDF offers it with its own icon and opens the PDF.js viewer of the
// module in a new window, with the file and the session's tokens (classic go.modules.community.pdfeditor.openPDF()).
// As admin: a fresh install grants the module to no group, so a user gets no PDF editor handler.
test('pdfeditor: Open with → PDF editor opens the viewer for the file', async ({browser, context, neuralLink, page}) => {
	test.setTimeout(90000);
	const f = await openFiles({browser, neuralLink, page}, credentials('admin_')),
		  {app, viewId, gridId, homeId, legacy, worker} = f,
		  work = await workFolder(legacy, homeId, 'pdfed');

	try {
		const fileId = await putFile(worker, legacy, work.id, 'doc.pdf', '%PDF-1.4\n%%EOF\n', 'application/pdf');
		await app.callMethod(viewId, 'openFolder', [work.id]);

		// opens it again while it is not shown: on a cold first run a late focus change closed it (files.spec)
		const item = menuItem(page, 'PDF editor');
		await until(async () => {
			if (await item.isVisible()) {
				return true
			}
			try {
				await (await row(page, app, gridId, 'f:' + fileId)).click({button: 'right', timeout: 5000});
				await menuItem(page, 'Open with').click({timeout: 5000});
				await item.waitFor({timeout: 5000});
				return true
			} catch {
				return false
			}
		}, 'the Open with menu with PDF editor', 40000);
		await expect(item.locator('i.neo-menu-icon')).toHaveText('picture_as_pdf');

		const [request] = await Promise.all([context.waitForEvent('request', r => r.url().includes('pdfeditor/views/pdf.js/web/viewer.html')), item.click()]),
			  params    = new URL(request.url()).searchParams;

		expect(params.get('fileId')).toBe(fileId);
		// the tokens of this session (compared, not printed)
		const tokens = await worker.evaluate(async () => {
			const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href);
			return {security_token: client.constructor.securityToken(), CSRFToken: client.csrfToken || ''}
		});
		expect(tokens.security_token).toBeTruthy();
		expect(params.get('security_token') === tokens.security_token, 'security_token of the session').toBe(true);
		expect(params.get('CSRFToken') === tokens.CSRFToken, 'CSRFToken of the session').toBe(true);
		const fileUrl = new URL(params.get('file'));
		expect(fileUrl.origin).toBe(new URL(page.url()).origin);
		expect(decodeURIComponent(fileUrl.href)).toContain('files/file/download');
		expect(fileUrl.searchParams.get('id')).toBe(fileId);
		await until(async () => context.pages().length > 1, 'the viewer window');
	} finally {
		await Promise.all(context.pages().filter(p => p !== page).map(p => p.close()));
		await work.remove();
		await worker.close()
	}
});
