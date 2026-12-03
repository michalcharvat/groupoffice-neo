// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {gridHtml, print, vdomHtml} = await import('../src/print.mjs'),
      Component         = (await import('../node_modules/neo.mjs/src/component/Base.mjs')).default,
      ComponentColumn   = (await import('../node_modules/neo.mjs/src/grid/column/Component.mjs')).default,
      ComponentManager  = (await import('../node_modules/neo.mjs/src/manager/Component.mjs')).default,
      Container         = (await import('../node_modules/neo.mjs/src/container/Base.mjs')).default,
      ProgressColumn    = (await import('../node_modules/neo.mjs/src/grid/column/Progress.mjs')).default,
      {replaceElements} = await import('../src/main/addon/Print.mjs'),
      Print             = (await import('../src/main/addon/Print.mjs')).default;

/**
 * @summary A grid stand-in: 45 records, two columns, header texts by dataField
 */
function fakeGrid(config = {}) {
    const items = Array.from({length: 45}, (_, i) => ({id: i + 1, name: `Offer <${i + 1}>`, price: i * 10}));

    return {
        centerColumns: [
            {dataField: 'name', renderer: ({value}) => value.replace(/</g, '&lt;')},
            {dataField: 'price', cellAlign: 'right', renderer({value, record}) {return {html: `€ ${value}`, record}}}
        ],
        headerWrapper: {getButton: dataField => ({text: {name: 'Name', price: 'Price & VAT'}[dataField]})},
        store        : {items, getKey: record => record.id},
        ...config
    }
}

describe('print of grids (gridHtml(), replaceElements())', () => {
    it('renders every loaded record, not only the rendered rows of a buffered grid', () => {
        const doc = new JSDOM(`<body>${gridHtml(fakeGrid())}</body>`).window.document,
              table = doc.querySelector('table.go-print-grid');

        assert.equal(table.tBodies[0].rows.length, 45);
        assert.deepEqual([...table.tHead.rows[0].cells].map(cell => cell.textContent), ['Name', 'Price & VAT']);
        assert.equal(table.tBodies[0].rows[44].cells[0].textContent, 'Offer <45>');
        assert.equal(table.tBodies[0].rows[2].cells[1].innerHTML, '€ 20');
        assert.equal(table.tBodies[0].rows[2].cells[1].style.textAlign, 'right');
        assert.equal(table.tHead.rows[0].cells[1].style.textAlign, 'right')
    });

    it('prints a column without renderer, a failing renderer and a column without dataField safely', () => {
        const grid = fakeGrid({centerColumns: [
                  {dataField: 'name'},
                  {dataField: 'price', renderer: () => {throw new Error('x')}},
                  {text: 'no field'}
              ]}),
              doc  = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document,
              row  = doc.querySelector('tbody tr');

        assert.equal(row.cells.length, 2);
        assert.equal(row.cells[0].innerHTML, 'Offer &lt;1&gt;');
        assert.equal(row.cells[1].textContent, '0')
    });

    it('leaves out rows of collapsed groups and adds group headers', () => {
        const grid = fakeGrid({
                  groupStarts: new Set(['1', '3']),
                  hiddenRows : new Set(['2']),
                  renderGroup: record => `<b>Group ${record.id}</b>`
              }),
              doc  = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document,
              rows = [...doc.querySelectorAll('tbody tr')];

        assert.equal(rows.length, 44 + 2);
        assert.equal(rows[0].querySelector('th').innerHTML, '<b>Group 1</b>');
        assert.equal(rows[0].querySelector('th').colSpan, 2);
        assert.equal(rows[2].querySelector('th').textContent, 'Group 3');
        assert.equal(rows[3].cells[0].textContent, 'Offer <3>')
    });

    it('prints a boolean renderer output, a collapsed group as its header and summary lines', () => {
        const grid = fakeGrid({
                  centerColumns  : [{dataField: 'name', renderer: ({record}) => record.id === 1}, {dataField: 'price'}],
                  groupStarts    : new Set(['1', '3']),
                  collapsedStarts: new Set(['1']),
                  hiddenRows     : new Set(['2']),
                  summaryRows    : new Map([['1', [{type: 'group'}]], ['45', [{type: 'grid'}]]]),
                  renderGroup    : record => `G${record.id}`,
                  renderSummary  : (column, line) => column.dataField === 'price' ? `${line.type} sum` : ''
              }),
              doc  = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document,
              rows = [...doc.querySelectorAll('tbody tr')];

        // G1, its summary, G3, rows 3..45, the grid summary
        assert.equal(rows.length, 3 + 43 + 1);
        assert.equal(rows[0].textContent, 'G1');
        assert.equal(rows[1].className, 'go-print-summary');
        assert.equal(rows[1].cells[1].textContent, 'group sum');
        assert.equal(rows[2].textContent, 'G3');
        assert.equal(rows[3].cells[0].textContent, 'false');
        assert.equal(rows[3].cells[1].textContent, '20');
        assert.equal(rows.at(-1).cells[1].textContent, 'grid sum')
    });

    it('passes hydrated records to renderers of a Turbo mode store, like the grid does', () => {
        const labels = {1: 'Acme', 2: 'Globex'},
              raw    = [{id: 1, supplierId: 2}, {id: 2, supplierId: 1}],
              grid   = fakeGrid({
                  centerColumns: [{dataField: 'supplierId', renderer: ({record}) => labels[record.get('supplierId')]}],
                  store        : {items: raw, getKey: record => record.id, getAt: i => ({...raw[i], get(field) {return this[field]}})}
              }),
              doc    = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document;

        assert.deepEqual([...doc.querySelectorAll('tbody td')].map(cell => cell.textContent), ['Globex', 'Acme'])
    });

    it('keeps column.cellCls and the renderer cls on the cells', () => {
        const grid = fakeGrid({centerColumns: [
                  {dataField: 'name', cellCls: 'neg', renderer: ({value}) => value},
                  {dataField: 'price', cellCls: ({record}) => record.id === 1 ? ['neg', 'x"y'] : null, renderer: ({value}) => ({html: String(value), cls: ['go-print-hide']})}
              ]}),
              doc  = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document,
              rows = doc.querySelectorAll('tbody tr');

        assert.equal(rows[0].cells[0].className, 'neg');
        assert.deepEqual([...rows[0].cells[1].classList], ['neg', 'x"y', 'go-print-hide']);
        assert.equal(rows[1].cells[1].className, 'go-print-hide')
    });

    it('keeps the renderer style and passes the row of the column body and the index in its region, like Neo.grid.Row', () => {
        const row    = id => ({id, record: null, getCellId(dataField) {return `${this.id}__${dataField}`}}),
              locked = {dataField: 'id', locked: 'start', renderer: ({columnIndex, row}) => `${columnIndex}:${row.getCellId('id')}`},
              grid   = fakeGrid({
                  lockedStartColumns: [locked],
                  centerColumns     : [
                      {dataField: 'name', renderer: ({columnIndex, record, row}) => `${columnIndex}:${row.getCellId('name')}:${row.record === record}`},
                      {dataField: 'price', cellAlign: 'right', renderer: ({value}) => ({html: String(value), style: {display: 'none', fontWeight: 'bold'}})},
                      {dataField: 'name', renderer: () => ({text: 'after', style: 'display: none; visibility: visible'})},
                      {dataField: 'name', renderer: () => ({text: 'shown', style: 'display: none; display: block; color: red'})},
                      {dataField: 'name', renderer: () => ({text: 'x', style: 'color: red; /* hide */ display: none ! important; display: block'})}
                  ],
                  body: {getRecordId: record => record.id, getRow: record => record.id === 1 ? {...row('r1'), record} : record.id === 2 ? row('stale') : null, items: [row('r0'), row('r1'), row('r2')]},
                  view: {bodyStart: {getRow: () => null, items: [row('s0')]}}
              }),
              rows   = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document.querySelectorAll('tbody tr');

        assert.deepEqual([...rows[0].cells].slice(0, 2).map(cell => cell.textContent), ['0:s0__id', '0:r1__name:true']);
        // an offscreen record gets the pooled row Neo would use (rowIndex % pool size), carrying the record
        assert.deepEqual([1, 2, 3, 4].map(i => rows[i].cells[1].textContent), ['0:r1__name:true', '0:r2__name:true', '0:r0__name:true', '0:r1__name:true']);
        // hidden, not left out: the cell stays empty in its slot, the next cell stays under its heading
        assert.equal(rows[0].cells.length, 6);
        assert.equal(rows[0].cells[5].textContent, '');
        assert.equal(rows[0].cells[5].style.display, '');
        assert.equal(rows[0].cells[5].style.color, 'red');
        assert.equal(rows[0].cells[2].textContent, '');
        assert.equal(rows[0].cells[2].style.display, '');
        assert.equal(rows[0].cells[3].textContent, '');
        assert.equal(rows[0].cells[3].style.visibility, 'visible');
        assert.equal(rows[0].cells[4].textContent, 'shown');
        assert.equal(rows[0].cells[4].style.display, '');
        assert.equal(rows[0].cells[4].style.color, 'red');
        assert.equal(rows[0].cells[2].style.fontWeight, 'bold');
        assert.equal(rows[0].cells[2].style.textAlign, 'right')
    });

    it('leaves out a column whose cellCls is go-print-hide: header, cells and summary', () => {
        const grid = fakeGrid({
                  centerColumns: [{dataField: 'name', cellCls: ['amount go-print-hide']}, {dataField: 'price'}],
                  summaryRows  : new Map([['45', [{type: 'grid'}]]]),
                  renderSummary: column => column.dataField + ' sum'
              }),
              doc  = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document;

        assert.deepEqual([...doc.querySelectorAll('thead th')].map(cell => cell.textContent), ['Price & VAT']);
        assert.deepEqual([...doc.querySelector('tbody tr').cells].map(cell => cell.textContent), ['0']);
        assert.deepEqual([...doc.querySelector('tr.go-print-summary').cells].map(cell => cell.textContent), ['price sum'])
    });

    it('prints vdom renderer output with nested children as the grid shows it, escaped', () => {
        const grid = fakeGrid({centerColumns: [{dataField: 'supplierId', renderer: ({record}) => ({
                  cls: ['supplier'],
                  cn : [{tag: 'i', cls: 'go-icon', text: 'business'}, {tag: 'span', cn: [{vtype: 'text', text: `<b>Acme ${record.id}</b>`}]},
                      {tag: 'img onerror=x', html: '<em>ok</em>'}, {componentId: 'c1'}, null,
                      {tag: 'img', src: 'p.png', alt: 'Photo "1"', onerror: 'x'}, {tag: 'img', src: 'javascript:x'}]
              })}]}),
              td   = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document.querySelector('tbody td');

        assert.equal(td.innerHTML, '<div class="supplier"><i class="go-icon">business</i><span>&lt;b&gt;Acme 1&lt;/b&gt;</span><div><em>ok</em></div>' +
            '<img alt="Photo &quot;1&quot;" src="p.png"><img></div>');
        assert.equal(td.textContent, 'business<b>Acme 1</b>ok')
    });

    it('keeps column.cellCls on a column without renderer and when the renderer fails', () => {
        const grid = fakeGrid({centerColumns: [
                  {dataField: 'name', cellCls: 'neg'},
                  {dataField: 'price', cellCls: () => ['go-print-hide'], renderer: () => {throw new Error('x')}}
              ]}),
              row  = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document.querySelector('tbody tr');

        assert.equal(row.cells[0].className, 'neg');
        assert.equal(row.cells[1].className, 'go-print-hide');
        assert.equal(row.cells[1].textContent, '0')
    });

    it('prints a component column as its components render, not the stored value, and destroys them', () => {
        const column = Neo.create(ComponentColumn, {dataField: 'price', component: ({record}) => ({module: Component, cls: ['supplier'], text: `Supplier ${record.id}`})}),
              before = ComponentManager.items.length,
              grid   = fakeGrid({body: {getRecordId: record => record.id, theme: null}, centerColumns: [column]}),
              cells  = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document.querySelectorAll('tbody td');

        assert.equal(cells.length, 45);
        assert.equal(cells[2].innerHTML, '<div class="supplier">Supplier 3</div>');
        assert.equal(ComponentManager.items.length, before);
        column.destroy()
    });

    it('destroys a component a custom renderer creates, keeps one the app owns', () => {
        const shown = Neo.create(Component, {text: 'shown'}),
              made  = [],
              grid  = fakeGrid({centerColumns: [{dataField: 'name', renderer: ({record}) => {
                  if (record.id === 1) {
                      return shown
                  }

                  made.push(Neo.create(Component, {text: `n${record.id}`}));
                  return made.at(-1)
              }}]}),
              cells = new JSDOM(`<body>${gridHtml({...grid, store: {...grid.store, items: grid.store.items.slice(0, 3)}})}</body>`).window.document.querySelectorAll('tbody td');

        assert.deepEqual([...cells].map(cell => cell.textContent), ['shown', 'n2', 'n3']);
        assert.ok(made.every(component => component.isDestroyed));
        assert.ok(!shown.isDestroyed);
        shown.destroy()
    });

    it('prints the child components of a container cell and a progress column with its value', () => {
        const grid  = fakeGrid({centerColumns: [{dataField: 'name', renderer: ({record}) => Neo.create(Container, {cls: ['cell'], items: [{module: Component, text: `Acme ${record.id}`}]})},
                  Neo.create(ProgressColumn, {dataField: 'price'})], body: {getRecordId: record => record.id, theme: null}}),
              before = ComponentManager.items.length,
              cells  = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document.querySelectorAll('tbody tr:nth-child(3) td');

        assert.equal(cells[0].textContent, 'Acme 3');
        assert.equal(cells[1].querySelector('progress').getAttribute('value'), '20');
        assert.equal(ComponentManager.items.length, before);
        grid.centerColumns[1].destroy()
    });

    it('prints nothing of vdom output or a vdom child hidden by display: none', () => {
        const grid  = fakeGrid({centerColumns: [
                  {dataField: 'name', renderer: () => ({style: {display: 'none'}, cn: [{text: 'Hidden'}]})},
                  {dataField: 'name', renderer: () => ({cn: [{tag: 'span', text: 'shown'}, {tag: 'span', style: 'display: none', text: 'gone'}]})},
                  {dataField: 'name', renderer: () => ({style: 'display: none; display: block', cn: [{text: 'block'}]})},
                  {dataField: 'name', renderer: () => ({cn: [{tag: 'fragment', style: {display: 'none'}, cn: [{tag: 'b', text: 'Total'}]}]})}
              ]}),
              cells = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document.querySelector('tbody tr').cells;

        assert.deepEqual([...cells].map(cell => cell.textContent), ['', 'shown', 'block', 'Total']);
        assert.equal(cells[3].innerHTML, '<div><b>Total</b></div>')
    });

    it('vdomHtml() writes void elements without a closing tag', () => {
        assert.equal(vdomHtml({tag: 'span', cn: ['a', {tag: 'br'}, 'b', {tag: 'img', src: 'p.png'}]}), '<span>a<br>b<img src="p.png"></span>');
        assert.equal(new JSDOM(`<body>${vdomHtml({cn: [{tag: 'br'}]})}</body>`).window.document.querySelectorAll('br').length, 1);
        assert.equal(vdomHtml({tag: 'input', type: 'password', value: 'secret'}), '<input>')
    });

    it('replaceElements() parses the grid HTML outside the page document', () => {
        const doc = new JSDOM('<body><div id="d"><div id="g">x</div></div></body>').window.document;

        // anything created in the page document could load images and fire their onerror there
        doc.createElement = doc.importNode = () => assert.fail('page document used');

        assert.equal(replaceElements(doc.getElementById('d'), [{id: 'g', html: '<img src="x" onerror="parent.ran=1">'}]),
            '<div id="d"><img src="x" onerror="parent.ran=1"></div>')
    });

    it('prints in a frame that runs no scripts of the copied HTML', () => {
        const {window} = new JSDOM('<body><div id="d">x</div></body>'),
              old      = globalThis.document;

        globalThis.document = window.document;

        try {
            const addon = {removeFrame() {}, printFrame() {}, buildHtml: () => '<img src="x" onerror="parent.ran=1"><script>parent.ran=1</script>'};

            assert.equal(Print.prototype.print.call(addon, {id: 'd'}), true);

            const sandbox = addon.frame.getAttribute('sandbox').split(' ');

            assert.ok(addon.frame.hasAttribute('sandbox'));
            assert.ok(!sandbox.includes('allow-scripts'), 'scripts stay off');
            assert.ok(sandbox.includes('allow-modals'), 'print() needs modals')
        } finally {
            globalThis.document = old
        }
    });

    it('print() replaces only the rows and headers (ariaWrapper), the grid keeps its toolbar and footer', async () => {
        const sent   = {},
              {Main} = Neo,
              grids  = Neo.ns('Neo.grid', true),
              addons = Neo.ns('GO.main.addon', true),
              old    = {Container: grids.Container, Print: addons.Print};

        class Grid {}
        grids.Container = Grid;
        Neo.Main = {importAddon: async () => {}};
        addons.Print = {print: data => Object.assign(sent, data)};

        const grid = Object.assign(new Grid(), fakeGrid(), {id: 'grid', ariaWrapper: {id: 'aria'}, mounted: true});

        try {
            await print(grid);
            assert.deepEqual(sent.grids.map(item => item.id), ['aria'])
        } finally {
            Neo.Main = Main;
            grids.Container = old.Container;
            addons.Print = old.Print
        }

        const doc = new JSDOM('<body><div id="grid" class="neo-grid-container"><div class="tb">Offers</div><div id="aria">rows</div><div class="footer">45 items</div></div></body>').window.document;

        assert.equal(replaceElements(doc.getElementById('grid'), [{id: 'aria', html: '<table class="go-print-grid"></table>'}]),
            '<div id="grid" class="neo-grid-container"><div class="tb">Offers</div><table class="go-print-grid"></table><div class="footer">45 items</div></div>')
    });

    it('replaceElements() keeps a grid marked go-print-hide', () => {
        const doc = new JSDOM('<body><div id="d"><div id="g" class="go-print-hide">x</div></div></body>').window.document;

        assert.equal(replaceElements(doc.getElementById('d'), [{id: 'g', html: '<table></table>'}]), '<div id="d"><div id="g" class="go-print-hide">x</div></div>')
    });

    it('replaceElements() swaps the grid in a copy, also when the grid is the printed element', () => {
        const doc  = new JSDOM('<body><div id="detail"><p>Offer</p><div id="grid" class="neo-grid"><div>row 1</div></div></div></body>').window.document,
              el   = doc.getElementById('detail'),
              html = replaceElements(el, [{id: 'grid', html: '<table class="go-print-grid"></table>'}, {id: 'gone', html: 'x'}]);

        assert.equal(html, '<div id="detail"><p>Offer</p><table class="go-print-grid"></table></div>');
        assert.ok(doc.getElementById('grid'), 'the page keeps its grid');
        assert.equal(replaceElements(doc.getElementById('grid'), [{id: 'grid', html: '<table></table>'}]), '<table></table>');
        assert.equal(replaceElements(el, []), el.outerHTML)
    })
});
