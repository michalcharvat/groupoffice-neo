// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}      = await import('../src/jmap/Client.mjs'),
      {default: GroupRights} = await import('../src/modules/GroupRights.mjs');

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

// System settings > Modules > Permissions: neo.mjs 14.1 refused to create it (a `module` class field shadowed
// the `module` config, then `labelText: null` on the group combo threw in Text.beforeSetLabelText)
describe('GO.modules.GroupRights', () => {
    const {get, set} = client;
    let sets, win;

    beforeEach(() => {
        sets = [];
        client.get = async (entity, ids) => entity === 'Module'
            ? [{id: '5', name: 'notes', package: 'community', permissions: {3: {groupId: 3, rights: {mayManage: true}}}}]
            : ids.map(id => ({id, name: 'Group ' + id}));
        client.set = async (entity, args) => sets.push([entity, args])
    });
    afterEach(() => {
        Object.assign(client, {get, set});
        win?.isDestroyed || win?.destroy()
    });

    it('opens with the module\'s groups and saves a changed right', async () => {
        win = Neo.create(GroupRights, {appName: 'test', moduleId: 5, rights: ['mayManage']});
        await tick();

        assert.equal(win.moduleEntity.name, 'notes');
        assert.equal(win.getReference('addGroup').hideLabel, true);
        assert.deepEqual(win.table.records.map(r => [r.groupId, r.groupName, r.mayManage]), [['3', 'Group 3', true]]);
        assert.equal(win.getReference('saveButton').disabled, false);

        await win.addGroup('4');
        win.table.records = win.table.records.map(r => r.groupId === '4' ? {...r, mayManage: true} : {...r, mayManage: false});
        await win.submit();

        assert.deepEqual(sets, [['Module', {update: {5: {permissions: {
            4: {groupId: '4', rights: {mayManage: true}},
            3: {groupId: '3', rights: {}}
        }}}}]])
    })
});
