import NeoHeaderButton from '../../node_modules/neo.mjs/src/grid/header/Button.mjs';

/**
 * @summary Grid header button with a "more" (⋮) trigger; CSS shows it on the last column only.
 * A click on it opens or closes the column chooser (GO.grid.GridPanel#toggleColumnMenu()).
 *
 * Also fixes neo 13 sorting on click with sortable: false. A click on the header of a GO.grid.CheckColumn with
 * `headerCheck` checks or clears its rows.
 */
class HeaderButton extends NeoHeaderButton {
    static config = {
        className: 'GO.grid.HeaderButton',
        ntype    : 'go-grid-header-button'
    }

    construct(config) {
        super.construct(config);

        this.vdom.cn.push({tag: 'i', cls: ['go-icon', 'go-grid-header-trigger'], text: 'more_vert'});
        this.update()
    }

    /**
     * @summary The ⋮ toggles the column menu; the rest sorts when the column is sortable.
     * @param {Object} data
     * @protected
     */
    onClick(data) {
        if (data.path[0]?.cls?.includes('go-grid-header-trigger')) {
            Neo.getComponent(this.parentId)?.gridContainer?.toggleColumnMenu?.(this.id);
            return
        }

        // GO.grid.CheckColumn headerCheck: the header's box checks or clears every row
        const column = Neo.getComponent(this.parentId)?.gridContainer?.columns?.get?.(this.dataField);

        if (column?.headerCheck) {
            column.toggleAll?.();
            return
        }

        if (this.sortable) {
            super.onClick(data)
        }
    }
}

export default Neo.setupClass(HeaderButton);
