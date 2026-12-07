// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const base = '../../../go/modules/community/tasks/views/neo/',
      {default: ProgressCombo} = await import(base + 'form/ProgressCombo.mjs'),
      {default: PriorityCombo} = await import(base + 'form/PriorityCombo.mjs'),
      {default: TaskCombo}     = await import(base + 'form/TaskCombo.mjs'),
      {taskLists}              = await import(base + 'util.mjs'),
      {listHeaderHtml, iconsHtml} = await import(base + 'view/TaskGrid.mjs');

describe('tasks module components', () => {
    it('ProgressCombo / PriorityCombo: name and the GOUI options', () => {
        const progress = Neo.create(ProgressCombo, {appName: 'test'}),
              priority = Neo.create(PriorityCombo, {appName: 'test'});

        assert.equal(progress.name, 'progress');
        assert.deepEqual(progress.store.items.map(r => r.id), ['completed', 'failed', 'in-progress', 'needs-action', 'cancelled']);
        assert.equal(priority.name, 'priority');
        assert.deepEqual(priority.store.items.map(r => String(r.id)), ['9', '0', '1']);
        progress.destroy();
        priority.destroy()
    });

    it('TaskCombo: writable tasks by list name and title, a list header per list', () => {
        const combo = Neo.create(TaskCombo, {appName: 'test'});

        assert.equal(combo.name, 'taskId');
        assert.deepEqual(combo.store.jmapFilter, {permissionLevel: 30});
        assert.deepEqual(combo.store.jmapSort, [{property: 'tasklist', isAscending: true}, {property: 'tasklistId', isAscending: true}, {property: 'title', isAscending: true}]);
        assert.deepEqual(combo.store.relations, ['tasklist']);
        assert.equal(combo.listConfig.groupField, 'tasklistId');
        assert.equal(combo.listConfig.groupRenderer({record: {tasklist: {name: 'A&B'}}}), 'A&amp;B');
        combo.destroy()
    });

    it('TaskGrid: list header in the list colour, icons per task', () => {
        assert.equal(listHeaderHtml(null), 'List: None');
        taskLists.put([{id: 'tl-test', name: '<x>', color: 'ff0000'}]);
        assert.equal(listHeaderHtml('tl-test'), '<span style="color:#ff0000">List: &lt;x&gt;</span>');
        assert.match(iconsHtml({priority: 1, recurrenceRule: {}}), /priority_high.*repeat/);
        assert.match(iconsHtml({priority: 9}), /low_priority/);
        assert.equal(iconsHtml({priority: 0}), '')
    });
});
