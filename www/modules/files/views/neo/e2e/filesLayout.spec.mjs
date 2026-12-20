import {apiSession, component, credentials, expect, test, until} from 'go-neo-e2e';
import {openFiles, putFile, row, workFolder} from './filesHelpers.mjs';

// Layout v2 of the file detail (field card, view/fileFields.mjs), saved through the API as the layout editor does:
// a removed field, two fields moved to an own card; a virtual folder gets the same fields

const VIEW   = 'GO.legacy.files.view.FileDetail',
	  LAYOUT = {
		  order       : ['own-1', 'card'],
		  hiddenFields: ['type'],
		  cards       : {'own-1': {title: 'Changed', columns: 1, fields: ['mtime', 'musername']}}
	  };

// the instance's own layout of the detail, put back after the test; undefined: not read yet, nothing to restore
let original,
	work = null;

/** Saves the layout of the detail as admin */
async function saveLayout(baseURL, layout, read = false) {
	const admin = await apiSession(baseURL, credentials('admin_'));

	try {
		if (read) {
			const [[, state]] = await admin.call([['core/Webclient/getState', {}, 'g']]);
			original = state.viewLayouts[VIEW] || null
		}
		await admin.call([['core/Webclient/saveViewLayout', {viewKey: VIEW, layout}, 'r']])
	} finally {
		await admin.dispose()
	}
}

test.setTimeout(120000);

test.afterEach(async ({baseURL}) => {
	original === undefined || await saveLayout(baseURL, original);
	original = undefined
});

test('file detail layout v2: a removed field, fields moved to an own card, a virtual folder', async ({baseURL, browser, neuralLink, page}) => {
	await saveLayout(baseURL, LAYOUT, true);

	const {app, viewId, gridId, homeId, worker, legacy} = await openFiles({browser, neuralLink, page}, credentials('admin_'));

	// removed through the worker: before it closes
	try {
		work = await workFolder(legacy, homeId, 'layout');
		await checkDetail({app, viewId, gridId, worker, legacy, page})
	} finally {
		try {
			await work?.remove()
		} finally {
			work = null;
			await worker.close()
		}
	}
});

/** The file in the detail under the layout, then a virtual folder */
async function checkDetail({app, viewId, gridId, worker, legacy, page}) {
	const fileId = await putFile(worker, legacy, work.id, 'layout.txt', 'layout');

	await app.callMethod(viewId, 'openFolder', [work.id]);
	await (await row(page, app, gridId, 'f:' + fileId)).click();

	const detailId = await component(app, {className: 'GO.legacy.files.view.FileDetail'}, {rootId: viewId}),
		  own      = page.locator('#' + await component(app, {ownCard: true}, {rootId: detailId})),
		  card     = page.locator('#' + await component(app, {reference: 'card'}, {rootId: detailId})),
		  labels   = async locator => locator.locator('label').allTextContents();

	// the display response completes the file: its size
	await expect(card.locator('p.s12', {hasText: 'Size'})).toHaveCount(1);
	await expect(card).toContainText('layout.txt');
	await expect(own.locator('.go-detail-card-header')).toContainText('Changed');

	// moved: Modified at / by in the own card, no longer in the card; removed: Type
	expect(await labels(own)).toEqual(['Modified at', 'Modified by']);
	expect(await labels(card)).not.toContain('Modified at');
	expect(await labels(card)).not.toContain('Type');
	expect(await labels(card)).toContain('Location');
	expect((await own.boundingBox()).y).toBeLessThan((await card.boundingBox()).y);

	// a virtual folder is no entity: the panel leaves its card empty, FileDetail fills it with the Folder fields
	// (the own card gets its moved field too)
	await app.callMethod(detailId, 'setRecord', [{id: 'shared', type_id: 'd:shared', name: 'Shared e2e', extension: 'folder', mtime: '01-02-2026 03:04'}]);
	await until(async () => (await card.textContent()).includes('Shared e2e'), 'the virtual folder in the card');
	await expect(own).toContainText('01-02-2026 03:04');
	expect(await labels(card)).not.toContain('Modified at')
}
