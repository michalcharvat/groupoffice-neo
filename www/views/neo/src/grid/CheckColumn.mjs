import Column from './Column.mjs';
import MenuList from '../menu/List.mjs';
import {t}    from '../Translate.mjs';

/**
 * @summary A boolean column whose check box a click toggles (legacy GO.grid.CheckColumn).
 * @description `type: 'check'` in GO.grid.GridPanel. A click in the cell sets the record's field to the
 * other boolean and fires `afterEdit` {record, dataField, value, oldValue} on the grid, like a cell editor.
 * It needs no `cellEditing`. A row whose `disabledField` is truthy, a cell the grid's `mayEditCell` refuses
 * and `readOnly: true` keep the value.
 *
 *     {type: 'check', dataField: 'enabled', text: t('Enabled')}
 *     grid.on('afterEdit', ({record, dataField}) => dataField === 'enabled' && store.save())
 *
 * `headerCheck: true` puts a check box in the header (classic CheckboxSelectionModel's header): it checks every row
 * that may be toggled, or clears them when all are checked, with an `afterEdit` per changed row. shortcut: the box
 * replaces the header text (a CSV export of the grid reads no heading there) and follows the grid's first store and
 * all loaded rows (not a store set later, not collapsed groups); upgrade when a grid needs one of those.
 *
 * The box is a button: Tab focuses it, Space (or Enter) toggles it with the same click. A box that cannot be toggled
 * is aria-disabled and out of the Tab order; a click on it still selects its row.
 *
 * `selection: true` shows the row's selection instead of a field (classic Ext.grid.CheckboxSelectionModel), with
 * GO.grid.CheckboxSelectionModel, which toggles a row on a click; its header box selects every row or none:
 *
 *     {multiSelect: false, viewConfig: {selectionModel: {module: CheckboxSelectionModel}},
 *      columns: [{type: 'check', selection: true, headerCheck: true}, …]}
 *
 * A right click on a row's box of that column opens "Select all" / "Select none" / "Deselect others" (GOUI
 * checkboxselectcolumn).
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
         * A check box in the header checks or clears every row
         * @member {Boolean} headerCheck=false
         */
        headerCheck: false,
        /**
         * The check box shows the row's selection (GO.grid.CheckboxSelectionModel), not a field; dataField only
         * names the column
         * @member {Boolean} selection=false
         */
        selection: false,
        /**
         * True shows the value only
         * @member {Boolean} readOnly=false
         */
        readOnly: false,
        width    : 60
    }

    /**
     * Config of a `selection: true` column: no field to read (dataField only names it for its header button), nothing
     * to sort or hide; GO.grid.GridPanel applies it before it builds the header buttons
     * @member {Object} selectionDefaults
     * @static
     */
    static selectionDefaults = {dataField: 'goCheckSelection', sortable: false, hideable: false, text: '', cellCls: 'go-check-selection-cell'}

    /**
     * @summary Header defaults GO.grid.GridPanel.visibleColumns() puts under the config: a 60px width. A check
     * column's width stays px in every density (its box is a 20px icon), a configured one too.
     * @returns {Object}
     */
    static columnDefaults() {
        return {width: 60}
    }

    /**
     * Store and selection model the header box follows, and their listeners
     * @member {Object|null} headerBinding=null
     */
    headerBinding = null

    /**
     * id of the grid's cellClick listener
     * @member {String|null} clickListener=null
     */
    clickListener = null

    /**
     * The grid's contextmenu DOM listener of a `selection: true` column
     * @member {Object|null} menuListener=null
     */
    menuListener = null

    /**
     * @summary Listens to the grid's cell clicks.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config.selection ? {...CheckColumn.selectionDefaults, ...config, dataField: config.dataField || 'goCheckSelection'} : config);

        const me = this;

        me.clickListener = me.selection ? null : me.parent?.on('cellClick', me.onCellClick, me) || null;
        // the grid makes its header buttons, store and selection model after its columns
        me.headerCheck && me.timeout(0).then(() => me.isDestroyed || me.bindHeader());
        me.selection && me.timeout(0).then(() => me.isDestroyed || me.bindSelectionMenu())
    }

    /**
     * @summary A right click on a row's box opens the selection menu, not the browser's (nor the grid's row menu:
     * GO.grid.GridPanel.onRowMenuEvent() skips the cell).
     * @protected
     */
    bindSelectionMenu() {
        const me   = this,
              grid = me.parent;

        if (!grid?.addDomListeners) {
            return
        }

        me.menuListener = {contextmenu: me.onSelectionMenu, scope: me};
        grid.addDomListeners(me.menuListener);
        Neo.main.DomEvents.registerPreventDefaultTargets({name: 'contextmenu', cls: ['go-check-selection-cell'], windowId: grid.windowId})
    }

    /**
     * @summary The menu of a right click on a row's selection box: Select all, Select none, Deselect others.
     * @param {Object} data neo DOM event
     * @protected
     */
    onSelectionMenu(data) {
        const me     = this,
              grid   = me.parent,
              path   = data.path || [],
              cell   = path.find(node => node.cls?.includes('go-check-selection-cell')),
              row    = cell && path.find(node => node.cls?.includes('neo-grid-row') && node.data?.recordId),
              record = row && grid?.store?.get(row.data.recordId);

        if (me.isDestroyed || !record) {
            return
        }

        MenuList.showAt({
            appName : grid.appName,
            windowId: grid.windowId,
            target  : cell.id,
            items   : [
                {text: t('Select all'),      handler: () => grid.selectAllRecords()},
                {text: t('Select none'),     handler: () => grid.clearSelection()},
                {text: t('Deselect others'), handler: () => grid.selectTraitRecords([record])}
            ]
        })
    }

    /**
     * @summary Follows the grid's store (loads, changed rows) and selection to keep the header box up to date.
     * shortcut: binds the store and selection model the grid has once built; a store set later is not followed,
     * bind again then if a grid needs it.
     * @protected
     */
    bindHeader() {
        const me     = this,
              grid   = me.parent,
              store  = grid?.store,
              model  = me.selection ? grid?.getTraitSelectionModel?.() : null,
              listen = {load: me.syncHeader, recordChange: me.syncHeader, filter: me.syncHeader, scope: me};

        store?.on?.(listen);
        model?.on?.({selectionChange: me.syncHeader, scope: me});
        me.headerBinding = {store, model, listen};
        me.syncHeader()
    }

    /**
     * @summary Whether every row is checked (selected); false without rows.
     * @returns {Boolean}
     */
    allChecked() {
        const me      = this,
              grid    = me.parent,
              records = me.selection ? [] : me.records().filter(record => me.canToggle(record));

        return me.selection ? !!grid?.allRecordsSelected?.() : records.length > 0 && records.every(record => !!record.get(me.dataField))
    }

    /**
     * @summary The grid's loaded rows as records (getAt() makes one of a raw row a lazy store keeps).
     * @returns {Object[]}
     * @protected
     */
    records() {
        const store = this.parent?.store,
              count = store?.count ?? store?.items?.length ?? 0;

        return Array.from({length: count}, (_, i) => store.getAt ? store.getAt(i) : store.items[i]).filter(Boolean)
    }

    /**
     * @summary The header box: checked while every row is.
     * @protected
     */
    syncHeader() {
        const me      = this,
              button  = me.headerCheck && !me.isDestroyed ? me.parent?.getButton?.(me.dataField) : null,
              checked = me.allChecked();

        button && !button.isDestroyed && (button.text = [{
            tag: 'i', cls: ['go-icon', 'go-check-column'], role: 'checkbox', 'aria-checked': String(checked),
            title: t('Select all'), text: checked ? 'check_box' : 'check_box_outline_blank'
        }])
    }

    /**
     * @summary The header box: checks every row that may be toggled, or clears them all when all are checked; the
     * selection's column selects every row or none.
     */
    toggleAll() {
        const me   = this,
              grid = me.parent,
              all  = me.allChecked();

        if (me.selection) {
            all ? grid?.clearSelection?.() : grid?.selectAllRecords?.()
        } else {
            // a snapshot: a store sorted by the field moves the rows while they change
            me.records().forEach(record => !!record.get(me.dataField) === all && me.toggle(record))
        }

        me.syncHeader()
    }

    /**
     * @summary Removes the cell click listener.
     * @param {...*} args
     */
    destroy(...args) {
        const {parent} = this;

        const {store, model, listen} = this.headerBinding || {};

        this.clickListener && parent && !parent.isDestroyed && parent.un('cellClick', this.clickListener);
        store && !store.isDestroyed && store.un(listen);
        this.menuListener && parent && !parent.isDestroyed && parent.removeDomListeners(this.menuListener);
        model && !model.isDestroyed && model.un({selectionChange: this.syncHeader, scope: this});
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
     * @summary A check box: material icon check_box or check_box_outline_blank, in a button that Tab reaches and Space
     * clicks (the old ActionTable's native check boxes). VDOM with the row's cell id: a toggle repaints the same
     * button, which keeps the focus.
     * @param {Object} data
     * @param {GO.grid.CheckColumn} data.column
     * @param {Object} data.record
     * @param {Object} [data.row] the grid row
     * @param {*} data.value
     * @returns {Object[]|String}
     */
    cellRenderer({column, record, row, value}) {
        // the row's neo-selected class draws the box (CheckColumn.scss): cells are not drawn again on a selection
        if (column.selection) {
            return '<i class="go-icon go-check-column go-check-selection" role="presentation"></i>'
        }

        const enabled = column.canToggle(record);

        return [{
            tag : 'button', type: 'button', id: row ? row.getCellId(column.dataField) + '__box' : undefined,
            // go-print-show: a print leaves buttons out (GO.main.addon.Print), not the value
            cls : ['go-icon', 'go-check-column', 'go-print-show', ...enabled ? [] : ['go-disabled']],
            role: 'checkbox', 'aria-checked': String(!!value), 'aria-label': column.text || t('Select'),
            // not `disabled`: a click on it would not reach the row (selection)
            ...enabled ? null : {'aria-disabled': 'true', tabIndex: -1},
            text: value ? 'check_box' : 'check_box_outline_blank'
        }]
    }

    /**
     * @summary Toggles the record of a click in the column's cell. Space or Enter on the box clicks it (detail 0): the
     * row click then focuses the grid view (neo's Body.onRowClick()), so the box takes the focus back, and Space toggles
     * it again.
     * @param {Object} event
     * @param {Object} [event.body] the grid body of the cell
     * @param {Object} [event.data] neo DOM event
     * @param {String} event.dataField
     * @param {Object} event.record
     * @protected
     */
    onCellClick({body, data, dataField, record}) {
        const me = this;

        if (dataField !== me.dataField || !record || !me.toggle(record) || data?.detail !== 0) {
            return
        }

        const row = body?.items?.find(item => item.record === record);

        // after the row click of the same event; the repaint keeps the button (cellRenderer())
        row && me.timeout(0).then(() => me.isDestroyed || me.parent?.isDestroyed || row.record !== record ||
            Neo.main.DomAccess.focus({id: row.getCellId(me.dataField) + '__box', windowId: me.parent.windowId}).catch(() => {}))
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
