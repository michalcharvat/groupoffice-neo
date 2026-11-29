import CheckBox from '../component/CheckBox.mjs';
import {t}      from '../Translate.mjs';

/**
 * @summary A "Select all" box for a grid or list with GO.grid.GridTrait (GO.grid.GridPanel with
 * multiSelect, GO.list.CheckList): checking it selects every loaded row, unchecking it selects the
 * first row (`selectFirst`) or none. It is checked while every loaded row is selected.
 *
 * Named after ExtJS go.grid.SelectAllCheckbox (grid/SelectAllCheckBox.js, xtype selectallcheckbox).
 * GO.NavGrid has its own box: its checks outlive searches and reloads.
 *
 *     {module: SelectAllCheckbox, grid: 'grid'}          // reference of a grid next to it (any parent's)
 *     {module: SelectAllCheckbox, grid: myGrid, selectFirst: false}
 * @class GO.grid.SelectAllCheckbox
 * @extends GO.component.CheckBox
 */
class SelectAllCheckbox extends CheckBox {
    static config = {
        /**
         * @member {String} className='GO.grid.SelectAllCheckbox'
         * @protected
         */
        className: 'GO.grid.SelectAllCheckbox',
        /**
         * The grid or list: the component, or its reference, looked up from the parents once mounted
         * @member {Neo.component.Base|String|null} grid=null
         */
        grid: null,
        /**
         * Unchecking selects the first row (ExtJS selectFirst); false: no row
         * @member {Boolean} selectFirst=true
         */
        selectFirst: true
    }

    /**
     * @summary Labels the box and wires its change.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.vdom['aria-label'] = me.vdom.title = t('Select all');
        me.on('change', ({checked}) => me.onSelectAllChange(checked))
    }

    /**
     * @summary Finds the grid once mounted (it may be created after the box).
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        value && this.bindGrid()
    }

    /**
     * @summary The grid component of the `grid` config, null while there is none.
     * @returns {Neo.component.Base|null}
     */
    getGrid() {
        const {grid} = this;

        if (typeof grid !== 'string') {
            return grid || null
        }

        for (let parent = this.parent; parent; parent = parent.parent) {
            const found = parent.getReference?.(grid);

            if (found) {
                return found
            }
        }

        return null
    }

    /**
     * @summary Follows the grid's selection and loads.
     * @protected
     */
    bindGrid() {
        const me    = this,
              grid  = me.getGrid(),
              sm    = grid?.getTraitSelectionModel?.(),
              store = grid?.store;

        if (!sm || me.boundModel === sm) {
            return
        }

        me.unbindGrid();
        me.boundModel = sm;
        me.boundStore = store;
        me.boundListeners = {selectionChange: me.syncChecked, scope: me};
        me.boundStoreListeners = {load: me.syncChecked, scope: me};
        sm.on(me.boundListeners);
        store?.on(me.boundStoreListeners);
        me.syncChecked()
    }

    /**
     * @summary Removes the listeners on the grid's selection and store.
     * @protected
     */
    unbindGrid() {
        const me = this;

        me.boundModel && !me.boundModel.isDestroyed && me.boundModel.un(me.boundListeners);
        me.boundStore && !me.boundStore.isDestroyed && me.boundStore.un(me.boundStoreListeners);
        me.boundModel = me.boundStore = null
    }

    /**
     * @summary Removes the grid listeners.
     * @param {...*} args
     */
    destroy(...args) {
        this.unbindGrid();
        super.destroy(...args)
    }

    /**
     * @summary Checked: every row; unchecked: the first row or none.
     * @param {Boolean} checked
     * @protected
     */
    onSelectAllChange(checked) {
        const grid = this.getGrid();

        if (!grid?.selectAllRecords) {
            return
        }

        if (checked) {
            grid.selectAllRecords()
        } else if (this.selectFirst && grid.store?.count) {
            grid.selectTraitRecords([grid.store.getAt(0)])
        } else {
            grid.clearSelection()
        }
    }

    /**
     * @summary Checked while every loaded row is selected.
     * @protected
     */
    syncChecked() {
        const grid    = this.getGrid(),
              checked = !!grid?.allRecordsSelected?.();

        !this.isDestroyed && this.checked !== checked && (this.checked = checked)
    }
}

export default Neo.setupClass(SelectAllCheckbox);
