import CheckList     from '../../list/CheckList.mjs';
import DatePicker    from '../../component/DatePicker.mjs';
import GridPanel     from '../../grid/GridPanel.mjs';
import IconButtonTrigger from '../../form/IconButtonTrigger.mjs';
import Scheduler     from '../../scheduler/Scheduler.mjs';
import Store         from '../../../node_modules/neo.mjs/src/data/Store.mjs';
import TextField     from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Page, {h3, output} from './Page.mjs';
import {avatarHtml, escapeHtml, statHtml, statsHtml} from '../../Format.mjs';
import {toYmd, userNow} from '../../DateUtil.mjs';
import {commentHtml, detailsHtml, itemListHtml, itemListListeners, tableHtml} from '../../detail/cells.mjs';

const MODEL = {keyProperty: 'id', fields: [
    {name: 'id', type: 'Integer'}, {name: 'name', type: 'String'}, {name: 'state', type: 'String'}, {name: 'color', type: 'String'}
]};

// a card holding markup
const card = (html, cls = []) => ({ntype: 'component', cls: ['go-card', 'go-pad', ...cls], flex: 'none', html});

/**
 * @summary Dev demo of the core pieces of module CSS round 2 (docs/neo-core-components.md "Round 2 pieces", sf N2-N8, amd N1-N10):
 * stat tiles with unit and note, the stat row, the item list, line breaks, ellipsis, inline icons, card row spans,
 * DatePicker marked days, the icon button trigger, go-hide-phone, row tones and rowColor, Scheduler band tones and
 * colours, go-avatar-xsmall, go-details, detailsHtml(), go-spinner, go-pad, comment bubbles and CheckList iconBefore.
 * @class GO.dev.demo.ModuleComponents4
 * @extends GO.dev.demo.Page
 */
class ModuleComponents4 extends Page {
    static config = {
        className: 'GO.dev.demo.ModuleComponents4',
        heading  : 'Module components (round 2)'
    }

    /**
     * @summary The items of the page.
     * @returns {Object[]}
     */
    pageItems() {
        const me = this;

        return [
            h3('statHtml() unit / note / fill, statsHtml() row'),
            card(statsHtml([
                {value: '42', label: 'Open tickets', unit: 'pcs', note: '+12 % this week', noteTone: 'success', noteIcon: 'trending_up'},
                {value: '3', label: 'Overdue', tone: 'danger', note: '-1', noteTone: 'danger', noteIcon: 'trending_down'},
                {value: '7.5', label: 'Hours today', unit: 'h'}
            ]), ['go-demo-stats']),
            {ntype: 'component', cls: ['go-card', 'go-demo-stat-fill'], flex: 'none', height: 140,
                html: statHtml('98', '', {unit: '%', note: 'vs. 95 % last month', noteTone: 'success', noteIcon: 'trending_up', fill: true})},

            h3('itemListHtml(): headings, lead, sub, trailing, colour accents (hex, hue), clickable rows and an action'),
            {
                ntype    : 'component',
                reference: 'itemList',
                cls      : ['go-card', 'go-demo-item-list'],
                flex     : 'none',
                html     : itemListHtml([
                    {heading: 'Today'},
                    {id: 'e1', lead: '09:00 – 10:00', title: 'Board meeting', sub: 'Room 2', color: '1E88E5',
                        action: {icon: 'open_in_new', title: 'Open', name: 'open'}},
                    {id: 'e2', lead: '14:00', title: 'Call with a supplier whose name is rather long and wraps', sub: 'Phone'},
                    {heading: 'Birthdays'},
                    {title: 'Jana Nováková', trailing: '24 Dec', color: 'purple'},
                    {heading: 'E-mails'},
                    {id: 'm1', title: 'Invoice 2026-114', sub: 'billing@example.com', trailing: '10:12', color: 'blue'}
                ]),
                domListeners: itemListListeners(({id, action}) => me.log(`item ${id}${action ? ' ' + action : ''}`))
            },

            h3('go-pre-line, go-ellipsis, go-icon-inline, go-spinner, go-details'),
            card('<p class="go-pre-line">A description\nkeeps its line breaks\n(go-pre-line).</p>'
                + '<p class="go-ellipsis go-demo-ellipsis" style="max-width:24rem" title="A very long title that does not fit its box ends in an ellipsis">A very long title that does not fit its box ends in an ellipsis</p>'
                + '<p><i class="go-icon go-icon-inline go-muted">lock</i>Locked by AI · <i class="go-icon go-icon-inline go-warning">warning</i>IBAN unreadable</p>'
                + '<p role="status"><span class="go-spinner"></span> Waiting for the TAN…</p>'
                + '<details class="go-details"><summary>Step 2: recognised fields</summary><p>Supplier, amount and due date.</p></details>'),

            h3('detailsHtml(): a folding section with a colour stripe (hue, hex), folded, open and empty'),
            card(detailsHtml('Birthdays', itemListHtml([{title: 'Jana Nováková', trailing: '24 Dec'}]), {color: 'purple', open: true})
                + detailsHtml('E-mails', itemListHtml([{title: 'Invoice 2026-114'}]), {color: 'blue'})
                + detailsHtml('Empty', '', {color: '1E88E5', open: true})
                + detailsHtml('No colour', '<p>Looks like a plain go-details.</p>'), ['go-demo-details']),

            h3('Card row spans: go-card-full / -half / -third, stacked below 720px'),
            {
                ntype : 'container',
                cls   : ['go-card-row', 'go-demo-spans'],
                flex  : 'none',
                layout: null,
                items : [
                    card('full', ['go-card-full']),
                    card('half', ['go-card-half']), card('half', ['go-card-half']),
                    card('third', ['go-card-third']), card('third', ['go-card-third']), card('third', ['go-card-third'])
                ]
            },

            h3('DatePicker markedDays, CheckList iconBefore, IconButtonTrigger, go-hide-phone'),
            {
                ntype : 'container',
                cls   : ['go-card', 'go-pad', 'go-gap-lg'],
                flex  : 'none',
                layout: {ntype: 'hbox', align: 'start', wrap: 'wrap'},
                items : [{
                    module    : DatePicker,
                    reference : 'datePicker',
                    flex      : 'none',
                    width     : 300,
                    // days of the month it opens on
                    markedDays: [3, 10, 24].map(day => toYmd(new Date(userNow().getFullYear(), userNow().getMonth(), day)))
                }, {
                    module    : CheckList,
                    flex      : 'none',
                    width     : 240,
                    iconBefore: true,
                    iconField : 'icon',
                    displayField: 'name',
                    store     : {keyProperty: 'id', data: [{id: 1, name: 'Sales board', icon: 'dashboard'}, {id: 2, name: 'My day', icon: 'today'}]}
                }, {
                    ntype : 'container',
                    flex  : 1,
                    layout: {ntype: 'vbox', align: 'stretch'},
                    items : [{
                        module   : TextField,
                        labelText: 'Selector',
                        triggers : [{module: IconButtonTrigger, type: 'pick', icon: 'touch_app', tipText: 'Pick element',
                            handler: () => me.log('pick')}]
                    }, {
                        ntype: 'component', cls: ['go-hide-phone', 'go-demo-hide-phone'], html: '<p>Hidden on phones (go-hide-phone)</p>'
                    }]
                }]
            },

            h3('GridPanel row tones round 2 and rowColor; tableHtml() row tones'),
            {
                module  : GridPanel,
                cls     : ['go-card', 'go-demo-row-tones'],
                style   : {margin: 0},
                height  : 260,
                rowCls  : record => record.state ? 'go-row-' + record.state : null,
                rowColor: record => record.color,
                store   : {module: Store, model: MODEL, data: [
                    {id: 1, name: 'Draft (go-row-neutral)', state: 'neutral', color: ''},
                    {id: 2, name: 'Not an invoice (go-row-muted)', state: 'muted', color: ''},
                    {id: 3, name: 'Failed (go-row-text-danger)', state: 'text-danger', color: ''},
                    {id: 4, name: 'Suspect (go-row-text-warning)', state: 'text-warning', color: ''},
                    {id: 5, name: 'Paid (rowColor 43A047)', state: '', color: '43A047'},
                    {id: 6, name: 'Partly paid (rowColor FB8C00)', state: '', color: 'FB8C00'}
                ]},
                columns: [{dataField: 'name', text: 'Name', flex: 1}]
            },
            card(tableHtml(['Row', 'Class'], [
                {cells: ['Neutral', 'go-row-neutral'], cls: 'go-row-neutral'},
                {cells: ['Muted', 'go-row-muted'], cls: 'go-row-muted'},
                {cells: ['Danger text', 'go-row-text-danger'], cls: 'go-row-text-danger'},
                {cells: ['Bold', 'go-row-bold'], cls: 'go-row-bold'}
            ])),

            h3('Scheduler backgrounds tone / color, go-avatar-xsmall in a bar'),
            {
                module         : Scheduler,
                cls            : ['go-card'],
                flex           : 'none',
                height         : 160,
                readOnly       : true,
                resources      : [{id: 'a', parentId: null, name: 'Captain'}, {id: 'b', parentId: null, name: 'Engineer'}],
                events         : [{id: 1, resourceId: 'a', startDate: '2026-11-02T06:00:00Z', endDate: '2026-11-02T12:00:00Z', title: 'J. Smith'}],
                backgrounds    : [
                    {resourceId: 'a', startDate: '2026-11-02T00:00:00Z', endDate: '2026-11-02T08:00:00Z', tone: 'success'},
                    {resourceId: 'a', startDate: '2026-11-02T14:00:00Z', endDate: '2026-11-02T20:00:00Z', tone: 'danger'},
                    {resourceId: 'b', startDate: '2026-11-02T04:00:00Z', endDate: '2026-11-02T16:00:00Z', color: '8E24AA'}
                ],
                eventRenderer  : record => ({html: avatarHtml(record.title, ['go-avatar-xsmall']) + ' ' + escapeHtml(record.title)}),
                resourceColumns: [{dataField: 'name', text: 'Rank', width: 160, locked: 'start'}],
                timeAxis       : {start: '2026-11-02', end: '2026-11-03', tickUnit: 'hour', tickStep: 2, pxPerMinute: 1}
            },

            h3('commentHtml(): own, other and an internal note (tone success)'),
            card(commentHtml({avatar: avatarHtml('Jan Novák'), meta: {html: '<b>Jan Novák</b> <span>Yesterday 14:02</span>'},
                html: '<p>The pump was replaced.</p>'})
                + commentHtml({own: true, avatar: avatarHtml('Admin'), meta: {html: '<b>Admin</b> <span>Today 08:15</span>'},
                    html: '<p>Thanks, closing the task.</p>'})
                + commentHtml({tone: 'success', avatar: avatarHtml('Admin'), meta: {html: '<b>Admin</b> <span>Internal note</span>'},
                    html: '<p>Invoice follows next week.</p>'}), ['go-demo-comments']),

            output()
        ]
    }
}

export default Neo.setupClass(ModuleComponents4);
