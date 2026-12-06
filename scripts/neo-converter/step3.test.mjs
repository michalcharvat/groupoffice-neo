// node --test scripts/neo-converter/  (step 3, skeletons of the next tier, docs/neo-converter-study.md)
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {acorn, convertSource, scanModule} from './convert.mjs';

const base = {pkg: 'amd', name: 'demo', iconMap: {'ic-link': 'link', 'ic-add': 'add'}, classes: {}, xtypes: {}};

/** converts and checks that the output parses as an ES module */
function convert(src, module = base) {
    const r = convertSource(src, module);
    acorn.parse(r.code, {ecmaVersion: 'latest', sourceType: 'module'});
    return r
}

test('go.Window → GO.Window: size, header tools, FormPanel items and buttons in construct()', () => {
    const r = convert(`go.modules.amd.demo.ExportDialog = Ext.extend(go.Window, {
        title: t('Export', 'demo', 'amd'),
        width: dp(500),
        modal: true,
        maximizable: true,
        layout: 'fit',
        initComponent: function () {
            var me = this;
            me.formPanel = new Ext.form.FormPanel({items: [{xtype: 'textfield', name: 'fileName', fieldLabel: t('File name')}]});
            Ext.apply(me, {
                items: [me.formPanel],
                buttons: [{text: t('Export'), handler: function () { me.onExport(); }, scope: this}]
            });
            this.supr().initComponent.call(this);
        },
        onExport: function () {}
    });`);

    assert.equal(r.kind, 'window');
    assert.match(r.code, /class ExportDialog extends Window/);
    assert.match(r.code, /import \{headerTools\} from/);
    assert.match(r.code, /headerConfig\s+: headerTools\('maximize', 'close'\)/);
    assert.match(r.code, /wrapperStyle\s+: \{left: 'max\(0px, calc\(50vw - 250px\)\)', top: '10vh', width: 'min\(500px, 100vw\)'\}/);
    assert.match(r.code, /containerConfig: \{layout: \{ntype: 'vbox', align: 'stretch'\}\}/);
    assert.match(r.code, /module\s+: FormContainer,\n\s+reference: 'form'/);
    assert.match(r.code, /name\s+: 'fileName'/);
    assert.match(r.code, /cls\s+: \['go-dialog-buttons'\]/);
    assert.match(r.code, /'->',\n\s+\{\n\s+module: Button,\n\s+text\s+: t\('Export'\)/);
    // the handler and the method stay code
    assert.match(r.code, /\[handler\] config key "handler" has no rule/);
    assert.match(r.code, /onExport has no rule/);
    assert.doesNotMatch(r.code, /initComponent statement|layout has no rule/);
});

test('go.Window: closable false drops the close tool, a computed maximizable stays a TODO', () => {
    const r = convert(`go.modules.amd.demo.W = Ext.extend(go.Window, {
        closable: false,
        maximizable: !GO.util.isMobileOrTablet(),
        width: 400, height: 300
    });`);
    assert.match(r.code, /headerConfig\s+: headerTools\(\)/);
    assert.match(r.code, /maximizable is code: the "maximize" tool/);
    assert.match(r.code, /height: 'min\(300px, 90vh\)'/);
    assert.doesNotMatch(r.code, /construct\(config\)/);
});

test('go.systemsettings.Panel → GO.systemsettings.Panel: createFields() with settings.<name>; Module.js gets systemSettings', () => {
    const settings = `go.modules.amd.demo.SystemSettingsPanel = Ext.extend(go.systemsettings.Panel, {
        package: 'amd',
        module: 'demo',
        title: t('Demo', 'demo', 'amd'),
        iconCls: 'ic-link',
        labelWidth: 125,
        initComponent: function () {
            this.urlField = new Ext.form.TextField({name: 'url', fieldLabel: t('URL')});
            this.items = [{xtype: 'fieldset', title: t('Server'), items: [this.urlField, {xtype: 'numberfield', name: 'port'}]}];
            this.urlField.on('change', function () {}, this);
            this.supr().initComponent.call(this);
        }
    });`;
    const r = convert(settings, {...base, ...scanModule([settings])});
    assert.equal(r.kind, 'settings');
    assert.match(r.code, /class SystemSettingsPanel extends SettingsPanel/);
    assert.match(r.code, /modulePackage: 'amd',\n\s+moduleName\s+: 'demo'/);
    assert.match(r.code, /createFields\(\) \{\n\s+return \[\n\s+fieldset\(t\('Server'\)/);
    assert.match(r.code, /reference\s+: 'settings\.url'|name\s+: 'settings\.url'/);
    assert.match(r.code, /name\s+: 'settings\.port'/);
    assert.match(r.code, /\[listeners \/ events\] initComponent statement/);
    assert.doesNotMatch(r.code, /title has no rule|iconCls|labelWidth/);

    // a title the scan cannot read (set in initComponent) stays a TODO for the Index.mjs entry
    assert.match(convert(`go.modules.amd.demo.P = Ext.extend(go.systemsettings.Panel, {initComponent: function () { this.title = t('Mail'); }});`).code,
        /title of the settings card: set it in the Index\.mjs systemSettings entry/);
    // a FormPanel inside is flattened: the panel is the form, its fields load and save
    assert.match(convert(`go.modules.amd.demo.F = Ext.extend(go.systemsettings.Panel, {items: [{xtype: 'form', items: [{xtype: 'textfield', name: 'host'}]}]});`).code,
        /return \[\n\s+\{\n\s+module\s+: TextField,\n\s+name\s+: 'settings\.host'/);

    // the panel without package / module loads the module's own settings
    assert.match(convert(`go.modules.amd.demo.S = Ext.extend(go.systemsettings.Panel, {items: []});`).code,
        /modulePackage: 'amd',\n\s+moduleName\s+: 'demo'/);

    const module = {...base, ...scanModule([settings])},
          reg    = convert(`go.Modules.register('amd', 'demo', {title: t('Demo'),
              systemSettingsPanels: ['go.modules.amd.demo.SystemSettingsPanel'], userSettingsPanels: []});`, module);
    assert.match(reg.code, /systemSettings: \{\n\s+title: t\('Demo'\),\n\s+icon : 'link',\n\s+panel: \(\) => import\('\.\/view\/SystemSettingsPanel\.mjs'\)/);
    assert.doesNotMatch(reg.code, /TODO/);
    // a class the module does not define as a settings panel stays a TODO
    assert.match(convert(`go.Modules.register('amd', 'demo', {systemSettingsPanels: ['go.modules.amd.other.P']});`).code,
        /register key "systemSettingsPanels" has no rule/);
});

test('go.NavGrid → GO.NavGrid: store and singleSelect; the menu stays a TODO', () => {
    const r = convert(`go.modules.amd.demo.CategoryGrid = Ext.extend(go.NavGrid, {
        singleSelect: true,
        initComponent: function () {
            Ext.apply(this, {
                menuItems: [{itemId: 'edit', text: t('Edit'), handler: function () {}}],
                store: new go.data.Store({fields: ['id', 'name'], entityStore: 'DemoCategory', sortInfo: {field: 'name'}})
            });
            go.modules.amd.demo.CategoryGrid.superclass.initComponent.call(this);
        }
    });`);
    assert.equal(r.kind, 'navgrid');
    assert.match(r.code, /class CategoryGrid extends NavGrid/);
    assert.match(r.code, /entity\s+: 'DemoCategory'/);
    assert.match(r.code, /singleSelect: true/);
    assert.match(r.code, /menuItems has no rule/);
    assert.doesNotMatch(r.code, /initComponent statement/);
});

test('go.form.FormGroup subclass → GO.form.FormGroup with buildField()', () => {
    const r = convert(`go.modules.amd.demo.ContactsField = Ext.extend(go.form.FormGroup, {
        name: 'contacts',
        addButtonText: t('Add contact'),
        sortable: true,
        initComponent: function () {
            this.itemCfg = {layout: 'form', items: [{xtype: 'textfield', name: 'email', fieldLabel: t('E-mail')}]};
            this.supr().initComponent.call(this);
        }
    });`);
    assert.equal(r.kind, 'formgroup');
    assert.match(r.code, /class ContactsField extends FormGroup/);
    assert.match(r.code, /addButtonText: t\('Add contact'\)/);
    assert.match(r.code, /buildField\s+: \(\) => \(\{\n\s+module: FormContainer/);
    assert.match(r.code, /FormGroup\.removeButton\(\{flex: 'none'\}\)/);
    assert.doesNotMatch(r.code, /initComponent statement|TODO/);

    assert.match(r.code, /items +: \[\n\s+FormGroup\.dragHandle\(\),/);

    // a class named like one of its imports gets another local name (formbuilder FormGroup, a Button window)
    const same = convert(`go.modules.amd.demo.FormGroup = Ext.extend(go.form.FormGroup, {itemCfg: {items: [{xtype: 'textfield', name: 'a'}]}});`);
    assert.match(same.code, /class FormGroupClass extends FormGroup/);
    assert.match(same.code, /export default Neo\.setupClass\(FormGroupClass\)/);
    assert.match(convert(`go.modules.amd.demo.Button = Ext.extend(go.Window, {buttons: [{text: 'OK'}]});`).code, /class ButtonClass extends Window/);
});

test('go.modules.ModulePanel → GO.modules.ModulePanel: stateName and the module classes in west / center / east', () => {
    const sources = [
        `go.modules.amd.demo.ThingGrid = Ext.extend(go.grid.GridPanel, {});`,
        `go.modules.amd.demo.ThingDetail = Ext.extend(go.detail.Panel, {});`,
        `go.modules.amd.demo.CategoryGrid = Ext.extend(go.NavGrid, {});`
    ];
    const r = convert(`go.modules.amd.demo.MainPanel = Ext.extend(go.modules.ModulePanel, {
        id: 'demo',
        title: t('Demo'),
        layout: 'responsive',
        initComponent: function () {
            var me = this;
            me.categoryGrid = new go.modules.amd.demo.CategoryGrid({region: 'west'});
            me.grid = new go.modules.amd.demo.ThingGrid({region: 'center'});
            me.detail = new go.modules.amd.demo.ThingDetail({region: 'east'});
            me.items = [me.categoryGrid, me.grid, me.detail];
            me.supr().initComponent.call(me);
        },
        route: function (id) {}
    });`, {...base, ...scanModule(sources)});
    assert.equal(r.kind, 'modulepanel');
    // MainPanel.js is written as view/DemoMain.mjs
    assert.match(r.code, /class DemoMain extends ModulePanel/);
    assert.match(r.code, /className: 'GO\.demo\.view\.DemoMain',\n\s+stateName: 'demo'/);
    assert.match(r.code, /import CategoryGrid +from '\.\/CategoryGrid\.mjs';/);
    assert.match(r.code, /createWest\(\) \{[\s\S]*?module\s+: CategoryGrid/);
    assert.match(r.code, /createCenter\(\) \{\n\s+return \{\n\s+module\s+: ThingGrid,\n\s+reference: 'grid'/);
    assert.match(r.code, /createEast\(\) \{\n\s+return \{\n\s+module\s+: ThingDetail,\n\s+reference: 'detail'/);
    // the wiring stays code
    assert.match(r.code, /route has no rule/);
    assert.match(r.code, /initComponent statement/);
    assert.match(r.code, /export default Neo\.setupClass\(DemoMain\)/);
});
