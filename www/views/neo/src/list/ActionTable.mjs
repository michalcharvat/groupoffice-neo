import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';
import {t}       from '../Translate.mjs';

/**
 * @summary A small table over plain records, rendered as its own vdom: text columns, checkbox
 * columns and icon buttons per row (ExtJS EditorGridPanel + RowActions, GOUI Table with a
 * delete column). For short lists that are edited in place: allowed groups, SMTP
 * accounts, module permissions.
 *
 *     {
 *         module : ActionTable,
 *         columns: [
 *             {text: t('Group'), field: 'name', flex: true},
 *             {text: t('Read'),  field: 'mayRead', type: 'check'},      // fires `check`
 *             {text: '', render: record => '…'},                        // text, never HTML
 *             {text: t('Label'), vdom: record => [{tag: 'span', text: '…'}]} // cell children
 *         ],
 *         actions: [{action: 'delete', icon: 'delete', tooltip: t('Delete')}],  // fire `action`
 *         records: [{id: 1, name: 'Admins', mayRead: true}]
 *     }
 *
 * A column with `align: 'end'` is right aligned (numbers), head and cells; `hidden: true` leaves it out of the
 * table (classic's hidden column), its field stays in the records.
 *
 * An action may have `disabled(record)` and `hidden(record)`; `rowCls(record)` adds row classes
 * (e.g. group header rows). A column with `sortable: true` (sorts by its `field`) or `sortable: 'property'`
 * gets a header button: a click sets `sort` ([{property, isAscending}], the same column again reverses it)
 * and fires `sort`. The table does not reorder the rows itself: the owner queries them again
 * (EntityListPanel: JMAP sort).
 *
 * With `deleteKey: true` the rows can be focused (click or Tab) and Delete or ctrl/⌘+Backspace on a focused row
 * fires `deleteKey` (GOUI Table "delete").
 *
 * Events: action {action, record, target (DOM id of the button, for menus)}, check {record, field, checked},
 * rowDoubleClick {record}, sort {sort}, deleteKey {record}
 */
class ActionTable extends Component {
    static config = {
        className: 'GO.list.ActionTable',
        ntype    : 'go-actiontable',
        baseCls  : ['go-actiontable'],
        /**
         * @member {Object[]} columns_=[]
         */
        columns_: [],
        /**
         * Icon buttons at the end of every row
         * @member {Object[]} actions_=[]
         */
        actions_: [],
        /**
         * @member {Object[]} records_=[]
         */
        records_: [],
        /**
         * @member {String} keyProperty='id'
         */
        keyProperty: 'id',
        /**
         * Shown without records
         * @member {String} emptyText_=t('No items to display')
         */
        emptyText_: t('No items to display'),
        /**
         * Checkboxes can't be changed
         * @member {Boolean} readOnly_=false
         */
        readOnly_: false,
        /**
         * (record) => extra row classes
         * @member {Function|null} rowCls=null
         */
        rowCls: null,
        /**
         * The current sort, shown on the header of its sortable column: [{property, isAscending}]
         * @member {Object[]} sort_=[]
         */
        sort_: [],
        /**
         * Rows are focusable and fire `deleteKey` on Delete or ctrl/⌘+Backspace
         * @member {Boolean} deleteKey=false
         */
        deleteKey: false,
        _vdom:
        {tag: 'table', cn: [
            {tag: 'thead', cn: [{tag: 'tr', cn: []}]},
            {tag: 'tbody', cn: []}
        ]}
    }

    /**
     * @summary Listens to the action buttons, checkboxes, row double clicks and sort headers.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.addDomListeners([
            {click   : me.onActionClick, delegate: '.go-actiontable-action', scope: me},
            {change  : me.onCheckChange, delegate: '.go-actiontable-check',  scope: me},
            {dblclick: me.onRowDblClick, delegate: '.go-actiontable-row',    scope: me},
            {click   : me.onSortClick,   delegate: '.go-actiontable-sort',   scope: me},
            {keydown : me.onRowKeyDown,  delegate: '.go-actiontable-row',    scope: me}
        ])
    }

    afterSetColumns() {
        this.render_()
    }

    afterSetActions() {
        this.render_()
    }

    afterSetRecords() {
        this.render_()
    }

    afterSetEmptyText() {
        this.render_()
    }

    afterSetReadOnly() {
        this.render_()
    }

    /**
     * @summary Shows the new sort on the headers.
     */
    afterSetSort() {
        this.render_()
    }

    /**
     * @summary The sort property of a column: its field for `sortable: true`, the given name, null when not sortable.
     * @param {Object} column
     * @returns {String|null}
     */
    static sortProperty(column) {
        return column.sortable === true ? column.field : column.sortable || null
    }

    /**
     * @summary The sort after a click on a column header: ascending, the current column reversed.
     * @param {Object[]} sort current sort
     * @param {String} property
     * @returns {Object[]}
     */
    static nextSort(sort, property) {
        const current = sort?.[0];

        // JMAP: an omitted isAscending is ascending
        return [{property, isAscending: current?.property === property ? current.isAscending === false : true}]
    }

    /**
     * @param {String|Number} key
     * @returns {Object|null}
     */
    getRecord(key) {
        return this.records.find(record => String(record[this.keyProperty]) === String(key)) || null
    }

    /**
     * @summary Rebuilds head and body (render() is taken by Component).
     * @protected
     */
    render_() {
        let me             = this,
            {actions, records} = me,
            columns        = me.visibleColumns(),
            [thead, tbody] = me.vdom.cn;

        if (!thead) {
            return
        }

        thead.cn[0].cn = [
            ...columns.map(column => me.createHeaderCell(column)),
            ...actions.length ? [{tag: 'th', cls: ['go-actiontable-actions']}] : []
        ];

        tbody.cn = records.length ? records.map(record => me.createRow(record)) : [{
            tag: 'tr',
            cls: ['go-actiontable-empty'],
            cn : [{tag: 'td', colspan: columns.length + (actions.length ? 1 : 0), text: me.emptyText}]
        }];

        me.update()
    }

    /**
     * @summary The columns in the table: all but the `hidden` ones.
     * @returns {Object[]}
     */
    visibleColumns() {
        return this.columns.filter(column => !column.hidden)
    }

    /**
     * @summary The th of a column, with a sort button for a sortable one.
     * @param {Object} column
     * @returns {Object} vdom
     * @protected
     */
    createHeaderCell(column) {
        const property = ActionTable.sortProperty(column),
              current  = property && this.sort?.[0]?.property === property ? this.sort[0] : null;

        if (!property) {
            return {tag: 'th', cls: ActionTable.cellCls(column), text: column.text || ''}
        }

        return {
            tag        : 'th',
            cls        : ActionTable.cellCls(column),
            'aria-sort': current ? (current.isAscending === false ? 'descending' : 'ascending') : 'none',
            cn         : [{
                tag        : 'button',
                type       : 'button',
                cls        : ['go-actiontable-sort'],
                'data-sort': property,
                cn         : [
                    {tag: 'span', text: column.text || ''},
                    {tag: 'span', cls: ['go-icon', 'go-actiontable-sort-icon'], 'aria-hidden': 'true',
                        text: current ? (current.isAscending === false ? 'arrow_downward' : 'arrow_upward') : ''}
                ]
            }]
        }
    }

    /**
     * @param {Object} column
     * @returns {String[]}
     */
    static cellCls(column) {
        return [
            ...column.type === 'check' ? ['go-actiontable-checkcell'] : [],
            ...column.flex ? ['go-actiontable-flex'] : [],
            ...column.align === 'end' ? ['go-actiontable-end'] : [],
            ...column.cls || []
        ]
    }

    /**
     * @param {Object} record
     * @returns {Object} vdom
     * @protected
     */
    createRow(record) {
        let me  = this,
            key = String(record[me.keyProperty]);

        return {
            tag     : 'tr',
            cls     : ['go-actiontable-row', ...me.rowCls?.(record) || []],
            'data-key': key,
            // enableDragDrop() hands the dragged row and the drop target over by data-record-id
            'data-record-id': key,
            tabIndex: me.deleteKey ? 0 : null,
            cn      : [
                ...me.visibleColumns().map(column => {
                    if (column.type === 'check') {
                        return {tag: 'td', cls: ActionTable.cellCls(column), cn: [{
                            tag         : 'input',
                            type        : 'checkbox',
                            cls         : ['go-actiontable-check'],
                            checked     : !!record[column.field],
                            disabled    : me.readOnly || null,
                            'aria-label': column.text,
                            'data-key'  : key,
                            'data-field': column.field
                        }]}
                    }

                    if (column.vdom) {
                        return {tag: 'td', cls: ActionTable.cellCls(column), cn: column.vdom(record)}
                    }

                    const value = column.render ? column.render(record) : record[column.field];

                    return {tag: 'td', cls: ActionTable.cellCls(column), text: value == null ? '' : String(value)}
                }),
                ...me.actions.length ? [{
                    tag: 'td',
                    cls: ['go-actiontable-actions'],
                    cn : me.actions.filter(action => !action.hidden?.(record)).map(action => ({
                        tag         : 'button',
                        type        : 'button',
                        cls         : ['go-actiontable-action', 'neo-button', 'go-icon-button'],
                        title       : action.tooltip || '',
                        'aria-label': action.tooltip || action.action,
                        disabled    : (action.disabled && action.disabled(record)) || null,
                        'data-key'  : key,
                        'data-action': action.action,
                        cn          : [{tag: 'span', cls: ['go-icon'], text: action.icon}]
                    }))
                }] : []
            ]
        }
    }

    /**
     * @param {Object} data DOM event
     * @returns {Object|null} the dataset of the nearest node that has `name`
     * @protected
     */
    static findData(data, name) {
        return data.path?.find(node => node.data?.[name] !== undefined)?.data || null
    }

    onActionClick(data) {
        const node   = data.path?.find(n => n.data?.action !== undefined),
              record = node && this.getRecord(node.data.key);

        record && this.fire('action', {action: node.data.action, record, target: node.id})
    }

    onCheckChange(data) {
        let me      = this,
            dataset = ActionTable.findData(data, 'field'),
            record  = dataset && me.getRecord(dataset.key);

        if (record) {
            record[dataset.field] = !!data.target?.checked;
            me.fire('check', {record, field: dataset.field, checked: record[dataset.field]})
        }
    }

    /**
     * @summary A sort header was clicked: the next sort, fired as `sort`.
     * @param {Object} data DOM event
     */
    onSortClick(data) {
        const dataset = ActionTable.findData(data, 'sort');

        if (dataset) {
            this.sort = ActionTable.nextSort(this.sort, dataset.sort);
            this.fire('sort', {sort: this.sort})
        }
    }

    /**
     * @summary Delete / ctrl+Backspace on a focused row (`deleteKey`) fires `deleteKey`; not on a button or
     * checkbox inside it.
     * @param {Object} data neo DOM event
     */
    onRowKeyDown(data) {
        const isDelete = data.key === 'Delete' || (data.key === 'Backspace' && (data.ctrlKey || data.metaKey)),
              row      = data.path?.[0],
              record   = this.deleteKey && isDelete && row?.tagName === 'tr' && this.getRecord(row.data?.key);

        record && this.fire('deleteKey', {record})
    }

    onRowDblClick(data) {
        const dataset = ActionTable.findData(data, 'key'),
              record  = dataset && this.getRecord(dataset.key);

        record && this.fire('rowDoubleClick', {record})
    }
}

export default Neo.setupClass(ActionTable);
