// Run from www/views/neo: ../../node_modules/.bin/mocha tests/bottomNavigationBar.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Bar} = await import('../src/navigation/BottomNavigationBar.mjs');

const create = (config = {}) => Neo.create(Bar, {
    items: [{icon: 'dashboard', text: 'Dashboard'}, {icon: 'task_alt', text: 'Tasks', badge: 2}, {icon: '/icons/notes.svg', text: 'Notes'}],
    ...config
});

describe('GO.navigation.BottomNavigationBar', () => {
    it('marks the item at activeIndex active, as aria-current', () => {
        const bar = create({activeIndex: 1});
        assert.deepEqual(bar.items.map(i => i.active), [false, true, false]);
        assert.equal(bar.items[1].vdom['aria-current'], 'page');
        bar.activeIndex = 0;
        assert.deepEqual(bar.items.map(i => i.active), [true, false, false]);
        assert.equal(bar.items[1].vdom['aria-current'], undefined);
        assert.equal(bar.vdom.tag, 'nav');
        assert.equal(bar.vdom['aria-label'], 'Navigation');
        bar.ariaLabel = 'Apps';
        assert.equal(bar.vdom['aria-label'], 'Apps');
        bar.destroy()
    });

    it('fires select on a tap and leaves activeIndex to the owner', () => {
        const bar = create(), events = [];
        bar.on('select', e => events.push(e.index));
        bar.items[2].onClick({detail: 1});
        assert.deepEqual(events, [2]);
        assert.equal(bar.activeIndex, 0);
        bar.destroy()
    });

    it('shows the badge count, none at 0', () => {
        const bar = create(), tasks = bar.items[1];
        assert.equal(tasks.badgeText, '2');
        tasks.badge = 0;
        assert.equal(tasks.badgeText, null);
        tasks.badge = 5;
        assert.equal(tasks.badgeNode.text, '5');
        bar.destroy()
    });

    it('shows a URL icon as a picture and a ligature as text', () => {
        const bar = create(), notes = bar.items[2], node = notes.iconNode;
        assert.ok(node.cls.includes('go-bottom-nav-picture'));
        assert.ok(!node.cls.includes('go-icon'));
        assert.equal(node.text, undefined);
        assert.deepEqual(node.cn, [{tag: 'img', src: '/icons/notes.svg', alt: ''}]);
        notes.icon = 'description';
        assert.ok(!node.cls.includes('go-bottom-nav-picture'));
        assert.equal(node.text, 'description');
        assert.equal(node.cn, undefined);
        bar.destroy()
    });

    it('moves the active mark with the items on insert, remove and move', () => {
        const bar = create({activeIndex: 1}), active = () => bar.items.map(i => i.active);
        bar.insert(0, {icon: 'home', text: 'Home'});
        assert.deepEqual(active(), [false, true, false, false]);
        bar.removeAt(0);
        assert.deepEqual(active(), [false, true, false]);
        bar.moveTo(1, 2);
        assert.deepEqual(active(), [false, true, false]);
        assert.equal(bar.items[1].text, 'Notes');
        bar.switchItems(0, 1);
        assert.deepEqual(bar.items.map(i => i.text), ['Notes', 'Dashboard', 'Tasks']);
        assert.deepEqual(active(), [false, true, false]);
        bar.destroy()
    });

    it('turns an activeIndex past the items into -1', () => {
        const bar = create({activeIndex: 2});
        bar.removeAt(2);
        assert.equal(bar.activeIndex, -1);
        bar.add({icon: 'x', text: 'New'});
        assert.deepEqual(bar.items.map(i => i.active), [false, false, false]);
        bar.activeIndex = 7;
        assert.equal(bar.activeIndex, -1);
        bar.destroy()
    });

    it('replaces the items wholesale and keeps the mark on activeIndex', () => {
        const bar = create({activeIndex: 1}), old = bar.items[0];
        bar.items = [{icon: 'a', text: 'X'}, {icon: 'b', text: 'Y'}, {icon: 'c', text: 'Z'}, {icon: 'd', text: 'W'}];
        assert.ok(old.isDestroyed);
        assert.ok(bar.items.every(i => i.className === 'GO.navigation.BottomNavigationBarItem'));
        assert.deepEqual(bar.items.map(i => i.text), ['X', 'Y', 'Z', 'W']);
        assert.deepEqual(bar.items.map(i => i.active), [false, true, false, false]);
        assert.equal(bar.vdom.cn.length, 4);
        bar.destroy()
    });
});
