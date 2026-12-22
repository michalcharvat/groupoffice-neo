/**
 * Rule table of the ExtJS → neo converter (prototype, scripts/neo-converter/README.md).
 *
 * Everything the converter knows is here: which classic class or xtype becomes which neo module,
 * how config keys are renamed, which keys are dropped because neo has no counterpart or does it
 * itself. A key that has no rule is not guessed: it goes into a TODO block with its original code.
 */

/** neo import paths, relative to the neo root of GroupOffice (www/views/neo/) */
export const IMPORTS = {
    TextField      : 'node_modules/neo.mjs/src/form/field/Text.mjs',
    TextArea       : 'node_modules/neo.mjs/src/form/field/TextArea.mjs',
    NumberField    : 'node_modules/neo.mjs/src/form/field/Number.mjs',
    Hidden         : 'node_modules/neo.mjs/src/form/field/Hidden.mjs',
    BoolCheckBox   : 'src/form/BoolCheckBox.mjs',
    DateField      : 'src/form/DateField.mjs',
    SelectField    : 'src/form/SelectField.mjs',
    DateTimeField  : 'src/form/DateTimeField.mjs',
    ColorField     : 'src/form/ColorField.mjs',
    DisplayField   : 'node_modules/neo.mjs/src/form/field/Display.mjs',
    JmapComboBox   : 'src/form/ComboBox.mjs',
    AutocompleteChips: 'src/form/Chips.mjs',
    ArrayField     : 'src/form/FormGroup.mjs',
    ContainerField : 'src/form/FormContainer.mjs',
    Button         : 'src/button/Button.mjs',
    TableTitle     : 'src/component/TableTitle.mjs',
    JmapStore      : 'src/data/JmapStore.mjs',
    Grid           : 'src/grid/GridPanel.mjs',
    ListToolbar    : 'src/grid/ListToolbar.mjs',
    Container      : 'node_modules/neo.mjs/src/container/Base.mjs',
    LinesCard      : 'src/detail/PropertyList.mjs',
    Panel          : 'src/detail/Panel.mjs',
    FormWindow     : 'src/form/Dialog.mjs',
    Window         : 'src/Window.mjs',
    headerTools    : ['src/Window.mjs', 'headerTools'],
    Toolbar        : 'node_modules/neo.mjs/src/toolbar/Base.mjs',
    FormContainer  : 'src/form/FormContainer.mjs',
    FormGroup      : 'src/form/FormGroup.mjs',
    SettingsPanel  : 'src/systemsettings/Panel.mjs',
    NavGrid        : 'src/NavGrid.mjs',
    ModulePanel    : 'src/modules/ModulePanel.mjs',
    ModuleRegistry : 'src/ModuleRegistry.mjs',
    // named exports: [file, name]
    ...Object.fromEntries(['READ', 'CREATE', 'WRITE', 'DELETE', 'MANAGE'].map(l => ['LEVEL_' + l, ['src/Acl.mjs', 'LEVEL_' + l]])),
    fieldset       : ['src/form/fieldset.mjs', 'fieldset'],
    translator     : ['src/Translate.mjs', 'translator'],
    escapeHtml     : ['src/Format.mjs', 'escapeHtml'],
    formatUserDateTime: ['src/Format.mjs', 'formatUserDateTime'],
    smartDateTime  : ['src/Format.mjs', 'smartDateTime']
};

/** xtype of a form item → neo field module */
export const FIELD_XTYPES = {
    textfield  : 'TextField',
    textarea   : 'TextArea',
    numberfield: 'NumberField',
    hidden     : 'Hidden',
    xcheckbox  : 'BoolCheckBox',
    checkbox   : 'BoolCheckBox',
    datefield  : 'DateField',
    gonumberfield: 'NumberField',
    datetimefield: 'DateTimeField',
    colorfield : 'ColorField',
    displayfield: 'DisplayField'
};

/** classic field classes used with `new X({...})` → the xtype they read as */
export const CLASS_XTYPES = {
    'Ext.form.TextField'  : 'textfield',
    'Ext.form.TextArea'   : 'textarea',
    'Ext.form.NumberField': 'numberfield',
    'go.form.NumberField' : 'numberfield',
    'Ext.form.Hidden'     : 'hidden',
    'Ext.form.Checkbox'   : 'checkbox',
    'Ext.ux.form.XCheckbox': 'xcheckbox',
    'Ext.form.DateField'  : 'datefield',
    'go.form.DateField'   : 'datefield',
    'Ext.form.DisplayField': 'displayfield',
    'Ext.form.FieldSet'   : 'fieldset',
    'Ext.Container'       : 'container',
    'Ext.form.FormPanel'  : 'form',
    'Ext.FormPanel'       : 'form',
    'go.form.SelectField' : 'selectfield'
};

/**
 * Core classic classes used with `new X({...})` (or as an xtype) → a neo field config. `defaults` are
 * added before the item's own (converted) keys.
 */
export const CORE_CLASSES = {
    'go.modules.community.addressbook.ContactCombo': {
        module  : 'JmapComboBox',
        defaults: {
            entity      : "'Contact'",
            displayField: "'name'",
            valueField  : "'id'",
            // an AclItemEntity: Contact/get needs addressBookId
            properties  : "['id', 'name', 'addressBookId']",
            jmapSort    : "[{property: 'name', isAscending: true}]"
        },
        // ContactCombo keys with no neo counterpart (neo shows organisations and persons, no "+")
        drop: ['isOrganization', 'allowNew']
    }
};

/**
 * Field config keys: classic key → neo key, or a function (value code, item) → [[key, code], ...]
 * (empty = dropped on purpose: neo does it itself or has no counterpart).
 */
export const FIELD_KEYS = {
    name       : 'name',
    hiddenName : 'name',
    fieldLabel : 'labelText',
    boxLabel   : 'valueLabel',
    emptyText  : 'placeholderText',
    height     : 'height',
    value      : 'value',
    minValue   : 'minValue',
    maxValue   : 'maxValue',
    minLength  : 'minLength',
    maxLength  : 'maxLength',
    readOnly   : 'readOnly',
    disabled   : 'disabled',
    hideLabel  : 'hideLabel',
    itemId     : 'reference',
    // an explicit true stays: it overrides a factory that defaults to required
    allowBlank : v => v === 'false' ? [['required', 'true']] : v === 'true' ? [['required', 'false']] : [],
    allowDecimals: v => v === 'false' ? [['stepSize', '1']] : [],
    // go.form.NumberField decimals: 0 → stepSize 1, 2 → 0.01
    decimals: v => /^\d+$/.test(v) ? [['stepSize', String(10 ** -Number(v))]] : [],
    // a checkbox checked from the start
    checked : v => v === 'true' ? [['value', 'true']] : [],
    // neo has no flag: a minValue of 0 does it, unless the field has a minValue of its own
    allowNegative: (v, p, siblings) => v === 'false' && !siblings.some(s => s.key?.name === 'minValue') ? [['minValue', '0']] : [],
    // the neo field is as wide as its form; precision follows stepSize; the label sits inline
    anchor          : () => [],
    decimalPrecision: () => [],
    labelWidth      : () => [],
    setFocus        : () => [],
    // a column layout's width share: the hbox container makes it the field's flex
    columnWidth     : () => [],
    // classic combo plumbing that neo's JmapComboBox does itself
    triggerAction : () => [],
    selectOnFocus : () => [],
    forceSelection: () => [],
    editable      : () => [],
    mode          : () => [],
    pageSize      : () => []
};

/** grid column keys */
export const COLUMN_KEYS = {
    // a plain header string is translated too (classic 'ID' showed untranslated)
    header   : v => [['text', /^'/.test(v) ? `t(${v})` : v]],
    dataIndex: 'dataField',
    hidden   : v => v === 'true' ? [['hidden', 'true']] : [],
    hideable : 'hideable',
    align    : 'cellAlign',
    width    : 'width',
    sortable : v => v === 'false' ? [['sortable', 'false']] : [],
    // neo matches autoExpandColumn against dataField, there is no column id
    id       : () => [],
    groupable: () => []
};

/** go.form.Dialog class keys */
export const DIALOG_KEYS = {
    title     : 'title',
    entityStore: 'entityName',
    titleField: 'titleField',
    modal     : 'modal',
    // neo keeps the dialog's size in wrapperStyle (from width + height), not in a state id
    stateId       : () => [],
    width         : () => [],
    height        : () => [],
    // neo never redirects after save; no maximise / collapse tools on GO.Window
    redirectOnSave: () => [],
    maximizable   : () => [],
    collapsible   : () => [],
    formPanelLayout: () => []
};

/** go.Window class keys (step 3); width / height become wrapperStyle, maximizable / closable the header tools */
export const WINDOW_KEYS = {
    title  : 'title',
    modal  : 'modal',
    // GO.Window remembers the size the user resized to under its stateId
    stateId: 'stateId',
    resizable: 'resizable',
    width  : () => [],
    height : () => [],
    maximizable: () => [],
    closable   : () => [],
    // Ext layout and animation plumbing: neo dialogs size by wrapperStyle and lay out with vbox
    layout           : () => [],
    autoScroll       : () => [],
    autoHeight       : () => [],
    // closeAction: 'hide' keeps the window for the next show; GO.Window always closes, so it stays a TODO
    buttonAlign      : () => [],
    showAnimDuration : () => [],
    hideAnimDuration : () => [],
    bodyStyle        : () => [],
    border           : () => []
};

/** buttons of a go.Window (step 3); a handler stays a TODO */
export const BUTTON_KEYS = {
    text    : 'text',
    itemId  : 'reference',
    disabled: 'disabled',
    hidden  : 'hidden',
    tooltip : 'tooltip',
    scope   : () => []
};

/** go.systemsettings.Panel class keys (step 3); title and iconCls go to the Index.mjs systemSettings entry */
export const SETTINGS_KEYS = {
    package   : 'modulePackage',
    module    : 'moduleName',
    title     : () => [],
    iconCls   : () => [],
    labelWidth: () => [],
    layout    : () => [],
    autoScroll: () => []
};

/** go.NavGrid class keys (step 3) */
export const NAVGRID_KEYS = {
    singleSelect: 'singleSelect',
    autoHeight  : () => []
};

/** go.form.FormGroup class keys (step 3) */
export const FORMGROUP_KEYS = {
    name         : 'name',
    addButtonText: 'addButtonText',
    sortable     : 'sortable',
    pad          : 'pad',
    xtype        : () => [],
    hideLabel    : () => [],
    anchor       : () => []
};

/** go.modules.ModulePanel class keys (step 3); id is the stateName */
export const MODULEPANEL_KEYS = {
    id          : 'stateName',
    // the title is the ModuleRegistry entry's
    title       : () => [],
    layout      : () => [],
    layoutConfig: () => []
};

/** go.detail.Panel class keys */
export const DETAIL_KEYS = {
    entityStore: 'entityName',
    stateId    : () => [],
    // neo loads the record by its properties and reads related entities in renderRecord()
    relations  : null
};

/** go.detail.Panel add*() calls → core card names (GO.detail.Panel `cards`) */
export const DETAIL_CARDS = {
    addCustomFields: 'customFields',
    addComments    : 'comments',
    addFiles       : 'files',
    addLinks       : 'links',
    addHistory     : 'history'
};

/** detail toolbar items that core GO.detail.Panel builds itself (Edit, links, ⋮ Print, Delete) */
export const CORE_DETAIL_BUTTONS = ['edit', 'delete', 'print', 'go.detail.addButton', 'linkbrowserbutton',
    'linkbrowsermenuitem', 'filebrowsermenuitem'];

/**
 * `clearable` of a plain (not Reset) combo factory: false as classic (no clear trigger); null leaves neo's
 * default (clearable), which the ports and crew hand ports chose for their factories.
 */
export const PLAIN_COMBO_CLEARABLE = false;

/** go.permissionLevels.* → the constants of core src/Acl.mjs */
export const PERMISSION_LEVELS = {read: 'LEVEL_READ', create: 'LEVEL_CREATE', write: 'LEVEL_WRITE', delete: 'LEVEL_DELETE', manage: 'LEVEL_MANAGE'};

/** classic base class → converter handler (convert.mjs) */
export const BASES = {
    'go.form.Dialog'       : 'dialog',
    'go.detail.Panel'      : 'detail',
    'go.grid.GridPanel'    : 'grid',
    'go.form.ComboBox'     : 'combo',
    'go.form.ComboBoxReset': 'combo',
    'go.form.Chips'        : 'chips',
    // step 3: skeletons of the next tier
    'go.Window'              : 'window',
    'go.systemsettings.Panel': 'settings',
    'go.NavGrid'             : 'navgrid',
    'go.form.FormGroup'      : 'formgroup',
    'go.modules.ModulePanel' : 'modulepanel'
};

/**
 * Kinds of code that stay manual: the first matching pattern names the TODO block (the report
 * counts lines per kind).
 */
export const TODO_KINDS = [
    ['Ext.override', /Ext\.override\s*\(/],
    ['server call (GO.request, go.Jmap, go.Db)', /GO\.request\s*\(|go\.Jmap\.request|go\.Db\.store|\.single\(|\.query\(/],
    ['listeners / events', /\blisteners\s*:|\.on\s*\(\s*['"]|\.addListener\s*\(|\.fireEvent\s*\(/],
    ['store handling', /\.store\.|\.setFilter\s*\(|\.load\s*\(|new go\.data\.Store|Ext\.data\./],
    ['template (XTemplate)', /XTemplate|<tpl|\{\[/],
    ['renderer', /renderer\s*:/],
    ['handler', /handler\s*:/],
    ['initComponent / method logic', /function\s*\(/]
];
