// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {gridHtml}        = await import('../src/print.mjs'),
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

    it('prints a component column, a failing renderer and a column without dataField safely', () => {
        const grid = fakeGrid({centerColumns: [
                  {dataField: 'name', cellDepth: 1, renderer: () => assert.fail('component renderer called')},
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
                  {dataField: 'name', cellCls: 'go-print-hide', renderer: ({value}) => value},
                  {dataField: 'price', cellCls: ({record}) => record.id === 1 ? ['neg', 'x"y'] : null, renderer: ({value}) => ({html: String(value), cls: ['go-print-hide']})}
              ]}),
              doc  = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document,
              rows = doc.querySelectorAll('tbody tr');

        assert.equal(rows[0].cells[0].className, 'go-print-hide');
        assert.deepEqual([...rows[0].cells[1].classList], ['neg', 'x"y', 'go-print-hide']);
        assert.equal(rows[1].cells[1].className, 'go-print-hide')
    });

    it('keeps column.cellCls on a component column and when the renderer fails', () => {
        const grid = fakeGrid({centerColumns: [
                  {dataField: 'name', cellDepth: 1, cellCls: 'go-print-hide', renderer: () => assert.fail('component renderer called')},
                  {dataField: 'price', cellCls: () => ['go-print-hide'], renderer: () => {throw new Error('x')}}
              ]}),
              row  = new JSDOM(`<body>${gridHtml(grid)}</body>`).window.document.querySelector('tbody tr');

        assert.equal(row.cells[0].className, 'go-print-hide');
        assert.equal(row.cells[1].className, 'go-print-hide');
        assert.equal(row.cells[1].textContent, '0')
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
