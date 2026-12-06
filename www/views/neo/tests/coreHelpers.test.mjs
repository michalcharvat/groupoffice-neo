// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import SelectionModel from '../node_modules/neo.mjs/src/selection/Model.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}            = await import('../src/jmap/Client.mjs'),
      {telUrl, streetAddressUrl}   = await import('../src/util.mjs'),
      {parseEmail}                 = await import('../src/Mail.mjs'),
      {userDateToYmd, userTimeToHi} = await import('../src/DateUtil.mjs'),
      {entityLoader}               = await import('../src/tree/EntityLoader.mjs'),
      {default: StoreMenu}         = await import('../src/menu/StoreMenu.mjs'),
      {default: SearchPanel}       = await import('../src/systemsettings/SearchPanel.mjs');

describe('GO util links', () => {
    it('telUrl keeps digits and +', () => {
        assert.equal(telUrl('+31 (0)6-1234 5678'), 'tel:+31061234 5678'.replace(/ /g, ''))
    });

    it('streetAddressUrl picks the map by platform like ExtJS', () => {
        assert.equal(streetAddressUrl({city: 'Brno'}, 'Macintosh'), 'maps:q=Brno');
        const adr = {address: 'Main street 1', zipCode: '1234 AB', city: 'Den Bosch', country: 'NL'};

        assert.equal(streetAddressUrl(adr, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)'), 'maps:q=Main+street+1%2C+1234AB%2C+Den+Bosch%2C+NL');
        assert.equal(streetAddressUrl(adr, 'Mozilla/5.0 (Windows NT 10.0)'),
            'https://www.openstreetmap.org/search?query=Main+street+1%2C+1234AB%2C+Den+Bosch%2C+NL');
        assert.equal(streetAddressUrl(adr, 'Mozilla/5.0 (X11; Linux x86_64)'), 'geo:0,0?q=Main+street+1%2C+1234AB%2C+Den+Bosch%2C+NL')
    });
});

describe('GO legacy date and time texts', () => {
    it('userTimeToHi reads 24 and 12 hour times', () => {
        assert.equal(userTimeToHi('9:15'), '09:15');
        assert.equal(userTimeToHi('21:05'), '21:05');
        assert.equal(userTimeToHi('9:15 pm'), '21:15');
        assert.equal(userTimeToHi('12:00 AM'), '00:00');
        assert.equal(userTimeToHi('12:30pm'), '12:30');
        assert.equal(userTimeToHi('25:00'), null);
        assert.equal(userTimeToHi('9:75'), null);
        assert.equal(userTimeToHi('13:15 pm'), null);
        assert.equal(userTimeToHi('0:15 am'), null);
        assert.equal(userTimeToHi(''), null)
    });

    it('userDateToYmd follows the user format', () => {
        assert.equal(userDateToYmd('24-12-2026', 'd-m-Y'), '2026-12-24');
        assert.equal(userDateToYmd('12/24/2026', 'm/d/Y'), '2026-12-24')
    });
});

describe('GO parseEmail', () => {
    it('splits a list outside quotes and brackets', () => {
        assert.deepEqual(parseEmail('"Doe, John" <j@x.org>; a@b.c, Jane <jane@x.org>'), [
            {name: 'Doe, John', email: 'j@x.org'},
            {name: '', email: 'a@b.c'},
            {name: 'Jane', email: 'jane@x.org'}
        ]);
        assert.deepEqual(parseEmail(''), [])
    });
});

describe('GO.tree.EntityLoader', () => {
    let queryGet, calls;

    beforeEach(() => {
        queryGet = client.queryGet;
        calls    = [];
        client.queryGet = async (entity, args) => {
            calls.push({entity, ...args});
            return {list: [{id: 1, name: 'A <b>'}, {id: 2, name: 'B'}], total: 3, ids: [1, 2]}
        }
    });

    afterEach(() => client.queryGet = queryGet);

    it('makes prefixed nodes with the filter of the parent', async () => {
        const provider = entityLoader({entity: 'Folder', filter: parent => ({parentId: parent?.data.id ?? null}),
                  node: data => data.id === 2 ? {children: []} : {}}),
              nodes    = await provider({data: {id: 9}});

        assert.equal(calls[0].entity, 'Folder');
        assert.deepEqual(calls[0].filter, {parentId: 9});
        assert.deepEqual(nodes.map(n => [n.id, n.text, n.entity, n.children]), [['Folder-1', 'A <b>', 'Folder', undefined], ['Folder-2', 'B', 'Folder', []]])
    });

    it('pages with limit', async () => {
        const result = await entityLoader({entity: 'Folder', limit: 2})(null, {position: 0});

        assert.equal(calls[0].limit, 2);
        assert.equal(result.hasMore, true);
        assert.equal(result.nodes.length, 2)
    });

    it('pages by the query ids when /get leaves one out', async () => {
        client.queryGet = async () => ({list: [{id: 3, name: 'C'}], total: 4, ids: [3, 4]});
        const result = await entityLoader({entity: 'Folder', limit: 2})(null, {position: 2});

        assert.equal(result.consumed, 2);
        assert.equal(result.hasMore, false);
        assert.equal(result.nodes.length, 1)
    });
});

describe('GO.menu.StoreMenu', () => {
    it('makes an item per record with icons from itemConfig and fires recordClick', async () => {
        const menu = Neo.create(StoreMenu, {
            appName   : 'test',
            // the menu's own selection model needs a rendered view
            selectionModel: {module: SelectionModel},
            loader    : async () => [{id: 1, name: 'One'}, {id: 2, name: 'Two'}],
            itemConfig: record => ({icon: record.id === 1 ? 'star' : null})
        });

        assert.equal(menu.store.getCount(), 1); // "Loading..."

        let clicked = null;
        menu.on('recordClick', ({record}) => clicked = record);

        await menu.load();

        assert.deepEqual(menu.store.items.map(r => r.text), ['One', 'Two']);
        assert.deepEqual(menu.itemIcons, ['star', null]);

        menu.items[1].handler();
        assert.equal(clicked.id, 2);
        menu.destroy()
    });

    it('reload() during a load installs the records of the new load only', async () => {
        let answer = [[{id: 1, name: 'Old'}], [{id: 2, name: 'New'}]], resolvers = [];

        const menu = Neo.create(StoreMenu, {
            appName       : 'test',
            selectionModel: {module: SelectionModel},
            loader        : () => {const records = answer.shift(); return new Promise(resolve => resolvers.push(() => resolve(records)))}
        });

        const first = menu.load();
        menu.reload();
        const second = menu.load();

        resolvers[1]();
        await second;
        resolvers[0]();
        await first;

        assert.deepEqual(menu.store.items.map(r => r.text), ['New']);
        menu.destroy()
    });
});

describe('GO.systemsettings.SearchPanel', () => {
    it('keeps excluded entities without a checkbox and applies the changed checkboxes', () => {
        const panel = {loadedExcluded: ['Comment', 'Note']},
              data  = {search: {Note: true, File: false}, settings: {}};

        SearchPanel.prototype.onBeforeSave.call(panel, {data});

        assert.equal(data.search, undefined);
        assert.deepEqual(data.settings.searchExcludedEntities.sort(), ['Comment', 'File'])
    });

    it('sends nothing when no checkbox changed', () => {
        const data = {};

        SearchPanel.prototype.onBeforeSave.call({loadedExcluded: ['Note']}, {data});
        assert.deepEqual(data, {})
    });
});
