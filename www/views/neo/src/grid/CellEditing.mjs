import NeoCellEditing from '../../node_modules/neo.mjs/src/grid/plugin/CellEditing.mjs';

/**
 * @summary neo's cell editing with the hooks of ExtJS EditorGridPanel: `mayEditCell` refuses a cell
 * (beforeedit), `afterEdit` reports a changed value (afteredit).
 * @description GO.grid.GridPanel creates it for `cellEditing: true`. A column opts in with `editable: true`
 * and configures its field with `editor` (neo's TextField without one):
 *
 *     {module: GridPanel, cellEditing: true, mayEditCell: (record, dataField) => !record.locked,
 *      columns: [
 *          {dataField: 'name', text: t('Name'), editable: true},
 *          {dataField: 'qty', text: t('Quantity'), editable: true, editor: {module: NumberField, minValue: 0}},
 *          {dataField: 'unitId', text: t('Unit'), editable: true,
 *           editor: {module: ComboBox, entity: 'Unit'}, renderer: ({record}) => escapeHtml(record.unitName)}
 *      ]}
 *     grid.on('afterEdit', ({record, dataField, value, oldValue, editorValue}) => …)
 *
 * The editor commits `getSubmitValue()`: the id for a GO.form.ComboBox. `editorValue` is the editor's
 * `value`, the picked entity of a ComboBox, so a listener can copy its name into the field the renderer shows.
 * @class GO.grid.CellEditing
 * @extends Neo.grid.plugin.CellEditing
 */
class CellEditing extends NeoCellEditing {
    static config = {
        className: 'GO.grid.CellEditing'
    }

    /**
     * @summary Refuses a cell the grid's `mayEditCell(record, dataField)` rejects.
     * @param {Object} record
     * @param {String} dataField
     * @param {Boolean} [allowSuspended=false]
     * @returns {Boolean}
     */
    startEdit(record, dataField, allowSuspended=false) {
        const {mayEditCell} = this.owner;

        if (mayEditCell && record && !mayEditCell(record, dataField)) {
            return false
        }

        return super.startEdit(record, dataField, allowSuspended)
    }

    /**
     * @summary Enter on a check box (GO.grid.CheckColumn) clicks it and edits no cell.
     * @param {Object} data neo DOM event
     * @protected
     */
    onEnterKey(data) {
        data?.path?.some(node => node.cls?.includes('go-check-column')) || super.onEnterKey(data)
    }

    /**
     * @summary Commits like neo, then fires `afterEdit` on the grid when the record's value changed.
     * @returns {Boolean} false while the draft is invalid
     */
    completeEdit() {
        const {session} = this;

        if (!session) {
            return true
        }

        const {dataField, editor} = session,
              record      = this.getRecord(session),
              oldValue    = record?.get(dataField),
              // super destroys the editor
              editorValue = editor.value,
              done        = super.completeEdit();

        if (done && record && !Neo.isEqual(record.get(dataField), oldValue)) {
            this.owner.fire('afterEdit', {dataField, editorValue, oldValue, record, value: record.get(dataField)})
        }

        return done
    }
}

export default Neo.setupClass(CellEditing);
