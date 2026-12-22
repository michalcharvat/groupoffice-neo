// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Core pieces of module CSS round 2 (docs/neo-core-components.md "Round 2 pieces", sf N2-N8, amd N1-N10)
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {statHtml, statsHtml}                   = await import('../src/Format.mjs'),
      {detailsHtml, itemListHtml, itemListListeners, commentHtml, clickableCellListeners} = await import('../src/detail/cells.mjs'),
      {default: CheckList}                    = await import('../src/list/CheckList.mjs'),
      {default: DatePicker}                   = await import('../src/component/DatePicker.mjs'),
      {default: Grid}                         = await import('../src/grid/GridPanel.mjs'),
      {default: Scheduler}                    = await import('../src/scheduler/Scheduler.mjs'),
      {default: IconButtonTrigger}            = await import('../src/form/IconButtonTrigger.mjs'),
      {default: TextField}                    = await import('../node_modules/neo.mjs/src/form/field/Text.mjs');

describe('core pieces of module CSS round 2', () => {
    const roots  = [],
          create = (module, config) => {
              const cmp = Neo.create(module, {appName: 'test', windowId: 1, ...config});
              roots.push(cmp);
              return cmp
          };

    afterEach(() => roots.splice(0).forEach(cmp => cmp.destroy()));

    it('statHtml: unit after the value, a toned note with its icon, fill; the old markup without options', () => {
        assert.equal(statHtml('98 %', 'Pass', {tone: 'success'}),
            '<span class="go-stat"><span class="go-stat-value go-success">98 %</span><span class="go-stat-label">Pass</span></span>');

        const html = statHtml('42', '', {unit: 'h<', note: '+12 %', noteTone: 'danger', noteIcon: 'trending_up', fill: true});

        assert.ok(html.startsWith('<span class="go-stat go-stat-fill"><span class="go-stat-value">42<span class="go-stat-unit">h&lt;</span></span>'));
        assert.ok(!html.includes('go-stat-label'), 'an empty label leaves its line out');
        assert.ok(html.includes('<span class="go-stat-note go-danger"><i class="go-icon" aria-hidden="true">trending_up</i>+12 %</span>'));
        assert.ok(statHtml('1', 'x', {noteTone: 'bogus', note: 'n'}).includes('<span class="go-stat-note">n</span>'))
    });

    it('statsHtml: tiles in a go-stat-row, falsy tiles left out, empty without tiles', () => {
        const html = statsHtml([{value: 3, label: 'Open'}, null, {value: 1, label: 'Overdue', tone: 'danger'}]);

        assert.ok(html.startsWith('<div class="go-stat-row"><span class="go-stat">'));
        assert.equal(html.match(/class="go-stat"/g).length, 2);
        assert.ok(html.includes('go-stat-value go-danger'));
        assert.equal(statsHtml([]), '');
        assert.equal(statsHtml(null), '')
    });

    it('itemListHtml: headings, lead / title / sub / trailing, escaped text and trusted {html}', () => {
        const html = itemListHtml([
            {heading: 'Today'},
            {lead: '09:00', title: '<b>Meet</b>', sub: {html: '<a href="#x">Room</a>'}, trailing: '1 Dec'},
            false
        ], {cls: 'go-item-list-plain'});

        assert.ok(html.startsWith('<ul class="go-item-list go-item-list-plain"><li class="go-item-list-heading">Today</li>'));
        assert.ok(html.includes('<span class="go-item-list-lead">09:00</span>'));
        assert.ok(html.includes('<span class="go-item-list-title">&lt;b&gt;Meet&lt;/b&gt;</span>'));
        assert.ok(html.includes('<span class="go-item-list-sub"><a href="#x">Room</a></span>'));
        assert.ok(html.includes('<span class="go-item-list-trailing">1 Dec</span>'));
        assert.ok(!html.includes('data-id'), 'a row without id is not clickable');
        assert.equal(itemListHtml([]), '')
    });

    it('itemListHtml colour: hex or a theme hue only, so data never reaches the style otherwise', () => {
        const style = color => /style="([^"]*)"/.exec(itemListHtml([{title: 'x', color}]))?.[1] ?? null;

        assert.equal(style('E53935'), '--go-item-color:#E53935');
        assert.equal(style('#abc'), '--go-item-color:#abc');
        assert.equal(style('purple'), '--go-item-color:var(--hue-purple)');
        assert.equal(style('red;background:url(x)'), null);
        assert.equal(style('notahue'), null);
        assert.ok(itemListHtml([{title: 'x', color: 'blue'}]).includes('go-item-list-colored'))
    });

    it('detailsHtml: a stripe for a hue or hex colour only; summary escaped, cls, data and open', () => {
        const head = color => detailsHtml('x', '', {color}).split('>')[0];

        assert.equal(head('purple'), '<details class="go-details go-details-colored" style="--go-item-color:var(--hue-purple)"');
        assert.equal(head('#E53935'), '<details class="go-details go-details-colored" style="--go-item-color:#E53935"');

        for (const color of [undefined, null, '', 'notahue', 'constructor', 'red;background:url(x)', '"><script>', {}]) {
            assert.equal(head(color), '<details class="go-details"', `no stripe for ${color}`)
        }

        assert.equal(detailsHtml('<b>', '<p>y</p>', {open: true, cls: 'my-cls', data: {section: 'a"b'}}),
            '<details class="go-details my-cls" data-section="a&quot;b" open><summary>&lt;b&gt;</summary><p>y</p></details>');
        assert.equal(detailsHtml({html: '<strong>T</strong>'}, null), '<details class="go-details"><summary><strong>T</strong></summary></details>')
    });

    it('itemListHtml clickable rows and actions: role button without an action, data attributes; listeners report both', () => {
        const html = itemListHtml([
            {id: 7, title: 'Mail', data: {accountId: 3, skip: null}, tooltip: 'Open "it"'},
            {id: 'e1', title: 'Event', action: {icon: 'open_in_new', title: 'Open', name: 'open'}}
        ]);

        assert.ok(html.includes('<li class="go-item-list-row go-item-list-link" data-id="7" tabindex="0" role="button" title="Open &quot;it&quot;" data-account-id="3">'));
        assert.ok(html.includes('data-id="e1" tabindex="0">'), 'a row with an action button is no button itself');
        assert.ok(html.includes('<button type="button" class="go-item-list-action" data-action="open" title="Open" aria-label="Open">'));

        const calls = [],
              [click, keydown] = itemListListeners(args => calls.push([args.id, args.action])),
              row    = {cls: ['go-item-list-row', 'go-item-list-link'], data: {id: 'e1'}},
              button = {cls: ['go-item-list-action'], data: {action: 'open'}};

        assert.equal(click.delegate, '.go-item-list-link');
        click.click({path: [{cls: ['go-icon']}, button, row]});
        click.click({path: [row]});
        keydown.keydown({path: [row], key: 'Enter'});
        keydown.keydown({path: [button, row], key: 'Enter'});
        assert.deepEqual(calls, [['e1', 'open'], ['e1', null], ['e1', null]]);
        // the detail cells keep their own classes
        assert.equal(clickableCellListeners(() => {})[0].delegate, '.go-cell-clickable')
    });

    it('commentHtml: own and tone classes, escaped meta text, sanitized message', () => {
        const html = commentHtml({own: true, avatar: '<span class="go-avatar"></span>', meta: 'Ann <x>',
            html: '<p>Hi</p><script>alert(1)</script><img src="x" onerror="alert(1)">', tone: 'success'});

        assert.ok(html.startsWith('<div class="go-comment go-comment-own go-comment-success"><span class="go-avatar"></span><div class="go-comment-body">'));
        assert.ok(html.includes('<div class="go-comment-meta">Ann &lt;x&gt;</div>'));
        assert.ok(html.includes('<p>Hi</p>'));
        assert.ok(!html.includes('<script') && !html.includes('onerror'));
        assert.equal(commentHtml({html: 'x', tone: 'bogus'}).startsWith('<div class="go-comment">'), true)
    });

    it('CheckList iconBefore: the icon before the name; after it by default', () => {
        const record = {name: 'Board', icon: 'dashboard'},
              order  = config => CheckList.prototype.createItemContent.call({displayField: 'name', iconField: 'icon', rowMenu: null, ...config}, record)
                  .map(node => node.cls.find(cls => cls.startsWith('go-check-list-') || cls === 'go-check'));

        assert.deepEqual(order({}), ['go-check', 'go-check-list-text', 'go-check-list-icon']);
        assert.deepEqual(order({iconBefore: true}), ['go-check', 'go-check-list-icon', 'go-check-list-text'])
    });

    it('DatePicker markedDays: marked days carry "marked" and follow a change', () => {
        const picker = create(DatePicker, {markedDays: ['2026-12-24']}),
              marked = () => picker.vdom.cn[1].cn.slice(1).flatMap(row => row.cn).filter(c => c.cls?.includes('marked')).map(c => c['data-date']);

        picker.update = () => {};
        picker.setValue(new Date(2026, 11, 1));
        assert.deepEqual(marked(), ['2026-12-24']);

        picker.markedDays = ['2026-12-01', '2026-12-31'];
        assert.deepEqual(marked(), ['2026-12-01', '2026-12-31'])
    });

    it('GridPanel rowColor: a hex colour tints the row (go-row-color, --go-row-color); no colour or no hex: none', () => {
        const grid = {allColumns: [], rowColor: record => record.color},
              row  = (color, cls = ['neo-grid-row']) => ({record: {color}, vdom: {cls: [...cls], style: {height: '35px'}}});

        const colored = row('E53935');
        Grid.prototype.decorateRowStyle.call(grid, colored);
        assert.deepEqual(colored.vdom.style, {height: '35px', '--go-row-color': '#E53935'});
        assert.ok(colored.vdom.cls.includes('go-row-color'));

        // a recycled row that showed a coloured record, and a value that is no hex colour
        for (const color of [null, 'red;x:y']) {
            const plain = row(color, ['neo-grid-row', 'go-row-color']);
            Grid.prototype.decorateRowStyle.call(grid, plain);
            assert.deepEqual(plain.vdom.style, {height: '35px'});
            assert.equal(plain.vdom.cls.includes('go-row-color'), false)
        }
    });

    it('Scheduler backgrounds: tone becomes a class, color only a hex', () => {
        const rows = Scheduler.mapBackgrounds([
            {resourceId: 'a', startDate: '2026-12-01T00:00:00Z', endDate: '2026-12-02T00:00:00Z', tone: 'warning', cls: 'own'},
            {resourceId: 'a', startDate: '2026-12-03T00:00:00Z', endDate: '2026-12-04T00:00:00Z', color: '#1E88E5', tone: 'bogus'},
            {resourceId: 'a', startDate: '2026-12-05T00:00:00Z', endDate: '2026-12-06T00:00:00Z', color: 'url(x)'}
        ], [{id: 'a'}]).get('a');

        assert.deepEqual(rows.map(band => band.cls), [['own', 'go-scheduler-background-warning'], [], []]);
        assert.deepEqual(rows.map(band => band.color), [null, '1E88E5', null])
    });

    it('IconButtonTrigger: the icon in data-icon, tipText as title and name, a handler function gets the field', () => {
        let got = null;
        const field   = create(TextField, {name: 'selector', triggers: [{module: IconButtonTrigger, type: 'pick', icon: 'touch_app', tipText: 'Pick', handler: f => got = f}]}),
              trigger = field.getTrigger('pick');

        assert.equal(trigger.vdom['data-icon'], 'touch_app');
        assert.equal(trigger.vdom.title, 'Pick');
        assert.equal(trigger.vdom['aria-label'], 'Pick');
        assert.ok(trigger.cls.includes('go-trigger-icon-button'));
        trigger.onTriggerClick({});
        assert.equal(got, field);
        assert.equal(trigger.vdom.role, 'button');
        assert.equal(trigger.vdom.tabIndex, 0);
        assert.equal(IconButtonTrigger.config.type, 'iconButton', 'not the decorative icon() trigger type');
    });
});
