// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {linkType, linkTypeOptions, linkFilterEntities, fileLinkTypeOptions} = await import('../src/links/linkTypes.mjs'),
      {getType, registerType}   = await import('../src/customfields/types.mjs'),
      {customFieldFilter}       = await import('../src/filter/filterTypes.mjs'),
      {default: EntityGrid, matchesEntities} = await import('../src/links/EntityGrid.mjs'),
      {default: CreateLinkWindow} = await import('../src/links/CreateLinkWindow.mjs'),
      {default: LinkBrowser}    = await import('../src/links/LinkBrowser.mjs'),
      {detailViewLoader}        = await import('../src/links/LinkDetailWindow.mjs'),
      {createLinks, renderLinks, onLinkListClick} = await import('../src/links/links.mjs');
const {default: MenuList} = await import('../src/menu/List.mjs');
const {default: AddLinkButton} = await import('../src/links/AddLinkButton.mjs');

describe('links: types, detail views, create and render', () => {
    let user, session, call;

    let queryGet;

    before(() => { user = client.user; session = client.session; call = client.call; queryGet = client.queryGet });
    afterEach(() => { client.user = user; client.session = session; client.call = call; client.queryGet = queryGet; ModuleRegistry.unregister('linktest') });

    const as = capabilities => { client.user = {id: 9, isAdmin: false}; client.session = {capabilities} };

    it('linkTypeOptions() offers the types of the modules the user has, contacts and organizations apart', () => {
        as({'go:core:core': {}, 'go:community:addressbook': {}, 'go:community:notes': {}});

        const ids = linkTypeOptions().map(o => o.id);

        assert.deepEqual([...ids].sort(), ['Contact,isContact', 'Contact,isOrganization', 'Note']);
        assert.deepEqual(linkTypeOptions().find(o => o.id === 'Contact,isOrganization'),
            {id: 'Contact,isOrganization', entity: 'Contact', filter: 'isOrganization', title: 'Organization', icon: 'business'})
    });

    it('modules register link types: shown for everyone, offered only to users with the module', () => {
        ModuleRegistry.register({name: 'linktest', package: 'test', capability: 'go:test:linktest', linkTypes: {
            LinkTest           : {title: 'Link test', icon: 'anchor'},
            'LinkTest,isBig'   : {title: 'Big link test', icon: 'sailing'}
        }});

        as({'go:core:core': {}});
        assert.deepEqual(linkType('LinkTest'), {title: 'Link test', icon: 'anchor'});
        assert.deepEqual(linkType('LinkTest', 'isBig'), {title: 'Big link test', icon: 'sailing'});
        assert.equal(linkTypeOptions().some(o => o.entity === 'LinkTest'), false);
        assert.equal(linkFilterEntities().some(o => o.entity === 'LinkTest'), false);

        as({'go:core:core': {}, 'go:test:linktest': {}});
        assert.deepEqual(linkTypeOptions().filter(o => o.entity === 'LinkTest').map(o => o.id), ['LinkTest']);
        assert.deepEqual(linkFilterEntities().filter(o => o.entity.startsWith('LinkTest')), [{entity: 'LinkTest', title: 'Link test'}])
    });

    it('ModuleRegistry.userRights() / isAvailable() read the module rights of the session', () => {
        as({'go:test:linktest': {mayRead: true, mayManage: false}});

        assert.deepEqual(ModuleRegistry.userRights('test', 'linktest'), {mayRead: true, mayManage: false});
        assert.equal(ModuleRegistry.isAvailable('test', 'linktest'), true);
        assert.equal(ModuleRegistry.isAvailable('test', 'linktest', 'mayManage'), false);
        assert.equal(ModuleRegistry.userRights('test', 'other'), null)
    });

    it('ModuleRegistry.isInstalled() reads installedModules, also without a right in the module', () => {
        client.session = {capabilities: {}, installedModules: ['go:sf:editorjs']};

        assert.equal(ModuleRegistry.isInstalled('sf', 'editorjs'), true);
        assert.equal(ModuleRegistry.isAvailable('sf', 'editorjs'), false);
        assert.equal(ModuleRegistry.isInstalled('sf', 'other'), false)
    });

    it('a module custom field type renders through getType() and gives its filter', () => {
        const field = {type: 'LinkTestField', databaseName: 'port', name: 'Port'};

        assert.equal(getType(field).readOnly, true);
        registerType('LinkTestField', {readOnly: false, filter: f => ({name: f.databaseName, title: f.name, type: 'entity', entity: 'LinkTest'})});

        assert.equal(getType(field).readOnly, false);
        assert.equal(typeof getType(field).detailHtml, 'function');
        assert.deepEqual(customFieldFilter(field), {name: 'port', title: 'Port', type: 'entity', entity: 'LinkTest'});
        assert.equal(customFieldFilter({type: 'Unknown', databaseName: 'x', name: 'X'}), null)
    });

    it('matchesEntities() passes everything without a filter and checks the Search filter when given', () => {
        assert.equal(matchesEntities([], 'Note', null), true);
        assert.equal(matchesEntities([{name: 'Note'}], 'Note', null), true);
        assert.equal(matchesEntities([{name: 'Note'}], 'Task', null), false);
        assert.equal(matchesEntities([{name: 'Contact', filter: 'isOrganization'}], 'Contact', 'isContact'), false);
        assert.equal(matchesEntities([{name: 'Contact', filter: 'isOrganization'}], 'Contact', 'isOrganization'), true)
    });

    it('detailViewLoader() finds the registered detail view of a module the user has, case-insensitive', () => {
        const load = () => Promise.resolve({default: class {}});

        ModuleRegistry.register({name: 'linktest', package: 'test', capability: 'go:test:linktest', detailViews: {LinkTest: load}});

        as({'go:core:core': {}});
        assert.equal(detailViewLoader('LinkTest'), null);

        as({'go:core:core': {}, 'go:test:linktest': {}});
        assert.equal(detailViewLoader('linktest'), load);
        assert.equal(detailViewLoader('Other'), null)
    });

    it('createLinks() sends the description only when one is given', async () => {
        const sent = [];

        client.call = async (method, args) => {
            sent.push(args.create);
            return {created: Object.fromEntries(Object.keys(args.create).map(k => [k, {id: 1}]))}
        };

        await createLinks('Note', 1, [{entity: 'Task', entityId: 2}], 'why');
        await createLinks('Note', 1, [{entity: 'Task', entityId: 2}]);

        assert.deepEqual(sent[0].link0, {fromEntity: 'Note', fromId: 1, toEntity: 'Task', toId: 2, description: 'why'});
        assert.equal('description' in sent[1].link0, false)
    });

    it('renderLinks() gives each row a "more" button; its menu has Edit link only on request', () => {
        const items = [{link: {id: 1, toEntity: 'Note', toId: 3, createdAt: '2026-01-01T00:00:00Z'}, to: {name: 'A'}}],
              html  = renderLinks(items, {id: 'card'});

        assert.ok(html.includes('<button type="button" class="go-icon go-link-more" id="card__more-0"'));
        assert.ok(html.includes('aria-label="More options"'));

        const showAt = MenuList.showAt,
              menus  = [];

        MenuList.showAt = config => {menus.push(config); return {}};

        try {
            const owner = {appName: 'test', windowId: 1},
                  path  = edit => [{id: 'card__more-0', cls: ['go-icon', 'go-link-more'], data: {edit: String(edit), unlink: 'true'}},
                      {cls: ['go-link'], data: {index: '0'}}];

            onLinkListClick(owner, items, path(false));
            onLinkListClick(owner, items, path(true));

            assert.equal(menus[0].target, 'card__more-0');
            assert.deepEqual(menus[0].items.map(item => item.text), ['Open', 'Unlink']);
            assert.deepEqual(menus[1].items.map(item => item.text), ['Open', 'Edit link', 'Unlink'])
        } finally {
            MenuList.showAt = showAt
        }
    }),

    it('AddLinkButton: disabled below write permission (ExtJS detail/AddButton), enabled for write or without a level', () => {
        const button  = {},
              enabled = (...args) => (AddLinkButton.prototype.setEntity.call(button, ...args), !button.disabled);

        assert.equal(enabled('Note', 1, {permissionLevel: 10}), false);
        assert.equal(enabled('Note', 1, {permission_level: 10}), false);
        assert.equal(enabled('Note', 1, {permissionLevel: 20}), false);
        assert.equal(enabled('Note', 1, {permissionLevel: null}), false);
        assert.equal(enabled('Note', 1, {permissionLevel: 30}), true);
        assert.equal(enabled('Note', 1, {permissionLevel: 50}), true);
        // GO.links.LinkBrowser passes no record: its entity was opened by the user, ExtJS enabled it too
        assert.equal(enabled('Note', 1), true);
        assert.equal(enabled(null, null, {permissionLevel: 50}), false)
    });

    it('AddLinkButton: "E-mail files" (after "E-mail") when the record has a files folder and the composer and files picker are there', () => {
        const showAt = MenuList.showAt,
              menus  = [],
              texts  = record => {
                  AddLinkButton.prototype.onClick.call({target: {entity: 'Note', entityId: 1, record}, getMenuItems: null, id: 'b', isRepeatClick: () => false});
                  return menus.pop().items.map(item => item.text)
              };

        MenuList.showAt = config => {menus.push(config); return {}};
        ModuleRegistry.register({name: 'linktest', package: 'test', capability: 'go:test:linktest',
            showComposer: () => {}, selectFiles: () => null});

        try {
            as({'go:core:core': {}, 'go:test:linktest': {}, 'go:legacy:savemailas': {}});
            assert.deepEqual(texts({filesFolderId: null}), ['Existing item', undefined, 'E-mail', 'E-mail files']);
            assert.deepEqual(texts({files_folder_id: 4}), ['Existing item', undefined, 'E-mail', 'E-mail files']);
            // an entity without files
            assert.deepEqual(texts({name: 'x'}), ['Existing item', undefined, 'E-mail']);
            // without savemailas: no "E-mail", the files still go out linked (autolink tags)
            as({'go:core:core': {}, 'go:test:linktest': {}});
            assert.deepEqual(texts({filesFolderId: 3}), ['Existing item', undefined, 'E-mail files']);
            as({'go:core:core': {}, 'go:test:linktest': {}, 'go:legacy:savemailas': {}});

            // no files module: no picker
            ModuleRegistry.unregister('linktest');
            ModuleRegistry.register({name: 'linktest', package: 'test', capability: 'go:test:linktest', showComposer: () => {}});
            assert.deepEqual(texts({filesFolderId: 3}), ['Existing item', undefined, 'E-mail'])
        } finally {
            MenuList.showAt = showAt
        }
    })
    it('fileLinkTypeOptions(): only the types whose entity supports files, plus File and Folder (ExtJS EntityGrid supportsFiles)', async () => {
        as({'go:core:core': {}, 'go:community:addressbook': {}, 'go:community:notes': {}, 'go:legacy:files': {}});
        client.queryGet = async entity => (assert.equal(entity, 'Module'), {list: [
            {name: 'notes', entities: {Note: {supportsFiles: true}, NoteBook: {supportsFiles: false}}},
            {name: 'addressbook', entities: {Contact: {supportsFiles: false}}}
        ]});

        assert.deepEqual((await fileLinkTypeOptions()).map(o => o.id).sort(), ['File', 'Folder', 'Note'])
    });

    it('CreateLinkWindow supportsFiles: no type checked searches the listed types, not every type', async () => {
        const queries = [],
              grid    = {typesLoaded: Promise.resolve(), getEntities: EntityGrid.prototype.getEntities,
                  store: {items: [{entity: 'Note', filter: null}, {entity: 'Folder', filter: null}]}, getCheckedIds: () => []},
              win     = {supportsFiles: true, entities: [], sort: {property: 'modifiedAt', isAscending: false}, isDestroyed: false,
                  getReference: name => name === 'entityGrid' ? grid : null, renderResults() { this.rendered = true }};

        client.queryGet = async (entity, args) => (queries.push(args.filter), {list: []});

        await CreateLinkWindow.prototype.search.call(win, '', true);
        assert.deepEqual(queries.pop(), {entities: [{name: 'Note'}, {name: 'Folder'}]});

        // no type with files: no results, no search over every type
        grid.store.items = [];
        win.rendered = false;
        await CreateLinkWindow.prototype.search.call(win, '', true);
        assert.equal(queries.length, 0);
        assert.equal(win.rendered, true);

        // a failed type load shows its error instead of "No items found"
        const results = {html: ''};

        grid.typesError = new Error('offline');
        win.getReference = name => name === 'entityGrid' ? grid : results;
        await CreateLinkWindow.prototype.search.call(win, '', true);
        assert.equal(queries.length, 0);
        assert.match(results.html, /offline/);

        // without supportsFiles none checked still means all types
        win.supportsFiles = false;
        await CreateLinkWindow.prototype.search.call(win, '', true);
        assert.deepEqual(queries.pop(), {})
    });

    it('onLinkListClick(): onRow handles a row click (LinkBrowser preview), the row then does not open', () => {
        const items  = [{link: {toEntity: 'LinkTest', toId: 5}, to: {name: 'A'}}],
              rows   = [],
              opened = [];

        onLinkListClick({}, items, [{cls: ['go-link'], data: {index: '0'}}], {onRow: item => (rows.push(item), true), onOpen: item => opened.push(item)});

        assert.deepEqual(rows, items);
        assert.deepEqual(opened, [])
    });

    it('LinkBrowser preview(): the detail view of the link in the pane, false without one (ExtJS getPreviewPanel())', async () => {
        const calls  = [],
              detail = {entityName: 'LinkTest', getReference: () => ({insert: () => calls.push('toolbar')}),
                  on: listeners => calls.push(Object.keys(listeners).join()), load: id => calls.push('load ' + id)},
              pane   = {hidden: true, removeAll: () => calls.push('removeAll'), add: config => (calls.push(config.module.name), detail)},
              owner  = {getReference: () => pane};
        class LinkTestDetail {}

        as({'go:core:core': {}, 'go:test:linktest': {}});
        assert.equal(LinkBrowser.prototype.preview.call(owner, {link: {toEntity: 'LinkTest', toId: 5}}), false);

        ModuleRegistry.register({name: 'linktest', package: 'test', capability: 'go:test:linktest', detailViews: {LinkTest: async () => ({default: LinkTestDetail})}});
        assert.equal(LinkBrowser.prototype.preview.call(owner, {link: {toEntity: 'LinkTest', toId: 5}}), true);
        await new Promise(resolve => setTimeout(resolve, 10));

        assert.deepEqual(calls, ['removeAll', 'LinkTestDetail', 'toolbar', 'edit,continue,delete,deleted', 'load 5']);
        assert.equal(pane.hidden, false)
    });
});
