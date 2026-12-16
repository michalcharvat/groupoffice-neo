/**
 * Selects a grid row from code (deep link, after create) so that it is painted.
 *
 * neo's selectRow() does not fire selectionChange. Right after a store load the grid
 * re-renders its rows for a while (layout passes, up to ~2s); the DOM row can end up
 * without the selected class while the vnode has it, and later updates diff against
 * that vnode. So: select, then watch the DOM row for 3s and, whenever it lacks the class,
 * toggle the selection once more.
 *
 * @param {Neo.grid.Container} grid
 * @param {String|Number} recordId
 * @param {Function} [onSelected] called once the row got selected (not when it was gone or the user
 * picked another row first), e.g. to fire selectionChange
 * @returns {Promise<void>}
 */
export async function selectRow(grid, recordId, onSelected) {
    // the record's key by the store's keyProperty (a store keyed by `code` has no record.id)
    const {store: keyStore} = grid,
          keyOf = row => keyStore.getKey ? keyStore.getKey(row) : row.id,
          // the store's own key: a deep link passes the id as a string, the grid selects numbers
          found = grid.store.get(recordId),
          // a load (push refresh) during the wait below gives the row a new row id: find it again by entity id
          key   = found ? keyOf(found) : recordId;
    found && (recordId = grid.view.getRecordId(found));

    const sm         = grid.view.selectionModel,
          store      = grid.store,
          generation = grid.goSelectGeneration = (grid.goSelectGeneration || 0) + 1,
          // another store meanwhile: its row with that id is another record
          current    = () => !grid.isDestroyed && grid.goSelectGeneration === generation && grid.store === store,
          // row id → entity id of the rows now: a load during the wait replaces the row ids a click selected
          rowEntity  = new Map((store.items || []).map(row => [String(grid.view.getRecordId(row)), String(keyOf(row))])),
          entityOf   = id => {
              const row = store.get(id);
              return row ? String(keyOf(row)) : rowEntity.get(String(id)) ?? null
          },
          before     = [...sm.selectedRows],
          // a row the user selected since this call (rows selected before are replaced), by entity id:
          // a click on this row before a load replaced it is no other pick
          userPicked = () => sm.selectedRows.some(id => !before.includes(id) && entityOf(id) !== String(key));

    // called from a store load listener: let the grid finish its own load handling first
    await grid.timeout(50);

    const record = current() ? store.get(key) : null;
    record && (recordId = grid.view.getRecordId(record));

    // gone, or the user clicked a row meanwhile
    if (!record || userPicked()) {
        return
    }

    // only this row, also in a multi select grid (GO.grid.RowSelectionModel)
    [...sm.selectedRows].forEach(id => id !== recordId && sm.deselectRow(id));
    sm.isSelectedRow(recordId) || sm.selectRow(recordId);
    // a click on the row before a load replaced it left the anchor (GO.grid.RowSelectionModel) on its old row id
    sm.anchorId != null && entityOf(sm.anchorId) === String(key) && (sm.anchorId = recordId);
    // a deep link on a phone: the list marks the row too
    grid.syncPhoneSelection?.();
    onSelected?.();

    for (let attempt = 0; attempt < 10; attempt++) {
        await grid.timeout(300);

        // the store of this call: current() catches a switch (grid.store may be null by now)
        const record = store.get(recordId);
        // gone, or the user selected something else meanwhile
        if (!current() || !record || !sm.isSelectedRow(recordId)) {
            return
        }

        const row = grid.view.bodies.map(body => body.getRow(record)).find(Boolean);

        if (row) {
            const {className} = await Neo.main.DomAccess.getAttributes({id: row.id, attributes: 'className', windowId: grid.windowId});

            if (!current() || !sm.isSelectedRow(recordId)) {
                return
            }

            // keep watching: a later layout pass can drop the class again
            if (className?.split(' ').includes(sm.selectedCls)) {
                continue
            }
        }

        sm.deselectRow(recordId);
        await grid.timeout(20);

        // a click meanwhile selected another row (or a newer selectRow() call took over)
        if (!current() || sm.selectedRows.length) {
            return
        }

        sm.selectRow(recordId);
        // a clear during the wait above may have cleared the phone list's mark as well
        grid.syncPhoneSelection?.()
    }
}
