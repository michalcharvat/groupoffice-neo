// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Panel}         = await import('../src/detail/Panel.mjs'),
      {default: FilesPanel}    = await import('../src/detail/FilesPanel.mjs'),
      {default: Button}        = await import('../src/button/Button.mjs'),
      {default: client}        = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {default: ConfirmDialog} = await import('../src/view/ConfirmDialog.mjs'),
      {default: activeItem}    = await import('../src/util/activeItem.mjs');

const proto = Panel.prototype;

/**
 * A stand-in for a detail panel: its references as plain objects, the Panel methods on it
 */
function fakePanel(config = {}) {
    const card = () => ({hidden: null, current: null, setEntity(entity, entityId, record) {
              this.current = entity && entityId ? {entity, entityId, record} : null
          }}),
          refs = {
              notFound        : {hidden: true},
              editButton      : {disabled: true},
              moreButton      : {disabled: true, deleteDisabled: null, setMenuItemDisabled(id, disabled) {this[id + 'Disabled'] = disabled}},
              addLinkButton   : card(),
              linkBrowseButton: {target: null, setEntity(entity, entityId) {this.target = entityId ? {entity, entityId} : null}},
              customFields    : card(),
              comments        : card(),
              links           : card()
          },
          panel = {
              entityName : 'Note',
              properties : null,
              cards      : ['customFields', 'comments', 'links'],
              hasLinks   : true,
              record     : null,
              requestedId: null,
              rendered   : [],
              fired      : [],
              refs,
              getReference: name => refs[name],
              // showRecord: for a popped-out layout editor, not the host
              fire        : (name, data) => name === 'showRecord' || panel.fired.push({name, data}),
              renderRecord: record => panel.rendered.push(record),
              viewLayout  : {},
              editingLayout: false,
              cls         : new Set(['go-detail-no-record', 'go-detail-nothing-selected']),
              toggleCls   : (cls, add) => add ? panel.cls.add(cls) : panel.cls.delete(cls),
              ...config
          };

    ['load', 'hideLoadMask', 'reload', 'fetchRecord', 'getEntityName', 'getCustomFieldValues', 'setRecord', 'showRecord', 'renderFields', 'canEdit', 'canDelete', 'getTitle', 'getDownloadUrl',
        'createMoreMenu', 'rebuildMoreMenu', 'syncMoreMenu', 'isLayoutHidden', 'createLayoutMenuItems', 'onEdit', 'onDelete', 'deleteRecord', 'onCopyLink'].forEach(name => panel[name] ??= proto[name]);
    return panel
}

describe('GO.detail.Panel', () => {
    const get = client.get,
          call = client.call,
          ask = ConfirmDialog.ask;

    afterEach(() => {
        client.get        = get;
        client.call       = call;
        client.user       = null;
        ConfirmDialog.ask = ask;
    });

    it('shows the empty state only while nothing is selected, loading or gone', async () => {
        const panel = fakePanel(),
              {refs} = panel,
              // [empty state, "Not found", cards hidden]
              shown = () => [panel.cls.has('go-detail-nothing-selected'), !refs.notFound.hidden, panel.cls.has('go-detail-no-record')];

        panel.setRecord({id: 5, permissionLevel: 10});
        assert.deepEqual(shown(), [false, false, false]);

        panel.setRecord(null);
        assert.deepEqual(shown(), [true, false, true]);

        let resolve;
        client.get = () => new Promise(r => resolve = r);
        const loading = panel.load(7);
        // loading: neither the hint nor the cards
        assert.deepEqual(shown(), [false, false, true]);
        resolve([]);
        await loading;
        assert.deepEqual(shown(), [false, true, true]);

        await panel.load(null);
        assert.deepEqual(shown(), [true, false, true]);
    });

    it('takes the empty icon from the module in the className, else a generic one', () => {
        class BoatDetail extends Panel {
            static config = {className: 'GO.emptystatetest.view.BoatDetail'}
        }
        // a module in go/modules/<package>/<module>: GO.<package>.<module>.*
        class ShipDetail extends Panel {
            static config = {className: 'GO.pkgtest.shipfolder.view.ShipDetail'}
        }
        Neo.setupClass(BoatDetail);
        Neo.setupClass(ShipDetail);
        ModuleRegistry.register({name: 'emptystatetest', icon: 'sailing'});
        // registered under another name than its folder, next to a module named like the package
        ModuleRegistry.register({package: 'pkgtest', module: 'shipfolder', name: 'shiptest', icon: 'anchor'});
        ModuleRegistry.register({name: 'pkgtest', icon: 'block'});

        const empty = (cls, config) => {
            const {vdom} = Neo.create(cls, {appName: 'test', ...config}).getReference('empty');
            return [vdom.cn[0].text, vdom.cn[1].text]
        };

        try {
            assert.deepEqual(empty(BoatDetail), ['sailing', 'Select an item to see its details']);
            assert.equal(empty(ShipDetail)[0], 'anchor');
            assert.deepEqual(empty(BoatDetail, {emptyIcon: 'anchor', emptyText: 'Pick a boat'}), ['anchor', 'Pick a boat']);
            // GO.detail.Panel itself: no module
            assert.equal(empty(Panel)[0], 'description');
        } finally {
            ModuleRegistry.unregister('emptystatetest');
            ModuleRegistry.unregister('shiptest');
            ModuleRegistry.unregister('pkgtest')
        }
    });

    it('enables edit and delete by permission level and points the cards to the record', () => {
        const panel = fakePanel(),
              {refs} = panel;

        panel.setRecord({id: 5, name: 'Read only', permissionLevel: 10});
        assert.equal(refs.editButton.disabled, true);
        assert.equal(refs.moreButton.disabled, false);
        assert.equal(refs.moreButton.deleteDisabled, true);
        assert.equal(refs.comments.hidden, false);
        assert.deepEqual(refs.comments.current, {entity: 'Note', entityId: '5', record: panel.record});
        assert.equal(refs.linkBrowseButton.target.entityId, '5');

        panel.setRecord({id: 5, name: 'Writable', permissionLevel: 50});
        assert.equal(refs.editButton.disabled, false);
        assert.equal(refs.moreButton.deleteDisabled, false);
        // same record: the card keeps its content, gets the new record
        assert.equal(refs.comments.current.record.name, 'Writable');

        panel.setRecord(null);
        assert.equal(refs.editButton.disabled, true);
        assert.equal(refs.moreButton.disabled, true);
        assert.equal(refs.comments.hidden, true);
        assert.equal(refs.comments.current, null);
        assert.equal(refs.customFields.current, null);
        assert.deepEqual(panel.rendered.map(r => r?.name ?? null), ['Read only', 'Writable', null]);
    });

    it('reloads a card of the same record whose folder changed (files card after checkModelFolder)', () => {
        const panel = fakePanel(),
              files = panel.refs.comments;
        let reloads = 0;

        files.folderId      = null;
        // FilesPanel's own check
        files.folderChanged = record => FilesPanel.prototype.folderChanged.call(files, record);
        files.reload        = () => reloads++;

        panel.setRecord({id: 5, permissionLevel: 50});
        panel.setRecord({id: 5, permissionLevel: 50});
        assert.equal(reloads, 0);
        panel.setRecord({id: 5, permissionLevel: 50, filesFolderId: 12});
        assert.equal(reloads, 1);
        assert.equal(files.current.record.filesFolderId, 12)
    });

    it('takes the entity per record (getEntityName()): another entity of the same id repoints the cards, none hides them', () => {
        const panel = fakePanel({
                  getEntityName       : record => /^\d+$/.test(String(record.id)) ? record.type : null,
                  getCustomFieldValues: record => record.customFields ? record : {customFields: {}}
              }),
              {refs} = panel;

        panel.setRecord({id: 5, type: 'File', customFields: {a: 1}});
        assert.deepEqual(refs.comments.current, {entity: 'File', entityId: '5', record: panel.record});
        assert.deepEqual(refs.customFields.current.record, panel.record);
        assert.deepEqual(refs.linkBrowseButton.target, {entity: 'File', entityId: '5'});

        panel.setRecord({id: 5, type: 'Folder'});
        assert.equal(refs.comments.current.entity, 'Folder');
        assert.deepEqual(refs.customFields.current.record, {customFields: {}});
        assert.deepEqual(refs.linkBrowseButton.target, {entity: 'Folder', entityId: '5'});

        // a virtual folder: shown, but no links and no cards
        panel.setRecord({id: 'shared', type: 'Folder'});
        assert.equal(panel.record.id, 'shared');
        assert.equal(refs.comments.hidden, true);
        assert.equal(refs.comments.current, null);
        assert.equal(refs.linkBrowseButton.target, null);
        assert.equal(panel.cls.has('go-detail-no-record'), false)
    });

    it('skips an item config in `cards` (the entity own card) when pointing the cards', () => {
        const panel = fakePanel({cards: ['customFields', {reference: 'own'}, 'comments']});

        panel.setRecord({id: 3, permissionLevel: 50});
        assert.equal(panel.refs.comments.current.entityId, '3')
    });

    it('load() gets the record from fetchRecord()', async () => {
        const panel = fakePanel({entityName: null, fetchRecord: async id => ({id, name: 'Device ' + id})});

        assert.deepEqual(await panel.load(7), {id: '7', name: 'Device 7'});
        assert.equal(panel.record.name, 'Device 7');
        assert.equal(panel.refs.comments.current, null)
    });

    it('lets a subclass refuse edit', () => {
        const panel = fakePanel({canEdit: () => false});

        panel.setRecord({id: 1, permissionLevel: 50});
        assert.equal(panel.refs.editButton.disabled, true);
    });

    it('loads by id, shows "Not found" for a missing record, a later load wins', async () => {
        let resolvers = [];

        client.get = (entity, ids) => new Promise(resolve => resolvers.push(() => resolve(ids[0] === '404' ? [] : [{id: ids[0], name: 'N' + ids[0]}])));

        const panel = fakePanel(),
              first = panel.load(1),
              last  = panel.load('2');

        resolvers[1]();
        assert.equal((await last).name, 'N2');
        resolvers[0]();
        assert.equal(await first, null);
        assert.equal(panel.record.name, 'N2');
        assert.equal(panel.requestedId, '2');
        assert.equal(panel.refs.notFound.hidden, true);

        const missing = panel.load(404);

        // the old record is cleared while the other one loads
        assert.equal(panel.record, null);
        resolvers[2]();
        assert.equal(await missing, null);
        assert.equal(panel.refs.notFound.hidden, false);
    });

    it('setRecord() cancels a pending load and stops reloading by id', async () => {
        let resolve;

        client.get = () => new Promise(r => resolve = () => r([{id: '1', name: 'loaded'}]));

        const panel   = fakePanel(),
              pending = panel.load(1);

        panel.setRecord({id: '7', name: 'from host'});
        resolve();
        await pending;
        assert.equal(panel.record.name, 'from host');
        assert.equal(panel.requestedId, null);
    });

    it('offers Download PDF only when getDownloadUrl() is overridden', () => {
        const ids = panel => panel.createMoreMenu().map(item => item.id || 'sep');

        assert.deepEqual(ids(fakePanel()), ['print', 'sep', 'delete']);
        assert.deepEqual(ids(fakePanel({getDownloadUrl: () => 'x.pdf'})), ['print', 'download', 'sep', 'delete']);
    });

    it('offers Copy link only with copyLink and copies the URL of the record', async () => {
        const ids    = panel => panel.createMoreMenu().map(item => item.id || 'sep'),
              main   = Neo.Main,
              toast  = Neo.toast,
              writes = [],
              toasts = [],
              // goUrl() resolves against the page; node has no location
              noLocation = !globalThis.location;

        assert.deepEqual(ids(fakePanel({copyLink: true})), ['print', 'copyLink', 'sep', 'delete']);

        noLocation && (globalThis.location = new URL('http://localhost/views/neo/'));

        Neo.Main  = {importAddon: async () => true};
        Neo.toast = ({msg}) => toasts.push(msg);
        Neo.ns('GO.main.addon', true).ClipboardWriter = {writeText: async data => (writes.push(data), true)};

        try {
            const panel = fakePanel({copyLink: true, windowId: 'w1', getRoute: record => 'notes/note/' + record.id});

            await panel.onCopyLink();
            assert.equal(writes.length, 0, 'no record, nothing copied');

            panel.setRecord({id: 5, permissionLevel: 10});
            await panel.onCopyLink();
            assert.equal(writes.length, 1);
            assert.equal(writes[0].windowId, 'w1');
            assert.match(writes[0].text, /^https?:\/\/[^#?]+\?webclient=neo#notes\/note\/5$/);
            assert.deepEqual(toasts, ['Link copied to clipboard']);
            assert.equal(panel.refs.moreButton.copyLinkDisabled, false);

            const unroutable = fakePanel({copyLink: true, getRoute: () => null});

            unroutable.setRecord({id: 6, permissionLevel: 10});
            assert.equal(unroutable.refs.moreButton.copyLinkDisabled, true, 'no route, item disabled');
        } finally {
            Neo.Main  = main;
            Neo.toast = toast;
            delete Neo.ns('GO.main.addon').ClipboardWriter;
            noLocation && delete globalThis.location
        }
    });

    it('fires edit and delete for the host', () => {
        const panel = fakePanel();

        panel.onEdit();
        assert.equal(panel.fired.length, 0);

        panel.setRecord({id: 3, permissionLevel: 50});
        panel.onEdit();
        panel.onDelete();
        assert.deepEqual(panel.fired.map(e => e.name), ['edit', 'delete']);
        assert.equal(panel.fired[1].data.record.id, 3);
    });

    it('showRecord() reports a newly shown item to activeItem, not on a reload (buffer, resend, business/mcp: activeItem.test.mjs)', () => {
        const calls = [], set = activeItem.set;
        activeItem.set = async (...args) => (calls.push(args), true);

        try {
            const panel = fakePanel();

            panel.setRecord({id: 9, name: 'First', permissionLevel: 50});
            panel.setRecord({id: 9, name: 'First, reloaded', permissionLevel: 50});
            panel.setRecord({id: 10, title: 'Second', permissionLevel: 50});
            // emptied, then the same item again: reported again
            panel.setRecord(null);
            panel.setRecord({id: 10, title: 'Second', permissionLevel: 50});
            assert.deepEqual(calls, [['Note', '9', 'First'], ['Note', '10', 'Second'], ['Note', '10', 'Second']]);
        } finally {
            activeItem.set = set
        }
    });

    it('showRecord() reports the same item again after a failed report and after activeItem.resendAfter', async () => {
        let calls = 0, ok = false;
        const set = activeItem.set;
        activeItem.set = async () => (calls++, ok);

        try {
            const panel = fakePanel();

            panel.setRecord({id: 9, name: 'First', permissionLevel: 50});
            await new Promise(r => setTimeout(r, 0));
            ok = true;
            panel.setRecord({id: 9, name: 'First', permissionLevel: 50});
            await new Promise(r => setTimeout(r, 0));
            panel.setRecord({id: 9, name: 'First', permissionLevel: 50});
            assert.equal(calls, 2, 'retried once after the failure, then a reload');

            panel.activeItemTime -= activeItem.resendAfter;
            panel.setRecord({id: 9, name: 'First', permissionLevel: 50});
            assert.equal(calls, 3, 'again after resendAfter');
        } finally {
            activeItem.set = set
        }
    });

        it('deleteRecord() confirms, destroys and empties the detail', async () => {
        const destroyed = [];
        let answer = false;

        ConfirmDialog.ask = async () => answer;
        client.call       = async (method, {destroy}) => {
            method.endsWith('/set') && destroyed.push({entity: method.replace('/set', ''), destroy});
            return {destroyed: destroy}
        };

        const panel = fakePanel();

        panel.setRecord({id: 9, name: 'Gone', permissionLevel: 50});
        assert.equal(await panel.deleteRecord(), false);
        assert.equal(panel.record.id, 9);

        answer = true;
        assert.equal(await panel.deleteRecord(), true);
        assert.deepEqual(destroyed, [{entity: 'Note', destroy: [9]}]);
        assert.equal(panel.record, null);
        assert.deepEqual(panel.fired.map(e => e.name), ['deleted']);
    });
});

describe('GO.detail.Panel push reload', () => {
    const get = client.get;

    afterEach(() => client.get = get);

    it('reloads a record loaded by id on a change of its entity, not after setRecord() or destroy()', async () => {
        let gets = 0;

        client.get = async (entity, ids) => {
            gets++;
            return [{id: ids[0], name: 'N' + ids[0], permissionLevel: 50}]
        };

        const panel = Neo.create(Panel, {appName: 'test', entityName: 'Note'}),
              push  = async entity => {
                  client.fire('stateChange', {changed: [entity]});
                  await new Promise(resolve => setTimeout(resolve, 0))
              };

        await panel.load(1);
        assert.equal(gets, 1);

        await push('Note');
        assert.equal(gets, 2);

        await push('Task');
        assert.equal(gets, 2);

        panel.setRecord({id: '2', name: 'from host'});
        await push('Note');
        assert.equal(gets, 2);
        assert.equal((await panel.reload()).name, 'from host');

        await panel.load(3);
        panel.destroy();
        await push('Note');
        assert.equal(gets, 3);
    });
});

describe('GO.detail.Panel record destroyed elsewhere', () => {
    const get = client.get;

    afterEach(() => client.get = get);

    /**
     * A detail loaded by id (or filled by setRecord(): a grid selection) whose next fetch finds nothing,
     * inside a stand-in ModulePanel (or none)
     */
    async function gonePanel(host, {bySelection = false} = {}) {
        let gone = false;

        client.get = async (entity, ids) => gone ? [] : [{id: ids[0], name: 'N', permissionLevel: 50}];

        const panel = Neo.create(Panel, {appName: 'test', entityName: 'Note'});

        panel.up = config => config?.isModulePanel ? host : null;
        bySelection ? panel.setRecord({id: '5', name: 'N', permissionLevel: 50}) : await panel.load(5);
        gone = true;
        return panel
    }

    const leavingHost = (left, answer = true) => ({
        async leaveDeletedRecords(entity, ids) {
            left.push([entity, ids]);
            return answer
        }
    });

    it('a push reload hands the gone record to the ModulePanel', async () => {
        const left  = [],
              panel = await gonePanel(leavingHost(left));

        client.fire('stateChange', {changed: ['Note']});
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(left, [['Note', ['5']]]);
        panel.destroy()
    });

    it('a grid reload without the selected row (ModulePanel fetchIntoDetail()) hands it over too', async () => {
        const left  = [],
              panel = await gonePanel(leavingHost(left), {bySelection: true});

        await panel.load('5');
        assert.deepEqual(left, [['Note', ['5']]]);
        panel.destroy()
    });

    it('empties the detail outside a ModulePanel or when the ModulePanel declines (hash moved on)', async () => {
        for (const host of [null, leavingHost([], false)]) {
            const panel = await gonePanel(host);

            await panel.reload();
            assert.equal(panel.requestedId, null);
            assert.equal(panel.record, null);
            assert.equal(panel.getReference('notFound').hidden, true);
            panel.destroy()
        }
    });

    it('keeps "Not found" for a deep link that never showed; a failed request keeps the record', async () => {
        const left  = [],
              panel = Neo.create(Panel, {appName: 'test', entityName: 'Note'});

        panel.up = () => leavingHost(left);
        client.get = async () => [];
        await panel.load(7);
        await panel.reload();
        assert.equal(panel.requestedId, '7');
        assert.equal(panel.getReference('notFound').hidden, false);

        client.get = async (entity, ids) => [{id: ids[0], name: 'N', permissionLevel: 50}];
        await panel.load(8);
        client.get = async () => {throw new Error('offline')};
        const error = console.error;
        console.error = () => {};
        try {
            await panel.reload();
        } finally {
            console.error = error
        }
        assert.equal(panel.record.id, '8');
        assert.deepEqual(left, []);
        panel.destroy()
    });

    it('a second push while the ModulePanel still checks the route of the first does not stick on "Not found"', async () => {
        let answer;
        const host  = {leaveDeletedRecords: () => new Promise(resolve => answer = resolve)},
              panel = await gonePanel(host);

        const first  = panel.reload();
        await new Promise(resolve => setTimeout(resolve, 0));
        const decline = answer,
              second  = panel.reload();
        await new Promise(resolve => setTimeout(resolve, 0));
        decline(false);
        answer(false);
        await Promise.all([first, second]);
        assert.equal(panel.requestedId, null);
        assert.equal(panel.getReference('notFound').hidden, true);
        panel.destroy()
    });

    it('a stale push reload of A that ends after the user went to B and back to A does not leave A', async () => {
        const left  = [],
              panel = await gonePanel(leavingHost(left));
        let release;

        client.get = () => new Promise(resolve => release = resolve);
        const stale = panel.reload(),
              first = release;

        client.get = async (entity, ids) => ids[0] === '6' ? [{id: '6', name: 'B', permissionLevel: 50}] : [];
        await panel.load(6);
        // A again (a deep link): it never showed in this load, "Not found" stays
        await panel.load(5);
        first([]);
        await stale;
        assert.deepEqual(left, []);
        assert.equal(panel.requestedId, '5');
        assert.equal(panel.getReference('notFound').hidden, false);
        panel.destroy()
    });
});

describe('GO.detail.Panel ⋮ menu rebuilt on open', () => {
    /**
     * A stand-in for the ⋮ button: setting `menu` builds a hidden list right away
     */
    function fakeMore() {
        return {
            menuList: null, menuListReady: null, deleteDisabled: null,
            set menu(items) {
                this.menuList       = {hidden: true, items};
                this.menuListReady  = Promise.resolve();
                this.deleteDisabled = null
            },
            setMenuItemDisabled(id, disabled) {id === 'delete' && (this.deleteDisabled = disabled)}
        }
    }

    function deferred() {
        let resolve;
        const promise = new Promise(r => resolve = r);
        return {promise, resolve}
    }

    const tick = () => new Promise(resolve => setTimeout(resolve, 0));

    it('shows "Loading..." and then the items for the shown record', async () => {
        const answer = deferred(),
              asked  = [],
              panel  = fakePanel({loadMoreMenu: (record, items) => {asked.push({record, items}); return answer.promise}});

        panel.refs.moreButton = fakeMore();
        panel.setRecord({id: 1, permissionLevel: 10});

        const open = panel.rebuildMoreMenu(),
              more = panel.refs.moreButton;

        await tick();
        assert.deepEqual(more.menuList.items.map(i => i.id), ['loading']);
        assert.equal(more.menuList.hidden, false);
        assert.equal(asked[0].record.id, 1);
        assert.deepEqual(asked[0].items.map(i => i.id || 'sep'), ['print', 'sep', 'delete']);

        answer.resolve([...asked[0].items, {id: 'query', text: 'Query'}]);
        assert.equal(await open, true);
        assert.deepEqual(more.menuList.items.map(i => i.id || 'sep'), ['print', 'sep', 'delete', 'query']);
        assert.equal(more.deleteDisabled, true);
    });

    it('drops the answer for a record that is no longer shown', async () => {
        const answer = deferred(),
              panel  = fakePanel({loadMoreMenu: () => answer.promise});

        panel.refs.moreButton = fakeMore();
        panel.setRecord({id: 1});

        const open = panel.rebuildMoreMenu(),
              more = panel.refs.moreButton;

        await tick();
        panel.setRecord({id: 2});
        // another record closes the loading menu at once
        assert.equal(more.menuList.hidden, true);
        answer.resolve([{id: 'old'}]);
        assert.equal(await open, false);
        assert.deepEqual(more.menuList.items.map(i => i.id), ['loading']);
        assert.equal(more.menuList.hidden, true);
    });

    it('keeps the menu when the same record is set again while the items load, with the items and rights of the newer one', async () => {
        const answers = [deferred(), deferred()],
              asked   = [],
              panel   = fakePanel({loadMoreMenu: record => {asked.push(record); return answers[asked.length - 1].promise}});

        panel.refs.moreButton = fakeMore();
        panel.setRecord({id: 1, permissionLevel: 50});

        const open = panel.rebuildMoreMenu(),
              more = panel.refs.moreButton;

        await tick();
        // the list's row: the id as a string, other rights
        panel.setRecord({id: '1', permissionLevel: 10});
        assert.equal(more.menuList.hidden, false);
        answers[0].resolve([{id: 'first'}, {id: 'delete'}]);
        await tick();
        assert.deepEqual(more.menuList.items.map(i => i.id), ['loading']);
        answers[1].resolve([{id: 'second'}, {id: 'delete'}]);

        assert.equal(await open, true);
        assert.deepEqual(asked.map(r => r.permissionLevel), [50, 10]);
        assert.deepEqual(more.menuList.items.map(i => i.id), ['second', 'delete']);
        assert.equal(more.deleteDisabled, true);

        // set again once more after the menu was built
        panel.setRecord({id: 1, permissionLevel: 50});
        assert.equal(more.deleteDisabled, false);
    });

    it('asks again when the same record is set while the final list is built, not after a null answer', async () => {
        const asked = [];
        let answer = record => [{id: record.name}];
        const panel = fakePanel({loadMoreMenu: record => {asked.push(record.name); return answer(record)}}),
              more  = panel.refs.moreButton = fakeMore(),
              sync  = panel.syncMoreMenu;

        panel.setRecord({id: 1, name: 'a'});
        // called right after the final list is set
        panel.syncMoreMenu = record => {
            panel.syncMoreMenu = sync;
            sync.call(panel, record);
            panel.setRecord({id: 1, name: 'b'})
        };
        assert.equal(await panel.rebuildMoreMenu(), true);
        assert.deepEqual(asked, ['a', 'b']);
        assert.deepEqual(more.menuList.items.map(i => i.id), ['b']);

        // null: superseded by another menu of the host
        answer = () => (panel.setRecord({id: 1, name: 'c'}), null);
        assert.equal(await panel.rebuildMoreMenu(), false);
        assert.deepEqual(asked, ['a', 'b', 'b'])
    });

    it('a menu closed while loading stays closed when the same record is set again, without asking for its items', async () => {
        const answer = deferred();
        let asked = 0;
        const panel = fakePanel({loadMoreMenu: () => (asked++, answer.promise)});

        panel.refs.moreButton = fakeMore();
        panel.setRecord({id: 1});

        const open = panel.rebuildMoreMenu();

        await tick();
        panel.refs.moreButton.menuList.hidden = true;
        panel.setRecord({id: 1});
        answer.resolve([{id: 'late'}]);
        assert.equal(await open, false);
        assert.equal(asked, 1);
        assert.equal(panel.refs.moreButton.menuList.hidden, true);
    });

    it('drops the menu when the record comes back after another one', async () => {
        const answer = deferred(),
              panel  = fakePanel({loadMoreMenu: () => answer.promise}),
              record = {id: 1};

        panel.refs.moreButton = fakeMore();
        panel.setRecord(record);

        const open = panel.rebuildMoreMenu();

        await tick();
        panel.setRecord({id: 2});
        panel.setRecord(record);
        answer.resolve([{id: 'old'}]);
        assert.equal(await open, false);
        assert.equal(panel.refs.moreButton.menuList.hidden, true);
    });

    it('keeps the menu closed when it was closed while loading or the hook failed', async () => {
        const answer = deferred(),
              panel  = fakePanel({loadMoreMenu: () => answer.promise});

        panel.refs.moreButton = fakeMore();
        panel.setRecord({id: 1});

        const open = panel.rebuildMoreMenu();

        await tick();
        panel.refs.moreButton.menuList.hidden = true;
        answer.resolve([{id: 'late'}]);
        assert.equal(await open, false);
        assert.deepEqual(panel.refs.moreButton.menuList.items.map(i => i.id), ['loading']);

        assert.equal(await fakePanel({record: null}).rebuildMoreMenu(), false);
    });

    it('the button runs beforeShowMenu() only when its menu opens and stays closed on false', async () => {
        let calls = 0, toggled = 0, answer = false;

        const button = {
            menuList      : {hidden: true},
            beforeShowMenu: () => (calls++, answer),
            toggleMenu    : Button.prototype.toggleMenu
        };

        // super.toggleMenu() is neo's: count it instead
        const neoToggle = Object.getPrototypeOf(Button.prototype).toggleMenu;
        Object.getPrototypeOf(Button.prototype).toggleMenu = async () => toggled++;

        try {
            await button.toggleMenu();
            assert.deepEqual([calls, toggled], [1, 0]);

            answer = true;
            await button.toggleMenu();
            assert.deepEqual([calls, toggled], [2, 1]);

            button.menuList.hidden = false;
            await button.toggleMenu();
            assert.deepEqual([calls, toggled], [2, 2]);

            // a second click while the hook runs does not start it again
            let release;
            button.menuList.hidden = true;
            answer = new Promise(resolve => release = resolve);
            const first = button.toggleMenu();
            await button.toggleMenu();
            release(true);
            await first;
            assert.deepEqual([calls, toggled], [3, 3]);
        } finally {
            Object.getPrototypeOf(Button.prototype).toggleMenu = neoToggle
        }
    });

    it('closes an open rebuilt menu when another record shows', () => {
        const panel = fakePanel({loadMoreMenu: (record, items) => items});

        panel.refs.moreButton = fakeMore();
        panel.setRecord({id: 1});
        panel.refs.moreButton.menuList = {hidden: false};
        panel.setRecord({id: 1, name: 'reloaded'});
        assert.equal(panel.refs.moreButton.menuList.hidden, false);
        panel.setRecord({id: 2});
        assert.equal(panel.refs.moreButton.menuList.hidden, true);
    });

    it('existing detail panels keep a static menu', () => {
        const panel = Neo.create(Panel, {appName: 'test'});

        assert.equal(panel.getReference('moreButton').beforeShowMenu, null);
        panel.destroy();
    });
});
