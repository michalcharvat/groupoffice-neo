// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: TextList} = await import('../src/list/TextList.mjs');

describe('GO.list.TextList badgeField', () => {
    let list, getComponent;

    // the selection model finds its view through the component manager; another test file stubs it
    beforeEach(() => {
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id)
    });

    afterEach(() => {
        list?.destroy();
        list = null;
        Neo.getComponent = getComponent
    });

    const create = config => list = Neo.create(TextList, {appName: 'test', displayField: 'name', store: {keyProperty: 'id', data: [
        {id: 'inbox', name: 'Inbox <b>', count: 4},
        {id: 'done',  name: 'Done', count: 0}
    ]}, ...config});

    it('shows a count above 0 at the right of the escaped text, none at 0', () => {
        create({badgeField: 'count'});

        assert.equal(list.createItemContent(list.store.get('inbox')),
            '<div class="go-list-row"><span class="go-list-text">Inbox &lt;b&gt;</span><span class="go-list-badge">4</span></div>');
        assert.equal(list.createItemContent(list.store.get('done')),
            '<div class="go-list-row"><span class="go-list-text">Done</span></div>');
    });

    it('keeps an itemRenderer\'s HTML and a field loaded later', () => {
        create({badgeField: 'later', itemRenderer: record => `<i>${record.name === 'Done' ? 'd' : 'x'}</i>`});
        list.store.get('done').later = 2;

        assert.equal(list.createItemContent(list.store.get('done')),
            '<div class="go-list-row"><span class="go-list-text"><i>d</i></span><span class="go-list-badge">2</span></div>');
    });

    it('reads a dotted badgeField', () => {
        create({badgeField: 'stats.unread', store: {keyProperty: 'id', data: [{id: 'a', name: 'A', stats: {unread: 5}}]}});

        assert.equal(list.createItemContent(list.store.get('a')),
            '<div class="go-list-row"><span class="go-list-text">A</span><span class="go-list-badge">5</span></div>');
    });

    it('renders the plain text without badgeField', () => {
        create({});

        assert.equal(list.createItemContent(list.store.get('done')), 'Done');
    });
});
