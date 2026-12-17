// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Core components that replace module styles (docs/neo-core-components.md, "Module style audits", batch 3)
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: CheckList}          = await import('../src/list/CheckList.mjs'),
      {default: BlobField}          = await import('../src/form/BlobField.mjs'),
      {default: CodeField}          = await import('../src/form/CodeField.mjs'),
      {default: FilesPanel}         = await import('../src/detail/FilesPanel.mjs'),
      {default: Scheduler}          = await import('../src/scheduler/Scheduler.mjs'),
      {signatureHtml}               = await import('../src/form/SignatureField.mjs'),
      {splitView}                   = await import('../src/component/splitView.mjs'),
      {prefix, suffix}              = await import('../src/form/AffixTrigger.mjs'),
      {default: TextArea}           = await import('../node_modules/neo.mjs/src/form/field/TextArea.mjs'),
      {default: TextField}          = await import('../node_modules/neo.mjs/src/form/field/Text.mjs');

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

describe('core components from the module style audits, batch 3', () => {
    const roots  = [],
          create = (module, config) => {
              const cmp = Neo.create(module, {appName: 'test', windowId: 1, ...config});
              roots.push(cmp);
              return cmp
          };

    afterEach(() => roots.splice(0).forEach(cmp => cmp.destroy()));

    // the list's selection model finds its view through the component manager; another test file stubs it
    let getComponent;
    before(() => {getComponent = Neo.getComponent; Neo.getComponent = id => Neo.manager.Component.get(id)});
    after(() => Neo.getComponent = getComponent);

    it('CheckList secondaryField: an escaped second value after the name, none when empty', () => {
        const list = {displayField: 'name', secondaryField: 'iso', rowMenu: null},
              item = record => CheckList.prototype.createItemContent.call(list, record);

        assert.deepEqual(item({name: 'Netherlands', iso: '<NL>'})[2], {tag: 'span', cls: ['go-check-list-secondary'], html: '&lt;NL&gt;'});
        assert.equal(item({name: 'Netherlands', iso: ''}).length, 2);
        assert.equal(CheckList.prototype.createItemContent.call({displayField: 'name'}, {name: 'X', iso: 'Y'}).length, 2);

        // the default model of a plain store keeps the secondary field, also for records added later
        const checks = create(CheckList, {displayField: 'name', secondaryField: 'iso', store: {keyProperty: 'id', data: []}});

        checks.store.add({id: 1, name: 'Netherlands', iso: 'NL'});
        assert.equal(checks.store.get(1).iso, 'NL')
    });

    it('CheckList colorField, iconField, leadIcon, checkOnClick, activeId, setCheckedIds() and check', () => {
        const list = create(CheckList, {colorField: 'color', iconField: 'icon', checkOnClick: false,
                         store: {keyProperty: 'id', data: [{id: 'a', name: 'A', color: 'ffffff', icon: 'web'}, {id: 'b', name: 'B', color: '000000'}]}}),
              checks = [];

        // the box in the record's colour, a black tick on a light one, the icon after the name
        const [box, , icon] = list.createItemContent(list.store.get('a'));
        assert.deepEqual(box.cls, ['go-check', 'go-check-color', 'go-dark-tick']);
        assert.deepEqual(box.style, {color: '#ffffff'});
        assert.equal(icon.text, 'web');
        assert.deepEqual(list.createItemContent(list.store.get('b'))[0].cls, ['go-check', 'go-check-color']);
        assert.equal(list.cls.includes('go-check-box-only'), true);

        // checkOnClick false: only a click on the box checks
        assert.equal(list.getInteractiveItemIndex([{cls: ['go-check-list-text']}, {cls: ['neo-list-item']}]), undefined);

        // setCheckedIds() checks silently; a change by the user fires check per row
        list.on('check', ({record, checked}) => checks.push([record.id, checked]));
        list.setCheckedIds(['b']);
        assert.deepEqual(list.getCheckedIds(), ['b']);
        assert.deepEqual(checks, []);
        list.selectionModel.select([list.store.get('a')]);
        assert.deepEqual(checks, [['a', true]]);

        list.activeId = 'b';
        assert.equal(list.createItem(list.store.get('b'), 1).cls.includes('go-active'), true);
        assert.equal(list.createItem(list.store.get('a'), 0).cls.includes('go-active'), false);

        assert.deepEqual(CheckList.prototype.createItemContent.call({displayField: 'name', leadIcon: 'group'}, {name: 'V'})[0],
            {tag: 'i', cls: ['go-icon', 'go-check-list-lead'], text: 'group'})
    });

    it('CheckList: a click on the name selects only that row, the box or Ctrl/Cmd toggles, clickToAdd toggles', () => {
        const data  = [{id: 'a', name: 'A'}, {id: 'b', name: 'B'}, {id: 'c', name: 'C'}],
              list  = create(CheckList, {store: {keyProperty: 'id', data}}),
              model = list.selectionModel,
              changes = [],
              click = (id, {box, ...keys} = {}) => model.onListClick({currentTarget: list.getItemId(id), ...keys,
                  path: [{cls: [box ? 'go-check' : 'go-check-list-text']}, {id: list.getItemId(id), cls: ['neo-list-item']}]});

        model.on('selectionChange', () => changes.push(list.getCheckedIds().sort().join()));

        click('a', {box: true});
        click('b', {box: true});
        assert.deepEqual(list.getCheckedIds().sort(), ['a', 'b']);

        // GOUI RowSelect: the name selects only that row, in one change (no empty selection in between)
        changes.length = 0;
        click('c');
        assert.deepEqual(list.getCheckedIds(), ['c']);
        assert.deepEqual(changes, ['c']);

        // the only checked row stays checked, nothing changes
        click('c');
        assert.deepEqual(changes, ['c']);

        // a checked row among others: the others go
        click('a', {box: true});
        click('a');
        assert.deepEqual(list.getCheckedIds(), ['a']);
        assert.deepEqual(changes, ['c', 'a,c', 'a']);

        // Ctrl/Cmd and the box toggle
        click('b', {ctrlKey: true});
        click('c', {metaKey: true});
        click('a', {box: true});
        assert.deepEqual(list.getCheckedIds().sort(), ['b', 'c']);

        // Shift (no range select) and Enter (neo's Navigator clicks the row: detail 0) toggle too
        click('a', {shiftKey: true});
        click('b', {detail: 0});
        assert.deepEqual(list.getCheckedIds().sort(), ['a', 'c']);

        // clickToAdd: the name toggles as the box does (the link types, history's lists)
        const adding = create(CheckList, {clickToAdd: true, store: {keyProperty: 'id', data}}),
              add    = id => adding.selectionModel.onListClick({currentTarget: adding.getItemId(id),
                  path: [{cls: ['go-check-list-text']}, {id: adding.getItemId(id), cls: ['neo-list-item']}]});

        add('a');
        add('b');
        assert.deepEqual(adding.getCheckedIds().sort(), ['a', 'b']);
        add('a');
        assert.deepEqual(adding.getCheckedIds(), ['b'])
    });

    it('BlobField: no label element without labelText, clearable: false never shows the remove button', () => {
        const field = create(BlobField, {value: {id: 'b1', name: 'a.pdf'}}),
              [label, , , , clear] = field.vdom.cn;

        assert.equal(label.removeDom, true);
        assert.equal(clear.removeDom, false);

        field.clearable = false;
        assert.equal(field.vdom.cn[4].removeDom, true);
        // also after a failed upload, which shows Remove for an empty field
        field.uploadError = 'failed';
        field.renderValue();
        assert.equal(field.vdom.cn[4].removeDom, true);

        assert.equal(create(BlobField, {labelText: 'Logo'}).vdom.cn[0].removeDom, false)
    });

    it('CodeField fit: the go-codefield-fit cls and a 100% editor, whatever editorHeight says', () => {
        const field = create(CodeField, {fit: true, editorHeight: 300});

        assert.ok(field.cls.includes('go-codefield-fit'));
        assert.equal(field.createControl()[0].style.height, '100%');

        field.fit = false;
        assert.ok(!field.cls.includes('go-codefield-fit'));
        assert.equal(field.createControl()[0].style.height, '300px')
    });

    it('FilesPanel fileActions: buttons after a file (escaped, hidden per file), fileAction with the row', () => {
        const refs  = {uploadButton: {}, browseButton: {}, list: {html: ''}, error: {text: ''}},
              fired = [],
              p     = {uploads: 0, files: [], canUpload: null, canBrowse: null, current: null, appName: 'test', filesModule: {name: 'files'},
                       getReference: name => refs[name], fire: (name, data) => fired.push([name, data]),
                       fileActions: [{name: 'preview', icon: 'visibility', title: 'Pre"view', hidden: f => f.extension === 'folder'}]};

        ['mayUpload', 'mayBrowse', 'updateAccess', 'renderEmpty', 'showData', 'onFileActionClick', 'fileOf']
            .forEach(name => p[name] = FilesPanel.prototype[name].bind(p));

        p.showData({results: [{id: 1, name: 'a.pdf', extension: 'pdf', mtime: ''}, {id: 2, name: 'Sub', extension: 'folder', mtime: ''}]});

        const html = refs.list.html;

        // the preview on the file only, the ⋮ of the file menu on both rows
        assert.equal((html.match(/data-action="preview"/g) || []).length, 1);
        assert.equal((html.match(/data-action="menu"/g) || []).length, 2);
        assert.match(html, /^<div class="go-file-row"><a id="[^"]+" class="go-file"/);
        assert.match(html, /title="Pre&quot;view"/);
        assert.match(html, /data-file-id="1" data-folder="false"/);

        p.onFileActionClick({path: [{cls: ['go-file-action'], data: {action: 'preview', fileId: '1', folder: 'false'}}]});
        // showData also fires accessChange (detail toolbar Files button); only the file action matters here
        assert.deepEqual(fired.filter(([name]) => name === 'fileAction'), [['fileAction', {action: 'preview', file: p.files[0]}]]);

        // without fileActions only the ⋮
        p.fileActions = null;
        p.showData({results: [{id: 1, name: 'a.pdf', extension: 'pdf', mtime: ''}]});
        assert.deepEqual(refs.list.html.match(/data-action="\w+"/g), ['data-action="menu"'])
    });

    it('Scheduler eventFields.point: a dot one minute long with go-scheduler-point, no end needed', () => {
        const [event] = Scheduler.normalizeEvents([{id: 1, resourceId: 'r', startDate: '2026-11-02T08:00:00Z', endDate: null, cls: 'main'}],
            {point: record => !record.endDate});

        assert.equal(+event.endDate - +event.startDate, 60000);
        assert.deepEqual(event.cls, ['main', 'go-scheduler-point']);
        // without the mapping a record without an end is still left out
        assert.equal(Scheduler.normalizeEvents([{id: 1, resourceId: 'r', startDate: '2026-11-02T08:00:00Z'}]).length, 0)
    });

    it('signatureHtml: the checked image, "Signed" for strokes only, nothing when not signed', () => {
        assert.equal(signatureHtml({image: PNG}), `<img class="go-signaturefield-img" src="${PNG}" alt="Signature">`);
        assert.equal(signatureHtml({image: 'javascript:alert(1)', data: [[1]]}), 'Signed');
        assert.equal(signatureHtml(null), '')
    });

    it('splitView: main, splitter and side in item order; sideFirst resizes the previous item', () => {
        const split = splitView({ntype: 'component', cls: ['a']}, {ntype: 'component'}, {stateId: 's', stackedSideHeight: '30vh'}),
              [main, splitter, side] = split.items[0].items;

        assert.deepEqual(main.cls, ['a', 'go-split-main']);
        assert.equal(splitter.resizeTarget, 'next');
        assert.equal(splitter.stateId, 's');
        assert.equal(side.width, 600);
        assert.equal(split.style['--go-split-side-height'], '30vh');

        const first = splitView({ntype: 'component'}, {ntype: 'component', reference: 'list'}, {sideFirst: true}).items[0].items;

        assert.equal(first[0].reference, 'list');
        assert.equal(first[1].resizeTarget, 'previous')
    });

    it('suffix / prefix: a text inside the field box next to the input, named in aria-describedby, not in the value', () => {
        const field   = create(TextField, {name: 'comment', value: '5', triggers: [suffix('bar'), prefix('€')]}),
              wrapper = field.vdom.cn[2],
              input   = field.getInputEl(),
              after   = field.getTrigger('suffix'),
              before  = field.getTrigger('prefix');

        assert.equal(after.vdom.text, 'bar');
        assert.equal(before.vdom.text, '€');
        assert.ok(wrapper.cls.includes('neo-input-wrapper'));
        // prefix, input, suffix in that order
        const ids = wrapper.cn.map(node => node.componentId || node.id);
        assert.ok(ids.indexOf(before.id) > -1 && ids.indexOf(before.id) < ids.indexOf(input.id) && ids.indexOf(input.id) < ids.indexOf(after.id));
        assert.deepEqual(String(input['aria-describedby']).split(' ').sort(), [after.id, before.id].sort());
        assert.equal(field.getSubmitValue(), '5');

        // a read-only field keeps its unit (neo hides the other triggers)
        field.readOnly = true;
        assert.equal(after.hidden, false);

        // an empty text hides it and no longer describes the input
        after.text = '';
        assert.equal(after.vdom.removeDom, true);
        assert.equal(input['aria-describedby'], before.id)
    });

    it('suffix on a TextArea (pms ChecklistAnswersField comment): after the textarea in the box, same aria / readOnly', () => {
        const field   = create(TextArea, {name: 'comment', value: 'a\nb', triggers: [suffix('bar')]}),
              wrapper = field.vdom.cn[2],
              input   = field.getInputEl(),
              after   = field.getTrigger('suffix');

        assert.equal(input.tag, 'textarea');
        assert.ok(wrapper.cls.includes('neo-input-wrapper'));
        const ids = wrapper.cn.map(node => node.componentId || node.id);
        assert.ok(ids.indexOf(input.id) > -1 && ids.indexOf(input.id) < ids.indexOf(after.id));
        assert.equal(input['aria-describedby'], after.id);
        assert.equal(field.getSubmitValue(), 'a\nb');

        field.readOnly = true;
        assert.equal(after.hidden, false)
    });
});
