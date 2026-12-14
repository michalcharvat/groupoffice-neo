import Button         from '../../button/Button.mjs';
import GridPanel      from '../../grid/GridPanel.mjs';
import SelectAllCheckbox from '../../grid/SelectAllCheckBox.mjs';
import TableTitle     from '../../component/TableTitle.mjs';
import Toolbar        from '../../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import MenuList  from '../../menu/List.mjs';
import Store     from '../../../node_modules/neo.mjs/src/data/Store.mjs';
import Page, {h3, output, p} from './Page.mjs';
import {escapeHtml, formatNumber} from '../../Format.mjs';
import {t}       from '../../Translate.mjs';

// the plain Group column (no renderer) shows these as text: GO.grid.Column escapes them
const GROUPS = ['Alpha', 'R&D', '<b>Gamma</b>'];

/**
 * @param {Number} count
 * @returns {Object[]} records with id, name, group, amount, createdAt
 */
function demoData(count) {
    return Array.from({length: count}, (v, i) => ({
        id       : i + 1,
        name     : `Item ${String(i + 1).padStart(3, '0')}`,
        group    : GROUPS[i % GROUPS.length],
        amount   : Math.round(((i * 37) % 100) * 1.25 * 100) / 100,
        createdAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)
    }))
}

const MODEL = {keyProperty: 'id', fields: [
    // group untyped: the demo shows an escaped tag, also where neo's String type would strip it (stringFieldsKeepTags)
    {name: 'id', type: 'Integer'}, {name: 'name', type: 'String'}, {name: 'group'},
    {name: 'amount', type: 'Number'}, {name: 'createdAt', type: 'String'}
]};

/**
 * @summary Dev demo: GOUI Table (goui-docs Table.ts) with GO.grid.GridPanel: sorting, keyboard
 * navigation, (multi) row selection, the column chooser (⋮ in the last header, right
 * click on a header), remembered columns (stateId), a row menu column, group headers, group by from
 * the header menu, the total count and a select-all box (GO.grid.GridTrait).
 */
class Table extends Page {
    static config = {
        className: 'GO.dev.demo.Table',
        heading  : t('Table')
    }

    /**
     * @summary The items of the page.
     */
    pageItems() {
        const me   = this,
              card = {cls: ['go-card'], style: {margin: 0}};

        return [
            p(t('Tables support sorting, keyboard navigation and (multi) row selection. Right click a header to sort, group by the column (enableGrouping) or to show / hide columns, or use ⋮ in the last header. Drag a header to move the column. Hidden columns, widths, order, sort and grouping are remembered (stateId). The toolbar above shows the total in its title (totalDisplay, GO.component.TableTitle); the box selects all rows (GO.grid.SelectAllCheckbox), the arrow keys fire navigate.')),
            {module: Toolbar, flex: 'none', items: [{module: TableTitle, title: t('Playground')}, '->', {module: SelectAllCheckbox, grid: 'playground', flex: 'none'}]},
            {
                module     : GridPanel,
                reference  : 'playground',
                ...card,
                height     : 320,
                multiSelect: true,
                enableGrouping    : true,
                totalDisplay      : true,
                navigateOnRowClick: true,
                stateId    : 'go-dev-table-playground',
                store      : {module: Store, model: MODEL, data: demoData(200)},
                columns    : [
                    {dataField: 'id', text: t('ID'), width: 80, cellAlign: 'right', hideable: false},
                    {dataField: 'name', text: t('Name'), flex: 1, renderer: ({value}) => escapeHtml(value)},
                    {dataField: 'group', text: t('Group'), width: 120, cellAlign: 'center'},
                    {dataField: 'amount', text: t('Amount'), width: 120, cellAlign: 'right', renderer: ({value}) => value.toFixed(2)},
                    {dataField: 'createdAt', text: t('Created at'), width: 140, hidden: true}
                ]
            },
            h3(t('Row menu')),
            p(t('A column renders a ⋮ icon; a click on it opens a GO.menu.List with MenuList.showAt().')),
            {
                module   : GridPanel,
                reference: 'menuGrid',
                ...card,
                height   : 240,
                store    : {module: Store, model: MODEL, data: demoData(10)},
                columns  : [
                    {dataField: 'id', text: t('ID'), width: 80, cellAlign: 'right'},
                    {dataField: 'name', text: t('Name'), flex: 1, renderer: ({value}) => escapeHtml(value)},
                    {dataField: 'more', text: '', width: 50, sortable: false, hideable: false,
                        renderer: ({record}) => `<i class="go-icon go-dev-more" id="${me.id}__more__${record.id}" title="${escapeHtml(t('More options'))}">more_vert</i>`}
                ]
            },
            h3(t('Grouped')),
            p(t('groupBy shows a header above the first row of each group, while the store\'s first sorter is the group field.')),
            {
                module       : GridPanel,
                reference    : 'grouped',
                ...card,
                height       : 300,
                groupBy      : 'group',
                groupRenderer: ({value}) => `<strong>${escapeHtml(value)}</strong>`,
                store        : {module: Store, model: MODEL, data: demoData(15),
                    sorters: [{property: 'group', direction: 'ASC'}, {property: 'name', direction: 'ASC'}]},
                columns      : [
                    {dataField: 'id', text: t('ID'), width: 80, cellAlign: 'right'},
                    {dataField: 'name', text: t('Name'), flex: 1, renderer: ({value}) => escapeHtml(value)},
                    {dataField: 'createdAt', text: t('Created at'), width: 140}
                ]
            },
            h3(t('Totals')),
            p(t('groupSummary adds a subtotal below each group, gridSummary a total below the last row, from the columns\' summaryType and summaryRenderer.')),
            p(t('collapsibleGroups: a click on a group header, or Enter on it, collapses the group to its header and subtotal. startCollapsed starts every group collapsed; expandGroup() opened the first one. 3000 rows: a collapsed group takes no rendered rows. autoHeight sizes the grid to the shown rows, up to maxAutoHeight (400px).')),
            {
                module       : GridPanel,
                reference    : 'totals',
                ...card,
                autoHeight   : true,
                maxAutoHeight: 400,
                groupBy      : 'group',
                groupSummary : true,
                gridSummary  : true,
                collapsibleGroups: true,
                startCollapsed   : true,
                store        : {module: Store, model: MODEL, data: demoData(3000),
                    sorters: [{property: 'group', direction: 'ASC'}, {property: 'name', direction: 'ASC'}]},
                columns      : [
                    {dataField: 'name', text: t('Name'), flex: 1, renderer: ({value}) => escapeHtml(value),
                        summaryRenderer: ({type}) => escapeHtml(type === 'grid' ? t('Total') : t('Subtotal'))},
                    {dataField: 'id', text: t('ID'), width: 100, cellAlign: 'right', summaryType: 'count'},
                    {dataField: 'amount', text: t('Amount'), width: 120, cellAlign: 'right', renderer: ({value}) => formatNumber(value),
                        summaryType: 'sum', summaryRenderer: ({value}) => formatNumber(value)}
                ]
            },
            h3(t('Header groups')),
            p(t('A column entry with its own columns is a header group (ExtJS grouped headers): its text spans its columns. Hiding, widths and the column menu work per column; the menu names a grouped column with its group. setColumns() replaces the columns after construction (the button adds a group).')),
            {
                module   : Button,
                reference: 'addGroupButton',
                text     : t('Add a group'),
                handler  : () => me.addHeaderGroup()
            },
            {
                module   : GridPanel,
                reference: 'headerGroups',
                ...card,
                height   : 240,
                store    : {module: Store, model: MODEL, data: demoData(15)},
                columns  : Table.headerGroupColumns(false)
            },
            h3(t('No headers')),
            p(t('hideHeaders: no header row (a list of titles); the column widths stay as with the header.')),
            {
                module     : GridPanel,
                reference  : 'noHeaders',
                ...card,
                hideHeaders: true,
                height     : 200,
                store      : {module: Store, model: MODEL, data: demoData(10)},
                columns    : [
                    {dataField: 'name', text: t('Title'), flex: 1, renderer: ({value}) => escapeHtml(value)},
                    {dataField: 'id', text: t('ID'), width: 80, cellAlign: 'right'}
                ]
            },
            h3(t('Empty state')),
            {
                module   : GridPanel,
                reference: 'empty',
                ...card,
                height   : 160,
                emptyText: t('No items found'),
                store    : {module: Store, model: MODEL, data: []},
                columns  : [{dataField: 'name', text: t('Name'), flex: 1}]
            },
            output()
        ]
    }

    /**
     * @summary Logs the playground's selection and navigate events, wires the row menu icons, opens
     * the first group of the collapsible totals.
     */
    onConstructed() {
        super.onConstructed();

        let me         = this,
            playground = me.getReference('playground'),
            menuGrid   = me.getReference('menuGrid');

        playground.view.selectionModel.on('selectionChange', ({records}) => {
            me.log(`selection: ${(records || []).map(r => r.name).join(', ')}`)
        });
        playground.on('navigate', ({record}) => me.log(`navigate: ${record.name}`));

        menuGrid.addDomListeners([{click: me.onMoreClick, delegate: '.go-dev-more', scope: me}]);

        // ExtJS GroupingView startCollapsed with the first group opened
        me.getReference('totals').expandGroup(GROUPS[0])
    }

    /**
     * @summary The header groups demo's columns, with or without a second group.
     * @param {Boolean} second
     * @returns {Object[]}
     */
    static headerGroupColumns(second) {
        return [
            {dataField: 'name', text: t('Name'), flex: 1, renderer: ({value}) => escapeHtml(value)},
            {text: t('Amounts'), columns: [
                {dataField: 'amount', text: t('Amount'), width: 110, cellAlign: 'right', renderer: ({value}) => formatNumber(value)},
                {dataField: 'id', text: t('ID'), width: 80, cellAlign: 'right'}
            ]},
            ...second ? [{text: t('Dates'), columns: [{dataField: 'createdAt', text: t('Created at'), width: 120}]}] : []
        ]
    }

    /**
     * @summary Swaps the header groups demo's columns through setColumns().
     */
    async addHeaderGroup() {
        const me     = this,
              button = me.getReference('addGroupButton'),
              second = button.text === t('Add a group');

        await me.getReference('headerGroups').setColumns(Table.headerGroupColumns(second));
        button.text = second ? t('Remove the group') : t('Add a group')
    }

    /**
     * @summary Destroys the demo grids' stores after the grids.
     * @param {...*} args
     */
    destroy(...args) {
        // neo's grids leave their stores alive: destroy them after the grids
        const stores = ['playground', 'menuGrid', 'grouped', 'totals', 'headerGroups', 'empty'].map(ref => this.getReference(ref)?.store);

        super.destroy(...args);
        stores.forEach(store => store?.destroy?.())
    }

    onMoreClick(data) {
        let me     = this,
            grid   = me.getReference('menuGrid'),
            row    = data.path?.find(node => node.cls?.includes('neo-grid-row') && node.data?.recordId),
            record = row && grid.store.get(row.data.recordId);

        record && MenuList.showAt({
            appName : me.appName,
            windowId: me.windowId,
            target  : data.path.find(node => node.id)?.id,
            items   : [
                {text: t('Edit'), icon: 'edit', handler: () => me.log(`edit ${record.name}`)},
                {text: t('Delete'), icon: 'delete', handler: () => me.log(`delete ${record.name}`)}
            ]
        })
    }
}

export default Neo.setupClass(Table);
