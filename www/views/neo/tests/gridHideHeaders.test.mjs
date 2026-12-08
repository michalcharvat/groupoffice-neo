// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.grid.GridPanel hideHeaders (classic GridPanel hideHeaders): no header row, the heights leave it out.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: GridPanel} = await import('../src/grid/GridPanel.mjs');

const proto = GridPanel.prototype;

/**
 * @summary A grid stand-in: a header wrapper with neo's cls / vdom, fitToRows() and heightForRows() of GridPanel
 * @param {Boolean} hideHeaders
 * @returns {Object}
 */
function grid(hideHeaders) {
    return {
        hideHeaders,
        isConstructed: true,
        autoHeight   : false,
        fittedRows   : null,
        footerToolbar: null,
        rowHeight    : 35,
        headerWrapper: {
            cls : ['go-grid-header'],
            vdom: {},
            toggleCls(name, on) {
                this.cls = this.cls.filter(c => c !== name).concat(on ? [name] : [])
            }
        },
        updateEmptyState() {},
        syncHideHeaders: proto.syncHideHeaders,
        fitToRows      : proto.fitToRows,
        heightForRows  : proto.heightForRows
    }
}

/**
 * @summary Sets hideHeaders on the stand-in like neo's setter
 * @param {Object} item
 * @param {Boolean} value
 */
function set(item, value) {
    const old = item.hideHeaders;

    item.hideHeaders = value;
    proto.afterSetHideHeaders.call(item, value, old)
}

describe('GO.grid.GridPanel hideHeaders', () => {
    it('is off by default', () => {
        assert.equal(GridPanel.config.hideHeaders, false)
    });

    it('collapses and disables the grid\'s own header and sizes the grid without it', () => {
        const plain  = grid(false),
              hidden = grid(true);

        // onConstructed(): the wrapper exists only after the configs
        plain.syncHideHeaders();
        hidden.syncHideHeaders();

        assert.deepEqual(plain.headerWrapper.cls, ['go-grid-header']);
        assert.equal(plain.headerWrapper.vdom.inert, undefined);
        assert.deepEqual(hidden.headerWrapper.cls, ['go-grid-header', 'go-grid-headers-hidden']);
        assert.equal(hidden.headerWrapper.vdom.inert, true);
        assert.equal(hidden.heightForRows(3), plain.heightForRows(3) - GridPanel.HEADER_HEIGHT)
    });

    it('a later switch shows the header again and fits the height again, both ways', () => {
        const item = grid(true);

        item.syncHideHeaders();
        item.fitToRows(3);
        assert.equal(item.height, GridPanel.CHROME_HEIGHT - GridPanel.HEADER_HEIGHT + 3 * 35 + 1);

        set(item, false);
        assert.deepEqual(item.headerWrapper.cls, ['go-grid-header']);
        assert.equal(item.headerWrapper.vdom.inert, undefined);
        assert.equal(item.height, GridPanel.CHROME_HEIGHT + 3 * 35 + 1);

        set(item, true);
        assert.equal(item.height, GridPanel.CHROME_HEIGHT - GridPanel.HEADER_HEIGHT + 3 * 35 + 1)
    });

    it('a later switch fits an autoHeight grid again', () => {
        const item = grid(false);
        let fits = 0;

        Object.assign(item, {autoHeight: true, view: {rowGeometry: {}}, fitHeight: () => fits++});
        set(item, true);
        assert.equal(fits, 1)
    })
});
