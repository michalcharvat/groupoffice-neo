// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}        = await import('../src/jmap/Client.mjs'),
      {default: ConfirmDialog} = await import('../src/view/ConfirmDialog.mjs'),
      {default: NotesMain}     = await import('../../../go/modules/community/notes/views/neo/view/Main.mjs'),
      {default: TasksMain}     = await import('../../../go/modules/community/tasks/views/neo/view/Main.mjs'),
      {default: AddressBookMain} = await import('../../../go/modules/community/addressbook/views/neo/view/Main.mjs'),
      {default: DomainGridCard}  = await import('../../../go/modules/community/maildomains/views/neo/view/DomainGridCard.mjs');

/**
 * A module panel stand-in: its grid (selection, reload) and detail, with the delete handler of the class on it
 */
function fakePanel(Cls, method, records) {
    const log  = [],
          grid = {
              getSelectedRecords: () => records,
              view : {selectionModel: {clear: () => log.push('clear')}},
              store: {load: async () => log.push('load')}
          };

    const panel = {
        log,
        appName     : 'test',
        getReference: () => grid,
        showInDetail: record => log.push(['detail', record]),
        recordTitle : record => record.name,
        // ModulePanel: the shown deleted record's route leaves the address; logs after a tick, so a handler that does not await it fails
        leaveDeletedRecords: async (entity, ids) => {await Promise.resolve(); log.push(['leave', entity, ids])},
        entity      : 'Note'
    };

    panel.run = (...args) => Cls.prototype[method].apply(panel, args);
    return panel
}

describe('Community bulk deletes (Notes, Tasks, Contacts, mail domains) on a partly refused delete', () => {
    let alerts;
    const ask = ConfirmDialog.ask, alert = ConfirmDialog.alert, call = client.call;

    beforeEach(() => {
        alerts = [];
        ConfirmDialog.ask   = async () => true;
        ConfirmDialog.alert = async config => alerts.push(config);
        // id 2 is refused, the rest deleted
        client.call = async (method, {destroy}) => ({
            destroyed   : destroy.filter(id => id !== '2'),
            notDestroyed: destroy.includes('2') ? {2: {type: 'forbidden', description: 'In use'}} : null
        })
    });

    afterEach(() => Object.assign(ConfirmDialog, {ask, alert}) && (client.call = call));

    const rows = [{id: '1', name: 'A', title: 'A', permissionLevel: 50}, {id: '2', name: 'B', title: 'B', permissionLevel: 50}];

    [
        // leave before the selection clears; only the destroyed id ('2' was refused)
        [NotesMain, 'onDeleteSelected', [], [['leave', 'Note', ['1']], 'clear', 'load']],
        [TasksMain, 'deleteTasks', [rows], [['leave', 'Task', ['1']], 'clear']],
        [AddressBookMain, 'deleteContacts', [rows], [['leave', 'Contact', ['1']], 'clear', 'load']],
        [DomainGridCard, 'deleteRecords', [rows], ['clear', 'load']]
    ].forEach(([Cls, method, args, expected]) => it(`${Cls.name}.${method}() updates the UI and lists the refused one`, async () => {
        const panel = fakePanel(Cls, method, rows);
        await panel.run(...args);

        assert.deepEqual(panel.log, expected);
        assert.equal(alerts.length, 1, 'the refused row is listed');
        assert.match(alerts[0].messageHtml, /B<\/b>: In use/)
    }));

    it('does nothing when the user may delete none of the rows', async () => {
        const panel = fakePanel(NotesMain, 'onDeleteSelected', [{id: '1', name: 'A', permissionLevel: 10}]);
        await panel.run();
        assert.deepEqual(panel.log, [])
    });
});
