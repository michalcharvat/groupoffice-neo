// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

// GridPanel.onConstructed() registers its context menu target on the main thread
Neo.main.DomEvents ??= {registerPreventDefaultTargets: async () => {}};

const {default: LinkDetail}   = await import('../src/links/LinkDetail.mjs'),
      {default: DetailPanel}  = await import('../src/links/DetailPanel.mjs'),
      {default: TaskLinkCard} = await import('../../../go/modules/community/tasks/views/neo/view/TaskLinkCard.mjs');

describe('link cards: GO.links.LinkGridCard', () => {
    it('LinkDetail: a Link grid grouped by type, 5 rows with "Show more", a ⋮ per row', () => {
        const card = Neo.create(LinkDetail, {appName: 'test'}),
              grid = card.getReference('grid');

        assert.equal(grid.store.entity, 'Link');
        assert.equal(grid.store.pageSize, 5);
        assert.equal(grid.showMore, true);
        assert.equal(grid.groupBy, 'toEntity');
        assert.equal(grid.allColumns.at(-1).dataField, 'linkMenu');
        card.destroy()
    });

    it('LinkDetail: excluded entities are a NOT filter, so paging counts the rest', () => {
        const card    = Neo.create(LinkDetail, {appName: 'test', excludeEntities: ['Task']}),
              current = {entity: 'Note', entityId: '5'};

        assert.deepEqual(card.linkFilter(current), {
            operator  : 'AND',
            conditions: [{entity: 'Note', entityId: '5'}, {operator: 'NOT', conditions: [{entities: [{name: 'Task'}]}]}]
        });

        card.excludeEntities = [];
        assert.deepEqual(card.linkFilter(current), {entity: 'Note', entityId: '5'});
        card.destroy()
    });

    it('DetailPanel: target name over the description, escaped; Edit / Unlink / Open', () => {
        const card = Neo.create(DetailPanel, {appName: 'test', filter: {entities: [{name: 'CalendarEvent'}]}});

        assert.match(DetailPanel.nameHtml({toEntity: 'Note', toId: 1, to: {name: '<b>'}, description: 'd&'}), /<div>&lt;b&gt;<\/div><small>d&amp;<\/small>/);
        assert.match(DetailPanel.nameHtml({toEntity: 'Note', toId: 7, to: null}), /Note #7/);
        assert.deepEqual(card.linkFilter({entity: 'Contact', entityId: 3}), {entities: [{name: 'CalendarEvent'}], entity: 'Contact', entityId: 3});
        assert.deepEqual(card.menuItems({toEntity: 'Unknown', toId: 1}).map(i => i.icon), ['edit', 'link_off', 'open_in_new']);
        card.destroy()
    });

    it('title shows the count of all, also while only 5 are loaded', () => {
        const card  = Neo.create(DetailPanel, {appName: 'test', title: 'Links'}),
              store = card.getReference('grid').store;

        card.current = {entity: 'Note', entityId: '1'};
        store.add([{id: '1', toEntity: 'Note', toId: 2}]);
        store.totalCount = 8;
        card.onStoreLoad();
        assert.equal(card.title, 'Links (8)');
        assert.equal(card.hidden, false);
        card.destroy()
    });

    it('TaskLinkCard: the TaskGrid of tasks linked to the item, any role, write needed to edit', () => {
        const card = Neo.create(TaskLinkCard, {appName: 'test', complete: true}),
              grid = card.getReference('grid');

        assert.equal(grid.className, 'GO.community.tasks.view.TaskGrid');
        assert.equal(grid.store.entity, 'Task');
        assert.deepEqual(grid.store.jmapFilter, {});
        assert.deepEqual(card.linkFilter({entity: 'Note', entityId: 4}), {link: {entity: 'Note', id: 4}, complete: true, tasklistId: 'any'});
        assert.equal(card.mayEdit({permissionLevel: 10}), false);
        assert.equal(card.mayEdit({permissionLevel: 30}), true);
        assert.match(TaskLinkCard.titleHtml({title: 'a<', color: '00ff00', description: 'x'}), /<div style="color:#00ff00">a&lt;<\/div><small>x<\/small>/);
        card.destroy()
    });
});
