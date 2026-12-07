import BlobField     from '../../form/BlobField.mjs';
import Button        from '../../button/Button.mjs';
import CheckList     from '../../list/CheckList.mjs';
import CodeField     from '../../form/CodeField.mjs';
import EntitySelectDialog from '../../form/multiselect/Window.mjs';
import PropertyList  from '../../detail/PropertyList.mjs';
import Scheduler     from '../../scheduler/Scheduler.mjs';
import TextArea      from '../../../node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField     from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import TreePanel     from '../../tree/TreePanel.mjs';
import {prefix, suffix} from '../../form/AffixTrigger.mjs';
import Page, {h3, output} from './Page.mjs';
import {cellsHtml}   from '../../detail/cells.mjs';
import {fieldRow}    from '../../form/fieldRow.mjs';
import {signatureHtml} from '../../form/SignatureField.mjs';
import {splitView}   from '../../component/splitView.mjs';

// a short blue stroke, as GO.form.SignatureField stores it
const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAAoCAYAAAA16j4lAAABB0lEQVR42u2bOw7DMAxDdbbcrTfurg6din6CBolEym/g6hB8QSLLcmy3e6C5IgQAIwAjACMAIwAjAD+VOwLwULDLgV4V7DKgJ8M98jIAWBxsxxoALoCrth6ABWFMhJzOcJ2fUZYVcGdCTjfAHYG7Qn7xDdxZkN/8AncO5I8+Q9i4UrDqkL/6C1HjioGmga/4BTiBawd514taqA7/u3SqDRSr1TSrVqWre7X9ZpruN2X350odI8euUW7iHbZO41Oa+9JZdRmfdnIjm1X1gfj0CYorszq0HpMTwydNmH2qHwI8K99LJjqYXjTLq9L4qrcLWrPq+hwBuygvQudmAwIwAjACMAIw+lcPr1bttblZ6QwAAAAASUVORK5CYII=';

/**
 * @summary Dev demo of the core components from the module style audits, batch 3: text field suffix / prefix, CodeField fit, BlobField without
 * label and remove button, CheckList secondaryField, TreePanel iconCls / muted, signatureHtml(), the primary round
 * button, detail cards in a card row, splitView(), scheduler group rows and points, the multiselect Window hint.
 * @class GO.dev.demo.ModuleComponents3
 * @extends GO.dev.demo.Page
 */
class ModuleComponents3 extends Page {
    static config = {
        className: 'GO.dev.demo.ModuleComponents3',
        heading  : 'Module components (batch 3)'
    }

    /**
     * @summary The items of the page.
     * @returns {Object[]}
     */
    pageItems() {
        const me = this;

        return [
            h3('CodeField fit: the editor fills a 200px box'),
            {
                ntype : 'container',
                cls   : ['go-card'],
                flex  : 'none',
                height: 200,
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [{module: CodeField, fit: true, hideLabel: true, mode: 'json', value: '{\n  "fit": true\n}'}]
            },

            h3('Text field suffix / prefix: rows with and without a unit line up'),
            {
                ntype : 'container',
                flex  : 'none',
                layout: {ntype: 'vbox', align: 'stretch'},
                style : {gap: '1.6rem', maxWidth: '640px'},
                items : [
                    fieldRow([{module: TextField, labelText: 'Pressure', labelPosition: 'inline', value: '6.5', triggers: [suffix('bar')]},
                        {module: TextField, labelText: 'Comment', labelPosition: 'inline'}]),
                    fieldRow([{module: TextField, labelText: 'Temperature', labelPosition: 'inline', triggers: [suffix('°C')]},
                        {module: TextField, labelText: 'Price', labelPosition: 'inline', value: '12', triggers: [prefix('€')]}]),
                    fieldRow([{module: TextField, labelText: 'Disabled', labelPosition: 'inline', value: '3', disabled: true, triggers: [suffix('bar')]},
                        {module: TextField, labelText: 'Read-only', labelPosition: 'inline', value: '4', readOnly: true, triggers: [suffix('bar')]}]),
                    // pms ChecklistAnswersField: the unit after a TextArea comment, top right on the first line
                    fieldRow([{module: TextArea, labelText: 'Comment', labelPosition: 'inline', triggers: [suffix('bar')],
                        value: 'A long comment that wraps over several lines and must not run under the unit at the top right of the box.'},
                        {module: TextArea, labelText: 'Read-only', labelPosition: 'inline', value: 'Read-only comment', readOnly: true, triggers: [suffix('bar')]}])
                ]
            },

            h3('BlobField in a row: no label, clearable: false'),
            fieldRow([
                {ntype: 'component', cls: ['go-hint'], text: 'Crew list', style: {flex: 'none', alignSelf: 'center'}},
                {module: BlobField, clearable: false, value: {id: 'demo', name: 'a-very-long-file-name-that-ends-in-an-ellipsis-crew-list-2026.pdf'}}
            ]),

            h3('CheckList secondaryField, TreePanel iconCls and muted'),
            {
                ntype : 'container',
                cls   : ['go-card-row'],
                flex  : 'none',
                layout: null,   // the card row is its own flex box (a neo vbox would stack the cards)
                height: 220,
                items : [{
                    module        : CheckList,
                    cls           : ['go-card'],
                    displayField  : 'name',
                    secondaryField: 'isoName',
                    store         : {keyProperty: 'id', data: [
                        {id: 1, name: 'Netherlands', isoName: 'NETHERLANDS'},
                        {id: 2, name: 'Czech Republic', isoName: 'CZECHIA'},
                        {id: 3, name: 'Unknown'}
                    ]}
                }, {
                    module      : TreePanel,
                    cls         : ['go-card'],
                    nodeProvider: () => [
                        {id: 'f', text: 'Documents', icon: 'folder', children: []},
                        {id: 't', text: 'Trash', icon: 'delete', iconCls: 'go-danger', children: []},
                        {id: 'r', text: 'Overdue component', icon: 'folder', iconCls: 'go-danger', children: []},
                        {id: 'o', text: 'Due component', icon: 'folder', iconCls: 'go-warning', children: []},
                        {id: 'g', text: 'Done component', icon: 'folder', iconCls: 'go-success', children: []},
                        {id: 'd', text: 'Disabled component', icon: 'folder', iconCls: 'go-info', muted: true, children: []}
                    ]
                }]
            },

            h3('Detail cards in a card row, signatureHtml()'),
            {
                ntype : 'container',
                cls   : ['go-card-row'],
                flex  : 'none',
                layout: null,
                items : [
                    {module: PropertyList, reference: 'signatureCard', title: 'Signed by master'},
                    {module: PropertyList, reference: 'secondCard', title: 'Second card'}
                ]
            },

            h3('Round buttons: primary, success, danger'),
            {
                ntype : 'container',
                flex  : 'none',
                layout: {ntype: 'hbox', align: 'center'},
                style : {gap: '1.6rem'},
                items : [
                    {module: Button, cls: ['go-round-button', 'go-primary'], icon: 'videocam', text: 'Video'},
                    {module: Button, cls: ['go-round-button', 'go-success'], icon: 'call', text: 'Accept'},
                    {module: Button, cls: ['go-round-button', 'go-danger'], icon: 'call_end', text: 'Decline'}
                ]
            },

            h3('splitView(): list | preview, stacked below 720px of its width'),
            {
                ntype : 'container',
                cls   : ['go-card'],
                flex  : 'none',
                height: 260,
                layout: {ntype: 'vbox', align: 'stretch'},
                items : [splitView(
                    {ntype: 'component', cls: ['go-pad'], html: '<p>Preview of the selected document.</p>'},
                    {ntype: 'component', cls: ['go-pad'], html: '<p>Document list</p>'},
                    {sideFirst: true, sideWidth: 240, stateId: 'dev-split-view'}
                )]
            },

            h3('Scheduler: group rows (bookable: false), points (eventFields.point) and colours (eventFields.color)'),
            {
                module         : Scheduler,
                cls            : ['go-card'],
                flex           : 'none',
                height         : 200,
                readOnly       : true,
                resources      : [
                    {id: 'v', parentId: null, name: 'MV Northern Star', bookable: false},
                    {id: 'm', parentId: 'v', name: 'Main'},
                    {id: 'o', parentId: 'v', name: 'Other'}
                ],
                events         : [
                    {id: 1, resourceId: 'm', startDate: '2026-11-02T06:00:00Z', endDate: '2026-11-02T14:00:00Z', title: 'Loading', color: '8E24AA'},
                    {id: 2, resourceId: 'o', startDate: '2026-11-02T09:00:00Z', endDate: null, title: 'Sign on'},
                    {id: 3, resourceId: 'm', startDate: '2026-11-02T17:00:00Z', endDate: null, title: 'Sign off', color: 'E53935'}
                ],
                eventFields    : {point: record => !record.endDate, color: 'color'},
                resourceColumns: [{dataField: 'name', text: 'Activity', type: 'tree', width: 200, locked: 'start'}],
                timeAxis       : {start: '2026-11-02', end: '2026-11-03', tickUnit: 'hour', tickStep: 2, pxPerMinute: 1}
            },

            h3('multiselect Window hint'),
            {module: Button, flex: 'none', style: {alignSelf: 'flex-start'}, text: 'Pick groups', handler: async () => {
                const ids = await EntitySelectDialog.ask({appName: me.appName, windowId: me.windowId, title: 'Visible groups',
                    entity: 'Group', hint: 'Leave empty to show all groups.', value: []});

                me.log('picked ' + JSON.stringify(ids))
            }},
            output()
        ]
    }

    /**
     * @summary Fills the signature card like a detail view does.
     */
    onConstructed() {
        super.onConstructed();

        this.getReference('secondCard').setHtml(cellsHtml([['s12 pad', 'Width', 'Equal to the first card']]));
        this.getReference('signatureCard').setHtml(cellsHtml([
            ['s6 pad', 'Master', 'J. Smith'],
            ['s6 pad', 'Signature', {html: signatureHtml({image: SIGNATURE})}],
            ['s6 pad', 'Strokes only', {html: signatureHtml({data: [[{x: 1, y: 1}]]}) || '–'}]
        ]))
    }
}

export default Neo.setupClass(ModuleComponents3);
