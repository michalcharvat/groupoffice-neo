// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Dialog}         = await import('../src/form/Dialog.mjs'),
      {default: EntityPanel}    = await import('../src/form/EntityPanel.mjs'),
      {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {default: ConfirmDialog}  = await import('../src/view/ConfirmDialog.mjs');

/**
 * A stand-in for a Dialog of a Note: the form as a plain object, the Dialog methods on it
 */
function fakeDialog(config = {}) {
    const win = {
        entityName : 'Note',
        windowId   : 'w1',
        formReady  : true,
        closeOnSave: true,
        redirectOnSave: false,
        isLoading  : false,
        closed     : 0,
        fired      : [],
        hasPendingLinks: () => false,
        createPendingLinks: async () => true,
        updateLinkButtons: () => {},
        updateTitle: () => {},
        fire       : (name, data) => win.fired.push({name, data}),
        close      : () => win.closed++,
        modified   : false,
        flushed    : 0,
        flushFields: async () => win.flushed++,
        isModified : async () => win.modified,
        form       : {
            currentId : '5',
            serverJson: JSON.stringify({id: '5', name: 'Old', modifiedAt: '1'}),
            loaded    : [],
            async load(id, entity) {
                this.loaded.push(id);
                this.loadedEntity = entity
            }
        },
        ...config
    };

    ['afterSave', 'redirectTo', 'onExternalChange', 'checkPendingExternalChange'].forEach(name => win[name] = Dialog.prototype[name]);
    return win
}

describe('GO.form.Dialog redirectOnSave', () => {
    const main = Neo.Main, session = client.session, routes = [];

    before(() => {
        client.session = {capabilities: {'go:rdtest:notes': {mayRead: true}}};
        ModuleRegistry.register({package: 'rdtest', name: 'rdnotes', capability: 'go:rdtest:notes', mainView: () => null, routes: {Note: id => 'note/' + id}});
        Neo.Main = {setRoute: data => routes.push(data)};
    });

    after(() => {
        ModuleRegistry.unregister('rdnotes');
        client.session = session;
        Neo.Main = main;
    });

    beforeEach(() => routes.length = 0);

    it('is off by default (only a module\'s own "new" turns it on)', () => {
        assert.equal(Dialog.config.redirectOnSave, false);
    });

    it('routes to a created entity, not after an update', async () => {
        const win = fakeDialog({redirectOnSave: true});

        await win.afterSave({data: {id: '9'}, isNew: true});
        await win.afterSave({data: {id: '9'}, isNew: false});

        assert.deepEqual(routes, [{value: 'rdnotes/note/9', windowId: 'w1'}]);
        assert.equal(win.closed, 2);
    });

    it('does not route when off, nor to an entity only the classic client shows', async () => {
        await fakeDialog().afterSave({data: {id: '9'}, isNew: true});
        await fakeDialog({redirectOnSave: true, entityName: 'NoNeoRoute'}).afterSave({data: {id: '9'}, isNew: true});

        assert.deepEqual(routes, []);
    });
});

describe('GO.form.Dialog loadExternalChanges', () => {
    const get = client.get, ask = ConfirmDialog.ask;
    let asked;

    beforeEach(() => {
        asked = 0;
        ConfirmDialog.ask = async () => (asked++, true);
    });

    afterEach(() => {
        client.get = get;
        ConfirmDialog.ask = ask;
    });

    it('is on by default, as classic', () => {
        assert.equal(Dialog.config.loadExternalChanges, true);
    });

    it('an untouched form asks too, as classic; yes loads the fetched entity (the dialog\'s load hooks run)', async () => {
        const win = fakeDialog();
        client.get = async () => [{id: '5', name: 'New', modifiedAt: '1'}];

        await win.onExternalChange();

        assert.equal(asked, 1);
        assert.equal(win.flushed, 1, 'debounced editors and uploads finish first');
        assert.deepEqual(win.form.loaded, ['5']);
        assert.deepEqual(win.form.loadedEntity, {id: '5', name: 'New', modifiedAt: '1'}, 'the fetched entity, no second request');
    });

    it('asks with modified fields as well; yes loads the entity again, no keeps the user\'s values', async () => {
        const win = fakeDialog({modified: true});
        client.get = async () => [{id: '5', name: 'New', modifiedAt: '2'}];

        await win.onExternalChange();
        assert.equal(asked, 1);
        assert.deepEqual(win.form.loaded, ['5']);

        ConfirmDialog.ask = async () => (asked++, false);
        client.get = async () => [{id: '5', name: 'Newer', modifiedAt: '3'}];
        await win.onExternalChange();
        assert.equal(asked, 2);
        assert.deepEqual(win.form.loaded, ['5']);

        // the declined revision asks no more (a push of another note of the type)
        await win.onExternalChange();
        assert.equal(asked, 2);
    });

    it('does nothing for the entity as it was loaded or saved (its own save) or for a new entity', async () => {
        let gets = 0;
        client.get = async () => (gets++, [{id: '5', name: 'Old', modifiedAt: '1'}]);

        const same = fakeDialog();
        await same.onExternalChange();
        assert.deepEqual(same.form.loaded, []);

        const created = fakeDialog();
        created.form.currentId = null;
        await created.onExternalChange();

        assert.equal(gets, 1);
    });

    it('an own set made from inside the dialog asks nothing: the new values are the baseline, its push asks nothing either', async () => {
        const win = Object.assign(fakeDialog({modified: true}), {id: 'd1'});
        client.get = async () => [{id: '5', name: 'Old', modifiedAt: '2', publishKey: 'k'}];

        // a field of the dialog that saves at once (the calendar's publish switch) passes the dialog or itself as origin
        await win.onExternalChange(win);
        assert.equal(asked, 0);
        assert.deepEqual(win.form.loaded, [], 'the user\'s edits stay');

        // the push of that set
        await win.onExternalChange();
        assert.equal(asked, 0);

        // an own set from elsewhere (another window) asks
        client.get = async () => [{id: '5', name: 'Other', modifiedAt: '3'}];
        await win.onExternalChange({id: 'elsewhere'});
        assert.equal(asked, 1)
    });

    it('a pending check asks nothing only when every change it covers came from inside', async () => {
        const win = Object.assign(fakeDialog({isLoading: true}), {id: 'd1'});
        client.get = async () => [{id: '5', name: 'New', modifiedAt: '2'}];

        await win.onExternalChange(win);
        win.isLoading = false;
        win.checkPendingExternalChange();
        await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(asked, 0);

        win.isLoading = true;
        client.get = async () => [{id: '5', name: 'Newer', modifiedAt: '3'}];
        await win.onExternalChange(win);
        await win.onExternalChange();
        win.isLoading = false;
        win.checkPendingExternalChange();
        await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(asked, 1)
    });

    it('an inner change during a running foreign check does not make the check it defers inner', async () => {
        const win = Object.assign(fakeDialog(), {id: 'd1'});
        let release;
        client.get = () => new Promise(resolve => release = () => resolve([{id: '5', name: 'Foreign', modifiedAt: '2'}]));

        const running = win.onExternalChange();      // a foreign push: its get runs
        await win.onExternalChange(win);              // an inner one meanwhile: pending
        win.isLoading = true;                         // a save starts before the get answers: the foreign check defers
        release();
        await running;
        win.isLoading = false;
        client.get = async () => [{id: '5', name: 'Foreign', modifiedAt: '2'}];
        win.checkPendingExternalChange();
        await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(asked, 1, 'the foreign revision is asked about')
    });

    it('a push during a save is checked after the save', async () => {
        const win = fakeDialog({isLoading: true});
        client.get = async () => [{id: '5', name: 'New', modifiedAt: '1'}];

        await win.onExternalChange();
        assert.deepEqual(win.form.loaded, []);

        win.isLoading = false;
        win.checkPendingExternalChange();
        await new Promise(r => setTimeout(r, 5));
        assert.deepEqual(win.form.loaded, ['5']);
    });

    it('a push while the form is filled is checked once it is ready', async () => {
        const win = fakeDialog({formReady: false});
        client.get = async () => [{id: '5', name: 'New', modifiedAt: '1'}];

        await win.onExternalChange();
        assert.deepEqual(win.form.loaded, []);

        win.formReady = true;
        win.checkPendingExternalChange();
        await new Promise(r => setTimeout(r, 5));
        assert.deepEqual(win.form.loaded, ['5']);
    });

    it('a save that starts while the entity is fetched checks again after it', async () => {
        const win = fakeDialog();
        client.get = async () => (win.isLoading = true, [{id: '5', name: 'New', modifiedAt: '1'}]);

        await win.onExternalChange();
        assert.deepEqual(win.form.loaded, []);
        assert.equal(win.externalPending, true);
    });

    it('a push during a check checks once more after it', async () => {
        const win = fakeDialog();
        let gets = 0;
        client.get = async () => (gets++, await new Promise(r => setTimeout(r, 5)), [{id: '5', modifiedAt: String(gets + 1)}]);

        const first = win.onExternalChange();
        win.onExternalChange();
        win.onExternalChange();
        await first;
        await new Promise(r => setTimeout(r, 20));

        assert.equal(gets, 2);
    });
});
