import Button           from '../button/Button.mjs';
import ComponentManager from '../../node_modules/neo.mjs/src/manager/Component.mjs';
import FormContainer   from './FormContainer.mjs';
import {dropIndex, enableDragDrop} from '../component/dragDrop.mjs';
import {isFormField}    from './nestedFields.mjs';
import {focusWithoutTooltip} from '../tooltip.mjs';
import {t}              from '../Translate.mjs';

/**
 * @summary GOUI ArrayField: a list of values, one row field per value (e-mail addresses,
 * phone numbers). buildField(value) returns the row's field config, usually a
 * FormContainer with a remove button (FormGroup.removeButton()).
 *
 * Named after ExtJS go.form.FormGroup; like GOUI ArrayField, buildField(value) returns the field of a row.
 *
 *     {module: FormGroup, name: 'emailAddresses', buildField: () => ({
 *         module: FormContainer, items: [
 *             {module: TextField, name: 'type', width: 120},
 *             {module: TextField, name: 'email', flex: 1},
 *             FormGroup.removeButton()
 *         ]
 *     })}
 *     arrayField.addValue({type: 'work', email: ''})
 *
 * Value: rows' values in order. The form sees the FormGroup only (nestedFields.mjs).
 *
 * sortable: true lets the user drag a row by its handle (FormGroup.dragHandle() in the row)
 * before or after another row of the same FormGroup; the order is the value. An FormGroup
 * in a row of another sorts its own rows only.
 *
 *     {module: FormGroup, name: 'steps', sortable: true, buildField: () => ({
 *         module: FormContainer, items: [FormGroup.dragHandle(), {module: TextField, name: 'name', flex: 1}]
 *     })}
 *
 * dragGroup: FormGroups of the same group take each other's rows: a row dropped before or after
 * a row of another moves there (onto an empty one: appended); Alt / Ctrl / ⌘ copies it (also
 * within one FormGroup). A moved or copied row is built anew from its value, which dropValue()
 * may adjust (a reorder within the FormGroup keeps the row as it is). A move changes both
 * FormGroups, a copy the target only. Nested FormGroups need
 * groups of their own, or they take the rows of the outer ones.
 *
 *     {module: FormGroup, name: 'items', dragGroup: 'formItems',
 *         dropValue: ({id, ...value}) => value,       // a moved or copied item is a new one
 *         buildField: ...}
 *
 * ExtJS go.form.FormGroup look: `addButtonText` puts an "Add" button below the rows that adds an
 * empty row (addValue()), `pad: true` gives the rows a dp(8) inset and a divider between them.
 *
 *     {module: FormGroup, name: 'notifications', pad: true, addButtonText: t('Add notification'), buildField: ...}
 *
 * The Add button focuses the new row. `startWithItem: true` (implied by `required`, ExtJS startWithItem) keeps
 * a ready empty row: an empty FormGroup shows one, it is no value (not submitted, not validated) until edited, and
 * editing the last row adds the next empty one, so Tab from an edited last row lands in a new row (ExtJS added it
 * on tabbing out, checkForNewRow). With a ready row waiting, Add focuses it instead of adding another.
 */
class FormGroup extends FormContainer {
    static config = {
        className: 'GO.form.FormGroup',
        ntype    : 'go-arrayfield',
        baseCls  : ['go-arrayfield', 'neo-container'],
        layout   : {ntype: 'vbox', align: 'stretch'},
        /**
         * (value) => row field config
         * @member {Function|null} buildField=null
         */
        buildField: null,
        /**
         * Rows can be dragged by their handle (FormGroup.dragHandle()) to another place
         * @member {Boolean} sortable=false
         */
        sortable: false,
        /**
         * Rows can be dragged to FormGroups of the same group too (sortable implied)
         * @member {String|null} dragGroup=null
         */
        dragGroup: null,
        /**
         * (value, {copy, source}) => value of a row moved here from another FormGroup or copied;
         * source is the FormGroup it came from
         * @member {Function|null} dropValue=null
         */
        dropValue: null,
        /**
         * Text of an "Add" button below the rows that adds an empty row (ExtJS addButtonText); null: no button
         * @member {String|null} addButtonText=null
         */
        addButtonText: null,
        /**
         * Keep a ready empty row (see the class summary); null: when required
         * @member {Boolean|null} startWithItem=null
         */
        startWithItem: null,
        /**
         * Rows with a dp(8) inset and a divider between them (ExtJS pad)
         * @member {Boolean} pad_=false
         * @reactive
         */
        pad_: false
    }

    /** value at the last reset (isDirty) */
    originalValue = []

    /**
     * The "Add" button (addButtonText); rows go in before it
     * @member {Neo.component.Base|null} addButton=null
     * @protected
     */
    addButton = null

    /**
     * @summary Toggles the padded rows look.
     * @param {Boolean} value
     * @protected
     */
    afterSetPad(value) {
        this.toggleCls('go-arrayfield-pad', !!value)
    }

    /**
     * @summary Config of a button that removes its row
     * @param {Object} [config]
     * @returns {Object}
     */
    static removeButton(config = {}) {
        return {
            module : Button,
            icon   : 'delete',
            tooltip: t('Delete'),
            cls    : ['go-arrayfield-remove'],
            handler(data) {
                const button = data?.component || this,
                      row    = FormGroup.rowOf(button);

                row && ComponentManager.get(row.parentId)?.removeRow(row)
            },
            ...config
        }
    }

    /**
     * @summary Config of a row's fields side by side: dp(8) apart, wrapping when they no longer fit (give a field a
     * `style: {minWidth}`), centred; `layout` merges into the hbox.
     *
     *     buildField: () => FormGroup.row([FormGroup.dragHandle(), {module: TextField, name: 'name', flex: 1,
     *         style: {minWidth: '180px'}}, FormGroup.removeButton()])
     *
     * @param {Object[]} items
     * @param {Object} [config] extra FormContainer config
     * @returns {Object}
     */
    static row(items, {cls, layout, ...config} = {}) {
        return {
            module: FormContainer,
            layout: {ntype: 'hbox', align: 'center', wrap: 'wrap', ...layout},
            ...config,
            cls   : ['go-arrayfield-fields', ...cls ?? []],
            items
        }
    }

    /**
     * @summary Config of the handle a row of a sortable FormGroup is dragged by.
     * @param {Object} [config]
     * @returns {Object}
     */
    static dragHandle(config = {}) {
        return {
            ntype: 'component',
            tag  : 'i',
            cls  : ['go-icon', 'go-arrayfield-handle'],
            text : 'drag_indicator',
            flex : 'none',
            tooltip: t('Drag to sort'),
            ...config
        }
    }

    /**
     * @summary Makes the rows draggable by their handle when sortable.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.addButtonText && (me.addButton = me.add({
            module : Button,
            icon   : 'add',
            text   : me.addButtonText,
            cls    : ['go-arrayfield-add'],
            flex   : 'none',
            handler: () => me.focusRow(me.starterRow() || me.addValue())
        }));

        me.addStarterRow();

        if (me.isSortable()) {
            // the direct rows only: an FormGroup in a row sorts its own (its own group too)
            // an attribute selector: an id may hold characters that a #id selector can't
            const rows = `[id="${me.id}"] > .go-arrayfield-row`;

            enableDragDrop(me, {
                drag    : rows,
                drop    : rows,
                handle  : '.go-arrayfield-handle',
                group   : me.dragGroup || me.id,
                position: 'between',
                onDrop  : ({source, targetId, position, copy}) => {
                    if (!source) {
                        return
                    }

                    me.isOwnRoot(source.rootId) && !copy
                        ? me.onRowDrop(source.itemId, targetId, position)
                        : me.onForeignRowDrop(ComponentManager.get(source.rootId), source.itemId, targetId, position, copy)
                            .catch(e => console.error('ArrayField drop', e))
                }
            }).catch(e => console.error('ArrayField drag and drop', e))
        }
    }

    /**
     * @summary Whether rows can be dragged (sortable or in a drag group).
     * @returns {Boolean}
     */
    isSortable() {
        return !!(this.sortable || this.dragGroup)
    }

    /**
     * @summary Whether a DOM id is this FormGroup's own (a drag that started here).
     * @param {String} id
     * @returns {Boolean}
     * @protected
     */
    isOwnRoot(id) {
        return id === this.id || id === this.vdom.id
    }

    /**
     * @summary Index in getRows() of the row with a component or DOM id (a field's DOM root can be
     * its wrapper node).
     * @param {String} id
     * @returns {Number} -1 when it is no row
     * @protected
     */
    rowIndex(id) {
        return this.getRows().findIndex(row => row.id === id || row.vdom.id === id)
    }

    /**
     * @summary Places a row of another FormGroup of the same drag group before or after a row
     * (on this FormGroup itself: at the end), or a copy of a row (of this one too). The row is
     * built anew from its value (after its fields finished, e.g. an upload), adjusted by
     * dropValue(); on a move both FormGroups fire change, a copy changes this one only.
     * @param {GO.form.FormGroup|null} source the FormGroup the row was dragged from
     * @param {String} sourceId DOM id of the dragged row
     * @param {String} targetId DOM id of the row it was dropped on, or of this FormGroup
     * @param {String} position before, after or on
     * @param {Boolean} copy
     * @protected
     */
    async onForeignRowDrop(source, sourceId, targetId, position, copy) {
        let me = this,
            row, index, value;

        if (!(source instanceof FormGroup) || (source !== me && (!me.dragGroup || source.dragGroup !== me.dragGroup))) {
            return
        }

        row = source.getRows()[source.rowIndex(sourceId)];

        // never into a FormGroup inside the dragged row itself; an untouched ready row is no value to move
        if (!row || row === source.starterRow() || ComponentManager.getParents(me).includes(row)) {
            return
        }

        if (me.isOwnRoot(targetId)) {
            index = me.getValueRows().length
        } else {
            index = me.rowIndex(targetId);

            if (index < 0) {
                return
            }

            position === 'after' && index++
        }

        await row.flush?.();

        value = Neo.clone(row.getSubmitValue(), true);
        me.dropValue && (value = me.dropValue(value, {copy: !!copy, source}));

        // the new row first: when building it fails, the source keeps its row
        me.addValue(value, index);
        copy || source.removeRow(row)
    }

    /**
     * @summary Moves the dragged row before or after the row it was dropped on.
     * @param {String} sourceId DOM id of the dragged row
     * @param {String} targetId DOM id of the row it was dropped on
     * @param {String} position before or after
     * @protected
     */
    onRowDrop(sourceId, targetId, position) {
        let me   = this,
            from = me.rowIndex(sourceId);

        me.moveRow(from, dropIndex(from, me.rowIndex(targetId), position))
    }

    /**
     * @summary Moves a row to the place of another row and fires the change (the field turns
     * dirty). Indexes count rows only, so other items never make a move that keeps the row order.
     * @param {Number} fromIndex index in getRows()
     * @param {Number} toIndex index in getRows(), -1: no move
     */
    moveRow(fromIndex, toIndex) {
        let me   = this,
            rows = me.getRows();

        // the ready row (startWithItem) stays last
        if (!rows[fromIndex] || !rows[toIndex] || fromIndex === toIndex || [rows[fromIndex], rows[toIndex]].includes(me.starterRow())) {
            return
        }

        me.moveTo(me.items.indexOf(rows[fromIndex]), me.items.indexOf(rows[toIndex]));
        me.fireChange()
    }

    /**
     * @summary The FormGroup row a component is in
     * @param {Neo.component.Base} component
     * @returns {Neo.component.Base|null}
     */
    static rowOf(component) {
        let child = component;

        for (const parent of ComponentManager.getParents(component)) {
            if (parent instanceof FormGroup) {
                return child
            }

            child = parent
        }

        return null
    }

    /**
     * @returns {Neo.component.Base[]} row fields
     */
    getRows() {
        return (this.items || []).filter(isFormField)
    }

    /**
     * @summary Whether this FormGroup keeps a ready empty row (startWithItem, or required).
     * @returns {Boolean}
     */
    hasStarterRow() {
        return this.startWithItem ?? !!this.required
    }

    /**
     * @summary The ready empty row: the last row while it still has the value it was added with.
     * @returns {Neo.component.Base|null}
     */
    starterRow() {
        const row = this.getRows().at(-1);

        return row && Object.hasOwn(row, 'starterValue') && Neo.isEqual(row.getSubmitValue(), row.starterValue) ? row : null
    }

    /**
     * @summary Adds the ready empty row when there is no row, or the last row was edited.
     * @protected
     */
    addStarterRow() {
        let me = this,
            row;

        if (!me.hasStarterRow() || me.isDestroyed || me.starterRow() || (me.getRows().length && !me.lastRowEdited)) {
            return
        }

        const suspended = me.suspendChange;

        me.lastRowEdited = false;
        // its fields' own changes while it is built are no edit
        me.suspendChange = true;

        try {
            row = me.addRow(undefined, false);
            row.starterValue = Neo.clone(row.getSubmitValue(), true)
        } finally {
            me.suspendChange = suspended
        }

        me.update()
    }

    /**
     * @summary Adds the next ready row once the last row is edited (startWithItem).
     * @param {Object} data
     * @protected
     */
    onChildChange(data) {
        super.onChildChange(data);

        let me   = this,
            last = me.getRows().at(-1);

        if (!me.suspendChange && last && me.hasStarterRow() && !me.starterRow()
            && (data.component === last || ComponentManager.getParents(data.component).includes(last))) {
            me.lastRowEdited = true;
            me.addStarterRow()
        }
    }

    /**
     * @summary Focuses the first focusable item of a row once it is in the DOM (ExtJS focusNewField).
     * @param {Neo.component.Base} row
     * @returns {Promise<void>}
     */
    async focusRow(row) {
        // the FormGroup may be destroyed meanwhile (the dialog closed)
        await this.promiseUpdate().catch(() => {});
        row.isDestroyed || await focusWithoutTooltip(row, {id: row.id, children: true})
    }

    /**
     * @returns {Neo.component.Base[]} the rows that make the value: all but an untouched ready row
     */
    getValueRows() {
        const starter = this.starterRow();

        return this.getRows().filter(row => row !== starter)
    }

    getChildFields() {
        return this.getValueRows()
    }

    /**
     * @summary Waits for the fields of every row, the ready row too: an upload started there makes it a value.
     * @returns {Promise<void>}
     */
    async flush() {
        await Promise.all(this.getRows().filter(row => typeof row.flush === 'function').map(row => row.flush()))
    }

    getSubmitValue() {
        return this.getValueRows().map(row => row.getSubmitValue())
    }

    applyValue(value, reset = false) {
        let me = this;

        me.suspendChange = true;

        me.getRows().forEach(row => me.remove(row, true, true));
        (Array.isArray(value) ? value : []).forEach(v => me.addRow(v, reset));
        me.lastRowEdited = false;
        me.addStarterRow();
        me.update();

        if (reset) {
            me.originalValue = Neo.clone(me.getSubmitValue(), true)
        }

        me.suspendChange = false
    }

    /**
     * @summary Adds the field of a row (the drag class too when sortable).
     * @param {*} value
     * @param {Boolean} reset
     * @param {Number} [index] place in getRows(); default: after the last item
     * @returns {Neo.component.Base}
     * @protected
     */
    addRow(value, reset, index) {
        let me     = this,
            config = {...me.buildField(value), ...(reset ? {} : {value})},
            // a new row goes before the ready row (startWithItem), which stays last
            before = index >= 0 && me.getRows()[index] || me.starterRow() || me.addButton,
            row    = before ? me.insert(me.items.indexOf(before), config, true) : me.add(config, true);

        // the drag selector of a sortable FormGroup; go-arrayfield-item for the pad look
        row.addWrapperCls('go-arrayfield-item');
        me.isSortable() && row.addWrapperCls('go-arrayfield-row');
        reset && row.reset(value);

        return row
    }

    /**
     * @summary Adds a row (GOUI addValue()), at the end or before the row at an index ("add after"
     * a row: its index + 1).
     * @param {*} value
     * @param {Number} [index] place in getRows(); default and past the last row: at the end
     * @returns {Neo.component.Base} the row field
     */
    addValue(value, index) {
        let me  = this,
            row = me.addRow(value, false, index);

        me.update();
        me.fireChange();

        return row
    }

    /**
     * @param {Neo.component.Base} row
     */
    removeRow(row) {
        let me = this;

        if (me.getRows().includes(row)) {
            me.remove(row, true);
            me.addStarterRow();
            me.fireChange()
        }
    }

    /** @protected */
    fireChange() {
        let me    = this,
            value = me.getSubmitValue();

        me.fire('change', {component: me, value});
        // as a field: the surrounding forms hear it
        ComponentManager.getParents(me).forEach(parent => {
            Neo.form?.Container && parent instanceof Neo.form.Container && parent.fire('fieldChange', {component: me, value})
        })
    }

    reset(value = []) {
        super.reset(value)
    }

    get clean() {
        return Neo.isEqual(this.getSubmitValue(), this.originalValue)
    }

    set clean(value) {}

    get isDirty() {
        return !Neo.isEqual(this.getSubmitValue(), this.originalValue)
    }

    isEmptyAndRequired() {
        return this.required && !this.getValueRows().length
    }

    isValid() {
        return !this.isEmptyAndRequired() && super.isValid()
    }

    validate(silent = true) {
        const rowsValid = super.validate(silent);
        return !this.isEmptyAndRequired() && rowsValid
    }
}

export default Neo.setupClass(FormGroup);
