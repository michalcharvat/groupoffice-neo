import NeoView from '../../node_modules/neo.mjs/src/grid/View.mjs';

/**
 * @summary The view of GO.grid.GridPanel: a refresh load (`store.keepPosition`: a JmapStore load with
 * `keepCount` of the query on screen, e.g. a JMAP push or marking a row read) keeps the scroll position and the
 * selected rows.
 *
 * neo scrolls every load to the top, and the selection holds row ids (neo-record-N with useInternalId)
 * that a load gives each row anew. Any other load (a filter, sort or folder change) still starts at the top.
 * @class GO.grid.View
 * @extends Neo.grid.View
 */
class View extends NeoView {
    static config = {
        className: 'GO.grid.View',
        ntype    : 'go-grid-view'
    }

    /**
     * row id -> store key of the rows before the running load
     * @member {Map|null} rowKeys
     */
    rowKeys = null

    /**
     * @summary Also follows the store's beforeLoad, for the row keys of a refresh load.
     * @param {Neo.data.Store|null} value
     * @param {Neo.data.Store|null} oldValue
     * @protected
     */
    bindStore(value, oldValue) {
        oldValue?.un?.('beforeLoad', this.onStoreBeforeLoad, this);
        value?.on?.('beforeLoad', this.onStoreBeforeLoad, this);
        super.bindStore(value, oldValue)
    }

    /**
     * @summary Remembers the store key of each row: the load replaces the rows and their ids.
     * @protected
     */
    onStoreBeforeLoad() {
        const me = this;

        const {store} = me,
              // with the rows a local filter hides
              items   = store?.allItems?.items || store?.items || [];

        // toRecords rows may be keyed by their position in an entity: after a reload the key can name another row
        me.rowKeys = store && !store.toRecords ? new Map(items.map(record => [me.getRecordId(record), store.getKey(record)])) : null
    }

    /**
     * @summary A refresh load keeps the selection and does not scroll to the top.
     * @param {Object} data
     * @protected
     */
    onStoreLoad(data) {
        const keep = !!this.store?.keepPosition;

        // before the rows render: they paint the selection. Not cleared by other calls: neo's onStoreFilter() calls this too
        if (keep) {
            this.keepSelection();
            this.rowKeys = null
        }
        // postChunkLoad: neo's flag of a load that does not scroll to the top
        super.onStoreLoad(keep ? {...data, postChunkLoad: true} : data)
    }

    /**
     * @summary Gives the selected rows and the range anchor (GO.grid.RowSelectionModel) the ids of their
     * reloaded rows, without a selectionChange: the same records stay selected. A row the load dropped keeps its
     * old id, as before: deleteRecords() still finds it and selects the next row.
     * shortcut: a row added after beforeLoad (loadMore during the request) and then selected keeps its old id; map adds if users hit it
     * @protected
     */
    keepSelection() {
        const me    = this,
              sm    = me.selectionModel,
              keys  = me.rowKeys,
              store = me.store,
              newId = id => {
                  const record = keys.has(id) ? (store.allItems || store).get(keys.get(id)) : null;
                  return record ? me.getRecordId(record) : id
              };

        if (!keys || !sm?.selectedRows) {
            return
        }

        sm.anchorId != null && (sm.anchorId = newId(sm.anchorId));
        sm.cursorId != null && (sm.cursorId = newId(sm.cursorId));

        // in order, and after the deselects: neo's single select model deselects the others on selectRow()
        const ids = sm.selectedRows.map(newId);

        [...sm.selectedRows].forEach(id => ids.includes(id) || sm.deselectRow(id, true));
        ids.forEach(id => sm.isSelectedRow(id) || sm.selectRow(id, true))
    }
}

export default Neo.setupClass(View);
