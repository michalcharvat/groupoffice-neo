import Button      from '../../button/Button.mjs';
import CheckboxSelectionModel from '../../grid/CheckboxSelectionModel.mjs';
import DateField   from '../../form/DateField.mjs';
import FormContainer from '../../../node_modules/neo.mjs/src/form/Container.mjs';
import GridField   from '../../form/GridField.mjs';
import GridPanel   from '../../grid/GridPanel.mjs';
import LocalCombo  from '../../form/LocalCombo.mjs';
import NumberField from '../../../node_modules/neo.mjs/src/form/field/Number.mjs';
import Store       from '../../../node_modules/neo.mjs/src/data/Store.mjs';
import TextPrompt  from '../../view/TextPrompt.mjs';
import Page, {h3, output, p} from './Page.mjs';
import {escapeHtml} from '../../Format.mjs';
import {t}         from '../../Translate.mjs';

const UNITS = [{id: 1, name: 'pcs'}, {id: 2, name: 'kg'}, {id: 3, name: 'h'}];

const unitName = id => UNITS.find(unit => unit.id == id)?.name || ''; // eslint-disable-line eqeqeq

const unitEditor = {
    module      : LocalCombo,
    displayField: 'name',
    valueField  : 'id',
    store       : {keyProperty: 'id', data: UNITS},
    clearable   : false
};

const MODEL = {keyProperty: 'id', fields: [
    {name: 'id', type: 'Integer'}, {name: 'name', type: 'String'}, {name: 'qty', type: 'Number'},
    {name: 'unitId', type: 'Integer'}, {name: 'due', type: 'String'}, {name: 'done', type: 'Boolean'}, {name: 'disabled', type: 'Boolean'}
]};

/**
 * @summary Dev demo: cell editing in GO.grid.GridPanel (GO.grid.CellEditing): text, number, date and combo editors in typed columns (numbercolumn, datecolumn),
 * GO.grid.CheckColumn (headerCheck), GO.grid.CheckboxSelectionModel, mayEditCell, the afterEdit event and GO.form.GridField in a form.
 * @class GO.dev.demo.CellEditing
 * @extends GO.dev.demo.Page
 */
class CellEditing extends Page {
    static config = {
        className: 'GO.dev.demo.CellEditing',
        heading  : t('Cell editing')
    }

    /**
     * @summary The items of the page.
     * @returns {Object[]}
     */
    pageItems() {
        const me   = this,
              card = {cls: ['go-card'], style: {margin: 0}};

        return [
            p(t('cellEditing: true with editable columns. Double click a cell, or select a row and press Enter or F2; Enter or Tab commits, Escape cancels. Row 3 is locked except its check box (mayEditCell), the check box of row 4 is disabled (disabledField). Every change fires afterEdit; a JmapStore with trackChanges writes the changes with save().')),
            {
                module     : GridPanel,
                reference  : 'grid',
                ...card,
                height     : 240,
                cellEditing: true,
                mayEditCell: (record, dataField) => record.id !== 3 || dataField === 'done',
                store      : {module: Store, model: MODEL, data: [
                    {id: 1, name: 'Bolts', qty: 100, unitId: 1, due: '2026-12-01', done: false},
                    {id: 2, name: 'Cement', qty: 25.5, unitId: 2, due: '2026-12-15', done: true},
                    {id: 3, name: 'Locked row', qty: 1, unitId: 3, done: false},
                    {id: 4, name: 'Check box disabled', qty: 2, unitId: 1, done: true, disabled: true}
                ]},
                columns    : [
                    {dataField: 'name', text: t('Name'), editable: true, flex: 1},
                    {type: 'numbercolumn', dataField: 'qty', text: t('Quantity'), width: 120, editable: true,
                     editor: {module: NumberField, minValue: 0, maxValue: Number.MAX_SAFE_INTEGER, stepSize: 0.01}},
                    {type: 'datecolumn', dateOnly: true, dataField: 'due', text: t('Due'), editable: true, editor: {module: DateField}},
                    {dataField: 'unitId', text: t('Unit'), width: 120, editable: true, editor: unitEditor,
                     renderer: ({value}) => escapeHtml(unitName(value))},
                    // the header box checks every row it may, or clears them (classic CheckboxSelectionModel header)
                    {type: 'check', dataField: 'done', headerCheck: true, width: 48}
                ],
                listeners  : {
                    afterEdit: ({dataField, oldValue, record, value}) => me.log(`afterEdit #${record.id} ${dataField}: ${JSON.stringify(oldValue)} → ${JSON.stringify(value)}`)
                }
            },
            h3('GO.grid.CheckboxSelectionModel'),
            p(t('A check box selection (classic CheckboxSelectionModel): a click toggles its row, shift + click a range, the header box selects every row or none.')),
            {
                module   : GridPanel,
                reference: 'pickGrid',
                ...card,
                height   : 180,
                viewConfig: {selectionModel: {module: CheckboxSelectionModel}},
                store    : {module: Store, model: MODEL, data: [
                    {id: 1, name: 'Bolts'}, {id: 2, name: 'Cement'}, {id: 3, name: 'Sand'}
                ]},
                columns  : [
                    {type: 'check', selection: true, headerCheck: true, width: 48},
                    {dataField: 'name', text: t('Name'), flex: 1, renderer: ({value}) => escapeHtml(value)}
                ]
            },
            h3('GO.form.GridField'),
            p(t('An editable grid as one form field: + adds a row and edits it, the bin removes a row. The value is the array of rows.')),
            p(t('The second one edits its rows in a dialog (rowDialog): Add in the toolbar, a double click or ⋮ Edit, ⋮ Delete asks first; rows are dragged to another place (sortable).')),
            {
                module   : FormContainer,
                reference: 'form',
                flex     : 'none',
                layout   : {ntype: 'vbox', align: 'stretch'},
                items    : [{
                    module : GridField,
                    name   : 'lines',
                    newRow : {qty: 1, unitId: 1, done: false},
                    columns: [
                        {dataField: 'name', text: t('Name'), editable: true, flex: 1},
                        {dataField: 'qty', text: t('Quantity'), width: 120, editable: true,
                         editor: {module: NumberField, minValue: 0, maxValue: Number.MAX_SAFE_INTEGER}},
                        {dataField: 'unitId', text: t('Unit'), width: 120, editable: true, editor: unitEditor,
                         renderer: ({value}) => escapeHtml(unitName(value))},
                        {type: 'check', dataField: 'done', text: t('Done')}
                    ]
                }, {
                    module   : GridField,
                    name     : 'steps',
                    sortable : true,
                    // the text in the empty row (showEmptyText)
                    showEmptyText: true,
                    emptyText    : 'No steps yet: add one with +',
                    // a function returning a Promise of the values; a dialog class calls onSubmit() on each Apply
                    rowDialog: ({appName, windowId, row, isNew}) => TextPrompt.ask({
                        appName, windowId, title: isNew ? t('Add') : t('Edit'), label: t('Name'), value: row.name || ''
                    }).then(name => name === null ? null : {name}),
                    columns  : [{dataField: 'name', text: t('Name'), flex: 1, renderer: ({value}) => escapeHtml(value)}]
                }]
            }, {
                module : Button,
                flex   : 'none',
                text   : t('Show the form values'),
                handler: async () => me.log(JSON.stringify(await me.getReference('form').getSubmitValues()))
            },
            output()
        ]
    }

    /**
     * @summary Loads a value into the GridField like a dialog does.
     */
    async onConstructed() {
        super.onConstructed();

        const form = this.getReference('form');

        form && await form.setValues({lines: [{name: 'Paint', qty: 2, unitId: 1, done: false}],
            steps: [{name: 'Sand'}, {name: 'Prime'}, {name: 'Paint'}]}, true)
    }
}

export default Neo.setupClass(CellEditing);
