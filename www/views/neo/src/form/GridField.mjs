import Button           from '../button/Button.mjs';
import ComponentManager from '../../node_modules/neo.mjs/src/manager/Component.mjs';
import Container        from '../../node_modules/neo.mjs/src/container/Base.mjs';
import GridPanel        from '../grid/GridPanel.mjs';
import {escapeHtml}     from '../Format.mjs';
import {setDataAndFireLoad} from '../data/setData.mjs';
import {t}              from '../Translate.mjs';
import './nestedFields.mjs';

/**
 * Record field holding the row key: form rows may have no id
 * @type {String}
 */
const ROW_KEY = 'goRowKey';

/**
 * @summary An editable grid as one form field: its value is the array of row objects (ExtJS go.form.GridField).
 * @description The rows are edited in their cells (GO.grid.CellEditing), "+" below the grid adds a row with
 * `newRow` and edits its first editable cell, the bin at the end of a row removes it. The form sees one field
 * (`name`), not the cell editors (nestedFields.mjs). The value keeps the fields of `fields`, by default the
 * columns' dataFields.
 *
 *     {module: GridField, name: 'expiryDates', newRow: {months: 12},
 *      columns: [
 *          {dataField: 'name', text: t('Name'), editable: true},
 *          {dataField: 'months', text: t('Months'), editable: true, editor: {module: NumberField, minValue: 0}},
 *          {type: 'check', dataField: 'required', text: t('Required')}
 *      ]}
 *     // form value: {expiryDates: [{name: '…', months: 12, required: false}, …]}
 *
 * Where each row needs fields of its own (labels, several lines), GO.form.FormGroup is the better fit.
 * @class GO.form.GridField
 * @extends Neo.container.Base
 */
class GridField extends Container {
    static config = {
        className: 'GO.form.GridField',
        ntype    : 'go-gridfield',
        baseCls  : ['go-gridfield', 'neo-container'],
        flex     : 'none',
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * Grid columns (GO.grid.GridPanel); `editable: true` with an `editor` makes a cell editable
         * @member {Object[]} columns=[]
         */
        columns: [],
        /**
         * Fields of a row value, default: the columns' dataFields
         * @member {String[]|null} fields=null
         */
        fields: null,
        /**
         * Values of a row the "+" adds
         * @member {Object} newRow={}
         */
        newRow: {},
        /**
         * Extra GO.grid.GridPanel configs, e.g. {mayEditCell}
         * @member {Object|null} gridConfig=null
         */
        gridConfig: null,
        /**
         * Text shown without rows
         * @member {String} emptyText=t('Empty')
         */
        emptyText: t('Empty')
    }

    /** marks it as a field for forms (nestedFields.mjs) */
    isContainerField = true
    /** @member {String|null} name=null */
    name = null
    /** @member {Boolean} required=false */
    required = false
    /** value at the last reset (isDirty) */
    originalValue = []
    /** next generated row key */
    rowKey = 0
    /** the store the grid created for the rows, destroyed with the field */
    ownStore = null
    /** {value, reset} set before the grid existed */
    pendingValue = null

    /**
     * @summary Creates the grid and the add button, wires the row removal and the change events.
     */
    onConstructed() {
        super.onConstructed();

        let me     = this,
            fields = me.getFieldNames(),
            grid;

        me.add([{
            module     : GridPanel,
            reference  : 'grid',
            cellEditing: true,
            emptyText  : me.emptyText,
            emptyIcon  : null,
            flex       : 'none',
            store      : {
                keyProperty: ROW_KEY,
                model      : {keyProperty: ROW_KEY, fields: [{name: ROW_KEY, type: 'String'}, ...fields.map(name => ({name}))]},
                data       : []
            },
            ...me.gridConfig,
            // the value keeps the order of the rows: no header sort
            columns: [...me.columns.map(column => ({sortable: false, ...column})), {
                dataField: ROW_KEY,
                text     : '',
                width    : 48,
                hideable : false,
                sortable : false,
                renderer : () => `<i class="go-icon go-gridfield-remove" title="${escapeHtml(t('Delete'))}">delete</i>`
            }]
        }, {
            module   : Button,
            reference: 'addButton',
            cls      : ['go-gridfield-add'],
            flex     : 'none',
            icon     : 'add',
            tooltip  : t('Add'),
            handler  : () => me.addRow()
        }]);

        grid = me.getGrid();
        // a store instance in gridConfig is borrowed; a config or class made the grid create one
        me.ownStore = Neo.typeOf(me.gridConfig?.store) === 'NeoInstance' ? null : grid.store;

        grid.on('cellClick', ({dataField, record}) => dataField === ROW_KEY && record && me.removeRow(record));
        grid.store.on({
            mutate      : me.onRowsChange,
            recordChange: me.onRowsChange,
            scope       : me
        });

        if (me.pendingValue) {
            const {value, reset} = me.pendingValue;

            me.pendingValue = null;
            me.applyValue(value, reset)
        }

        me.fitGrid()
    }

    /**
     * @summary The grid of the rows.
     * @returns {GO.grid.GridPanel}
     */
    getGrid() {
        return this.getReference('grid')
    }

    /**
     * @summary Fields of a row value: `fields` or the columns' dataFields.
     * @returns {String[]}
     */
    getFieldNames() {
        return this.fields || this.columns.map(column => column.dataField).filter(Boolean)
    }

    /**
     * @summary Sizes the grid to its rows (one empty row's height without rows).
     * @protected
     */
    fitGrid() {
        const grid = this.getGrid();

        grid && grid.fitToRows(Math.max(grid.store.count, 1))
    }

    /**
     * @summary Fires change on the field and fieldChange on the forms above it.
     * @protected
     */
    onRowsChange() {
        let me = this;

        me.fitGrid();

        if (me.suspendChange) {
            return
        }

        const value = me.getSubmitValue();

        me.fire('change', {component: me, value});
        ComponentManager.getParents(me).forEach(parent => {
            Neo.form?.Container && parent instanceof Neo.form.Container && parent.fire('fieldChange', {component: me, value})
        })
    }

    /**
     * @summary Records of rows: the row values with a generated key.
     * @param {Object[]} rows
     * @returns {Object[]}
     * @protected
     */
    toRecords(rows) {
        return rows.map(row => ({...row, [ROW_KEY]: String(++this.rowKey)}))
    }

    /**
     * @summary Adds a row with `newRow` (and `values`) and edits its first editable cell.
     * @param {Object} [values]
     * @returns {Object} the record
     */
    addRow(values = {}) {
        let me       = this,
            grid     = me.getGrid(),
            [record] = grid.store.add(me.toRecords([{...me.newRow, ...values}]), true),
            column   = grid.columns.items.find(item => item.editable);

        column && grid.cellEditingReady?.then(plugin => plugin && !plugin.isDestroyed && plugin.editInSight(record, column.dataField));

        return record
    }

    /**
     * @summary Removes a row, cancelling its open cell edit.
     * @param {Object} record
     */
    removeRow(record) {
        const grid    = this.getGrid(),
              session = grid.getPlugin('grid-cell-editing')?.session;

        // the editor of a removed row has no record to write to
        session && grid.view.getRecordId(record) === session.recordId && grid.getPlugin('grid-cell-editing').cancelEdit();
        grid.store.remove(record)
    }

    /**
     * @summary The rows' values with the fields of getFieldNames(). An open cell edit is not in it yet: it
     * commits when the focus leaves it (a click on Save).
     * @returns {Object[]}
     */
    getSubmitValue() {
        const grid   = this.getGrid(),
              fields = this.getFieldNames();

        if (!grid) {
            return this.pendingValue?.value || []
        }

        return grid.store.items.map(record => Object.fromEntries(fields.map(name => [name, record.get(name) ?? null])))
    }

    /**
     * @summary Same as getSubmitValue().
     * @returns {Object[]}
     */
    getValue() {
        return this.getSubmitValue()
    }

    /**
     * @summary The rows' values (getSubmitValue()).
     * @returns {Object[]}
     */
    get value() {
        return this.getSubmitValue()
    }

    /**
     * @summary Replaces the rows.
     * @param {Object[]|null} value
     */
    set value(value) {
        this.applyValue(value)
    }

    /**
     * @summary Replaces the rows (`reset`: also as the original value).
     * @param {Object[]|null} value
     * @param {Boolean} [reset=false]
     * @protected
     */
    applyValue(value, reset = false) {
        let me   = this,
            grid = me.getGrid();

        if (!grid) {
            me.pendingValue = {value, reset};
            return
        }

        me.suspendChange = true;
        grid.getPlugin('grid-cell-editing')?.cancelEdit();
        // also an equal array: neo skips `store.data = []` after rows were added
        setDataAndFireLoad(grid.store, me.toRecords(Array.isArray(value) ? value : []));
        me.suspendChange = false;
        me.fitGrid();

        reset && (me.originalValue = Neo.clone(me.getSubmitValue(), true))
    }

    /**
     * @summary Replaces the rows and takes them as the original value (isDirty).
     * @param {Object[]} [value=[]]
     */
    reset(value = []) {
        this.applyValue(value, true)
    }

    /**
     * @summary The field's name: neo form.Container#getFieldPath() / Neo.form.field.Base#getPath()
     * @returns {String|null}
     */
    getPath() {
        return this.name || null
    }

    /**
     * @summary Always null: the grid's cell editors are no fields of the form.
     * @returns {null}
     */
    get formGroup() {
        return null
    }

    /**
     * @summary Ignored, see the getter.
     * @param {*} value
     */
    set formGroup(value) {}

    /**
     * @summary Whether the rows differ from the value of the last reset().
     * @returns {Boolean}
     */
    get isDirty() {
        return !Neo.isEqual(this.getSubmitValue(), this.originalValue)
    }

    /**
     * @summary Required and no rows.
     * @returns {Boolean}
     */
    isEmptyAndRequired() {
        return this.required && !this.getGrid()?.store.count
    }

    /**
     * @summary Valid unless required and empty, or an open cell edit holds an invalid draft.
     * @returns {Boolean}
     */
    isValid() {
        const editor = this.getGrid()?.getPlugin('grid-cell-editing')?.session?.editor;

        // an open cell edit with an invalid draft
        return !this.isEmptyAndRequired() && editor?.isValid?.() !== false
    }

    /**
     * @summary Commits an open cell edit first: an invalid draft stays open and makes the field invalid.
     * @param {Boolean} [silent=true]
     * @returns {Boolean}
     */
    validate(silent = true) {
        const plugin = this.getGrid()?.getPlugin('grid-cell-editing');

        return (!plugin?.session || plugin.completeEdit()) && this.isValid()
    }

    /**
     * @summary Destroys the store the grid created for the rows (neo's grid only lets go of it), not a store
     * instance `gridConfig` passed in.
     * @param {...*} args
     */
    destroy(...args) {
        const store = this.ownStore;

        super.destroy(...args);
        store && !store.isDestroyed && store.destroy()
    }

    /**
     * @summary neo's setValues() sets {value}: routes it to the value setter.
     * @param {Object} values
     * @param {...*} args
     * @returns {*}
     */
    set(values, ...args) {
        // neo's setValues() → set({value}): our setter, not a reactive config
        if (values && Object.hasOwn(values, 'value')) {
            const {value, ...rest} = values;

            this.value = value;
            return Object.keys(rest).length ? super.set(rest, ...args) : undefined
        }

        return super.set(values, ...args)
    }
}

export default Neo.setupClass(GridField);
