// Run from www/views/neo: ../../node_modules/.bin/mocha tests/groupModuleGrid.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: GroupModuleGrid} = await import('../src/groups/GroupModuleGrid.mjs'),
      {default: MenuList}        = await import('../src/menu/List.mjs'),
      {default: client}          = await import('../src/jmap/Client.mjs');

const proto = GroupModuleGrid.prototype;

/**
 * A stand-in for the grid: GroupModuleGrid's own methods on plain state
 * @param {String|null} groupId
 * @returns {Object}
 */
function fakeGrid(groupId = '7') {
    const me = {appName: 'test', windowId: 1, groupId, readOnly: false, changes: {}};

    ['isLocked', 'stateOf', 'rightsOf', 'rightsCell', 'change', 'isModified', 'onAfterEdit', 'onCellClick', 'save'].forEach(name => me[name] = proto[name].bind(me));
    me.syncRows = () => {};

    return me
}

/** A module row like the store's records: set() changes it */
const notes = (permissions = {}) => ({id: '12', name: 'notes', package: 'community', rights: ['mayRead', 'mayManage'], permissions,
    selected: false, groupRights: {}, set(values) {Object.assign(this, values)}});

// System settings → Groups → a group → Modules (ExtJS go.groups.GroupModuleGrid): a module on or off for the group, its
// rights in a drop-down of checks; saved after the group as Module.permissions.
describe('GroupModuleGrid', () => {
    const showAt = MenuList.showAt,
          {get, call} = client;
    let shown;

    beforeEach(() => {
        shown = null;
        MenuList.showAt = config => shown = config
    });

    afterEach(() => {
        MenuList.showAt = showAt;
        client.get = get;
        client.call = call
    });

    it('a module checked shows "Use"; a click in its rights cell lists the rights besides mayRead, a check toggles one', () => {
        const grid = fakeGrid(),
              row  = notes();

        assert.equal(grid.rightsCell(row), '-');
        grid.onAfterEdit({record: row, dataField: 'selected', value: true});
        assert.equal(row.selected, true);
        assert.match(grid.rightsCell(row), /^<span class="go-group-module-rights">Use<\/span><i class="go-icon go-group-module-trigger">/);

        grid.onCellClick({record: row, dataField: 'groupRights', data: {path: [{id: ''}, {id: 'cell-1'}]}});
        assert.ok(shown, 'the rights menu shown');
        assert.equal(shown.target, 'cell-1');
        assert.deepEqual(shown.items.map(i => [i.checked]), [[false]]);

        shown.items[0].handler();
        assert.deepEqual(row.groupRights, {mayManage: true});
        assert.equal(grid.isModified(), true);
        assert.doesNotMatch(grid.rightsCell(row), />Use</)
    });

    it('no menu for a module the group does not have, another column or a locked group', () => {
        const grid = fakeGrid(),
              row  = notes();

        grid.onCellClick({record: row, dataField: 'groupRights', data: {path: []}});
        row.selected = true;
        grid.onCellClick({record: row, dataField: 'label', data: {path: []}});
        assert.equal(shown, null);

        // Admins have every module: no change, no menu
        const admins = fakeGrid('1');
        admins.onAfterEdit({record: row, dataField: 'selected', value: false});
        admins.onCellClick({record: row, dataField: 'groupRights', data: {path: []}});
        assert.equal(shown, null);
        assert.equal(admins.isModified(), false)
    });

    it('save puts the group in Module.permissions with its rights, null when the module was taken away', async () => {
        const grid = fakeGrid('7'),
              on   = notes(),
              off  = {...notes({7: {groupId: '7', rights: {}}}), id: '13'},
              sent = [];

        grid.onAfterEdit({record: on, dataField: 'selected', value: true});
        grid.change(on, next => {next.rights.mayManage = true});
        grid.onAfterEdit({record: off, dataField: 'selected', value: false});

        client.get = async (entity, ids) => ids.map(id => ({id, permissions: {3: {groupId: '3', rights: {}}}}));
        client.call = async (method, params) => (sent.push([method, params]), {updated: {}});
        await grid.save('7');

        assert.deepEqual(sent[0][1].update, {
            12: {permissions: {3: {groupId: '3', rights: {}}, 7: {groupId: '7', rights: {mayManage: true}}}},
            13: {permissions: {3: {groupId: '3', rights: {}}, 7: null}}
        });
        assert.equal(grid.isModified(), false);

        // a refused update is an error the dialog shows
        grid.onAfterEdit({record: on, dataField: 'selected', value: false});
        client.call = async () => ({notUpdated: {12: {type: 'forbidden'}}});
        await assert.rejects(grid.save('7'), /Failed to save: forbidden/)
    })
});
