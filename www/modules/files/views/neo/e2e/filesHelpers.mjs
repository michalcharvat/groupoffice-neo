// Helpers of the files specs: open the module, legacy calls in the App worker, a work folder of the test, rows by
// type_id, menus and the name prompt answered like a user.
import {attachPageSharedAppWorker, component, expect, login, openModule, records, until} from 'go-neo-e2e';

/**
 * Logs in, opens Files and waits for the home folder.
 * @returns {Promise<{app, viewId, gridId, homeId, worker, legacy}>} `legacy(route, params)` runs client.legacy() in the
 * App worker (the page's session); close `worker` before the page navigates
 */
export async function openFiles({browser, neuralLink, page}, user) {
	await login(page, user);

	const app    = await neuralLink.connectToApp('go'),
		  viewId = await openModule(app, 'files'),
		  gridId = await component(app, {className: 'GO.legacy.files.view.FilesGrid'}, {rootId: viewId}),
		  worker = await attachPageSharedAppWorker({browser, page}),
		  legacy = (route, params) => worker.evaluate(async ([route, params]) => {
			  const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href);
			  return client.legacy(route, params)
		  }, [route, params]);

	await app.callMethod(viewId, 'initialLoad.then');

	const homeId = await until(async () => {
		const {folderId} = await app.getComponent(viewId, ['folderId']);
		return /^\d+$/.test(String(folderId)) && String(folderId)
	}, 'the home folder id');

	return {app, viewId, gridId, homeId, worker, legacy}
}

/**
 * A folder of the test below the home folder; `remove()` deletes it permanently (also from the trash).
 */
export async function workFolder(legacy, homeId, prefix) {
	const name = `e2e-${prefix}-${Date.now()}`,
		  {id} = await legacy('files/folder/submit', {parent_id: homeId, name});

	return {
		id  : String(id),
		name,
		remove: async () => {
			await legacy('files/folder/list', {folder_id: homeId, delete_keys: JSON.stringify(['d:' + id]), skip_fs_sync: 1}).catch(() => {});
			// items the test moved to the trash
			const {results = []} = await legacy('files/folder/list', {folder_id: 'trash', sort: 'deletedAt', dir: 'DESC', limit: 50}).catch(() => ({}));
			const ours = results.filter(r => r.name === name || String(r.fullPath || '').includes(name + '/'));
			ours.length && await legacy('files/folder/deleteFromTrash', {ids: ours.map(r => r.id).join(',')}).catch(() => {})
		}
	}
}

/**
 * Uploads a file into a folder the way the browser does (a JMAP blob, then files/folder/processUploadQueue).
 * @returns {Promise<String>} the file id
 */
export async function putFile(worker, legacy, folderId, name, content, type = 'text/plain') {
	const blobId = await worker.evaluate(async ([name, content, type]) => {
		const {default: client} = await import(new URL('../../../../src/jmap/Client.mjs', self.location.href).href),
			  bytes = typeof content === 'string' ? new TextEncoder().encode(content) : new Uint8Array(content),
			  result = await client.upload(new File([bytes], name, {type}));
		return result.blobId || result.id
	}, [name, typeof content === 'string' ? content : [...content], type]);

	await legacy('files/folder/processUploadQueue', {blobs: JSON.stringify([{id: blobId, name}]), destination_folder_id: folderId, overwrite: 'yes'});

	const {results} = await legacy('files/folder/list', {folder_id: folderId, skip_fs_sync: 1});
	return String(results.find(r => r.name === name).id)
}

/** The visible menu's item with this text */
export const menuItem = (page, text) => page.locator('.neo-menu-list:visible .neo-list-item').filter({has: page.getByText(text, {exact: true})}).first();

/**
 * The grid row of a record by its type_id (`d:5`, `f:7`), rendered
 */
export async function row(page, app, gridId, typeId) {
	const index = await until(async () => {
		const i = (await records(app, gridId)).findIndex(r => r.type_id === typeId);
		return i > -1 && String(i)
	}, `row ${typeId}`);

	return page.locator(`#${gridId} [role=row][data-row-id="${index}"]`)
}

/** type_ids of the selected rows of a grid */
export const selected = async (app, gridId) => (await app.callMethod(gridId, 'getSelectedRecords')).map(r => r.type_id);

/** Waits until the shown folder lists (or no longer lists) a name */
export async function listed(app, gridId, name, present = true) {
	return until(async () => (await records(app, gridId)).some(r => r.name === name) === present,
		`${name} ${present ? '' : 'not '}listed`)
}

/**
 * Answers the open GO.view.TextPrompt like a user: types the value and presses Ok (or Enter)
 */
export async function answerPrompt(page, app, value) {
	const promptId = await component(app, {className: 'GO.view.TextPrompt'}),
		  input    = page.locator(`#${promptId} input, #${promptId} textarea`).first();

	await input.fill(value);
	const textId = await component(app, {reference: 'text'}, {rootId: promptId});
	await until(async () => (await app.getComponent(textId, ['value'])).value === value, 'the typed name in the prompt');
	await page.locator('#' + promptId).getByRole('button', {name: 'Ok'}).click();
	return promptId
}

/** Clicks an answer button of the open GO.view.OverwriteDialog */
export async function answerOverwrite(page, app, button) {
	const id = await component(app, {className: 'GO.view.OverwriteDialog'});
	await page.locator('#' + id).getByRole('button', {name: button, exact: true}).click();
	return id
}

/** PHP date format → a date string (d, m, Y and j, n only: the user formats) */
export const phpDate = (format, date) => format.replace(/[dmYjn]/g, c => ({
	d: String(date.getDate()).padStart(2, '0'), j: String(date.getDate()),
	m: String(date.getMonth() + 1).padStart(2, '0'), n: String(date.getMonth() + 1),
	Y: String(date.getFullYear())
})[c]);

export {expect};
