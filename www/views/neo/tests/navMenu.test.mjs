// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: NavMenu} = await import('../src/NavMenu.mjs');

describe('GO.NavMenu', () => {
    let menu, getComponent;

    beforeEach(() => {
        // the selection model finds its view through the component manager; another test file stubs it
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id);
        menu = Neo.create(NavMenu, {appName: 'test', store: {keyProperty: 'id', data: [
            {id: 'all',  name: 'All <b>x</b>', icon: 'select_all', color: 'blue'},
            {id: 'sent', name: 'Sent', icon: 'send', badge: 3},
            {id: 'inbox', name: 'Inbox', badge: 2, settings: true}
        ]}})
    });

    afterEach(() => {
        menu.destroy();
        Neo.getComponent = getComponent
    });

    it('renders the coloured icon, the escaped name and no badge without one', () => {
        const [icon, text, ...rest] = menu.createItemContent(menu.store.get('all'));

        assert.deepEqual(icon.cls, ['go-icon', 'go-nav-icon', 'go-nav-blue']);
        assert.equal(icon.text, 'select_all');
        assert.equal(text.html, 'All &lt;b&gt;x&lt;/b&gt;');
        assert.equal(rest.length, 0)
    });

    it('renders the badge', () => {
        const content = menu.createItemContent(menu.store.get('sent'));

        assert.deepEqual(content[0].cls, ['go-icon', 'go-nav-icon']);
        assert.deepEqual(content[2], {tag: 'span', cls: ['go-list-badge'], text: '3'})
    });

    it('renders no icon without one, the gear after the badge', () => {
        const content = menu.createItemContent(menu.store.get('inbox'));

        assert.deepEqual(content.map(part => part.cls.at(-1)), ['go-nav-text', 'go-list-badge', 'go-nav-settings'])
    });

    it('a click on the gear lands on no item (the selection stays) and fires settingsClick', () => {
        const item  = {id: menu.getItemId('inbox'), cls: [menu.itemCls]},
              gear  = {id: 'g', cls: ['go-icon', 'go-nav-settings']},
              fired = [];

        menu.on('settingsClick', ({id}) => fired.push(id));

        assert.equal(menu.getInteractiveItemIndex([gear, item]), undefined);
        assert.equal(menu.getInteractiveItemIndex([{id: 't', cls: ['go-nav-text']}, item]), 1);

        menu.onClick({path: [gear, item]});
        assert.deepEqual(fired, ['inbox'])
    });
});
