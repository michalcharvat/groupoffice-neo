import {expect, login, test} from './neuralLink.mjs';

test('the Neural Link reads the main view after login', async ({neuralLink, page}) => {
	await login(page);

	const app = await neuralLink.connectToApp('go');

	// the login view stays in the Viewport, hidden; the main view is added next to it
	await expect.poll(async () => (await app.getComponentTree(undefined, 2, true)).tree.items.map(item => item.className),
		{timeout: 20000}).toContain('GO.view.MainView');

	const [main] = await app.queryComponent({className: 'GO.view.MainView'}, ['hidden']);

	expect(main.properties.hidden).toBe(false);

	const {tree}  = await app.getComponentTree(main.id, 3, true),
		  toolbar = tree.items.find(item => item.className === 'Neo.toolbar.Base'),
		  buttons = await Promise.all(toolbar.items.filter(item => /button/i.test(item.className))
			  .map(item => app.getComponent(item.id, ['text'])));

	expect(buttons.filter(button => button.text).length, 'labelled buttons in the main toolbar').toBeGreaterThan(0);
});
