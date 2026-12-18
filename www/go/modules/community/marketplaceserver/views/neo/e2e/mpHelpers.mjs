import {crc32} from 'node:zlib';
import {expect, jmap} from 'go-neo-e2e';

// Helpers of the marketplace and marketplace server specs: module packages, blobs, server settings and cleanup.

/**
 * A ZIP archive of text files, stored without compression (what PackageValidator and ZipArchive read)
 * @param {Object} files path → text
 * @returns {Buffer}
 */
export function zip(files) {
	const local = [], central = [];
	let offset = 0;

	for (const [name, text] of Object.entries(files)) {
		const data = Buffer.from(text),
			  path = Buffer.from(name),
			  crc  = crc32(data),
			  head = Buffer.alloc(30),
			  dir  = Buffer.alloc(46);

		// 1980-01-01: a DOS date of 0 is no valid day
		head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x21, 12);
		head.writeUInt32LE(crc, 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22);
		head.writeUInt16LE(path.length, 26);

		dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6); dir.writeUInt16LE(0x21, 14);
		dir.writeUInt32LE(crc, 16); dir.writeUInt32LE(data.length, 20); dir.writeUInt32LE(data.length, 24);
		dir.writeUInt16LE(path.length, 28); dir.writeUInt32LE(offset, 42);

		local.push(head, path, data);
		central.push(dir, path);
		offset += head.length + path.length + data.length
	}

	const dir = Buffer.concat(central),
		  end = Buffer.alloc(22),
		  count = Object.keys(files).length;

	end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10);
	end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);

	return Buffer.concat([...local, dir, end])
}

/**
 * A minimal GroupOffice module package: `<module>/Module.php`, its language file and CHANGELOG.md
 * @param {String} pkg the package the module is installed in
 * @param {String} module
 * @param {String} changelog
 * @returns {Buffer}
 */
export function modulePackage(pkg, module, changelog) {
	return zip({
		[module + '/Module.php']: `<?php\n\nnamespace go\\modules\\${pkg}\\${module};\n\nclass Module extends \\go\\core\\Module\n{\n\tpublic function getAuthor(): string\n\t{\n\t\treturn 'neo e2e';\n\t}\n}\n`,
		[module + '/language/en.php']: `<?php\n\nreturn ['name' => '${module}', 'description' => 'neo e2e package'];\n`,
		[module + '/CHANGELOG.md']: changelog
	})
}

/**
 * Uploads a file with the page's session
 * @param {Object} page
 * @param {String} name
 * @param {Buffer} buffer
 * @returns {Promise<String>} the blob id
 */
export async function uploadBlob(page, name, buffer) {
	const {CSRFToken} = await (await page.request.get('/api/jmap.php')).json(),
		  response    = await page.request.post('/api/upload.php', {headers: {'X-CSRF-Token': CSRFToken, 'X-File-Name': name,
			  'Content-Type': 'application/zip'}, data: buffer});

	expect(response.ok(), await response.text()).toBe(true);
	return (await response.json()).id
}

/**
 * The marketplace server module: id and settings
 * @param {Object} page
 * @returns {Promise<{id: String, settings: Object}>}
 */
export async function serverModule(page) {
	const [, [, {list: [module]}]] = await jmap(page, [['Module/query', {filter: {package: 'community', name: 'marketplaceserver'}}, 'q'],
		['Module/get', {'#ids': {resultOf: 'q', name: 'Module/query', path: '/ids'}, properties: ['id', 'settings']}, 'g']]);

	return module
}

/** the settings a spec may change and puts back */
export const SETTING_KEYS = ['packageName', 'supportedGoBranches', 'registrationEnabled', 'seatActivityDays', 'paymentGateway',
	'trustedProxies'];

/**
 * Saves marketplace server settings
 * @param {Object} page
 * @param {Object} settings
 */
export async function setServerSettings(page, settings) {
	const {id} = await serverModule(page),
		  [[, {notUpdated}]] = await jmap(page, [['Module/set', {update: {[id]: {settings}}}, 's']]);

	expect(notUpdated, 'marketplace server settings').toBeFalsy()
}

/**
 * The changeable settings now, to put back with setServerSettings()
 * @param {Object} page
 * @returns {Promise<Object>}
 */
export async function serverSettingsBackup(page) {
	const {settings} = await serverModule(page);

	return Object.fromEntries(SETTING_KEYS.map(key => [key, settings[key]]))
}

/**
 * Creates entities and returns their server ids by creation id
 * @param {Object} page
 * @param {String} entity
 * @param {Object} create creation id → properties
 * @returns {Promise<Object>}
 */
export async function create(page, entity, create) {
	const [[, {created, notCreated}]] = await jmap(page, [[entity + '/set', {create}, 's']]);

	expect(notCreated, entity + ' created').toBeFalsy();
	return Object.fromEntries(Object.entries(created).map(([key, item]) => [key, String(item.id)]))
}

/**
 * Deletes what a marketplace spec made on the server side: the customers whose company starts with `prefix` (with
 * their grants and tokens), the products whose title does (with their releases) and the users whose username does.
 * @param {Object} page
 * @param {String} prefix
 */
export async function cleanUpServer(page, prefix) {
	const ids = async (entity, filter, property) => {
		const [[, {ids}]] = await jmap(page, [[entity + '/query', {filter}, 'q']]),
			  [[, {list}]] = ids.length ? await jmap(page, [[entity + '/get', {ids, properties: ['id', property]}, 'g']]) : [[, {list: []}]];

		return list.filter(item => String(item[property] ?? '').startsWith(prefix)).map(item => item.id)
	};

	const destroy = async (entity, list) => {
		if (list.length) {
			const [[, {notDestroyed}]] = await jmap(page, [[entity + '/set', {destroy: list}, 'd']]);
			expect(notDestroyed, entity + ' left behind').toBeFalsy()
		}
	};

	// grants (RESTRICT on the product) go with their customer; releases with their product
	await destroy('MarketplaceServerCustomer', await ids('MarketplaceServerCustomer', {}, 'companyName'));
	await destroy('MarketplaceServerProduct', await ids('MarketplaceServerProduct', {}, 'title'));
	await destroy('User', await ids('User', {text: prefix}, 'username'))
}

/**
 * The API token ids of a customer (the token entity has no customer filter)
 * @param {Object} page
 * @param {String|Number} customerId
 * @returns {Promise<String[]>}
 */
export async function customerTokens(page, customerId) {
	const [, [, {list}]] = await jmap(page, [['MarketplaceServerApiToken/query', {}, 'q'],
		['MarketplaceServerApiToken/get', {'#ids': {resultOf: 'q', name: 'MarketplaceServerApiToken/query', path: '/ids'}, properties: ['id', 'customerId']}, 'g']]);

	return list.filter(token => String(token.customerId) === String(customerId)).map(token => token.id)
}
