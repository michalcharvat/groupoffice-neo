import RowModel from '../../node_modules/neo.mjs/src/selection/grid/RowModel.mjs';

/**
 * @summary GOUI RowSelect with multiSelect: a click selects only that row (and keeps it
 * selected, neo would toggle it), ctrl/⌘ + click toggles a row, shift + click selects
 * the range from the last clicked row, the arrow keys move a single selection, shift + arrow keys extend or
 * shrink the range from that row (GOUI RowSelect, ExtJS selectRange()).
 *
 * GO.grid.GridPanel uses it with `multiSelect: true`. selectionChange also carries `record`,
 * the row clicked last (the one a detail panel shows).
 */
class RowSelectionModel extends RowModel {
    static config = {
        className   : 'GO.grid.RowSelectionModel',
        singleSelect: false
    }

    /** id of the row clicked last (shift + click range start) */
    anchorId = null

    /** id of the moving end of a shift + click / shift + arrow range */
    cursorId = null

    onRowClick(event) {
        let me     = this,
            {view} = me,
            data   = event.data || {},
            record = event.record || me.getRecord(data.path);

        if (!record || me.hasAnnotations(record)) {
            return super.onRowClick(event)
        }

        const id     = view.getRecordId(record),
              store  = view.store,
              anchor = me.anchorId !== null ? store.get(me.anchorId) : null;
        let next;

        if (data.shiftKey && anchor) {
            const from = store.indexOf(anchor),
                  to   = store.indexOf(record);

            next = me.rangeIds(from, to)
        } else if (data.ctrlKey || data.metaKey) {
            next = me.isSelectedRow(id) ? me.selectedRows.filter(rowId => rowId !== id) : [...me.selectedRows, id];
            me.anchorId = id
        } else {
            next = [id];
            me.anchorId = id
        }

        me.cursorId = id;
        me.setSelection(next, record)
    }

    /**
     * @summary The record ids of the rows between two indexes, both included
     * @param {Number} from
     * @param {Number} to
     * @returns {Array}
     * @protected
     */
    rangeIds(from, to) {
        const {view} = this,
              ids    = [];

        for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
            ids.push(view.getRecordId(view.store.getAt(i)))
        }

        return ids
    }

    /**
     * Selects exactly these rows, fires selectionChange once when it changed
     * @param {Array} ids record ids
     * @param {Object|null} [record] the row clicked last
     */
    setSelection(ids, record = null) {
        let me      = this,
            current = [...me.selectedRows],
            changed = false;

        current.forEach(id => {
            if (!ids.includes(id)) {
                me.deselectRow(id);
                changed = true
            }
        });

        ids.forEach(id => {
            if (!me.isSelectedRow(id)) {
                me.selectRow(id);
                changed = true
            }
        });

        if (changed) {
            me.lastRecord = record;
            me.fireRowSelectionChange()
        }
    }

    fireRowSelectionChange() {
        let me = this;

        me.fire('selectionChange', {
            records  : me.selectedRows.map(id => me.view.store.get(id)),
            selection: me.selectedRows,
            record   : me.lastRecord ?? null
        });

        me.lastRecord = null
    }

    /**
     * @param {Object} data neo DOM event
     */
    onKeyDownDown(data) {
        this.canNavigate(data) && this.onNavKeyRow(1, !!data?.shiftKey)
    }

    /**
     * @param {Object} data neo DOM event
     */
    onKeyDownUp(data) {
        this.canNavigate(data) && this.onNavKeyRow(-1, !!data?.shiftKey)
    }

    /**
     * @summary Arrow keys move the selection to the row before / after the last selected one, as in
     * ExtJS; neo's multi select model would add that row to the selection. With shift the range from the
     * anchor row to the moved end is selected (it grows or shrinks), without wrapping around.
     * @param {Number} step
     * @param {Boolean} [shift=false]
     */
    onNavKeyRow(step, shift = false) {
        let me      = this,
            {view}  = me,
            {store} = view,
            count   = store.getCount();

        if (!count) {
            return
        }

        // the cursor only while selected: a reload or a selection set from outside moves the anchor, not the cursor
        const cursor = me.cursorId != null && me.isSelectedRow(me.cursorId) ? me.cursorId : null,
              fromId = cursor ?? me.anchorId ?? me.selectedRows.at(-1),
              from   = fromId != null ? store.get(fromId) : null,
              index  = from ? store.indexOf(from) : -1,
              range  = shift && !me.singleSelect && index >= 0,
              next   = index < 0 ? 0 : range ? index + step : ((index + step) % count + count) % count,
              record = store.getAt(next);

        if (range && (next < 0 || next >= count)) {
            return
        }

        if (!record || me.hasAnnotations(record)) {
            return super.onNavKeyRow(step)
        }

        const id = view.getRecordId(record);

        me.cursorId = id;

        if (range) {
            const anchor = me.anchorId != null ? store.get(me.anchorId) : null;

            anchor || (me.anchorId = fromId);
            me.setSelection(me.rangeIds(anchor ? store.indexOf(anchor) : index, next), record)
        } else {
            me.anchorId = id;
            me.setSelection([id], record)
        }

        view.scrollByRows(Math.max(index, 0), step);
        view.fire('select', {record})
    }

    /**
     * Selects every loaded row
     */
    selectAll() {
        const {view} = this;
        this.setSelection(view.store.items.map(record => view.getRecordId(record)))
    }

    /**
     * Clears the selection (GOUI rowSelection.clear())
     */
    clear() {
        this.anchorId = this.cursorId = null;
        this.setSelection([])
    }
}

export default Neo.setupClass(RowSelectionModel);
