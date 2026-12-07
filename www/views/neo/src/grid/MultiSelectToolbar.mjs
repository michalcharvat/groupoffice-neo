import Button  from '../button/Button.mjs';
import Toolbar from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {t}     from '../Translate.mjs';

/**
 * @summary The grid a `gridRef` config names: the component itself, a reference looked up from the
 * parents of `component` (the nearest parent that has it), or a resolver (component) => grid.
 * @param {Neo.component.Base} component the component that has the config
 * @param {Neo.component.Base|String|Function|null} gridRef
 * @returns {Neo.component.Base|null}
 */
export function resolveGrid(component, gridRef) {
    if (typeof gridRef === 'function') {
        return gridRef(component) || null
    }

    if (typeof gridRef !== 'string') {
        return gridRef || null
    }

    for (let parent = component.parent; parent; parent = parent.parent) {
        const found = parent.getReference?.(gridRef);

        if (found) {
            return found
        }
    }

    return null
}

/**
 * @summary Binds a toolbar to the grid of its `gridRef` with toolbar.setGrid(), when the grid is
 * found and the toolbar has no (living) grid yet: a grid bound with setGrid() stays. Toolbars call it
 * after their creation (the siblings created in the same run exist then) and when added to another
 * container.
 * @param {Object} toolbar a component with `gridRef`, `grid` and setGrid()
 */
export function bindGridRef(toolbar) {
    if (!toolbar.gridRef || toolbar.isDestroyed) {
        return
    }

    const grid = resolveGrid(toolbar, toolbar.gridRef);

    const bound = toolbar.grid && !toolbar.grid.isDestroyed;

    !bound && grid && !grid.isDestroyed && toolbar.setGrid(grid)
}

/**
 * @summary GOUI MultiSelectToolbar: overlays a grid's toolbar while two or more rows are
 * selected: back (clears the selection), "N selected", then the given actions.
 *
 * Put it next to the toolbar it covers, in a container with the class "go-mstb-host"
 * (position: relative), and name its grid in `gridRef` (or bind it with setGrid(grid) once both exist):
 *
 *     {ntype: 'container', cls: ['go-mstb-host'], items: [tbar, {
 *         module : MultiSelectToolbar, reference: 'mstb',
 *         gridRef: 'grid', // GO.grid.GridPanel with multiSelect: true (`bind` is a neo config)
 *         items  : [{module: Button, icon: 'delete', handler: 'up.onDeleteSelected'}]
 *     }]}
 *
 * Fires `show` / `hide` ({count}).
 */
class MultiSelectToolbar extends Toolbar {
    static config = {
        className: 'GO.grid.MultiSelectToolbar',
        ntype    : 'go-multiselect-toolbar',
        baseCls  : ['go-multiselect-toolbar', 'neo-toolbar'],
        hidden   : true,
        /**
         * Rows needed to show it (GOUI: 2)
         * @member {Number} minSelected=2
         */
        minSelected: 2,
        /**
         * The grid: the component, its reference (looked up from the parents) or a resolver
         * (toolbar) => grid; bound with setGrid() once it exists. null: call setGrid() yourself
         * @member {GO.grid.GridPanel|String|Function|null} gridRef=null
         */
        gridRef: null
    }

    /** @member {GO.grid.GridPanel|null} grid=null */
    grid = null

    construct(config) {
        const actions = config.items || [];

        super.construct({
            ...config,
            items: [{
                module   : Button,
                reference: 'back',
                icon     : 'chevron_left',
                tooltip  : t('Back'),
                handler  : () => this.grid?.view.selectionModel.clear?.()
            }, {
                ntype    : 'component',
                reference: 'label',
                tag      : 'h3',
                cls      : ['go-multiselect-label'],
                text     : ''
            }, '->', ...actions]
        })
    }

    /**
     * @summary Binds the grid of `gridRef` once the components created with this one exist.
     */
    onConstructed() {
        super.onConstructed();
        this.gridRef && Promise.resolve().then(() => bindGridRef(this))
    }

    /**
     * @summary Binds the grid of `gridRef` once added to another container, if not bound yet (a hidden
     * toolbar is not mounted).
     * @param {String} value
     * @param {String} oldValue
     */
    afterSetParentId(value, oldValue) {
        super.afterSetParentId(value, oldValue);
        this.gridRef && oldValue !== undefined && Promise.resolve().then(() => bindGridRef(this))
    }

    /**
     * @summary Follows the selection of the grid (unbinds the previous one).
     * @param {GO.grid.GridPanel} grid
     */
    setGrid(grid) {
        let me = this;

        me.unbindGrid();
        me.grid = grid;
        grid.view.selectionModel.on('selectionChange', me.onSelectionChange, me);
        // a reload (keepCount after an action) replaces the rows without a selectionChange: count what is still selected
        me.followStore();
        me.onSelectionChange({records: grid.getSelectedRecords()})
    }

    /**
     * @summary Listens to the loads of the grid's current store; a grid may get another store later, which a selection
     * in it brings here before its next load.
     * @protected
     */
    followStore() {
        const me    = this,
              store = me.grid?.store || null;

        if (store !== me.loadStore) {
            me.loadStore && !me.loadStore.isDestroyed && me.loadStore.un?.('load', me.onStoreLoad, me);
            me.loadStore = store;
            store?.on?.('load', me.onStoreLoad, me)
        }
    }

    /**
     * @summary Counts the selected rows the loaded store still has.
     * @protected
     */
    onStoreLoad() {
        const grid = this.grid;

        grid && !grid.isDestroyed && !this.isDestroyed && this.onSelectionChange({records: grid.getSelectedRecords()})
    }

    /**
     * @summary Stops following the bound grid and its store.
     * @protected
     */
    unbindGrid() {
        const me = this;

        me.grid && !me.grid.isDestroyed && me.grid.view?.selectionModel?.un('selectionChange', me.onSelectionChange, me);
        me.loadStore && !me.loadStore.isDestroyed && me.loadStore.un?.('load', me.onStoreLoad, me);
        me.loadStore = null
    }

    destroy(...args) {
        this.unbindGrid();
        super.destroy(...args)
    }

    onSelectionChange({records}) {
        this.grid && !this.grid.isDestroyed && this.followStore();

        let me     = this,
            count  = (records || []).filter(Boolean).length,
            hidden = count < me.minSelected;

        me.getReference('label').text = count + ' ' + t('selected');

        if (hidden !== me.hidden) {
            me.hidden = hidden;
            me.fire(hidden ? 'hide' : 'show', {count})
        }
    }
}

export default Neo.setupClass(MultiSelectToolbar);
