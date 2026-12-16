// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Core options added for gaps the sf neo ports (bakalari, asterisk, drivelog) worked around.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';
import SelectionModel from '../node_modules/neo.mjs/src/selection/Model.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}            = await import('../src/jmap/Client.mjs'),
      {default: Grid}              = await import('../src/grid/GridPanel.mjs'),
      {default: ModulePanel}       = await import('../src/modules/ModulePanel.mjs'),
      {default: MenuList}          = await import('../src/menu/List.mjs'),
      {default: Card}              = await import('../src/detail/Card.mjs'),
      {default: TextList}          = await import('../src/list/TextList.mjs'),
      {default: CheckList}         = await import('../src/list/CheckList.mjs'),
      {default: SelectField}       = await import('../src/form/SelectField.mjs'),
      {default: AutocompleteField} = await import('../src/form/AutocompleteField.mjs'),
      {cellHtml, clickableCellListeners, tableHtml} = await import('../src/detail/cells.mjs');

describe('sf port gaps: GO.jmap.Client call() headers', () => {
    let fetchBefore, requests;

    beforeEach(() => {
        fetchBefore = globalThis.fetch;
        requests    = [];
        globalThis.fetch = async (url, init) => {
            const calls = JSON.parse(init.body);

            requests.push({headers: init.headers, methods: calls.map(c => c[0])});
            return {status: 200, ok: true, json: async () => calls.map(([method, , id]) => [method, {ok: method}, id])}
        }
    });

    afterEach(() => globalThis.fetch = fetchBefore);

    it('sends a call with headers in a request of its own, the others share one without them', async () => {
        const answers = await Promise.all([
            client.call('A/get'),
            client.call('Account/connect', {}, {headers: {'X-Secret': 'abc'}}),
            client.call('B/get')
        ]);

        assert.deepEqual(answers.map(a => a.ok), ['A/get', 'Account/connect', 'B/get']);
        assert.equal(requests.length, 2);

        const own    = requests.find(r => r.methods.includes('Account/connect')),
              shared = requests.find(r => r.methods.includes('A/get'));

        assert.deepEqual(own.methods, ['Account/connect']);
        assert.equal(own.headers['X-Secret'], 'abc');
        assert.equal(own.headers['Content-Type'], 'application/json');
        assert.deepEqual(shared.methods, ['A/get', 'B/get']);
        assert.equal('X-Secret' in shared.headers, false)
    });

    it('extra headers cannot replace the session headers', async () => {
        await client.call('A/get', {}, {headers: {'Content-Type': 'text/plain', 'content-type': 'text/plain', 'X-Other': '1'}});
        assert.deepEqual(requests[0].headers, {'X-Other': '1', 'Content-Type': 'application/json'})
    });
});

describe('sf port gaps: GO.grid.GridPanel groupRenderer records', () => {
    const proto   = Grid.prototype,
          records = [{id: 1, call: 'a'}, {id: 2, call: 'a'}, {id: 3, call: 'b'}];

    function host(groupRenderer) {
        const grid = {
            groupBy: 'call', groupRenderer, allColumns: [], rowHeight: 35, dp: 0.875,
            groupStarts: new Set(), sizedRows: new Map(), rowExtras: new Map(), summaryRows: new Map(),
            knownGroups: new Set(), collapsedGroups: new Set(), collapsedStarts: new Set(), hiddenRows: new Set(),
            body : {getRecordId: record => record.id},
            view : {rowGeometry: {}, bodies: [{}], createViewData() {grid.renders++}, setRowHeights() {}},
            store: {items: records, sorters: [{property: 'call'}]},
            renders: 0,
            hasSummaries: proto.hasSummaries,
            summaryData : proto.summaryData
        };

        return grid
    }

    it('gets every loaded record of the group', () => {
        const grid = host(({value, records}) => `${value}:${records.map(r => r.id).join(',')}`);

        proto.updateGroups.call(grid);
        assert.equal(proto.renderGroup.call(grid, records[0]), 'a:1,2');
        assert.equal(proto.renderGroup.call(grid, records[2]), 'b:3')
    });

    it('renders the headers again after an update that kept the groups', () => {
        const grid = host(({records}) => String(records.length));

        proto.updateGroups.call(grid);
        const renders = grid.renders;

        proto.updateGroups.call(grid);
        assert.equal(grid.renders, renders + 1)
    });

    it('a grid without groupRenderer does not render again for nothing', () => {
        const grid = host(null);

        proto.updateGroups.call(grid);
        const renders = grid.renders;

        proto.updateGroups.call(grid);
        assert.equal(grid.renders, renders)
    });
});

describe('sf port gaps: GO.modules.ModulePanel centerWidth', () => {
    it('sizes the center in dp, 500 by default', () => {
        const widths = [500, 900].map(centerWidth => {
            const panel = Neo.create(ModulePanel, {appName: 'test', ...centerWidth !== 500 ? {centerWidth} : {}}),
                  width = panel.items.find(item => item.cls?.includes('go-center')).width;

            panel.destroy();
            return width
        });

        assert.deepEqual(widths, ['50rem', '90rem'])
    });
});

describe('sf port gaps: GO.menu.List check items', () => {
    it('shows the state as a check box icon', () => {
        const menu = Neo.create(MenuList, {appName: 'test', items: [
            {text: 'Show archived', checked: true},
            {text: 'Show hidden', checked: false},
            {text: 'Edit', icon: 'edit'}
        ], selectionModel: {module: SelectionModel}});

        assert.deepEqual(menu.itemIcons, ['check_box', 'check_box_outline_blank', 'edit']);

        menu.destroy()
    });
});

describe('sf port gaps: GO.detail.Card items', () => {
    it('puts configured items into the body, after createBody()', () => {
        class TestCard extends Card {
            static config = {className: 'Test.SfGaps.Card'}

            createBody() {
                return [{ntype: 'component', reference: 'fromBody'}]
            }
        }

        Neo.setupClass(TestCard);

        const card = Neo.create(TestCard, {appName: 'test', title: 'Lines', items: [{ntype: 'component', reference: 'lines'}]}),
              refs = card.getReference('body').items.map(item => item.reference);

        assert.deepEqual(refs, ['fromBody', 'lines']);
        card.destroy()
    });

    it('header: false leaves out the title row, the body shows even when collapsed', () => {
        const card = Neo.create(Card, {appName: 'test', header: false, collapsed: true, items: [{ntype: 'component', reference: 'lines'}]}),
              head = card.items[0];

        assert.equal(head.cls.includes('go-detail-card-header'), true);
        assert.equal(head.hidden, true);
        assert.equal(card.getReference('body').hidden, false);
        // a later collapse (CustomFieldRelationGrid on its first load) would leave nothing to expand it
        card.setCollapsed(true, false);
        assert.equal(card.getReference('body').hidden, false);
        card.destroy();

        const titled = Neo.create(Card, {appName: 'test', title: 'Lines'});
        assert.equal(titled.items[0].hidden, false);
        titled.destroy()
    });

    it('keeps a component instance as it is', () => {
        const inner = Neo.ntype({ntype: 'component', appName: 'test'}),
              card  = Neo.create(Card, {appName: 'test', title: 'Lines', items: [inner]});

        assert.equal(card.getReference('body').items[0], inner);
        card.destroy()
    });
});

describe('sf port gaps: GO.list.TextList itemRenderer', () => {
    const record = {name: 'Octavia <A>', plate: '1AB 2345'},
          itemRenderer = r => `<b>${r.plate}</b>`;

    it('takes trusted HTML instead of the escaped text', () => {
        assert.equal(TextList.prototype.createItemContent.call({itemRenderer}, record), '<b>1AB 2345</b>');
        assert.equal(TextList.prototype.createItemContent.call({displayField: 'name'}, record), 'Octavia &lt;A&gt;')
    });

    it('also in a CheckList (GO.NavGrid listConfig)', () => {
        const content = CheckList.prototype.createItemContent.call({itemRenderer, displayField: 'name'}, record);
        assert.equal(content[1].html, '<b>1AB 2345</b>')
    });
});

describe('sf port gaps: GO.form.SelectField detail and badge', () => {
    let showAt, shown;

    beforeEach(() => {
        showAt = MenuList.showAt;
        MenuList.showAt = config => (shown = config, {on() {}, isDestroyed: false, destroy() {}})
    });

    afterEach(() => MenuList.showAt = showAt);

    it('passes them to the menu, whose items get a second line', async () => {
        const field = Neo.create(SelectField, {appName: 'test', value: 1, options: [
            {value: 1, text: 'Anna', detail: 'ZŠ Praha', badge: '3'},
            {value: 2, text: 'Petr'}
        ]});

        field.getDomRect = async () => ({width: 300});
        await field.showMenu();

        assert.ok(shown.cls.includes('go-menu-detail-below'));
        assert.deepEqual(shown.items.map(i => [i.detail, i.badge]), [['ZŠ Praha', '3'], [null, null]]);
        field.menu = null;
        field.destroy()
    });

    it('a plain option list keeps the one-line menu', async () => {
        const field = Neo.create(SelectField, {appName: 'test', options: [{value: 1, text: 'A'}]});

        field.getDomRect = async () => ({width: 300});
        await field.showMenu();
        assert.deepEqual(shown.cls, ['go-menu']);
        field.menu = null;
        field.destroy()
    });
});

describe('sf port gaps: GO.form.AutocompleteField forceSelection', () => {
    function field(config) {
        const f = Neo.create(AutocompleteField, {appName: 'test', name: 'origin', displayField: 'text', valueProperty: 'text', ...config});
        f.queries = 0;
        // no rendered input here
        f.syncInputValue = () => {};
        f.query = async () => (f.queries++, [{text: 'Praha'}]);
        return f
    }

    it('false: the typed text is the value and Enter keeps it', async () => {
        const f = field({forceSelection: false});

        f.onInput({value: 'Brno'});
        clearTimeout(f.bufferTimer);
        assert.equal(f.value, 'Brno');

        f.onKeyDown({key: 'Enter'});
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(f.value, 'Brno');
        assert.equal(f.queries, 0);
        assert.equal(await f.textOf('Ostrava'), 'Ostrava');
        f.destroy()
    });

    it('true (default): typing alone sets no value, Enter picks the first suggestion', async () => {
        const f = field({});

        f.onInput({value: 'Pra'});
        clearTimeout(f.bufferTimer);
        assert.equal(f.value ?? null, null);

        f.onKeyDown({key: 'Enter'});
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(f.value, 'Praha');
        f.destroy()
    });
});

describe('sf port gaps: detail cells', () => {
    it('a clickable cell is focusable; a button only without its own action button', () => {
        assert.match(cellHtml('s12 pad', null, 'Maths', {id: 7}), /data-id="7" tabindex="0" role="button"/);
        assert.match(cellHtml('s12 pad', null, 'File', {id: 8, action: {icon: 'download', name: 'download'}}), /data-id="8" tabindex="0">/)
    });

    it('clickableCellListeners: click and Enter on the cell, the action button by name; Space scrolls', () => {
        const calls   = [],
              [click, key] = clickableCellListeners(({id, action}) => calls.push([id, action])),
              // cellHtml() gives neither an id: both come as '' (Codex review)
              cell    = {id: '', cls: ['s12', 'go-cell-clickable'], data: {id: '7'}},
              button  = {id: '', cls: ['go-cell-action'], data: {action: 'download'}};

        click.click({path: [{cls: []}, cell]});
        click.click({path: [button, cell]});
        key.keydown({key: 'Enter', target: cell, path: [cell]});
        key.keydown({key: ' ', target: cell, path: [cell]});
        key.keydown({key: 'Enter', target: button, path: [button, cell]});  // the button's own click follows
        key.keydown({key: 'a', target: cell, path: [cell]});

        assert.deepEqual(calls, [['7', null], ['7', 'download'], ['7', null]])
    });

    it('tableHtml scroll wraps the table in a sideways scroller', () => {
        assert.match(tableHtml(['A'], [['1']], {scroll: true}), /^<div class="go-detail-table-scroll"><table class="go-detail-table">.*<\/table><\/div>$/);
        assert.match(tableHtml(['A'], [['1']]), /^<table/)
    });
});
