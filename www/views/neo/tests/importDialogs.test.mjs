// Run from www/views/neo: ../../node_modules/.bin/mocha tests/importDialogs.test.mjs
// GO.import: importFile(), ImportFileDialog, MappingEditor and CsvMappingDialog logic (coverage card C10). The user
// flows and ColumnSelectDialog (an ActionTable, which needs a DOM) are in e2e/importExport.spec.mjs.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}             = await import('../src/jmap/Client.mjs'),
      {default: uploader}           = await import('../src/jmap/Uploader.mjs'),
      {default: ConfirmDialog}      = await import('../src/view/ConfirmDialog.mjs'),
      {importFile, needsMapping}    = await import('../src/import/importFile.mjs'),
      {default: ImportFileDialog}   = await import('../src/import/ImportFileDialog.mjs'),
      {default: MappingEditor, FIXED, NOT_MAPPED} = await import('../src/import/MappingEditor.mjs'),
      {default: CsvMappingDialog}   = await import('../src/import/CsvMappingDialog.mjs');

const tick   = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms)),
      // the newest open instance of a class
      latest = className => Neo.manager.Component.items.filter(c => c.className === className && !c.isDestroyed).at(-1);

// what the user sees as toasts
let toasts = [];

const saved = {call: client.call, get: client.get, set: client.set, user: client.user,
               upload: uploader.upload, ask: ConfirmDialog.ask, toast: Neo.toast, error: console.error};

// hooks inside a describe: at the root they would run around every test of the whole mocha run
describe('GO.import (C10)', () => {
    beforeEach(() => {
        toasts        = [];
        Neo.toast     = config => toasts.push(config);
        console.error = () => {}
    });

    afterEach(() => {
        Object.assign(client, {call: saved.call, get: saved.get, set: saved.set, user: saved.user});
        uploader.upload   = saved.upload;
        ConfirmDialog.ask = saved.ask;
        Neo.toast         = saved.toast;
        console.error     = saved.error
    });

    describe('GO.import importFile()', () => {
        it('CSV and Excel files need a column mapping, vCard, JSON and iCalendar do not', () => {
            assert.deepEqual(['a.csv', 'B.XLSX', 'c.vcf', 'd.json', 'e.ics', 'f.csv.txt', '', null].map(needsMapping),
                [true, true, false, false, false, false, false, false])
        });

        it('a JSON file is imported at once with the values, under an "Importing..." mask the component had not', async () => {
            const owner = {appName: 'test', windowId: 'w', isLoading: false};
            let sent, maskWhileImporting;

            uploader.upload = async () => ({blobId: 'blob1', name: 'n.json'});
            client.call     = async (method, params) => (sent = {method, params}, maskWhileImporting = owner.isLoading, {ok: 1});

            const {response, mapping} = await importFile(owner, {name: 'n.json'}, 'Note', {noteBookId: 3});

            assert.deepEqual(sent, {method: 'Note/import', params: {blobId: 'blob1', values: {noteBookId: 3}}});
            assert.equal(maskWhileImporting, 'Importing...');
            assert.equal(owner.isLoading, false, 'its own mask taken away');
            assert.deepEqual(response, {ok: 1});
            assert.equal(mapping, undefined)
        });

        it('another mask stays: the component was "Loading..." already', async () => {
            const owner = {appName: 'test', isLoading: 'Loading...'};

            uploader.upload = async () => ({blobId: 'b'});
            client.call     = async () => { throw new Error('denied') };

            await assert.rejects(importFile(owner, {name: 'x.vcf'}, 'Contact'), /denied/);
            assert.equal(owner.isLoading, 'Loading...')
        });

        it('a CSV file opens the mapping dialog with the uploaded blob, the values and the mapping options; nothing is imported yet', async () => {
            const calls = [];

            uploader.upload = async () => ({blobId: 'csv1', name: 'server name.csv'});
            client.call     = async (method, params) => (calls.push(method), {csvHeaders: [], goHeaders: {}});
            client.get      = async () => [];

            const {mapping} = await importFile({appName: 'test', windowId: 'w'}, {name: 'list.csv'}, 'Contact', {addressBookId: 4}, {lookupFields: {email: 'E-mail'}});

            try {
                assert.equal(mapping.className, 'GO.import.CsvMappingDialog');
                assert.deepEqual([mapping.entity, mapping.blobId, mapping.fileName, mapping.values, mapping.lookupFields],
                    ['Contact', 'csv1', 'server name.csv', {addressBookId: 4}, {email: 'E-mail'}]);
                await tick();
                assert.deepEqual(calls, ['Contact/importCSVMapping'], 'no Contact/import before the user presses Import')
            } finally {
                mapping.destroy()
            }
        })
    });

    describe('GO.import.ImportFileDialog', () => {
        let dialog;

        afterEach(() => dialog?.isDestroyed || dialog?.destroy());

        it('says which files it takes; Import uploads the chosen file, imports it, says so and closes', async () => {
            let sent;

            dialog = Neo.create(ImportFileDialog, {appName: 'test', windowId: 'w', entity: 'Note', accept: '.csv,.json', values: {noteBookId: 2}});

            assert.equal(dialog.getReference('status').text, 'Choose a file to import (.csv,.json)');
            assert.equal(dialog.getReference('upload').disabled, false);

            uploader.upload = async () => ({blobId: 'b1'});
            client.call     = async (method, params) => (sent = {method, params}, {});

            await dialog.onFile({name: 'notes.json'});

            assert.deepEqual(sent, {method: 'Note/import', params: {blobId: 'b1', values: {noteBookId: 2}}});
            assert.equal(toasts[0].title, 'Success');
            assert.match(toasts[0].msg, /in progress in the background/);
            assert.equal(dialog.isDestroyed, true)
        });

        it('a failed import shows the error and keeps the dialog, Import enabled again', async () => {
            dialog = Neo.create(ImportFileDialog, {appName: 'test', entity: 'Note', message: 'Pick one'});

            assert.equal(dialog.getReference('status').text, 'Pick one');

            uploader.upload = async () => ({blobId: 'b1'});
            client.call     = async () => { throw new Error('Invalid file') };

            const importing = dialog.onFile({name: 'x.json'});

            assert.equal(dialog.getReference('upload').disabled, true, 'no second file while one uploads');
            assert.equal(dialog.getReference('status').text, 'Uploading...');
            await importing;

            assert.ok(!dialog.isDestroyed);
            assert.equal(toasts[0].msg, 'Invalid file');
            assert.equal(dialog.getReference('status').text, '');
            assert.equal(dialog.getReference('upload').disabled, false)
        });

        it('a CSV file goes on to the mapping dialog without the "in background" note', async () => {
            dialog = Neo.create(ImportFileDialog, {appName: 'test', entity: 'Note'});

            uploader.upload = async () => ({blobId: 'b1', name: 'a.csv'});
            client.call     = async () => ({csvHeaders: [], goHeaders: {}});
            client.get      = async () => [];

            await dialog.onFile({name: 'a.csv'});
            assert.equal(toasts.length, 0);
            assert.equal(dialog.isDestroyed, true);
            latest('GO.import.CsvMappingDialog').destroy()
        });

        it('no file chosen: nothing is uploaded, the dialog stays', async () => {
            dialog = Neo.create(ImportFileDialog, {appName: 'test', entity: 'Note'});
            uploader.upload = async () => assert.fail('uploaded without a file');

            await dialog.onFile(undefined);
            assert.ok(!dialog.isDestroyed);
            assert.equal(dialog.getReference('upload').disabled, false)
        });

        it('a subclass keeps Import disabled until its own fields allow it (canUpload / syncUpload)', () => {
            let allowed = false;

            class Picker extends ImportFileDialog {
                static config = {className: 'GO.test.ImportPicker'}
                canUpload() { return allowed }
                createExtraItems() { return [{ntype: 'component', reference: 'extra', text: 'book'}] }
                getImportValues() { return {...this.values, bookId: 9} }
            }
            Neo.setupClass(Picker);

            dialog = Neo.create(Picker, {appName: 'test', entity: 'Contact'});

            assert.equal(dialog.getReference('upload').disabled, true);
            assert.equal(dialog.getReference('extra').text, 'book');
            allowed = true;
            dialog.syncUpload();
            assert.equal(dialog.getReference('upload').disabled, false);
            assert.deepEqual(dialog.getImportValues(), {bookId: 9})
        })
    });

    describe('GO.import.MappingEditor', () => {
        const goHeaders = {
            name          : {name: 'name', label: 'Name'},
            noteBookId    : {name: 'noteBookId', label: 'Book'},
            emailAddresses: {name: 'emailAddresses', label: 'E-mail addresses', many: true, properties: {
                type : {name: 'type', label: 'Type'},
                email: {name: 'email', label: 'E-mail'}
            }},
            address       : {name: 'address', label: 'Address', properties: {city: {name: 'city', label: 'City'}}},
            empty         : {name: 'empty', properties: {}}
        };

        let editor;

        beforeEach(() => {
            editor = Neo.create(MappingEditor, {appName: 'test'});
            editor.update = () => {};
            editor.setData({
                goHeaders,
                csvHeaders: ['Full name', '', 'Mail'],
                fields    : {name: {label: 'Title'}, emailAddresses: {properties: {email: {label: 'Address'}}}},
                skip      : ['noteBookId'],
                mapping   : {name: {csvIndex: 0, fixed: null}, emailAddresses: [{email: {csvIndex: 2, fixed: null}}]}
            })
        });

        afterEach(() => editor.destroy());

        const rows = () => JSON.stringify(editor.vdom);

        it('a row per property with the module\'s label; preset values are not mapped; a column without a name shows its number', () => {
            const [name, group, address] = editor.vdom.cn;

            assert.equal(name.cn[0].text, 'Title', 'the module label wins over the server label');
            assert.equal(name.cn[1].value, '0');
            assert.deepEqual(name.cn[1].cn.map(o => o.text), ['', 'Fixed value', 'Full name', '(2)', 'Mail']);
            assert.ok(!rows().includes('Book'), 'noteBookId has a value of its own');
            assert.equal(group.cn[0].text, 'E-mail addresses');
            assert.equal(group.cn[1].cn[1].cn[0].text, 'Address');
            assert.equal(address.cn[0].text, 'Address');
            assert.equal(editor.vdom.cn[3].removeDom, true, 'a group without properties is left out');
            // unmapped sub properties start as "not mapped"
            assert.deepEqual(editor.getMapping().emailAddresses[0].type, {csvIndex: NOT_MAPPED, fixed: null});
            assert.deepEqual(editor.getMapping().address, {city: {csvIndex: NOT_MAPPED, fixed: null}})
        });

        it('"Fixed value" shows a text input whose text is the fixed value; another column clears it', () => {
            const change = (path, value) => editor.onSelectChange({path: [{}, {data: {path}}], value: String(value)});

            change('name', FIXED);
            assert.equal(editor.vdom.cn[0].cn[2].removeDom, false, 'the input shows');
            editor.onFixedInput({path: [{data: {path: 'name'}}], value: 'Imported'});
            assert.deepEqual(editor.getMapping().name, {csvIndex: FIXED, fixed: 'Imported'});

            change('name', 2);
            assert.deepEqual(editor.getMapping().name, {csvIndex: 2, fixed: null});
            assert.equal(editor.vdom.cn[0].cn[2].removeDom, true);

            change('emailAddresses.0.type', 0);
            assert.equal(editor.getMapping().emailAddresses[0].type.csvIndex, 0);
            // a path the mapping has not: nothing happens
            change('nope.1', 0);
            editor.onFixedInput({path: []})
        });

        it('a "many" group gets a block per item: Add appends one, Delete removes that one', () => {
            const click = (action, path) => editor.onButtonClick({path: [{}, {data: {action, path}}]}),
                  addButton = editor.vdom.cn[1].cn.at(-1);

            assert.equal(addButton.title, 'Add: E-mail addresses');
            assert.equal(addButton['data-path'], 'emailAddresses');

            click('add', 'emailAddresses');
            assert.equal(editor.getMapping().emailAddresses.length, 2);
            assert.equal(editor.vdom.cn[1].cn.filter(n => n.cls?.includes('go-import-item')).length, 2);

            click('remove', 'emailAddresses.0');
            assert.equal(editor.getMapping().emailAddresses.length, 1);
            assert.equal(editor.getMapping().emailAddresses[0].email.csvIndex, NOT_MAPPED, 'the first one went');
            // a click beside the buttons
            editor.onButtonClick({path: [{}]})
        });

        it('getMapping() is a copy: changing it does not change the editor', () => {
            const mapping = editor.getMapping();
            mapping.name.csvIndex = 5;
            assert.equal(editor.getMapping().name.csvIndex, 0)
        })
    });

    describe('GO.import.CsvMappingDialog', () => {
        const goHeaders = {
            name          : {name: 'name', label: 'Name'},
            content       : {name: 'content', label: 'Content'},
            noteBookId    : {name: 'noteBookId', label: 'Book'},
            customFields  : {name: 'customFields', label: 'Custom fields', properties: {color: {name: 'color', label: 'Color'}}},
            emailAddresses: {name: 'emailAddresses', label: 'E-mail', many: true, properties: {
                type : {name: 'type', label: 'Type'},
                email: {name: 'email', label: 'E-mail'}
            }}
        };

        let dialog, calls;

        const open = async (response, config = {}, user = {dateFormat: 'd-m-Y', timeFormat: 'G:i', decimalSeparator: ',', thousandsSeparator: '.'}) => {
            calls       = [];
            client.user = {id: 1};
            client.call = async (method, params) => (calls.push({method, params}), method.endsWith('/importCSVMapping') ? response(params) : {});
            client.get  = async (entity, ids) => entity === 'User' ? [user] : ids.map(id => ({id, name: 'Profile ' + id}));

            dialog = Neo.create(CsvMappingDialog, {appName: 'test', windowId: 'w', entity: 'Note', blobId: 'b1', fileName: 'notes.csv',
                values: {noteBookId: 5, empty: ''}, ...config});
            dialog.getReference('mapping').update = () => {};
            await tick();
            return dialog
        };

        afterEach(() => dialog?.isDestroyed || dialog?.destroy());

        it('a new file: columns matched by name (case, spaces, dashes and custom fields), the "many" group per numbered column, the file name to save under, the user\'s formats', async () => {
            await open(() => ({
                csvHeaders: ['N-A M_E', 'Content', 'color', 'emailAddresses[1].type', 'emailAddresses[1].email', 'emailAddresses[2].email'],
                goHeaders
            }));

            const mapping = dialog.getReference('mapping').getMapping();

            assert.equal(mapping.name.csvIndex, 0);
            assert.equal(mapping.content.csvIndex, 1);
            assert.equal(mapping.customFields.color.csvIndex, 2);
            assert.deepEqual(mapping.emailAddresses.map(e => [e.type.csvIndex, e.email.csvIndex]), [[3, 4], [NOT_MAPPED, 5]]);
            assert.equal(dialog.getReference('saveName').value, 'notes.csv');
            assert.deepEqual(['dateFormat', 'timeFormat', 'decimalSeparator', 'thousandsSeparator'].map(n => dialog.getReference(n).value), ['d-m-Y', 'G:i', ',', '.']);
            assert.deepEqual(dialog.getReference('mapping').skip, ['noteBookId'], 'the book is preset, the empty value is not');
            assert.equal(dialog.getReference('importButton').disabled, false);
            assert.equal(dialog.getReference('profile').value ?? null, null);
            assert.equal(dialog.getReference('copyProfile').disabled, true);
            assert.equal(dialog.isLoading, false)
        });

        it('known column names (aliases and the module\'s labels) map over the guess, with fixed and related sub values', async () => {
            await open(() => ({csvHeaders: ['Title', 'Mail', 'Kind', 'Text', 'Other'], goHeaders}), {
                labels : {content: 'Text'},
                aliases: {
                    Title: 'name',
                    Mail : {field: 'emailAddresses[0].email', fixed: {type: 'work'}},
                    Nope : 'content',
                    Other: {field: 'emailAddresses[1].email', related: {type: 'Kind'}}
                }
            });

            const mapping = dialog.getReference('mapping').getMapping();

            assert.equal(mapping.name.csvIndex, 0);
            assert.equal(mapping.content.csvIndex, 3, 'a column named like the label');
            assert.deepEqual(mapping.emailAddresses[0], {email: {csvIndex: 1, fixed: null}, type: {csvIndex: FIXED, fixed: 'work'}});
            assert.deepEqual(mapping.emailAddresses[1], {email: {csvIndex: 4, fixed: null}, type: {csvIndex: 2, fixed: null}}, 'the related column Kind')
        });

        it('a file with the headers of a saved profile: that profile, its formats and "update by"; Excel has no format fields', async () => {
            await open(() => ({id: 7, columnMapping: {name: {csvIndex: 1, fixed: null}}, csvHeaders: ['a', 'b'], goHeaders, updateBy: 'id'}),
                {fileName: 'list.xlsx', lookupFields: {id: 'ID', email: 'E-mail'}});

            assert.equal(dialog.getReference('profile').getSubmitValue(), 7);
            assert.equal(dialog.getReference('saveName').value, 'Profile 7');
            assert.equal(dialog.getReference('copyProfile').disabled, false);
            assert.equal(dialog.getReference('deleteProfile').disabled, false);
            assert.equal(dialog.getReference('updateBy').getSubmitValue(), 'id');
            assert.deepEqual(dialog.getReference('updateBy').store.items.map(i => i.name), ["Don't update", 'ID', 'E-mail']);
            assert.equal(dialog.getReference('dateFormat'), null);
            assert.equal(dialog.getReference('mapping').getMapping().name.csvIndex, 1)
        });

        it('picking a profile loads its mapping and formats; Import sends what the dialog shows', async () => {
            await open(params => params.id
                ? {columnMapping: {content: {csvIndex: 0, fixed: null}}, dateFormat: 'Y-m-d', updateBy: 'id'}
                : {csvHeaders: ['Content', 'Name'], goHeaders});

            await dialog.loadProfile('9');
            await tick();

            assert.equal(dialog.getReference('profile').getSubmitValue(), '9');
            assert.equal(dialog.getReference('saveName').value, 'Profile 9');
            assert.equal(dialog.getReference('dateFormat').value, 'Y-m-d');
            assert.equal(dialog.getReference('timeFormat').value, 'G:i', 'the user\'s format where the profile has none');

            let fired = false;
            dialog.on('import', () => fired = true);
            await dialog.doImport();

            const sent = calls.find(c => c.method === 'Note/import').params;

            assert.deepEqual([sent.blobId, sent.values, sent.mappingId, sent.saveName, sent.updateBy, sent.dateFormat, sent.decimalSeparator],
                ['b1', {noteBookId: 5, empty: ''}, '9', 'Profile 9', 'id', 'Y-m-d', ',']);
            assert.equal(sent.mapping.content.csvIndex, 0);
            assert.ok(fired);
            assert.match(toasts[0].msg, /in progress in the background/);
            assert.equal(dialog.isDestroyed, true)
        });

        it('a failed import shows the server\'s message and keeps the dialog with Import enabled', async () => {
            await open(() => ({csvHeaders: ['Name'], goHeaders}));

            client.call = async () => { throw new Error('Column "x" unknown') };
            await dialog.doImport();

            assert.ok(!dialog.isDestroyed);
            assert.equal(toasts.at(-1).msg, 'Column "x" unknown');
            assert.equal(dialog.getReference('importButton').disabled, false);
            assert.equal(dialog.isLoading, false);
            assert.equal(dialog.getReference('status').text, '')
        });

        it('a file the server can\'t read: the error, no Import', async () => {
            await open(() => { throw new Error('Not a CSV file') });

            assert.equal(toasts[0].msg, 'Not a CSV file');
            assert.equal(dialog.getReference('importButton').disabled, true);
            assert.equal(dialog.isLoading, false)
        });

        it('Delete asks first; yes destroys the profile and lets go of it, no keeps it', async () => {
            await open(() => ({id: 7, columnMapping: {}, csvHeaders: [], goHeaders}));

            let asked, destroyed = null;
            client.set        = async (entity, params) => (destroyed = {entity, params}, {});
            ConfirmDialog.ask = async config => (asked = config, false);

            await dialog.deleteProfile();
            assert.equal(asked.message, "Are you sure you want to delete 'Profile 7'?");
            assert.equal(destroyed, null);
            assert.equal(dialog.getReference('profile').getSubmitValue(), 7);

            ConfirmDialog.ask = async () => true;
            await dialog.deleteProfile();
            assert.deepEqual(destroyed, {entity: 'ImportMapping', params: {destroy: [7]}});
            assert.equal(dialog.getReference('profile').value, null);
            assert.equal(dialog.getReference('deleteProfile').disabled, true);

            // nothing chosen: nothing to delete
            ConfirmDialog.ask = async () => assert.fail('asked without a profile');
            await dialog.deleteProfile()
        })
    });
});
