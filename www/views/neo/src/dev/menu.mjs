/**
 * Dev menu, mirrors the GOUI docs menu (goui-docs/script/MainMenu.ts) plus a
 * "Group-Office core" section for groupoffice-core components.
 *
 * id     route below "#dev/", also the GOUI docs route
 * demo   file in ./demo with a page for it (default export: neo container class)
 * status done = has a demo page, neo = neo.mjs or a GO class has it but no demo yet,
 *        todo = still to convert (see docs/neo-core-components.md)
 * neo    neo / GO class that covers it
 * goui   GOUI docs page (goui-docs/script/…) or GOUI source to convert from
 */
export default [
    {id: 'home',        text: 'Home',          level: 0, status: 'done'},
    {id: 'getstarted',  text: 'Get started',   level: 0, status: 'done', demo: 'GetStarted',  neo: 'views/neo/README.md',             goui: 'GetStarted.ts'},
    {id: 'layout',      text: 'Layout',        level: 0, status: 'done', demo: 'Layout',  neo: 'neo layout/* (hbox, vbox, card)', goui: 'Layout.ts'},
    {id: 'data',        text: 'Data',          level: 0, status: 'done', demo: 'Data',  neo: 'GO.data.JmapStore',               goui: 'Data.ts'},
    {id: 'router',      text: 'Router',        level: 0, status: 'done', demo: 'Router',  neo: 'MainView + module route()',       goui: 'Router.ts'},
    {id: 'draganddrop', text: 'Drag and drop', level: 0, status: 'done', demo: 'DragAndDrop', neo: 'GO.neo component/dragDrop.mjs enableDragDrop(), dropIndex() + addon WS/DragDrop; GO.tree.TreePanel dragNodes/dropOn/dropBetween',     goui: 'DragAndDrop.ts'},

    {id: 'component',     text: 'Components',     level: 0, header: true},
    {id: 'buttons',       text: 'Buttons',        level: 1, status: 'done', demo: 'Buttons',  neo: 'GO.button.Button, SearchButton', goui: 'Button.ts'},
    {id: 'cardcontainer', text: 'Card container', level: 1, status: 'done', demo: 'CardContainer',  neo: 'neo layout card, tab/Container', goui: 'CardContainer.ts'},
    {id: 'datepicker',    text: 'DatePicker',     level: 1, status: 'done', demo: 'PeriodPickers', neo: 'neo component/DateSelector; GO.component.MonthPicker, WeekPicker', goui: 'DatePickerPage.ts'},
    {id: 'form',          text: 'Form',           level: 1, status: 'done', demo: 'Form',  neo: 'GO.form.EntityPanel',         goui: 'Form.ts'},

    {id: 'form/ArrayField',      text: 'ArrayField',         level: 2, status: 'done', demo: 'ArrayField', neo: 'GO.form.FormGroup', goui: 'form/ArrayFieldPage.ts'},
    {id: 'form/Autocomplete',    text: 'AutocompleteField',  level: 2, status: 'done', demo: 'Autocomplete', neo: 'GO.form.AutocompleteField', goui: 'goui/script/component/form/AutocompleteField.ts'},
    {id: 'form/CheckboxGroup',   text: 'CheckboxGroup',      level: 2, status: 'done', demo: 'CheckboxGroup', neo: 'GO.form.CheckboxGroup', goui: 'goui/script/component/form/CheckboxGroup.ts'},
    {id: 'form/ChecksAndRadios', text: 'Checks and Radios',  level: 2, status: 'done', demo: 'ChecksAndRadios',  neo: 'GO.component.CheckBox, neo Radio', goui: 'form/ChecksAndRadios.ts'},
    {id: 'form/ChipsField',      text: 'ChipsField',         level: 2, status: 'done', demo: 'Chips', neo: 'GO.form.ChipsField', goui: 'form/ChipsFieldPage.ts'},
    {id: 'form/CodeField',       text: 'CodeField',          level: 2, status: 'done', demo: 'CodeField', neo: 'GO.form.CodeField, GO.main.addon.CodeMirror', goui: 'classic: sf/codemirror CodeMirrorEditor.js'},
    {id: 'form/ContainerField',  text: 'ContainerField',     level: 2, status: 'done', demo: 'ArrayField', neo: 'GO.form.FormContainer', goui: 'form/ContainerFieldPage.ts'},
    {id: 'form/EditorJsField',   text: 'EditorJsField',      level: 2, status: 'done', demo: 'EditorJsField', neo: 'GO.form.EditorJsField, GO.main.addon.EditorJs', goui: 'classic: sf/editorjs EditorField.js'},
    {id: 'form/DateTime',        text: 'Date and time',      level: 2, status: 'done', demo: 'DateTime', neo: 'GO.form.DateField, DateTimeField, DateRangeField, DurationField', goui: 'form/DateTimePage.ts'},
    {id: 'form/DisplayField',    text: 'DisplayField',       level: 2, status: 'done', demo: 'DisplayField',  neo: 'neo form/field/Display',  goui: 'form/DisplayFieldPage.ts'},
    {id: 'form/Fieldset',        text: 'Fieldset',           level: 2, status: 'done', demo: 'Fieldset', neo: 'GO.form.Fieldset, fieldset()', goui: 'classic: Ext.form.FieldSet (collapsible)'},
    {id: 'form/HtmlField',       text: 'HtmlField',          level: 2, status: 'done', demo: 'HtmlField', neo: 'GO.form.HtmlEditor', goui: 'form/HtmlFieldPage.ts'},
    {id: 'form/MarkdownField',   text: 'MarkdownField',      level: 2, status: 'done', demo: 'MarkdownField', neo: 'GO.form.MarkdownField, src/Markdown.mjs', goui: 'groupoffice-core/script/components/form/MarkdownField.ts'},
    {id: 'form/ListField',       text: 'ListField',          level: 2, status: 'done', demo: 'ListField', neo: 'GO.form.ListField', goui: 'goui/script/component/form/ListField.ts'},
    {id: 'form/MapField',        text: 'MapField',           level: 2, status: 'done', demo: 'MapField', neo: 'GO.form.MapField', goui: 'form/MapFieldPage.ts'},
    {id: 'form/SignatureField',  text: 'SignatureField',     level: 2, status: 'done', demo: 'SignatureField', neo: 'GO.form.SignatureField, GO.form.SignatureDialog, GO.main.addon.SignaturePad', goui: 'classic: amd formbuilder / pms SignatureField.js, pms SignatureDialog.js'},
    {id: 'form/NumberField',     text: 'NumberField',        level: 2, status: 'done', demo: 'NumberField',  neo: 'neo form/field/Number',   goui: 'form/NumberFieldPage.ts'},
    {id: 'form/SmallFields',     text: 'Small fields',       level: 2, status: 'done', demo: 'SmallFields', neo: 'GO.form.NumberField, DateField, TimeField, RadioGroup, CheckboxGroup, Switch, LanguageCombo, SelectCountry, PasswordGeneratorField, PasteButtonField', goui: 'classic: go/core/views/extjs3/form/*'},
    {id: 'form/Select',          text: 'Select fields',      level: 2, status: 'done', demo: 'JmapCombo', neo: 'GO.form.ComboBox, PrincipalCombo, GroupCombo', goui: 'form/SelectPage.ts'},
    {id: 'form/TextField',       text: 'TextField',          level: 2, status: 'done', demo: 'TextField',  neo: 'neo form/field/Text, TextArea', goui: 'form/TextFieldPage.ts'},

    {id: 'menu/StoreMenu', text: 'StoreMenu, EmojiMenu', level: 1, status: 'done', demo: 'StoreMenu', neo: 'GO.menu.StoreMenu, GO.menu.EmojiMenu, entityLoader() (src/tree/EntityLoader.mjs), TreePanel reloadOnChanges', goui: 'classic: go/core/views/extjs3/menu/StoreMenu.js, EmojiMenu.js, tree/EntityLoader.js'},
    {id: 'menu/ColorMenu', text: 'ColorMenu', level: 1, status: 'done', demo: 'ColorMenu', neo: 'GO.menu.ColorMenu', goui: 'goui/script/component/menu/ColorMenu.ts'},
    {id: 'detailgrid', text: 'Detail grid (s1-s12, pad)', level: 1, status: 'done', demo: 'DetailGrid', neo: 'theme: go/shared/_detail-grid.scss, _text.scss; cellsHtml(), tableHtml(), statusHtml(), dotHtml(), swatchHtml()', goui: 'classic Paper _go-style.scss .go-detail-view, table.display-panel'},
    {id: 'modulecomponents', text: 'Module components (batch 2)', level: 1, status: 'done', demo: 'ModuleComponents', neo: 'headingHtml(), nameHeaderHtml(), cellHtml {id, action}, go-cols-N, go-detail-stack, tagHtml(), principalHtml(), GO.component.Notice, Button enableToggle, go-toolbar-*, go-link/round/plain-button, go-card-row, go-qr, GridPanel actionColumn/rowDisabled/row tints, ColumnRenderers iconText/link, FormGroup pad/addButtonText, Radio/CheckboxGroup columns, go-fieldsets-divided (go/shared/_components.scss)', goui: 'classic: display-panel-heading, go-detail-view-avatar, .info, actioncolumn, FormGroup, columns'},
    {id: 'detailextras', text: 'Detail extras', level: 1, status: 'done', demo: 'DetailExtras', neo: 'GO.detail.Panel scrollToTop / createModify / addMenuItems, GO.detail.ReadMore, GO.detail.CreateModifyPanel, GO.detail.ScrollToTopButton', goui: 'classic: go/core/views/extjs3/detail/*'},
    {id: 'descriptionlist', text: 'DescriptionList', level: 1, status: 'done', demo: 'DescriptionList', neo: 'GO.component.DescriptionList', goui: 'DescriptionList.ts'},
    {id: 'format',   text: 'Format',   level: 1, status: 'done', demo: 'Format', neo: 'Format.mjs formatNumber/valuta/duration/textToHtml, GO.grid.DateColumn, GO.grid.ColumnRenderers', goui: 'Format.ts'},
    {id: 'list',     text: 'List',     level: 1, status: 'done', demo: 'List',  neo: 'GO.list.TextList, CheckList, NavCheckList, GO.NavMenu', goui: 'List.ts'},
    {id: 'list/MessageList', text: 'MessageList', level: 2, status: 'done', demo: 'MessageList', neo: 'GO.list.MessageList, GO.main.addon.BottomAnchor', goui: 'classic: sf/chat views/extjs3/MessageView.js loadChannel / loadOlderMessages'},
    {id: 'panel',    text: 'Panel',    level: 1, status: 'done', demo: 'Panel',  neo: 'neo container/Panel',         goui: 'Panel.ts'},
    {id: 'patching', text: 'Patching', level: 1, status: 'done', demo: 'Patching',  neo: 'neo class overwrites (Neo.overwrites)', goui: 'Patching.ts'},
    {id: 'table',    text: 'Table',    level: 1, status: 'done', demo: 'Table',  neo: 'GO.grid.GridPanel',                goui: 'Table.ts'},
    {id: 'table/MultiSelect', text: 'Multi select', level: 2, status: 'done', demo: 'MultiSelect', neo: 'GO.grid.GridPanel multiSelect, GO.grid.RowSelectionModel, MultiSelectToolbar', goui: 'table/MultiSelectToolbar.ts, RowSelect.ts'},
    {id: 'table/CellEditing', text: 'Cell editing', level: 2, status: 'done', demo: 'CellEditing', neo: 'GO.grid.GridPanel cellEditing, GO.grid.CellEditing, GO.grid.CheckColumn, GO.form.GridField', goui: 'none (ExtJS go.grid.EditorGridPanel, go.form.GridField)'},
    {id: 'tooltip',  text: 'Tooltip',  level: 1, status: 'done', demo: 'Tooltip',  neo: 'neo tooltip/Base',            goui: 'TooltipPage.ts'},
    {id: 'tree',     text: 'Tree',     level: 1, status: 'done', demo: 'Tree', neo: 'GO.tree.TreePanel', goui: 'Tree.ts'},
    {id: 'window',   text: 'Window',   level: 1, status: 'done', demo: 'Window',  neo: 'GO.Window, ConfirmDialog', goui: 'Window.ts'},
    {id: 'window/WaitDialog', text: 'Wait dialog, text window', level: 2, status: 'done', demo: 'WaitDialog', neo: 'GO.WaitDialog, GO.TextWindow, GO.PasswordPrompt allowEmpty', goui: 'classic: sf/openvpn ProgressDialog.js, Ext.MessageBox.wait'},

    {id: 'core',              text: 'Group-Office core', level: 0, header: true},
    {id: 'core/FormWindow',   text: 'FormWindow',        level: 1, status: 'done', demo: 'FormWindow',   neo: 'GO.form.Dialog',           goui: 'groupoffice-core/script/components/FormWindow.ts'},
    {id: 'core/Links',        text: 'Links',             level: 1, status: 'done', demo: 'Links',        neo: 'src/link/*',                   goui: 'groupoffice-core/script/components/links/'},
    {id: 'core/CustomFields', text: 'Custom fields',     level: 1, status: 'done', demo: 'CustomFields', neo: 'src/customfields/*',           goui: 'groupoffice-core/script/customfields/'},
    {id: 'core/SharePanel',   text: 'SharePanel',        level: 1, status: 'done', demo: 'SharePanel',   neo: 'GO.permissions.SharePanel',    goui: 'groupoffice-core/script/permissions/SharePanel.ts'},
    {id: 'core/Templates',    text: 'E-mail / PDF templates', level: 1, status: 'done', demo: 'Templates', neo: 'GO.emailtemplate.GridPanel, GO.pdftemplate.GridPanel', goui: 'ExtJS go.emailtemplate, go.pdftemplate'},
    {id: 'core/EntityList',   text: 'Entity list',       level: 1, status: 'done', demo: 'EntityList', neo: 'GO.grid.EntityList (ListToolbar + GridPanel + Add by create permission + export)', goui: 'ExtJS go.grid.GridPanel + module tbar, amd crew entityList.mjs'},
    {id: 'core/LookupSettings', text: 'Lookup settings', level: 1, status: 'done', demo: 'LookupSettings', neo: 'GO.systemsettings.LookupSettingsPanel, LookupSettingsDialog, LookupListPanel (searchFilters), EntityListPanel searchable + ActionTable sortable headers', goui: 'ExtJS amd SettingsDialog + SettingsGridTrait, module SystemSettingsPanel'},
    {id: 'core/Export',       text: 'Grid export',       level: 1, status: 'done', demo: 'GridExport', neo: 'src/export/exportEntities.mjs (exportMenuItem, exportEntities), MainThreeColumnPanel.exportMenuItem()', goui: 'ExtJS go.util.exportToFile, GOUI module Main "Export" menus'},
    {id: 'core/BatchEdit',    text: 'Batch edit',        level: 1, status: 'done', demo: 'GridExport', neo: 'GO.form.BatchEditDialog (module fields: createFormItems, restrictRows), GO.grid.BatchEditButton (MultiSelectToolbar)', goui: 'ExtJS go.form.BatchEditDialog'},
    {id: 'core/Recurrence',   text: 'RecurrenceField',   level: 1, status: 'done', demo: 'Recurrence', neo: 'GO.form.RecurrenceField', goui: 'groupoffice-core/script/components/form/RecurrenceField.ts'},
    {id: 'core/Upload',       text: 'Upload',            level: 1, status: 'done', demo: 'Upload', neo: 'GO.jmap.Uploader, GO.component.UploadPanel', goui: 'ExtJS go.Uploader, groupoffice-core/script/jmap/Client.ts upload()'},
    {id: 'core/Image',        text: 'Image zoom',        level: 1, status: 'done', demo: 'MarkdownField', neo: 'GO.view.ImageWindow, enableImageZoom()', goui: 'groupoffice-core/script/jmap/Image.ts'},
    {id: 'core/Mail',         text: 'showComposer',      level: 1, status: 'done', demo: 'Mail', neo: 'src/Mail.mjs showComposer(), e-mail module compose()', goui: 'ExtJS go.showComposer (go/core/views/extjs3/Mail.js)'},
    {id: 'core/AppLauncher',  text: 'App launcher',      level: 1, status: 'done', demo: 'AppLauncher', neo: 'GO.view.AppLauncher (header main menu)', goui: 'ExtJS 6.8 MainLayout.js startMenu, Paper _modules.scss #startMenu'},
    {id: 'core/Recipients',   text: 'RecipientPicker',   level: 1, status: 'done', demo: 'Recipients', neo: 'GO.form.RecipientCombo, GO.view.RecipientPicker', goui: 'goui-docs/script/components/RecipientsField.ts, groupoffice-core/script/components/picker/RecipientPicker.ts'},
    {id: 'core/Scheduler',    text: 'Scheduler',         level: 1, status: 'done', demo: 'Scheduler', neo: 'GO.scheduler.Scheduler (tree resources, read-only)', goui: 'ExtJS amd/crew TimelinePanel (vis-timeline)'},
    {id: 'core/Chart',        text: 'Chart',             level: 1, status: 'done', demo: 'Chart', neo: 'GO.chart.Chart, Neo.component.wrapper.CanvasJS, Neo.main.addon.CanvasJS (sf/canvasjs)', goui: 'ExtJS CanvasJS.Chart in amd/sf modules (sf/canvasjs)'},
    {id: 'core/Map',          text: 'Map',               level: 1, status: 'done', demo: 'Map', neo: 'GO.map.Map, GO.main.addon.Leaflet (leaflet, leaflet.markercluster, leaflet-draw, lib/leaflet-measure, lib/leaflet-timedimension); weather, drawExport', goui: 'ExtJS amd/leaflet MapPanel'},
    {id: 'core/PdfViewer',    text: 'PDF viewer',        level: 1, status: 'done', demo: 'PdfViewer', neo: 'GO.pdf.PdfViewer, GO.main.addon.PdfJs (pdfjs-dist), GO.pdf.PdfPageExportDialog', goui: 'ExtJS amd/libs PdfViewPanel, PdfPageExportDialog'},
    {id: 'core/Rtm',          text: 'Real-time channel', level: 1, status: 'done', demo: 'Rtm', neo: 'src/Rtm.mjs (sf/rtm, ModuleRegistry rtm key)', goui: 'ExtJS sf/rtm views/extjs3/Module.js'},
    {id: 'core/WebRtc',       text: 'WebRTC',            level: 1, status: 'done', demo: 'WebRtc', neo: 'GO.WebRtc (src/WebRtc.mjs), GO.main.addon.WebRtc, GO.component.Video', goui: 'ExtJS sf/webrtc views/extjs3/Module.js, CallWindow.js'},
    {id: 'core/FilePreview',  text: 'File preview',      level: 1, status: 'done', demo: 'FilePreview', neo: 'GO.preview.FilePreview, GO.preview.FilePreviewWindow, src/preview/previewKinds.mjs (registerPreview), officePreviews.mjs (sheet, docx, docxToHtml)', goui: 'ExtJS amd/dms PdfViewPanel, FileViewPanel, ImageViewPanel, MarkdownViewPanel, MediaViewPanel, SheetViewPanel, DocViewPanel'}
];
