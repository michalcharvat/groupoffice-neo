import {component, credentials, expect, login, test, until} from './neuralLink.mjs';

// GO.map.Map on its dev demo (#dev/core/Map): a click on a marker reports it to the worker (markerClick), setView()
// moves the map, a map the user panned opens there again after another demo. Tiles are not loaded (no third-party
// requests from a test); the markers are Leaflet's own DOM. The option mapping: tests/mapOptions.test.mjs.

test.beforeEach(async ({page}) => {
	await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, route => route.abort())
});

async function openDemo(page, neuralLink) {
	// the Dev module (debug only) is for administrators
	await login(page, credentials('admin_'));

	const app        = await neuralLink.connectToApp('go'),
		  mainId     = await component(app, {className: 'GO.view.MainView'}),
		  {windowId} = await app.getComponent(mainId, ['windowId']);

	await app.setRoute('dev/core/Map', windowId);

	const mapId = await component(app, {className: 'GO.map.Map', reference: 'map'}),
		  map   = page.locator('#' + mapId),
		  view  = () => app.getComponent(mapId, ['center', 'zoom']);

	await expect(map.locator('.leaflet-container')).toBeVisible();
	// the log box of the page (code samples use the same class)
	const demoId   = await component(app, {className: 'GO.dev.demo.Map'}),
		  outputId = await component(app, {reference: 'output'}, {rootId: demoId});

	return {app, windowId, map, view, output: page.locator('#' + outputId)}
}

test('map: a marker click reaches the worker; setView() moves the map', async ({neuralLink, page}) => {
	const {map, view, output} = await openDemo(page, neuralLink);

	// "Toggle cluster" off: every marker on its own
	await page.getByRole('button', {name: 'Toggle cluster'}).click();
	const marker = map.locator('.leaflet-marker-icon:not(.marker-cluster)').first();

	await expect(marker).toBeVisible();
	await marker.click({force: true});
	await expect(output).toContainText(/markerClick \d+: Vessel \d+ \(\d+\.\d{3}, \d+\.\d{3}\)/);

	await page.getByRole('button', {name: 'Amsterdam'}).click();
	await expect(output).toContainText('setView: true');
	await until(async () => {
		const {center, zoom} = await view();
		return zoom === 11 && Math.abs(center[0] - 52.37) < 0.01 && Math.abs(center[1] - 4.9) < 0.01
	}, 'the map at Amsterdam, zoom 11')
});

test('map: a panned map opens where the user left it', async ({neuralLink, page}) => {
	const {app, windowId, map, view} = await openDemo(page, neuralLink),
		  before = (await view()).center,
		  box    = await map.locator('.leaflet-container').boundingBox();

	// drag the map to the west: the center moves east
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2 - 200, box.y + box.height / 2, {steps: 10});
	await page.mouse.up();
	await until(async () => (await view()).center[1] > before[1] + 0.01, 'the worker has the new center');

	const panned = (await view()).center;

	// another demo first: the map's page goes away (shown again it opens a new Leaflet map)
	await app.setRoute('dev/core/Chart', windowId);
	await component(app, {className: 'GO.chart.BasicChart', reference: 'basicChart'});
	await expect(map.locator('.leaflet-container')).toBeHidden();
	await app.setRoute('dev/core/Map', windowId);

	const mapId = await component(app, {className: 'GO.map.Map', reference: 'map'});

	await expect(page.locator(`#${mapId} .leaflet-container`)).toBeVisible();
	const {center} = await app.getComponent(mapId, ['center']);

	expect(center[0]).toBeCloseTo(panned[0], 3);
	expect(center[1]).toBeCloseTo(panned[1], 3)
});
