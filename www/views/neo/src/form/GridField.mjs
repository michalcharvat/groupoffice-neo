import Button           from '../button/Button.mjs';
import ComponentManager from '../../node_modules/neo.mjs/src/manager/Component.mjs';
import Container        from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar          from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import {dropIndex, enableDragDrop} from '../component/dragDrop.mjs';
import {confirmDelete}  from '../data/destroyEntities.mjs';
import GridPanel        from '../grid/GridPanel.mjs';
import {escapeHtml}     from '../Format.mjs';
import {intercept}      from '../../node_modules/neo.mjs/src/util/Function.mjs';
import MenuList         from '../menu/List.mjs';
import {notifyError}    from '../Notify.mjs';
import SearchButton     from '../toolbar/SearchButton.mjs';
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
 * Rows edited in a dialog (ExtJS crew VoyageContractGrid pattern): with `rowDialog` the Add button sits in a
 * toolbar above the grid, a double click or the row ⋮ Edit opens the dialog, ⋮ Delete asks first (by
 * `displayField`). `rowDialog` is a dialog class, created with {appName, windowId, row, isNew, onSubmit}, or a
 * function called with that object. The dialog calls `onSubmit(values)` on each Apply / Save: the first call of
 * a new row adds it, the next ones update it; after the rows were replaced (reset, a new value) it is ignored. A function may instead return a Promise of the values (null:
 * cancelled). `sortable: true` lets the user drag rows before or after another.
 *
 *     {module: GridField, name: 'items', rowDialog: ItemDialog, sortable: true, columns: [...]}
 *     // ItemDialog: `row` holds the values, Apply calls this.onSubmit(values), Save also closes
 *
 * `searchFields` adds a search to the toolbar (rowDialog; GO.toolbar.SearchButton, reference `search`): it shows
 * the rows whose fields contain the text (case ignored; ExtJS tbsearch with store.filterBy). The value stays all
 * rows: getRecords() / getRecord() reach the hidden ones too. A row whose searched fields change shows or hides
 * again (`reapplyOnRecordChange`). Adding a row and a new value clear the search (the new rows show). Other filters
 * of the grid's store stay.
 *
 *     {module: GridField, name: 'items', rowDialog: ItemDialog, searchFields: ['name'], columns: [...]}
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
         * Dialog of a row: a class, or ({row, isNew, onSubmit, field}) => dialog | Promise<values|null>
         * @member {Function|null} rowDialog=null
         */
        rowDialog: null,
        /**
         * Field naming a row in the delete question (rowDialog)
         * @member {String} displayField='name'
         */
        displayField: 'name',
        /**
         * Rows are dragged before or after another
         * @member {Boolean} sortable=false
         */
        sortable: false,
        /**
         * Text shown without rows
         * @member {String} emptyText=t('Empty')
         */
        emptyText: t('Empty'),
        /**
         * Shows emptyText in the grid's empty row (the grid is sized to its rows, a GridPanel empty state has no room)
         * @member {Boolean} showEmptyText=false
         */
        showEmptyText: false,
        /**
         * The user may add rows: false hides Add (or disables it, addDenied); the Add handler checks it too
         * @member {Boolean} mayAdd_=true
         */
        mayAdd_: true,
        /**
         * Add while mayAdd is false: 'hide' or 'disable'
         * @member {String} addDenied='hide'
         */
        addDenied: 'hide',
        /**
         * Text of the Add button (default: the icon only)
         * @member {String|null} addText=null
         */
        addText: null,
        /**
         * The user may remove rows: false (no bin column; the row ⋮ Delete disabled) or (row, record) => Boolean
         * per row (the bin shows on those rows). Checked again when a bin or Delete is clicked; removeRow() does
         * not check it
         * @member {Boolean|Function} mayRemove=true
         */
        mayRemove: true,
        /**
         * rowDialog: the items of the toolbar above the grid, ({add, search}) => Object[] (default ['->', add],
         * with searchFields ['->', search, add]; search is null without searchFields). The toolbar is the `toolbar`
         * reference, Add the `addButton` reference, the search the `search` reference
         * @member {Function|null} toolbarItems=null
         */
        toolbarItems: null,
        /**
         * rowDialog: the row ⋮, ({edit, delete}, record) => Object[] (default [edit, separator, delete])
         * @member {Function|null} rowMenuItems=null
         */
        rowMenuItems: null,
        /**
         * rowDialog: row fields the toolbar search looks in; null: no search
         * @member {String[]|null} searchFields=null
         */
        searchFields: null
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
    /** {value, reset} set before the grid existed */
    pendingValue = null
    /** counts value replacements: a dialog opened before one no longer writes */
    valueGeneration = 0
    /** the search text the rows are filtered by (searchFields), lower case */
    searchText = ''
    /** filterBy of the search's store filter */
    searchFilterBy = null

    /**
     * @summary Creates the grid and the add button, wires the row removal and the change events.
     */
    onConstructed() {
        super.onConstructed();

        let me       = this,
            fields   = me.getFieldNames(),
            inDialog = !!me.rowDialog,
            add      = {
                module   : Button,
                reference: 'addButton',
                icon     : 'add',
                ...me.addText ? {text: me.addText} : null,
                tooltip  : t('Add'),
                hidden   : !me.mayAdd && me.addDenied === 'hide',
                disabled : !me.mayAdd && me.addDenied === 'disable',
                handler  : () => me.mayAdd && (inDialog ? me.openRowDialog(null) : me.addRow())
            },
            search   = inDialog && me.searchFields?.length ? {
                module   : SearchButton,
                reference: 'search',
                flex     : 'none',
                listeners: {search: ({text}) => me.searchRows(text)}
            } : null,
            grid;

        me.add([...inDialog ? [{
            module   : Toolbar,
            reference: 'toolbar',
            flex     : 'none',
            cls      : ['go-bg-mid', 'go-border-bottom'],
            items    : (me.toolbarItems ? me.toolbarItems({add: {...add, ui: 'primary'}, search}) : ['->', search, {...add, ui: 'primary'}]).filter(Boolean)
        }] : [], {
            module     : GridPanel,
            phoneList  : false, // a table on a phone: the cells are edited in place
            reference  : 'grid',
            // a double click opens the row dialog, it does not edit the cell
            cellEditing: !inDialog,
            emptyText  : me.emptyText,
            emptyIcon  : null,
            emptyRow   : me.showEmptyText,
            flex       : 'none',
            store      : {
                keyProperty: ROW_KEY,
                model      : {keyProperty: ROW_KEY, fields: [{name: ROW_KEY, type: 'String'}, ...fields.map(name => ({name}))]},
                data       : []
            },
            // the row elements carry the row key (data-record-id): the drop finds the rows by it
            ...me.sortable ? {useInternalId: false} : null,
            ...me.gridConfig,
            // the value keeps the order of the rows: no header sort
            columns: [...me.columns.map(column => ({sortable: false, ...column})), ...inDialog ? [{
                ...GridPanel.rowMenuColumn(),
                // no id by record.id: form rows have none
                renderer: () => `<i class="go-icon go-row-menu" title="${escapeHtml(t('More options'))}">more_vert</i>`
            }] : me.mayRemove === false ? [] : [{
                dataField: ROW_KEY,
                text     : '',
                width    : 48,
                hideable : false,
                sortable : false,
                renderer : ({record}) => record && me.mayRemoveRow(record) ? `<i class="go-icon go-gridfield-remove" title="${escapeHtml(t('Delete'))}">delete</i>` : ''
            }]]
        }, ...inDialog ? [] : [{...add, cls: ['go-gridfield-add'], flex: 'none'}]]);

        grid = me.getGrid();

        grid.on('cellClick', ({data, dataField, record}) => {
            if (!record) {
                return
            }

            if (inDialog && dataField === 'rowMenu') {
                const cell = data.path.find(node => node.cls?.includes('neo-grid-cell'));
                me.showRowMenu(record, cell?.id || data.currentTarget)
            } else if (!inDialog && dataField === ROW_KEY && me.mayRemoveRow(record)) {
                me.removeRow(record)
            }
        });
        inDialog && grid.on('rowDoubleClick', ({record}) => record && me.openRowDialog(record));
        me.sortable && me.enableRowDrag();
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
     * @summary The records of all rows, also those the search hides, in row order.
     * @returns {Object[]}
     */
    getRecords() {
        const store = this.getGrid()?.store;

        return store ? (store.allItems || store).items : []
    }

    /**
     * @summary The record of a row by its row key, also when the search hides it.
     * @param {String} key
     * @returns {Object|null}
     */
    getRecord(key) {
        const store = this.getGrid()?.store;

        return key == null || !store ? null : (store.allItems || store).get(key) || null
    }

    /**
     * @summary Empties the toolbar search and shows all rows.
     * @protected
     */
    clearSearch() {
        // without searchFields there is no search
        this.searchFields?.length && this.getReference('search')?.clearSearch();
        this.searchText && this.searchRows('')
    }

    /**
     * @summary Shows only the rows whose searchFields contain the text (case ignored); an empty text shows all.
     * @param {String|null} text
     */
    searchRows(text) {
        const me     = this,
              store  = me.getGrid()?.store,
              query  = String(text ?? '').trim().toLowerCase(),
              fields = me.searchFields || [];

        me.searchText = query;

        if (!store) {
            return
        }

        // the search's filter only: others of the store stay (also those without filterBy, before a first search)
        const others = (store.filters || []).filter(filter => !me.searchFilterBy || filter.filterBy !== me.searchFilterBy);

        // filterBy: true filters the row out
        me.searchFilterBy = query ? ({item}) => !fields.some(name => String(item[name] ?? '').toLowerCase().includes(query)) : null;
        store.filters = [...others, ...query ? [{
            filterBy             : me.searchFilterBy,
            fields,
            // an edited row shows or hides by its new values
            reapplyOnRecordChange: true
        }] : []];
        me.fitGrid()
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
     * @summary Rows dragged before or after another change their order.
     * @protected
     */
    async enableRowDrag() {
        const grid = this.getGrid();

        try {
            await grid.mountedPromise;

            grid.isDestroyed || await enableDragDrop(grid, {
                drag    : '.neo-grid-row',
                drop    : '.neo-grid-row',
                group   : this.id,
                position: 'between',
                onDrop  : ({source, targetRecordId, position}) => this.moveRow(source?.recordId, targetRecordId, position)
            })
        } catch (e) {
            console.error('GridField row drag and drop', e)
        }
    }

    /**
     * @summary Moves a row before or after another (a drop), as a change of the user.
     * @param {String|null} key row key of the moved row
     * @param {String|null} targetKey row key of the row it was dropped on
     * @param {String} position before or after
     */
    moveRow(key, targetKey, position) {
        const me      = this,
              store   = me.getGrid()?.store,
              rows    = me.getRecords().map(record => ({[ROW_KEY]: record[ROW_KEY], ...me.rowValues(record)})),
              indexOf = k => k == null ? -1 : rows.findIndex(row => row[ROW_KEY] === String(k)),
              from    = indexOf(key),
              target  = indexOf(targetKey),
              to      = from < 0 || target < 0 ? -1 : dropIndex(from, target, position);

        if (to < 0 || to === from) {
            return
        }

        rows.splice(to, 0, rows.splice(from, 1)[0]);
        me.suspendChange = true;
        setDataAndFireLoad(store, rows);
        // the new rows are added unfiltered: the search applies again
        me.searchText && me.searchRows(me.searchText);
        me.suspendChange = false;
        me.onRowsChange()
    }

    /**
     * @summary Opens `rowDialog` for a row, or for a new one (record null). Each onSubmit(values) of the
     * dialog adds the row (the first one of a new row, or when the row was removed meanwhile) or updates it.
     * @param {Object|null} record
     * @returns {*} what the dialog class or function returned
     */
    openRowDialog(record) {
        let me     = this,
            dialog = me.rowDialog,
            key    = record ? record[ROW_KEY] : null,
            generation = me.valueGeneration,
            result;

        if (!dialog) {
            return null
        }

        const onSubmit = values => {
            // the rows were replaced (another entity loaded): the dialog's row is not among them
            if (!values || me.isDestroyed || generation !== me.valueGeneration) {
                return
            }

            // also a row the search hides now
            const existing = me.getRecord(key);

            if (existing) {
                const fields = me.getFieldNames();
                existing.set(Object.fromEntries(Object.entries(values).filter(([name]) => fields.includes(name))))
            } else if (me.mayAdd) {
                // a new row (or one removed meanwhile) is an add: not after Add was taken away
                key = me.addRow(values)[ROW_KEY]
            }
        };

        // a copy: a cancelled dialog leaves the row and newRow as they were
        const config = {appName: me.appName, windowId: me.windowId, row: Neo.clone(record ? me.rowValues(record) : me.newRow, true),
            isNew: !record, onSubmit};

        try {
            result = dialog.isClass ? Neo.create(dialog, config) : dialog({...config, field: me});
        } catch (e) {
            notifyError(me, e);
            return null
        }

        if (typeof result?.then === 'function') {
            result.then(onSubmit, e => me.isDestroyed || notifyError(me, e))
        } else if (typeof result?.close === 'function') {
            // the row dialog closes with the field (a closable that is no GO.Window: through the field's destroy())
            result.registerOwner ? result.registerOwner(me) : intercept(me, 'destroy', () => {result.isDestroyed || result.close(); return true})
        }

        return result
    }

    /**
     * @summary Shows or hides Add, or enables or disables it (addDenied).
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMayAdd(value, oldValue) {
        const button = this.getReference?.('addButton');

        button && (button[this.addDenied === 'disable' ? 'disabled' : 'hidden'] = !value)
    }

    /**
     * @summary Whether the user may remove the row (mayRemove).
     * @param {Object} record
     * @returns {Boolean}
     */
    mayRemoveRow(record) {
        const {mayRemove} = this;

        return typeof mayRemove === 'function' ? !!mayRemove(this.rowValues(record), record) : mayRemove !== false
    }

    /**
     * @summary The items of a row's ⋮ (rowDialog): rowMenuItems() of Edit and Delete, or Edit, separator, Delete.
     * Delete is disabled when the row may not be removed (mayRemove).
     * @param {Object} record
     * @returns {Object[]}
     */
    rowMenuItemsOf(record) {
        const me    = this,
              items = {
                  edit  : {text: t('Edit'), icon: 'edit', handler: () => me.openRowDialog(record)},
                  delete: {text: t('Delete'), icon: 'delete', disabled: !me.mayRemoveRow(record), handler: () => me.deleteRow(record)}
              };

        return (me.rowMenuItems?.(items, record) || [items.edit, {separator: true}, items.delete]).filter(Boolean)
    }

    /**
     * @summary The ⋮ of a row (rowDialog): rowMenuItemsOf().
     * @param {Object} record
     * @param {String} target DOM id the menu aligns to
     */
    showRowMenu(record, target) {
        const me = this;

        MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target,
            items   : me.rowMenuItemsOf(record)
        })
    }

    /**
     * @summary Removes a row after "Confirm delete" (the wording of destroyEntities()).
     * @param {Object} record
     * @returns {Promise<Boolean>} true when removed
     */
    async deleteRow(record) {
        const me = this;

        if (!me.mayRemoveRow(record) || !await confirmDelete(me, [me.rowValues(record)], {displayField: me.displayField}) || me.isDestroyed || record.isDestroyed) {
            return false
        }

        // the dialog was open while the rows were replaced: that row is gone; or it may not be removed any more
        if (!me.getRecord(record[ROW_KEY]) || !me.mayRemoveRow(record)) {
            return false
        }

        me.removeRow(record);
        return true
    }

    /**
     * @summary A row's values with the fields of getFieldNames().
     * @param {Object} record
     * @returns {Object}
     */
    rowValues(record) {
        return Object.fromEntries(this.getFieldNames().map(name => [name, record.get(name) ?? null]))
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
        // the store would filter out a new row the search does not match; also a search still being typed
        this.clearSearch();

        let me       = this,
            grid     = me.getGrid(),
            [record] = grid.store.add(me.toRecords([{...me.newRow, ...values}]), true),
            column   = grid.columns.items.find(item => item.editable);

        // a row of the row dialog is not edited in its cells
        column && !me.rowDialog && grid.cellEditingReady?.then(plugin => plugin && !plugin.isDestroyed && plugin.editInSight(record, column.dataField));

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
        const grid = this.getGrid();

        if (!grid) {
            return this.pendingValue?.value || []
        }

        // also the rows the search hides
        return this.getRecords().map(record => this.rowValues(record))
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

        me.valueGeneration++;
        me.suspendChange = true;
        grid.getPlugin('grid-cell-editing')?.cancelEdit();
        // new rows show unfiltered, also not filtered by a search still being typed
        me.clearSearch();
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
        return this.required && !this.getRecords().length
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
