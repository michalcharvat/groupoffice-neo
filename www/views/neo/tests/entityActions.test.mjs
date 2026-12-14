// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Grid}          = await import('../src/grid/GridPanel.mjs'),
      {default: client}        = await import('../src/jmap/Client.mjs'),
      {default: ConfirmDialog} = await import('../src/view/ConfirmDialog.mjs'),
      {destroyEntities, setDeleteMessage} = await import('../src/data/destroyEntities.mjs');

const proto = Grid.prototype;

/**
 * A stand-in for a grid over a JmapStore: the entity action methods of GO.grid.GridPanel on it
 */
function fakeGrid(entityActions, selected = [], items = []) {
    const grid = {
        appName      : 'test',
        windowId     : 1,
        entityActions,
        navigateOnRowClick: true,
        reloads      : 0,
        cleared      : 0,
        selectedAfter: null,
        fired        : [],
        // the reload leaves the rows that were not deleted
        // neo's store finds a row by entity id and by its internal id
        store        : {entity: 'Group', items, get: id => grid.store.items.find(r => String(r.id) === String(id) || rowId(r) === String(id)),
            listeners: [], on(l) {this.listeners.push(l)}, un(l) {this.listeners = this.listeners.filter(x => x !== l)},
            // a push refresh: beforeLoad, then new record objects (new row ids)
            push(keep = () => true) {
                grid.store.listeners.forEach(l => l.beforeLoad?.());
                grid.store.items = grid.store.items.filter(keep).map(r => ({...r}))
            }},
        // like Body useInternalId: the selection holds row ids (neo-record-N), not entity ids
        view         : {getRecordId: rowId, selectionModel: {
            get selectedRows() {return grid.selection.map(rowId)},
            clear: () => {grid.cleared++; grid.selection = []},
            setSelection: ids => grid.selection = ids.map(id => grid.store.get(id) || rowRecords.get(String(id)) || {id})
        }},
        // like GridPanel: the selection holds rows read back from the store (fixtures may select rows it lacks)
        selection    : selected,
        getSelectedRecords: () => grid.selection.map(record => grid.store.get(record.id) || record),
        // like selectRow(): selects later, and only a row the store still holds
        selectTraitRecords: async (records, onSelected) => {
            await new Promise(resolve => setTimeout(resolve));
            grid.beforeSelect?.();

            if (records.every(record => grid.store.get(record.id))) {
                grid.selectedAfter = records;
                grid.selection     = records;
                // a selectionChange listener runs before onSelected
                grid.afterSelect?.();
                onSelected?.()
            }
        },
        fire              : (name, data) => grid.fired.push([name, data]),
        reloadEntities    : async () => {
            grid.reloads++;
            grid.store.listeners?.forEach(l => l.beforeLoad?.());
            // like a neo store load: new record objects, so new row ids
            grid.store.items = grid.store.items.filter(r => !destroyed.some(d => d.destroy.includes(r.id))).map(r => ({...r}))
        }
    };

    ['canEdit', 'canDelete', 'deleteRecords', 'deleteAndReselect', 'deleteSelectedMenuItem', 'recordsWith', 'nextRecordAfter', 'selectNextAfterDelete', 'removeDeleteListeners'].forEach(name => grid[name] = proto[name]);
    return grid
}

// the view's row id of a record: neo's internal id, new for every record object (a reload makes new ones)
const rowIds     = new WeakMap(),
      rowRecords = new Map(),
      rowId      = record => {
          if (!rowIds.has(record)) {
              rowIds.set(record, `neo-record-${rowRecords.size + 1}`);
              rowRecords.set(rowIds.get(record), record)
          }
          return rowIds.get(record)
      };

// module level: the fake grid's reload drops the destroyed rows
let destroyed = [];

describe('GO.grid.GridPanel entity actions', () => {
    let asked, answer, setError, refuse, alerts;
    const ask   = ConfirmDialog.ask,
          alert = ConfirmDialog.alert,
          call  = client.call;

    beforeEach(() => {
        asked     = [];
        destroyed = [];
        answer    = true;
        setError  = null;
        // id → SetError the fake server answers in notDestroyed
        refuse    = {};
        alerts    = [];

        ConfirmDialog.ask = async config => {
            asked.push(config);
            return answer
        };
        ConfirmDialog.alert = async config => {
            alerts.push(config)
        };
        client.call = async (method, {destroy}) => {
            if (setError) {
                throw setError
            }

            const entity = method.replace('/set', ''),
                  ok     = destroy.filter(id => !refuse[id]),
                  failed = Object.fromEntries(destroy.filter(id => refuse[id]).map(id => [id, refuse[id]]));

            ok.length && destroyed.push({entity, destroy: ok});
            return {destroyed: ok, notDestroyed: Object.keys(failed).length ? failed : null}
        }
    });

    afterEach(() => {
        ConfirmDialog.ask   = ask;
        ConfirmDialog.alert = alert;
        client.call         = call
    });

    it('gates edit by write and delete by delete permission when the row has a level', () => {
        const grid = fakeGrid({dialog: () => {}});

        assert.equal(grid.canEdit({permissionLevel: 30}), true);
        assert.equal(grid.canEdit({permissionLevel: 20}), false);
        assert.equal(grid.canDelete({permissionLevel: 40}), true);
        assert.equal(grid.canDelete({permissionLevel: 30}), false);
        // no level: the list is one the server already limits (admin-only entities)
        assert.equal(grid.canEdit({}), true);
        assert.equal(grid.canDelete({}), true);
    });

    it('adds the mayEdit / mayDelete hooks and needs a dialog to edit', () => {
        const grid = fakeGrid({dialog: () => {}, mayEdit: r => r.id !== '1', mayDelete: r => Number(r.id) > 3});

        assert.equal(grid.canEdit({id: '1', permissionLevel: 50}), false);
        assert.equal(grid.canDelete({id: '2', permissionLevel: 50}), false);
        assert.equal(grid.canDelete({id: '4', permissionLevel: 50}), true);
        assert.equal(fakeGrid({}).canEdit({}), false);
    });

    it('deletes only the allowed rows after a confirmation, then clears and reloads', async () => {
        const rows = [{id: 1, name: 'A', permissionLevel: 50}, {id: 2, name: 'B', permissionLevel: 10}],
              grid = fakeGrid({displayField: 'name'}, [rows[0]]);

        assert.equal(await grid.deleteRecords(rows), true);
        assert.deepEqual(destroyed, [{entity: 'Group', destroy: [1]}]);
        // one allowed row: its name in the question
        assert.match(asked[0].message, /'A'/);
        assert.equal(grid.reloads, 1);
        assert.equal(grid.cleared, 1);
    });

    it('selects the row after the deleted selected rows and fires navigate with it', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}, {id: 4}],
              grid = fakeGrid({}, [rows[1], rows[2]], rows);

        assert.equal(await grid.deleteRecords([rows[1], rows[2]]), true);
        assert.deepEqual(grid.selectedAfter, [rows[3]]);
        assert.deepEqual(grid.fired, [
            ['navigate', {record: rows[3], afterDelete: true}],
            ['deleted', {entity: 'Group', ids: ['2', '3'], next: rows[3]}]
        ]);
    });

    it('fires deleted without next when no row took the place of the deleted ones', async () => {
        const rows = [{id: 1}],
              grid = fakeGrid({}, [rows[0]], rows);

        refuse = {};
        await grid.deleteRecords([rows[0]]);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);

        // a refused delete fires nothing
        const other = fakeGrid({}, [], [{id: 2}]);

        refuse = {2: {type: 'forbidden'}};
        await other.deleteRecords([other.store.items[0]]);
        assert.deepEqual(other.fired, []);
    });

    it('names the entity it deleted when the store switched meanwhile', async () => {
        const rows = [{id: 1}],
              grid = fakeGrid({}, [rows[0]], rows);

        const rows2 = [{id: 1}, {id: 2}],
              other = fakeGrid({}, [rows2[0]], rows2),
              users = [{id: 2}];

        grid.reloadEntities = async () => {
            grid.store = {entity: 'User', items: [{id: 9}], get: () => null}
        };

        await grid.deleteRecords([rows[0]]);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);

        // the new store holds a row with the id of the next Group: not selected, not reported
        other.reloadEntities = async () => {
            other.store = {entity: 'User', items: users, get: id => users.find(r => String(r.id) === String(id))}
        };

        await other.deleteRecords([rows2[0]]);
        assert.equal(other.selectedAfter, null);
        assert.deepEqual(other.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('fires deleted without next when a reload removed the next row before it got selected', async () => {
        const rows = [{id: 1}, {id: 2}],
              grid = fakeGrid({}, [rows[0]], rows);

        // a concurrent reload (e.g. a push) drops the candidate before the selection lands
        grid.beforeSelect = () => grid.store.items = [];

        await grid.deleteRecords([rows[0]]);
        assert.equal(grid.selectedAfter, null);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('leaves the selection and rows of a store the grid switched to during the request alone', async () => {
        const rows  = [{id: 1}, {id: 2}],
              grid  = fakeGrid({}, [rows[0]], rows),
              users = {entity: 'User', items: [{id: 2}], get: () => null},
              send  = client.call;

        client.call = async (...args) => {
            grid.store = users;
            return send(...args)
        };

        await grid.deleteRecords([rows[0]]);
        assert.equal(grid.cleared, 0);
        assert.equal(grid.reloads, 0);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('reports no next when the store switched or a listener removed the row while it got selected', async () => {
        const rows  = [{id: 1}, {id: 2}],
              grid  = fakeGrid({}, [rows[0]], rows),
              users = [{id: 2}];

        // another store with a row of the same id
        grid.beforeSelect = () => grid.store = {entity: 'User', items: users, get: id => users.find(r => String(r.id) === String(id))};

        await grid.deleteRecords([rows[0]]);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);

        const rows2 = [{id: 1}, {id: 2}],
              other = fakeGrid({}, [rows2[0]], rows2);

        other.afterSelect = () => other.store.items = [];

        await other.deleteRecords([rows2[0]]);
        assert.deepEqual(other.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('keeps a row the user picked while the request ran and selects no next', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}],
              grid = fakeGrid({}, [rows[0]], rows),
              send = client.call;

        client.call = async (...args) => {
            grid.selection = [rows[2]];
            return send(...args)
        };

        await grid.deleteRecords([rows[0]]);
        client.call = send;

        assert.equal(grid.cleared, 0);
        assert.equal(grid.reloads, 1);
        assert.deepEqual(grid.getSelectedRecords(), [rows[2]]);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('keeps a row the user Ctrl-clicked to the selection while the request ran and selects no next', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}],
              grid = fakeGrid({}, [rows[0]], rows),
              send = client.call;

        client.call = async (...args) => {
            grid.selection = [rows[0], rows[2]];
            return send(...args)
        };

        await grid.deleteRecords([rows[0]]);
        client.call = send;

        assert.equal(grid.cleared, 0);
        assert.equal(grid.selectedAfter, null);
        assert.deepEqual(grid.getSelectedRecords(), [rows[2]]);
        // the reload replaced the row: the selection follows it to its new row id
        assert.deepEqual(grid.view.selectionModel.selectedRows, [rowId(grid.store.get(3))]);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('selects no next when the user Ctrl-clicked a row during the request and deselected it during the reload', async () => {
        const rows   = [{id: 1}, {id: 2}, {id: 3}],
              grid   = fakeGrid({}, [rows[0]], rows),
              send   = client.call,
              reload = grid.reloadEntities;

        client.call = async (...args) => {
            grid.selection = [rows[0], rows[2]];
            return send(...args)
        };
        grid.reloadEntities = async () => {
            grid.selection = [];
            return reload()
        };

        await grid.deleteRecords([rows[0]]);
        client.call = send;

        assert.equal(grid.selectedAfter, null);
        assert.deepEqual(grid.getSelectedRecords(), []);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('drops a deleted row the user clicked again during the reload once a Ctrl-clicked row was kept', async () => {
        const rows   = [{id: 1}, {id: 2}, {id: 3}],
              grid   = fakeGrid({}, [rows[0]], rows),
              send   = client.call,
              reload = grid.reloadEntities;

        client.call = async (...args) => {
            grid.selection = [rows[0], rows[2]];
            return send(...args)
        };
        grid.reloadEntities = async () => {
            grid.selection = [rows[2], rows[0]];
            return reload()
        };

        await grid.deleteRecords([rows[0]]);
        client.call = send;

        assert.equal(grid.selectedAfter, null);
        assert.deepEqual(grid.getSelectedRecords().map(r => r.id), [3]);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('drops a deleted row the user Ctrl-clicked during the reload beside a newly picked row', async () => {
        const rows   = [{id: 1}, {id: 2}, {id: 3}],
              grid   = fakeGrid({}, [rows[0]], rows),
              reload = grid.reloadEntities;

        grid.reloadEntities = async () => {
            // the view replaced its selection model meanwhile; the Ctrl-click left the anchor on the deleted row
            grid.view.selectionModel = Object.create(grid.view.selectionModel, {anchorId: {value: rowId(rows[0]), writable: true}});
            grid.selection = [rows[2], rows[0]];
            return reload()
        };

        await grid.deleteRecords([rows[0]]);

        assert.equal(grid.selectedAfter, null);
        assert.deepEqual(grid.getSelectedRecords().map(r => r.id), [3]);
        assert.equal(grid.view.selectionModel.anchorId, null);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('clears an anchor left on a deleted row that the kept selection already dropped', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}],
              grid = fakeGrid({}, [rows[0]], rows),
              send = client.call;

        grid.view.selectionModel = Object.create(grid.view.selectionModel, {anchorId: {value: null, writable: true}});
        // during the request: C picked, then the deleted A Ctrl-clicked (anchor on A)
        client.call = async (...args) => {
            grid.selection = [rows[2], rows[0]];
            grid.view.selectionModel.anchorId = rowId(rows[0]);
            return send(...args)
        };

        await grid.deleteRecords([rows[0]]);
        client.call = send;

        assert.deepEqual(grid.getSelectedRecords().map(r => r.id), [3]);
        assert.equal(grid.view.selectionModel.anchorId, null);
    });

    it('moves an anchor on a surviving row to its new row id also when clear() resets it', async () => {
        const rows   = [{id: 1}, {id: 2}, {id: 3}],
              grid   = fakeGrid({}, [rows[0]], rows),
              reload = grid.reloadEntities;

        // like GO.grid.RowSelectionModel: clear() drops the anchor too
        grid.reloadEntities = async () => {
            grid.view.selectionModel = Object.create(grid.view.selectionModel, {
                anchorId: {value: rowId(rows[2]), writable: true},
                clear   : {value() {grid.selection = []; this.anchorId = null}}
            });
            // the deleted row clicked again; the anchor stayed on C after a Ctrl-click on and off
            grid.selection = [rows[0]];
            return reload()
        };

        await grid.deleteRecords([rows[0]]);

        assert.equal(grid.view.selectionModel.anchorId, rowId(grid.store.get(3)));
    });

    it('moves a pick of a single row grid to its new row id with one selectionChange of that row', async () => {
        const rows   = [{id: 1}, {id: 2}, {id: 3}],
              grid   = fakeGrid({}, [rows[0]], rows),
              reload = grid.reloadEntities,
              events = [];

        // neo's own row model: no setSelection(); deselectAllRows() would report an empty selection
        grid.view.selectionModel = {
            get selectedRows() {return grid.selection.map(rowId)},
            deselectAllRows: () => {grid.selection = []; events.push([])},
            deselectRow    : id => grid.selection = grid.selection.filter(r => rowId(r) !== id),
            selectRow      : id => grid.selection = [grid.store.get(id)],
            fireRowSelectionChange() {events.push(this.selectedRows)}
        };
        grid.reloadEntities = async () => {
            grid.selection = [rows[2]];
            return reload()
        };

        await grid.deleteRecords([rows[0]]);

        assert.deepEqual(grid.view.selectionModel.selectedRows, [rowId(grid.store.get(3))]);
        // the empty one is the clear before the reload
        assert.deepEqual(events, [[], [rowId(grid.store.get(3))]]);
        assert.equal(grid.selectedAfter, null);
    });

    it('stops after the reload when the grid was closed meanwhile', async () => {
        const rows   = [{id: 1}, {id: 2}],
              grid   = fakeGrid({}, [rows[0]], rows),
              reload = grid.reloadEntities;

        grid.reloadEntities = async () => {
            await reload();
            grid.isDestroyed = true;
            // a torn-down view
            grid.view = null
        };

        assert.equal(await grid.deleteRecords([rows[0]]), true);
        assert.equal(grid.selectedAfter, null);
        assert.deepEqual(grid.fired, []);
    });

    it('keeps a row the user picked during the reload and selects no next', async () => {
        const rows   = [{id: 1}, {id: 2}, {id: 3}],
              grid   = fakeGrid({}, [rows[0]], rows),
              reload = grid.reloadEntities;

        grid.reloadEntities = async () => {
            grid.selection = [rows[2]];
            return reload()
        };

        await grid.deleteRecords([rows[0]]);
        assert.equal(grid.cleared, 1);
        assert.deepEqual(grid.getSelectedRecords(), [rows[2]]);
        // the click went to the row the reload replaced: it moves to the new row's id
        assert.deepEqual(grid.view.selectionModel.selectedRows, [rowId(grid.store.get(3))]);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('treats a row picked again after a refresh during the confirmation as the selected row', async () => {
        const rows = [{id: 1}, {id: 2}],
              grid = fakeGrid({}, [rows[0]], rows),
              ask  = ConfirmDialog.ask;

        // a push refresh while the dialog is open replaces the rows; the user selects A's new instance
        ConfirmDialog.ask = async (...args) => {
            grid.store.items = grid.store.items.map(r => ({...r}));
            grid.selection   = [grid.store.get(1)];
            return ask(...args)
        };

        await grid.deleteRecords([rows[0]]);
        ConfirmDialog.ask = ask;

        assert.deepEqual(grid.selectedAfter, [grid.store.get(2)]);
        assert.deepEqual(grid.fired.at(-1), ['deleted', {entity: 'Group', ids: ['1'], next: grid.store.get(2)}]);
    });

    it('selects the successor when a push refresh removed the deleted row before the response', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}],
              grid = fakeGrid({}, [rows[0]], rows),
              call = client.call;

        client.call = async (...args) => {
            grid.store.push(r => r.id !== 1);
            return call(...args)
        };

        await grid.deleteRecords([rows[0]]);
        assert.deepEqual(grid.selectedAfter, [grid.store.get(2)]);
        assert.deepEqual(grid.fired.at(-1), ['deleted', {entity: 'Group', ids: ['1'], next: grid.store.get(2)}]);
        assert.deepEqual(grid.store.listeners, []);
    });

    it('selects the refused row as successor when a push refresh removed the deleted one first', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}],
              grid = fakeGrid({}, [rows[0], rows[1]], rows),
              call = client.call;

        refuse[2]   = {type: 'forbidden'};
        client.call = async (...args) => {
            grid.store.push(r => r.id !== 1);
            return call(...args)
        };

        await grid.deleteRecords([rows[0], rows[1]]);
        assert.deepEqual(grid.selectedAfter, [grid.store.get(2)]);
    });

    it('selects the first surviving row when a push refresh removed the deleted row and its successor', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}],
              grid = fakeGrid({}, [rows[0]], rows),
              call = client.call;

        client.call = async (...args) => {
            grid.store.push(r => r.id === 3);
            return call(...args)
        };

        await grid.deleteRecords([rows[0]]);
        assert.deepEqual(grid.selectedAfter, [grid.store.get(3)]);
        assert.deepEqual(grid.fired.at(-1), ['deleted', {entity: 'Group', ids: ['1'], next: grid.store.get(3)}]);
    });

    it('selects the first surviving row when a push refresh during the reload removed the successor', async () => {
        const rows   = [{id: 1}, {id: 2}, {id: 3}],
              grid   = fakeGrid({}, [rows[0]], rows),
              reload = grid.reloadEntities;

        grid.reloadEntities = async () => {
            grid.store.push(r => r.id !== 2);
            return reload()
        };

        await grid.deleteRecords([rows[0]]);
        assert.deepEqual(grid.fired.at(-1), ['deleted', {entity: 'Group', ids: ['1'], next: grid.store.get(3)}]);
    });

    // a push load superseded the reload and never fires load or loadError: the store was destroyed, or the push was
    // deferred until an edit made meanwhile is saved
    [['the store is destroyed', store => store.isDestroyed = true],
     ['the push waits for a save', store => store.saving = new Promise(() => {})]].forEach(([when, stall]) => {
        it(`fires deleted once without waiting for a superseding push load when ${when}`, async () => {
            const rows = [{id: 1}, {id: 2}, {id: 3}],
                  grid = fakeGrid({}, [rows[0]], rows);

            grid.reloadEntities = async () => {
                grid.reloads++;
                grid.store.listeners.forEach(l => l.beforeLoad?.());
                grid.emptyLoading = true;
                stall(grid.store)
            };

            assert.equal(await grid.deleteRecords([rows[0]]), true);
            assert.deepEqual(grid.fired.filter(([name]) => name === 'deleted'),
                [['deleted', {entity: 'Group', ids: ['1'], next: grid.store.get(2)}]]);
            assert.deepEqual(grid.store.listeners, []);
        });
    });

    it('unsubscribes from the store when the grid is closed while the request runs', async () => {
        const rows = [{id: 1}, {id: 2}],
              grid = fakeGrid({}, [rows[0]], rows),
              call = client.call;
        let release;

        client.call = (...args) => new Promise(resolve => release = () => resolve(call(...args)));

        const done = grid.deleteRecords([rows[0]]);
        await new Promise(resolve => setTimeout(resolve));
        assert.equal(grid.store.listeners.length, 1);

        // destroy() calls it
        grid.removeDeleteListeners();
        grid.isDestroyed = true;
        assert.deepEqual(grid.store.listeners, []);

        release();
        assert.equal(await done, true);
        assert.deepEqual(grid.fired, []);
    });

    it('unsubscribes from the store when the confirmation rejects', async () => {
        const rows = [{id: 1}, {id: 2}],
              grid = fakeGrid({}, [rows[0]], rows);

        ConfirmDialog.ask = async () => {throw new Error('dialog')};

        await assert.rejects(grid.deleteRecords([rows[0]]), /dialog/);
        assert.deepEqual(grid.store.listeners, []);
        assert.deepEqual(grid.fired, []);
    });

    it('unsubscribes from the store when a deleted listener throws', async () => {
        const rows = [{id: 1}, {id: 2}],
              grid = fakeGrid({}, [rows[0]], rows);

        grid.fire = name => {if (name === 'deleted') throw new Error('listener')};

        await assert.rejects(grid.deleteRecords([rows[0]]), /listener/);
        assert.deepEqual(grid.store.listeners, []);
    });

    it('keeps a row picked between a push refresh and the delete reload', async () => {
        const rows   = [{id: 1}, {id: 2}, {id: 3}],
              grid   = fakeGrid({}, [rows[0]], rows),
              reload = grid.reloadEntities;

        // a push refresh during the reload, then a click on C's intermediate row before the reload ends
        grid.reloadEntities = async () => {
            grid.store.push();
            grid.selection = [grid.store.get(3)];
            return reload()
        };

        await grid.deleteRecords([rows[0]]);
        assert.deepEqual(grid.view.selectionModel.selectedRows, [rowId(grid.store.get(3))]);
        assert.equal(grid.selectedAfter, null);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('selects the next row when the user picked the deleted row again during the reload', async () => {
        const rows   = [{id: 1}, {id: 2}],
              grid   = fakeGrid({}, [rows[0]], rows),
              reload = grid.reloadEntities;

        grid.reloadEntities = async () => {
            grid.selection = [rows[0]];
            return reload()
        };

        await grid.deleteRecords([rows[0]]);
        assert.deepEqual(grid.fired.at(-1), ['deleted', {entity: 'Group', ids: ['1'], next: rows[1]}]);
    });

    it('clears a selected row the view hides (collapsed group) once it is deleted', async () => {
        const rows = [{id: 1}, {id: 2}],
              grid = fakeGrid({}, [rows[0]], rows);

        // like GridPanel: a row in a collapsed group is not among the selected records
        grid.getSelectedRecords = () => [];

        await grid.deleteRecords([rows[0]]);
        assert.equal(grid.cleared, 1);
    });

    it('neither navigates nor reports next when a selection listener deselected or changed the row', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}],
              grid = fakeGrid({}, [rows[0]], rows);

        grid.afterSelect = () => grid.selection = [];

        await grid.deleteRecords([rows[0]]);
        assert.deepEqual(grid.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);

        const rows2 = [{id: 1}, {id: 2}, {id: 3}],
              other = fakeGrid({}, [rows2[0]], rows2);

        other.afterSelect = () => other.selection = [rows2[2]];

        await other.deleteRecords([rows2[0]]);
        assert.deepEqual(other.fired, [['deleted', {entity: 'Group', ids: ['1'], next: null}]]);
    });

    it('reports the instance the store holds once selected, after a reload replaced the row', async () => {
        const rows    = [{id: 1}, {id: 2}],
              grid    = fakeGrid({}, [rows[0]], rows),
              updated = {id: 2, name: 'new'};

        grid.beforeSelect = () => grid.store.items = [updated];

        await grid.deleteRecords([rows[0]]);
        assert.deepEqual(grid.fired, [
            ['navigate', {record: updated, afterDelete: true}],
            ['deleted', {entity: 'Group', ids: ['1'], next: updated}]
        ]);
        assert.equal(grid.fired[1][1].next, updated);
    });

    it('selects the row before when the last rows were deleted, nothing when none was selected', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}],
              grid = fakeGrid({}, [rows[2]], rows);

        await grid.deleteRecords([rows[2]]);
        assert.deepEqual(grid.selectedAfter, [rows[1]]);

        const other = fakeGrid({}, [], [{id: 1}, {id: 2}]);

        await other.deleteRecords([other.store.items[0]]);
        assert.equal(other.selectedAfter, null);
    });

    it('asks nothing when no row may be deleted, and nothing happens on "no"', async () => {
        const grid = fakeGrid({});

        assert.equal(await grid.deleteRecords([{id: 1, permissionLevel: 30}]), false);
        assert.equal(asked.length, 0);

        answer = false;
        assert.equal(await grid.deleteRecords([{id: 1}]), false);
        assert.equal(asked.length, 1);
        assert.equal(destroyed.length, 0);
        assert.equal(grid.reloads, 0);
    });

    it('does not reload when the server refuses', async () => {
        const grid = fakeGrid({});

        setError   = new Error('refused');
        // closed while the request ran: no error toast of a fake owner either
        client.call = async () => {
            grid.isDestroyed = true;
            throw setError
        };

        assert.equal(await grid.deleteRecords([{id: 1}]), false);
        assert.equal(grid.reloads, 0);
    });

    it('counts the rows of a multi delete and acts on the selection of a selected row', async () => {
        const a = {id: 1}, b = {id: 2}, c = {id: 3},
              grid = fakeGrid({}, [a, b]);

        assert.deepEqual(grid.recordsWith(a), [a, b]);
        assert.deepEqual(grid.recordsWith(c), [c]);

        await grid.deleteRecords(grid.recordsWith(a));
        assert.match(asked[0].message, /2/);
        assert.deepEqual(destroyed[0].destroy, [1, 2]);
    });

    it('offers "Delete" in the toolbar menu only when a selected row may be deleted', () => {
        assert.equal(fakeGrid({}, [{id: 1, permissionLevel: 30}]).deleteSelectedMenuItem().disabled, true);
        assert.equal(fakeGrid({}, [{id: 1, permissionLevel: 30}, {id: 2, permissionLevel: 40}]).deleteSelectedMenuItem().disabled, false);
    });

    it('reloads after a partial delete and lists every refused row with its sanitised error in one dialog', async () => {
        const rows = [{id: 1, name: 'A'}, {id: 2, name: '<i>B</i>'}, {id: 3, name: 'C'}],
              grid = fakeGrid({displayField: 'name'}, [], rows);

        refuse = {
            2: {type: 'forbidden', description: 'Used by <b>X</b><script>alert(1)</script>'},
            3: {type: 'forbidden', description: 'Used by Y'}
        };

        assert.equal(await grid.deleteRecords(rows), true);
        assert.equal(grid.reloads, 1);
        assert.equal(alerts.length, 1);

        const html = alerts[0].messageHtml;

        assert.match(html, /&lt;i&gt;B&lt;\/i&gt;/);
        assert.match(html, /Used by <b>X<\/b>/);
        assert.doesNotMatch(html, /<script/);
        assert.match(html, /<b>C<\/b>: Used by Y/);
        assert.doesNotMatch(html, /<b>A<\/b>/);
    });

    it('does not reload when every row was refused, but says why', async () => {
        const grid = fakeGrid({});

        refuse = {1: {type: 'forbidden', description: 'in use'}};
        assert.equal(await grid.deleteRecords([{id: 1, name: 'A'}]), false);
        assert.equal(grid.reloads, 0);
        assert.match(alerts[0].messageHtml, /in use/);
    });

    it('destroyEntities() returns the destroyed ids as strings and the errors by id', async () => {
        refuse = {2: {type: 'forbidden'}};
        assert.deepEqual(await destroyEntities({appName: 'test', windowId: 1}, 'Group', [{id: 1}, {id: 2}]),
            {destroyed: ['1'], failed: {2: {type: 'forbidden'}}});
    });

    it('a row the server neither destroyed nor refused changes nothing, an inherited key is no refusal', async () => {
        const rows = [{id: 'constructor'}, {id: 2}],
              grid = fakeGrid({}, [rows[0]], rows);

        client.call = async () => ({destroyed: [], notDestroyed: null});
        assert.equal(await grid.deleteRecords([rows[0]]), false);
        assert.equal(grid.reloads, 0);
        assert.equal(grid.selectedAfter, null);
        assert.equal(alerts.length, 0);
    });

    it('selects the row after the destroyed rows, not after a refused one', async () => {
        const rows = [{id: 1}, {id: 2}, {id: 3}],
              grid = fakeGrid({}, [rows[0], rows[1]], rows);

        refuse = {2: {type: 'forbidden'}};
        await grid.deleteRecords([rows[0], rows[1]]);
        assert.deepEqual(grid.selectedAfter, [rows[1]]);
    });

    it('detail deleteRecord() keeps a refused record and empties after a destroyed one', async () => {
        const {default: DetailPanel} = await import('../src/detail/Panel.mjs'),
              detail = {
                  appName : 'test', windowId: 1, entityName: 'Group', fired: [], record: {id: 5},
                  getTitle: () => 'Five',
                  setRecord(record) {this.record = record},
                  fire(name) {this.fired.push(name)}
              };

        refuse = {5: {type: 'forbidden', description: 'in use'}};
        assert.equal(await DetailPanel.prototype.deleteRecord.call(detail), false);
        assert.deepEqual(detail.record, {id: 5});

        refuse = {};
        assert.equal(await DetailPanel.prototype.deleteRecord.call(detail), true);
        assert.equal(detail.record, null);
        assert.deepEqual(detail.fired, ['deleted']);
    });

    it('destroyEntities() with confirm: false destroys without asking', async () => {
        assert.deepEqual(await destroyEntities({appName: 'test', windowId: 1}, 'Group', [{id: 1}], {confirm: false}),
            {destroyed: ['1'], failed: {}});
        assert.equal(asked.length, 0);
    });

    it('destroyEntities() does nothing without records', async () => {
        assert.equal(await destroyEntities({appName: 'test', windowId: 1}, 'Group', []), false);
        assert.equal(asked.length, 0);
    });
});

describe('destroyEntities() own question', () => {
    const ask = ConfirmDialog.ask;
    let asked;

    beforeEach(() => {
        asked = [];
        ConfirmDialog.ask = async config => {asked.push(config.message); titles.push(config.title); return false};
        titles = [];
    });

    afterEach(() => {
        ConfirmDialog.ask = ask;
        setDeleteMessage('SftpAccount', null)
    });

    let titles;

    it('takes a title option, else the entity\'s setDeleteMessage() title, else "Confirm delete" (classic jobqueue: "Confirm")', async () => {
        const owner = {appName: 'test', windowId: 1};

        await destroyEntities(owner, 'SftpAccount', [{id: 1, name: 'web'}], {title: 'Confirm', message: 'Own'});
        setDeleteMessage('SftpAccount', 'Reassigned', {title: 'Entity title'});
        await destroyEntities(owner, 'SftpAccount', [{id: 1, name: 'web'}]);
        await destroyEntities(owner, 'SftpAccount', [{id: 1, name: 'web'}], {title: 'Call title'});
        await destroyEntities(owner, 'Note', [{id: 1, name: 'web'}]);

        assert.deepEqual(titles, ['Confirm', 'Entity title', 'Call title', 'Confirm delete']);
        assert.deepEqual(asked, ['Own', 'Reassigned', 'Reassigned', "Are you sure you want to delete 'web'?"])
    });

    it('takes a message option, else the entity\'s setDeleteMessage(), else the generic question', async () => {
        const owner = {appName: 'test', windowId: 1};

        await destroyEntities(owner, 'SftpAccount', [{id: 1, name: 'web'}], {message: 'Own'});
        setDeleteMessage('SftpAccount', records => `Delete ${records[0].name}? The files stay.`);
        await destroyEntities(owner, 'SftpAccount', [{id: 1, name: 'web'}]);
        await destroyEntities(owner, 'Note', [{id: 1, name: 'web'}]);
        setDeleteMessage('SftpAccount', null);
        await destroyEntities(owner, 'SftpAccount', [{id: 1, name: 'web'}]);

        assert.deepEqual(asked, ['Own', 'Delete web? The files stay.', "Are you sure you want to delete 'web'?", "Are you sure you want to delete 'web'?"])
    });
});
