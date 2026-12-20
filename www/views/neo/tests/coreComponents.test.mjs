// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Core components that replace module styles (docs/neo-core-components.md, "Module style audits", batch 1)
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {cellHtml, tableHtml}           = await import('../src/detail/cells.mjs'),
      {statusHtml, dotHtml, swatchHtml, fillBarHtml, statHtml} = await import('../src/Format.mjs'),
      {fieldRow}                      = await import('../src/form/fieldRow.mjs'),
      {westFields}                    = await import('../src/modules/ModulePanel.mjs'),
      {default: Fieldset}             = await import('../src/form/fieldset.mjs'),
      {default: PropertyList}         = await import('../src/detail/PropertyList.mjs');

describe('core components from the module style audits', () => {
    const roots  = [],
          create = (module, config) => {
              const cmp = Neo.create(module, {appName: 'test', windowId: 1, ...config});
              roots.push(cmp);
              return cmp
          };

    afterEach(() => roots.splice(0).forEach(cmp => cmp.destroy()));

    let getComponent;
    before(() => {getComponent = Neo.getComponent; Neo.getComponent = id => Neo.manager.Component.get(id)});
    after(() => Neo.getComponent = getComponent);

    it('cellHtml: a {html, block} value is a <div> cell without the <span> (a table cannot sit in a <p>)', () => {
        assert.equal(cellHtml('s12 pad', 'Lines', {html: '<table></table>', block: true}),
            '<div class="s12 pad"><label>Lines</label><table></table></div>');
        assert.equal(cellHtml('s6 pad go-row-start', 'Port', 'Riga'),
            '<p class="s6 pad go-row-start"><label>Port</label><span>Riga</span></p>')
    });

    it('tableHtml: heads, rows with dividers, cell classes, escaping, totals', () => {
        assert.equal(tableHtml(['Date', {text: 'Amount', cls: 'r'}], [['1-1', {text: '<5>', cls: 'r'}], [{html: '<b>x</b>'}, 2]],
            {cls: 'labels', totals: ['Total', {text: 7, cls: 'r'}]}),
            '<table class="go-detail-table labels">'
            + '<thead><tr class="line"><th>Date</th><th class="r">Amount</th></tr></thead>'
            + '<tbody><tr class="line"><td>1-1</td><td class="r">&lt;5&gt;</td></tr>'
            + '<tr class="line"><td><b>x</b></td><td>2</td></tr>'
            + '<tr class="go-totals"><td>Total</td><td class="r">7</td></tr></tbody></table>');
        assert.equal(tableHtml(null, [['a']], {lines: false}),
            '<table class="go-detail-table"><tbody><tr><td>a</td></tr></tbody></table>');
        assert.equal(tableHtml([], [[{html: '<i>h</i>', cls: 'x" onclick="y'}]]),
            '<table class="go-detail-table"><tbody><tr class="line"><td class="x&quot; onclick=&quot;y"><i>h</i></td></tr></tbody></table>');
        // {text} escapes even an object that carries html (data from the server is never markup)
        assert.equal(tableHtml(null, [[{text: {html: '<img>'}}]]).includes('<img>'), false)
    });

    it('tableHtml: {cells, cls} rows and colspan cells', () => {
        assert.equal(tableHtml(['A', 'B'], [{cells: [{text: 'Note', colspan: 2}], cls: 'note" x'}, ['1', {text: '2', colspan: 1}]]),
            '<table class="go-detail-table"><thead><tr class="line"><th>A</th><th>B</th></tr></thead>'
            + '<tbody><tr class="line note&quot; x"><td colspan="2">Note</td></tr>'
            + '<tr class="line"><td>1</td><td>2</td></tr></tbody></table>');
        assert.equal(tableHtml(null, [{cells: ['a'], cls: 'b'}], {lines: false}),
            '<table class="go-detail-table"><tbody><tr class="b"><td>a</td></tr></tbody></table>');
        // a colspan that is no number renders none
        assert.equal(tableHtml(null, [[{text: 'a', colspan: '2" onclick="x'}]]).includes('onclick'), false)
    });

    it('statusHtml: tone class, chip, escaped text; unknown tones are neutral', () => {
        assert.equal(statusHtml('Expired', 'danger'), '<span class="go-danger">Expired</span>');
        assert.equal(statusHtml('<ok>', 'success', {chip: true}), '<span class="go-status go-success">&lt;ok&gt;</span>');
        assert.equal(statusHtml('x', 'bogus" onclick="y'), '<span class="go-status-neutral">x</span>')
    });

    it('fillBarHtml: clamped fill, a limit mark, tone and an accessible name', () => {
        assert.equal(fillBarHtml(42.5, {limit: 95, tone: 'warning', title: 'Fill "A"'}),
            '<span class="go-fill-bar go-warning" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="42.5" title="Fill &quot;A&quot;" aria-label="Fill &quot;A&quot;">'
            + '<span class="go-fill-bar-value" style="width:42.5%"></span><span class="go-fill-bar-limit" style="left:95%"></span></span>');
        // over 100 and unknown are clamped; no limit, no mark; an unknown tone takes the default colour
        assert.ok(fillBarHtml(130).includes('width:100%'));
        assert.ok(fillBarHtml(null).includes('width:0%'));
        assert.ok(!fillBarHtml(50).includes('go-fill-bar-limit'));
        assert.ok(fillBarHtml(50, {limit: 0}).includes('left:0%'));
        assert.ok(fillBarHtml(50, {tone: 'bogus" x="'}).startsWith('<span class="go-fill-bar" '))
    });

    it('fillBarHtml label: the bar and its escaped text on one line, none without a label', () => {
        const html = fillBarHtml(97, {tone: 'success', label: '97% <b>'});

        assert.ok(html.startsWith('<span class="go-fill-bar-line"><span class="go-fill-bar go-success" '));
        assert.ok(html.endsWith('<span class="go-fill-bar-label">97% &lt;b&gt;</span></span>'));
        assert.ok(fillBarHtml(0, {label: 0}).includes('go-fill-bar-label">0<'));
        assert.ok(!fillBarHtml(50, {label: ''}).includes('go-fill-bar-line'))
    });

    it('statHtml: value over its label, escaped, tone on the value', () => {
        assert.equal(statHtml('98 %', 'Pass <rate>', {tone: 'success'}),
            '<span class="go-stat"><span class="go-stat-value go-success">98 %</span><span class="go-stat-label">Pass &lt;rate&gt;</span></span>');
        assert.ok(statHtml(0, 'Reports').includes('<span class="go-stat-value">0</span>'));
        assert.ok(statHtml(null, 'x', {tone: 'bogus'}).includes('<span class="go-stat-value"></span>'))
    });

    it('dotHtml: tone class and an accessible name', () => {
        assert.equal(dotHtml('warning', 'Expires soon'),
            '<span class="go-dot go-warning" title="Expires soon" role="img" aria-label="Expires soon"></span>');
        assert.equal(dotHtml('neutral'), '<span class="go-dot"></span>')
    });

    it('swatchHtml: hex with or without #, anything else no style', () => {
        assert.equal(swatchHtml('E53935'), '<span class="go-swatch" style="background-color:#E53935"></span>');
        assert.equal(swatchHtml('#abc', {round: true, title: 'A&B'}),
            '<span class="go-swatch go-swatch-round" style="background-color:#abc" title="A&amp;B"></span>');
        assert.equal(swatchHtml('red;background:url(x)'), '<span class="go-swatch"></span>');
        assert.equal(swatchHtml(null), '<span class="go-swatch"></span>')
    });

    it('fieldRow / westFields: container configs with their class, extra config kept', () => {
        const row = fieldRow([{ntype: 'textfield'}], {minItemWidth: '10rem', cls: ['x'], reference: 'r'});

        assert.deepEqual(row.cls, ['go-field-row', 'x']);
        assert.equal(row.layout, null);
        assert.equal(row.style['--go-field-row-min'], '10rem');
        assert.equal(row.reference, 'r');
        assert.deepEqual(fieldRow([]).style, {});

        const west = westFields([{ntype: 'component'}], {reference: 'w'});
        assert.deepEqual(west.cls, ['go-west-fields']);
        assert.equal(west.reference, 'w');
        assert.equal(west.items.length, 1)
    });

    it('Fieldset framed: the class follows the config, also after a cls change', () => {
        const set = create(Fieldset, {title: 'Step 1', framed: true});

        assert.ok(set.cls.includes('go-fieldset-framed'));
        set.cls = ['other'];
        assert.ok(set.cls.includes('go-fieldset-framed'));
        set.framed = false;
        assert.ok(!set.cls.includes('go-fieldset-framed'))
    });

    it('PropertyList keeps its own class next to a cls of the caller, in the order it had without one', () => {
        assert.deepEqual(create(PropertyList, {}).cls.slice(0, 4), ['go-detail-property-list', 'go-detail-card', 'go-card', 'neo-container']);

        const card = create(PropertyList, {cls: ['go-portcall-port-card']});
        assert.ok(card.cls.includes('go-portcall-port-card'));
        assert.ok(card.cls.includes('go-detail-property-list'));

        // a caller that named it itself keeps it once
        const named = create(PropertyList, {cls: ['go-detail-property-list', 'go-detail-stack']});
        assert.equal(named.cls.filter(c => c === 'go-detail-property-list').length, 1)
    });

    it('Card title can change after construction', () => {
        const card = create(PropertyList, {title: 'Tour'});

        assert.equal(card.titleCmp.text, 'Tour');
        card.title = 'Other tour';
        assert.equal(card.titleCmp.text, 'Other tour');

        // its own reference 'cardTitle' (a former lookup name) must not catch the update
        const named = create(PropertyList, {title: 'A', reference: 'cardTitle'});
        named.title = 'B';
        assert.equal(named.titleCmp.text, 'B')
    })
});
