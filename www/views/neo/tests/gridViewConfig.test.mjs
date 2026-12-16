// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: GridPanel}     = await import('../src/grid/GridPanel.mjs'),
      {default: GridContainer} = await import('../node_modules/neo.mjs/src/grid/Container.mjs'),
      {default: View}          = await import('../node_modules/neo.mjs/src/grid/View.mjs'),
      {default: GoView}        = await import('../src/grid/View.mjs');

class MyView extends View {
    static config = {className: 'Test.grid.MyView'}
}
Neo.setupClass(MyView);

/**
 * @summary The config GridPanel hands to neo's grid Container (whose construct is not run).
 * @param {Object} config
 * @returns {Object}
 */
function passed(config) {
    const original = GridContainer.prototype.construct;
    let result;

    GridContainer.prototype.construct = c => {result = c};
    try {
        GridPanel.prototype.construct.call(Object.create(GridPanel.prototype), {columns: [], ...config})
    } finally {
        GridContainer.prototype.construct = original
    }
    return result
}

describe('GO.grid.GridPanel viewConfig (neo 14.1: view)', () => {
    it('drops viewConfig, also null, and passes it as view: neo throws on viewConfig', () => {
        assert.equal('viewConfig' in passed({viewConfig: null}), false);
        assert.deepEqual(passed({viewConfig: {a: 1}, view: {b: 2}}).view, {module: GoView, a: 1, b: 2})
    });

    it('uses GO.grid.View (keeps the scroll position over a refresh load) unless the grid names its own', () => {
        assert.equal(passed({}).view.module, GoView);
        assert.equal(passed({view: MyView}).view.module, MyView);
        assert.equal(passed({view: {module: MyView}, multiSelect: true}).view.module, MyView)
    });

    it('leaves the view module of a subclass\'s static view to neo\'s deep merge', () => {
        class SubGrid extends GridPanel {
            static config = {className: 'Test.grid.SubGrid', view: {module: MyView}}
        }
        Neo.setupClass(SubGrid);

        const original = GridContainer.prototype.construct;
        let result;

        GridContainer.prototype.construct = c => {result = c};
        try {
            SubGrid.prototype.construct.call(Object.create(SubGrid.prototype), {columns: []})
        } finally {
            GridContainer.prototype.construct = original
        }

        assert.equal(result.view.module, undefined, 'no GO.grid.View over the class view')
    });

    it('keeps a view class given as shorthand, with multiSelect and viewConfig', () => {
        const view = passed({multiSelect: true, view: MyView, viewConfig: {a: 1}}).view;

        assert.equal(view.module, MyView);
        assert.equal(view.a, 1);
        assert.ok(view.selectionModel)
    })
});
