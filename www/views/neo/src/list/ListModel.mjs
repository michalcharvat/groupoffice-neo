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

        if (this.view.isSelectOnlyClick?.(data)) {
            this.selectOnly(this.view.store.get(this.view.getItemRecordId(data.currentTarget)));
            return
        }

        super.onListClick(data)
    }

    /**
     * @summary Selects this record alone (GOUI RowSelect's plain click), with one selectionChange, then fires the
     * view's `selectOnly {record}`, also when nothing changed.
     * @param {Object|null} record
     */
    selectOnly(record) {
        let me     = this,
            id     = record && me.getSelectionItemId(record),
            others = me.items.filter(item => item !== id);

        if (!record || me.view.disableSelection) {
            return
        }

        // selectionChange listeners that keep more than the list shows (GO.NavGrid's hidden checks) wait for selectOnly
        me.selectingOnly = true;

        try {
            // silent: the select() below, or the event after it, is the one change
            others.forEach(item => me.deselect(item, true));

            if (!me.items.includes(id)) {
                me.select(record)
            } else if (others.length) {
                me.view.update();
                me.fire('selectionChange', {selection: me.items})
            }
        } finally {
            me.selectingOnly = false
        }

        me.view.fire('selectOnly', {record})
    }
}

export default Neo.setupClass(ListModel);
