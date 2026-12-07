// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Container} = await import('../node_modules/neo.mjs/src/container/Base.mjs');
const {default: Button}    = await import('../src/button/Button.mjs');
const {default: CardMenu}  = await import('../src/component/CardMenu.mjs');

/**
 * A toolbar with the menu and, beside it, a card container of three cards
 */
function build(menuConfig = {}) {
    const host = Neo.create(Container, {
        appName: 'test',
        items  : [{
            ntype: 'container',
            items: [{
                module   : CardMenu,
                reference: 'menu',
                cards    : 'cards',
                items    : [
                    {module: Button, value: 'a', text: 'A', pressed: true},
                    {module: Button, value: 'b', text: 'B'},
                    {module: Button, value: 'c', text: 'C'}
                ],
                ...menuConfig
            }]
        }, {
            ntype    : 'container',
            reference: 'cards',
            layout   : {ntype: 'card', activeIndex: 0},
            items    : [{ntype: 'component'}, {ntype: 'component'}, {ntype: 'component'}]
        }]
    });

    return {host, menu: host.getReference('menu'), cards: host.getReference('cards')}
}

const pressed = menu => menu.items.map(item => !!item.pressed);

describe('GO.component.CardMenu', () => {
    it('presses the button of the value and shows its card', () => {
        const {host, menu, cards} = build();

        menu.value = 'c';
        assert.deepEqual(pressed(menu), [false, false, true]);
        assert.equal(cards.layout.activeIndex, 2);
        host.destroy()
    });

    it('a mapped value without a button presses none and shows the mapped card', () => {
        const {host, menu, cards} = build({cardMap: {a: 0, b: 0, c: 1, weeks: 1}});

        menu.value = 'b';
        assert.equal(cards.layout.activeIndex, 0);
        menu.value = 'weeks';
        assert.deepEqual(pressed(menu), [false, false, false]);
        assert.equal(cards.layout.activeIndex, 1);
        host.destroy()
    });

    it('a click on a button without a handler selects it and fires change', () => {
        const {host, menu, cards} = build(),
              changes = [];

        menu.on('change', ({value, oldValue}) => changes.push([value, oldValue]));
        menu.items[1].handler();
        assert.equal(menu.value, 'b');
        assert.equal(cards.layout.activeIndex, 1);
        assert.deepEqual(changes, [['b', null]]);
        host.destroy()
    });

    it('keeps a button handler of its own', () => {
        let clicked = 0;
        const {host, menu} = build({items: [{module: Button, value: 'a', handler: () => clicked++}]});

        menu.items[0].handler();
        assert.equal(clicked, 1);
        assert.equal(menu.value, null);
        host.destroy()
    });

    it('takes the card container as a component', () => {
        const {host, menu, cards} = build({cards: null});

        menu.cards = cards;
        menu.value = 'b';
        assert.equal(cards.layout.activeIndex, 1);
        host.destroy()
    });

    it('applies a value from the config once built', () => {
        const {host, menu, cards} = build({value: 'b'});

        assert.deepEqual(pressed(menu), [false, true, false]);
        // the card container is built after the menu: it keeps its start until the next value
        assert.equal(cards.layout.activeIndex, 0);
        menu.value = 'c';
        assert.equal(cards.layout.activeIndex, 2);
        host.destroy()
    });

    it('keeps a constructed button', () => {
        const button = Neo.create(Button, {appName: 'test', value: 'a', text: 'A'}),
              {host, menu} = build({items: [button]});

        assert.equal(menu.items[0], button);
        host.destroy()
    });
});
