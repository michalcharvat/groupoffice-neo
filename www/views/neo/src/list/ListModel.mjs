import NeoListModel from '../../node_modules/neo.mjs/src/selection/ListModel.mjs';

/**
 * @summary neo's list selection model, whose click selects only an item the list's getInteractiveItemIndex() lands on.
 *
 * neo 14.2 delegates the click by the item selector, so a click inside an item (a row menu icon, a tree caret or
 * check box, a nav gear, an open swipe row) selects it again. GO lists tell those apart in getInteractiveItemIndex().
 * @class GO.list.ListModel
 * @extends Neo.selection.ListModel
 */
class ListModel extends NeoListModel {
    static config = {
        className: 'GO.list.ListModel'
    }

    /**
     * @summary Selects like neo, unless the click is on a part of the item that getInteractiveItemIndex() skips.
     * @param {Object} data The delegated DOM click
     * @protected
     */
    onListClick(data) {
        if (data.path && this.view.getInteractiveItemIndex(data.path) === undefined) {
            return
        }

        super.onListClick(data)
    }
}

export default Neo.setupClass(ListModel);
