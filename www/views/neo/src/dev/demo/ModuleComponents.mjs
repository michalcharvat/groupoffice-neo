import ActionTable   from '../../list/ActionTable.mjs';
import Button        from '../../button/Button.mjs';
import CheckboxGroup from '../../form/CheckboxGroup.mjs';
import ColumnRenderers from '../../grid/ColumnRenderers.mjs';
import FormContainer from '../../form/FormContainer.mjs';
import FormGroup     from '../../form/FormGroup.mjs';
import GridPanel     from '../../grid/GridPanel.mjs';
import Notice        from '../../component/Notice.mjs';
import PropertyList  from '../../detail/PropertyList.mjs';
import RadioGroup    from '../../form/RadioGroup.mjs';
import SelectField   from '../../form/SelectField.mjs';
import AutocompleteField from '../../form/AutocompleteField.mjs';
import Store         from '../../../node_modules/neo.mjs/src/data/Store.mjs';
import TextField     from '../../../node_modules/neo.mjs/src/form/field/Text.mjs';
import Page, {h3, output, p} from './Page.mjs';
import {avatarHtml, statusHtml, tagHtml} from '../../Format.mjs';
import {cellsHtml, clickableCellListeners, nameHeaderHtml, tableHtml} from '../../detail/cells.mjs';
import {fieldset}    from '../../form/fieldset.mjs';
import {principalAvatarHtml, principalHtml} from '../../form/PrincipalList.mjs';
import {routeLink}   from '../../links/routeLink.mjs';

// a QR-like pattern; a real one comes from the server (wireguard, OTP)
const QR = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 7 7" shape-rendering="crispEdges">'
    + '<path d="M0 0h3v3H0zM4 0h3v3H4zM0 4h3v3H0zM4 4h1v1H4zM5 5h2v2H5zM1 1h1v1H1zM5 1h1v1H5zM1 5h1v1H1z" fill="#000"/>'
    + '<path d="M1 1h1v1H1zM5 1h1v1H5zM1 5h1v1H1z" fill="#000"/></svg>');

const MODEL = {keyProperty: 'id', fields: [
    {name: 'id', type: 'Integer'}, {name: 'name', type: 'String'}, {name: 'state', type: 'String'}, {name: 'folder', type: 'Boolean'}
]};

/**
 * @summary Dev demo of the core components from the module style audits, batch 2: detail heading, name
 * header, equal columns, clickable cells, tags, principals, Notice, toolbar items and toggles, link, round and
 * plain buttons, card row, QR code, GridPanel tints / disabled rows / action column / renderers, ActionTable icon cells, FormGroup
 * pad, Add button and ready row (startWithItem), Radio/CheckboxGroup columns, divided fieldsets.
 * @class GO.dev.demo.ModuleComponents
 * @extends GO.dev.demo.Page
 */
class ModuleComponents extends Page {
    static config = {
        className: 'GO.dev.demo.ModuleComponents',
        heading  : 'Module components (batch 2)'
    }

    /**
     * @summary The items of the page.
     * @returns {Object[]}
     */
    pageItems() {
        const me = this;

        return [
            h3('Detail: name header, heading, equal columns, clickable cells, tags, principals'),
            {module: PropertyList, reference: 'nameCard', title: 'Crew member', cls: ['go-detail-stack'], flex: 'none', style: {maxWidth: '640px'}},

            h3('Notice'),
            {module: Notice, text: 'Only the selected jobs are updated (info).'},
            {module: Notice, type: 'success', text: 'All answers were signed.'},
            {module: Notice, type: 'warning', html: 'Carried out by <strong>J. Smith</strong>: the job can no longer be changed.'},
            {module: Notice, type: 'danger', icon: 'lock', text: 'The form is locked.'},

            h3('Toolbar: toggle, text, separator, compact (narrow the window below 576px)'),
            {
                ntype: 'toolbar',
                cls  : ['go-toolbar-compact'],
                flex : 'none',
                items: [
                    {module: Button, icon: 'map', text: 'Map', enableToggle: true, pressed: true, handler: () => me.log('map toggled')},
                    {module: Button, icon: 'list', text: 'List', enableToggle: true},
                    {ntype: 'component', cls: ['go-toolbar-separator']},
                    {ntype: 'component', cls: ['go-toolbar-text'], text: '12 items'},
                    '->',
                    {module: Button, icon: 'download', text: 'Export'}
                ]
            },

            h3('Buttons: link, round, plain'),
            {
                ntype : 'container',
                flex  : 'none',
                layout: {ntype: 'hbox', align: 'center'},
                style : {gap: '1.6rem'},
                items : [
                    {module: Button, cls: ['go-link-button'], text: 'View event', handler: () => me.log('link button')},
                    {module: Button, cls: ['go-round-button', 'go-success'], icon: 'call', text: 'Accept'},
                    {module: Button, cls: ['go-round-button', 'go-danger'], icon: 'call_end', text: 'Decline'},
                    {module: Button, cls: ['go-round-button'], icon: 'mic_off', text: 'Mute', enableToggle: true, pressed: true},
                    {ntype: 'component', tag: 'button', cls: ['go-plain-button'], text: 'A plain button (whole row)'}
                ]
            },

            h3('Button row: buttons that keep their width and wrap (go-button-row)'),
            {
                ntype : 'container',
                cls   : ['go-button-row'],
                layout: null,
                flex  : 'none',
                style : {maxWidth: '360px'},
                items : ['Thanks, I agree', 'Decline politely', 'Ask for a call', 'Send the invoice again'].map(text => ({
                    module: Button, ui: 'secondary', text, handler: () => me.log(text)
                }))
            },

            h3('Card row and QR code'),
            {
                ntype: 'component',
                cls  : ['go-card-row'],
                flex : 'none',
                html : ['Temperature', 'Pressure', 'Humidity'].map(name =>
                    `<div class="go-card go-pad"><p class="go-hint">${name}</p><h3>42</h3></div>`).join('')
                    + `<div class="go-card go-pad"><img class="go-qr" alt="QR code" src="${QR}"></div>`
            },

            h3('GridPanel: tints, accents, disabled row, action column, iconText and link renderers, no row lines'),
            {
                module            : GridPanel,
                reference         : 'grid',
                cls               : ['go-card', 'go-grid-no-lines'],
                style             : {margin: 0},
                height            : 260,
                navigateOnRowClick: true,
                rowCls            : record => record.state ? record.state.split(' ').map(state => 'go-row-' + state) : null,
                rowDisabled       : record => record.state === 'disabled',
                store             : {module: Store, model: MODEL, data: [
                    {id: 1, name: 'Paid invoice', state: 'success', folder: false},
                    {id: 2, name: 'Due soon', state: 'warning', folder: false},
                    {id: 3, name: 'Overdue', state: 'danger', folder: false},
                    {id: 4, name: 'Matched', state: 'info', folder: true},
                    {id: 5, name: 'Locked (disabled)', state: 'disabled', folder: true},
                    {id: 6, name: 'Plain', state: '', folder: false},
                    {id: 7, name: 'Unread (go-row-bold)', state: 'bold', folder: false},
                    {id: 8, name: 'AI editable (go-row-accent)', state: 'accent', folder: false},
                    {id: 9, name: 'Paid, missing file (go-row-accent-danger)', state: 'success accent-danger', folder: false}
                ]},
                columns           : [
                    {dataField: 'name', text: 'Name', flex: 1, icon: r => r.folder ? 'folder' : 'description', renderer: ColumnRenderers.iconText},
                    {dataField: 'id', text: 'Link', width: 120, route: r => 'dev/modulecomponents', renderer: ColumnRenderers.link},
                    GridPanel.actionColumn({icon: 'link', title: 'Pair', hidden: r => r.id === 6, handler: record => me.log('pair ' + record.name)})
                ],
                listeners         : {navigate: ({record}) => me.log('navigate ' + record.name)}
            },

            h3('ActionTable: an icon and a swatch as vdom, one node or an array'),
            {
                module   : ActionTable,
                reference: 'actionTable',
                flex     : 'none',
                style    : {maxWidth: '640px'},
                records  : [
                    {id: 1, name: 'Active', isDefault: true, color: '4CAF50'},
                    {id: 2, name: 'Closed', isDefault: false, color: '9E9E9E'}
                ],
                columns  : [
                    {text: 'Name', field: 'name', flex: true},
                    {text: 'Default', field: 'isDefault', width: 120, vdom: r => r.isDefault ? {tag: 'i', cls: ['go-icon'], text: 'check'} : ''},
                    {text: 'Color', field: 'color', width: 120, vdom: r => [{tag: 'span', cls: ['go-swatch'], style: {backgroundColor: '#' + r.color}}]}
                ]
            },

            h3('FormGroup pad + Add button, CheckboxGroup / RadioGroup columns, divided fieldsets'),
            {
                module   : FormContainer,
                reference: 'form',
                cls      : ['go-fieldsets-divided'],
                flex     : 'none',
                layout   : {ntype: 'vbox', align: 'stretch'},
                style    : {maxWidth: '640px'},
                items    : [
                    fieldset('Notifications', [{
                        module       : FormGroup,
                        name         : 'notifications',
                        pad          : true,
                        addButtonText: 'Add notification',
                        buildField   : () => ({module: FormContainer, layout: {ntype: 'hbox', align: 'center'}, items: [
                            {module: TextField, name: 'email', labelText: 'E-mail', flex: 1},
                            FormGroup.removeButton()
                        ]})
                    }, {
                        // FormGroup.row(): the fields dp(8) apart, wrapping below their min width
                        module    : FormGroup,
                        name      : 'signers',
                        sortable  : true,
                        value     : [{name: 'Anna Nováková', email: 'anna@example.com'}],
                        buildField: () => FormGroup.row([FormGroup.dragHandle(),
                            {module: TextField, name: 'name', hideLabel: true, placeholderText: 'Name', flex: 1, style: {minWidth: '180px'}},
                            {module: TextField, name: 'email', hideLabel: true, placeholderText: 'E-mail', flex: 1, style: {minWidth: '180px'}},
                            FormGroup.removeButton()])
                    }, {
                        // startWithItem: a ready empty row that is no value until edited
                        module       : FormGroup,
                        name         : 'phones',
                        reference    : 'starterRows',
                        startWithItem: true,
                        addButtonText: 'Add phone',
                        buildField   : () => FormGroup.row([
                            {module: TextField, name: 'number', hideLabel: true, placeholderText: 'Phone', flex: 1},
                            FormGroup.removeButton()])
                    }]),
                    fieldset('Options from the sf ports', [
                        {module: TextField, name: 'title', labelText: 'Required text field', required: true},
                        {module: SelectField, name: 'child', labelText: 'Child (detail + badge)', value: 1, options: [
                            {value: 1, text: 'Anna Nováková', detail: 'ZŠ Praha 4', badge: '3'},
                            {value: 2, text: 'Petr Novák', detail: 'Gymnázium Brno'}
                        ]},
                        {module: AutocompleteField, name: 'origin', labelText: 'Origin (free text)', forceSelection: false,
                            displayField: 'text', valueProperty: 'text',
                            fetch: async text => ['Praha', 'Brno', 'Ostrava'].filter(c => c.toLowerCase().includes(text.toLowerCase())).map(text => ({text}))},
                        {module: SelectField, name: 'list', labelText: 'List (onCreate "+")', createText: 'Create list',
                            options: [{value: 1, text: 'Newsletter'}],
                            onCreate: async field => ({value: field.options.length + 1, text: 'List ' + (field.options.length + 1)})},
                        {module: AutocompleteField, name: 'currency', labelText: 'Currency (maxLength 3)', forceSelection: false, maxLength: 3,
                            displayField: 'text', valueProperty: 'text',
                            fetch: async text => ['CZK', 'EUR', 'USD'].filter(c => c.includes(text.toUpperCase())).map(text => ({text}))},
                        {module: Button, flex: 'none', text: 'Check items', menu: [
                            {text: 'Show archived', checked: true, handler: () => me.log('archived toggled')},
                            {text: 'Show hidden', checked: false}
                        ]}
                    ]),
                    fieldset('Answers', [{
                        module : CheckboxGroup, name: 'answers', label: 'Checked (plain, 3 columns)', columns: 3, plain: true,
                        options: ['Hull', 'Engine', 'Deck', 'Galley', 'Bridge', 'Cargo hold', 'Ballast'].map((label, value) => ({label, value}))
                    }, {
                        module : RadioGroup, name: 'grade', label: 'Grade (4 columns)', columns: 4,
                        options: ['Good', 'Fair', 'Poor', 'Unknown', 'Not checked'].map(label => ({label, value: label}))
                    }])
                ]
            },
            {module: Button, flex: 'none', text: 'Show the form values', handler: async () => me.log(JSON.stringify(await me.getReference('form').getSubmitValues()))},
            output()
        ]
    }

    /**
     * @summary Fills the detail card and the form like a detail view and a dialog do.
     */
    async onConstructed() {
        super.onConstructed();

        const me   = this,
              card = me.getReference('nameCard');

        card.setHtml(nameHeaderHtml({
            avatar  : avatarHtml('Jan van der Berg', ['go-avatar-large']),
            title   : 'Jan van der Berg',
            subtitle: 'Chief Officer · MV Northern Star',
            aside   : routeLink('dev/detailgrid', 'Detail grid', {icon: 'open_in_new'})
        }) + cellsHtml([
            ['s6 pad', 'Status', {html: statusHtml('On board', 'success')}],
            ['s6 pad', 'Tags', {html: tagHtml('Officer', 'C62828') + tagHtml('Night watch', 'ffeb3b') + tagHtml('No colour')}],
            ['s6 pad', 'Planner', {html: principalHtml({name: 'Petra Novak'})}],
            ['s6 pad', 'Online', {html: principalAvatarHtml({name: 'Petra Novak'}, [], {online: true}) + ' '
                + principalAvatarHtml({name: 'Jan Berg'}, [], {online: false})}],
            {heading: 'Checklist (5 equal columns, stacked under 480px)'},
            ...['Hull', 'Engine', 'Deck', 'Galley', 'Bridge'].map((label, i) => [`s1 pad go-cols-5${i ? '' : ' go-row-start'}`, label, 'OK']),
            {heading: 'Steps (clickable cells)'},
            ['s12 pad', null, 'Step 1: open the module', {id: 1, action: {icon: 'play_arrow', title: 'Play', name: 'play'}}],
            ['s12 pad', null, 'Step 2: add a record', {id: 2, action: {icon: 'play_arrow', title: 'Play', name: 'play'}}],
            ['s12 pad', null, 'Step 3: no action button (Tab, Enter)', {id: 3}],
            {heading: 'Wide table (tableHtml scroll)'},
            ['s12 pad', null, {html: tableHtml(Array.from({length: 19}, (_, i) => `Column ${i + 1}`),
                [Array.from({length: 19}, (_, i) => i ? String(1000 * i) : 'Škoda Octavia Combi')], {scroll: true}), block: true}]
        ]));

        card.addDomListeners(clickableCellListeners(({id, action}) => me.log((action ? 'play step ' : 'open step ') + id)));

        const form = me.getReference('form');

        form && await form.setValues({notifications: [{email: 'ops@example.com'}, {email: 'master@example.com'}],
            answers: [0, 2], grade: 'Fair'}, true)
    }
}

export default Neo.setupClass(ModuleComponents);
