import RowSelectionModel from './RowSelectionModel.mjs';

/**
 * @summary Selection of a check box grid (classic Ext.grid.CheckboxSelectionModel): a click toggles its row and keeps
 * the others, shift + click selects the range from the row clicked last. A GO.grid.CheckColumn with `selection: true`
 * draws the boxes, its `headerCheck` selects every row or none.
 *
 *     {multiSelect: false, viewConfig: {selectionModel: {module: CheckboxSelectionModel}},
 *      columns: [{type: 'check', selection: true, headerCheck: true}, …]}
 * @class GO.grid.CheckboxSelectionModel
 * @extends GO.grid.RowSelectionModel
 */
class CheckboxSelectionModel extends RowSelectionModel {
    static config = {
        /**
         * @member {String} className='GO.grid.CheckboxSelectionModel'
         * @protected
         */
        className: 'GO.grid.CheckboxSelectionModel'
    }

    /**
     * @summary A plain click toggles the row as a ctrl + click would; shift + click keeps its range.
     * @param {Object} event rowClick {data, record}
     */
    onRowClick(event) {
        const data = event.data || {};

        super.onRowClick(data.shiftKey ? event : {...event, data: {...data, ctrlKey: true}})
    }
}

export default Neo.setupClass(CheckboxSelectionModel);
