import Column from './Column.mjs';

/**
 * @summary A boolean column whose check box a click toggles (legacy GO.grid.CheckColumn).
 * @description `type: 'check'` in GO.grid.GridPanel. A click in the cell sets the record's field to the
 * other boolean and fires `afterEdit` {record, dataField, value, oldValue} on the grid, like a cell editor.
 * It needs no `cellEditing`. A row whose `disabledField` is truthy, a cell the grid's `mayEditCell` refuses
 * and `readOnly: true` keep the value.
 *
 *     {type: 'check', dataField: 'enabled', text: t('Enabled')}
 *     grid.on('afterEdit', ({record, dataField}) => dataField === 'enabled' && store.save())
 * @class GO.grid.CheckColumn
 * @extends GO.grid.Column
 */
class CheckColumn extends Column {
    static config = {
        className: 'GO.grid.CheckColumn',
        /**
         * Record field that disables the check box of its row when truthy
         * @member {String} disabledField='disabled'
         */
        disabledField: 'disabled',
        /**
         * True shows the value only
         * @member {Boolean} readOnly=false
         */
        readOnly: false,
        width    : 60
    }

    /**
     * id of the grid's cellClick listener
     * @member {String|null} clickListener=null
     */
    clickListener = null

    /**
     * @summary Listens to the grid's cell clicks.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);
        this.clickListener = this.parent?.on('cellClick', this.onCellClick, this) || null
    }

    /**
     * @summary Removes the cell click listener.
     * @param {...*} args
     */
    destroy(...args) {
        const {parent} = this;

        this.clickListener && parent && !parent.isDestroyed && parent.un('cellClick', this.clickListener);
        super.destroy(...args)
    }

    /**
     * @summary Whether the user may toggle the record's check box.
     * @param {Object} record
     * @returns {Boolean}
     */
    canToggle(record) {
        const {mayEditCell} = this.parent || {};

        return !this.readOnly && !record?.[this.disabledField] && (!mayEditCell || mayEditCell(record, this.dataField) !== false)
    }

    /**
     * @summary A check box: material icon check_box or check_box_outline_blank.
     * @param {Object} data
     * @param {GO.grid.CheckColumn} data.column
     * @param {Object} data.record
     * @param {*} data.value
     * @returns {String}
     */
    cellRenderer({column, record, value}) {
        const cls = ['go-icon', 'go-check-column', column.canToggle(record) ? '' : 'go-disabled'].filter(Boolean).join(' ');

        return `<i class="${cls}" role="checkbox" aria-checked="${!!value}">${value ? 'check_box' : 'check_box_outline_blank'}</i>`
    }

    /**
     * @summary Toggles the record of a click in the column's cell.
     * @param {Object} event
     * @param {String} event.dataField
     * @param {Object} event.record
     * @protected
     */
    onCellClick({dataField, record}) {
        dataField === this.dataField && record && this.toggle(record)
    }

    /**
     * @summary Sets the record's field to the other boolean and fires `afterEdit` on the grid.
     * @param {Object} record
     * @returns {Boolean} false when the check box is disabled
     */
    toggle(record) {
        if (!this.canToggle(record)) {
            return false
        }

        const {dataField, parent} = this,
              oldValue = record.get(dataField),
              value    = !oldValue;

        record.set({[dataField]: value});
        parent?.fire('afterEdit', {dataField, oldValue, record, value});

        return true
    }
}

export default Neo.setupClass(CheckColumn);
