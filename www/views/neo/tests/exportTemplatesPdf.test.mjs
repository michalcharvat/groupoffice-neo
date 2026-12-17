// Run from www/views/neo: ../../node_modules/.bin/mocha tests/exportTemplatesPdf.test.mjs
// GO.export exportEntities(), the template lists and dialogs (GO.emailtemplate, GO.pdftemplate), GO.pdf.PdfViewer and
// PdfPageExportDialog logic (coverage card C10). The user flows are in e2e/importExport.spec.mjs, e2e/templates.spec.mjs
// and e2e/pdfPageExport.spec.mjs.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

// goUrl() resolves against the page; node has no location
globalThis.location ??= {href: 'http://localhost/views/neo/'};

const {default: client}             = await import('../src/jmap/Client.mjs'),
      {default: ConfirmDialog}      = await import('../src/view/ConfirmDialog.mjs'),
      {default: ColumnSelectDialog} = await import('../src/import/ColumnSelectDialog.mjs'),
      {exportEntities, exportFormats, exportMenuItem} = await import('../src/export/exportEntities.mjs'),
      {default: EmailTemplateGrid}  = await import('../src/emailtemplate/GridPanel.mjs'),
      {default: PdfTemplateGrid}    = await import('../src/pdftemplate/GridPanel.mjs'),
      {emailTemplateItems, defaultTemplateLanguage} = await import('../src/emailtemplate/templateItems.mjs'),
      {default: EmailTemplateDialog} = await import('../src/emailtemplate/TemplateDialog.mjs'),
      {default: PdfTemplateDialog}  = await import('../src/pdftemplate/TemplateDialog.mjs'),
      {default: PdfViewer}          = await import('../src/pdf/PdfViewer.mjs'),
      {default: PdfPageExportDialog} = await import('../src/pdf/PdfPageExportDialog.mjs');

const tick = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));

let toasts = [], downloads = [], prints = [], addons = {};

const saved = {call: client.call, get: client.get, set: client.set, queryGet: client.queryGet, user: client.user, ask: ConfirmDialog.ask,
               columns: ColumnSelectDialog.ask, toast: Neo.toast, error: console.error, importAddon: Neo.Main.importAddon};

// hooks inside a describe: at the root they would run around every test of the whole mocha run
describe('GO.export, templates, pdf (C10)', () => {
    beforeEach(() => {
        toasts = []; downloads = []; prints = [];
        Neo.toast     = config => toasts.push(config);
        console.error = () => {};
        // the main thread addons of download() and printUrl()
        Neo.Main.importAddon = async () => {};
        addons = {Download: Neo.ns('GO.main.addon', true).Download, Print: Neo.ns('GO.main.addon').Print};
        Neo.ns('GO.main.addon').Download = {download: async ({url}) => downloads.push(url)};
        Neo.ns('GO.main.addon', true).Print    = {printUrl: async ({url}) => (prints.push(url), true)}
    });

    afterEach(() => {
        Object.assign(client, {call: saved.call, get: saved.get, set: saved.set, queryGet: saved.queryGet, user: saved.user});
        ConfirmDialog.ask      = saved.ask;
        ColumnSelectDialog.ask = saved.columns;
        Neo.toast              = saved.toast;
        console.error          = saved.error;
        Neo.Main.importAddon   = saved.importAddon;
        // the addons as they were: absent ones removed
        Object.entries(addons).forEach(([name, addon]) => addon ? (Neo.ns('GO.main.addon')[name] = addon) : delete Neo.ns('GO.main.addon')[name])
    });

    describe('GO.export exportEntities()', function () {
        // a background job polls its alert every 2 s
        this.timeout(15000);

        const BLOB = 'a'.repeat(40);

        /**
         * A server: Entity/query gives `ids`, Entity/export starts the job, the job's alert says `body`
         */
        const server = ({ids = ['1', '2'], body = `<a href="download.php?blob=${BLOB}">notes.json</a>`} = {}) => {
            const calls = [];

            client.user     = {id: 1};
            client.call     = async (method, params) => {
                calls.push({method, params});
                return method === 'Alert/query' ? {ids: ['10']} : method.endsWith('/query') ? {ids} : {}
            };
            client.queryGet = async () => ({list: [{id: 11, entity: 'Module', data: {persistent: false, title: 'Export', body}}]});
            client.set      = async (entity, params) => (calls.push({method: entity + '/set', params}), {});

            return calls
        };

        it('the grid\'s query is exported in the background under an "Exporting..." mask, the file downloaded, the alert dismissed', async () => {
            const calls = server(),
                  owner = {appName: 'test', windowId: 'w', isLoading: false};
            let maskWhileQuerying;

            const call = client.call;
            client.call = async (method, params) => (method === 'Note/query' && (maskWhileQuerying = owner.isLoading), call(method, params));

            assert.equal(await exportEntities(owner, {entity: 'Note', extension: 'json', query: {filter: {noteBookId: [3]}}}), true);

            assert.equal(maskWhileQuerying, 'Exporting...');
            assert.equal(owner.isLoading, false);
            assert.deepEqual(calls.find(c => c.method === 'Note/query').params, {filter: {noteBookId: [3]}});
            assert.deepEqual(calls.find(c => c.method === 'Note/export').params, {extension: 'json', ids: ['1', '2'], background: true});
            assert.equal(toasts[0].title, 'Export in progress');
            assert.deepEqual(downloads, [client.baseUrl + 'api/download.php?blob=' + BLOB]);
            assert.deepEqual(calls.find(c => c.method === 'Alert/set').params, {destroy: [11]})
        });

        it('nothing to export: the user is told, nothing is exported', async () => {
            const calls = server({ids: []}),
                  owner = {appName: 'test'};

            assert.equal(await exportEntities(owner, {entity: 'Note', extension: 'json'}), false);
            assert.equal(toasts[0].msg, "There's nothing to export");
            assert.ok(!calls.some(c => c.method === 'Note/export'))
        });

        it('CSV, Excel and HTML ask for the columns first: cancelled exports nothing, chosen columns go along', async () => {
            const calls = server();

            ColumnSelectDialog.ask = async () => null;
            assert.equal(await exportEntities({appName: 'test'}, {entity: 'Note', extension: 'csv', ids: ['5']}), false);
            assert.ok(!calls.some(c => c.method === 'Note/export'));

            let asked;
            ColumnSelectDialog.ask = async config => (asked = config, ['name']);
            assert.equal(await exportEntities({appName: 'test', windowId: 'w'}, {entity: 'Note', extension: 'xlsx', ids: ['5']}), true);
            assert.deepEqual(asked, {appName: 'test', windowId: 'w', entity: 'Note', extension: 'xlsx'});
            assert.deepEqual(calls.find(c => c.method === 'Note/export').params, {extension: 'xlsx', ids: ['5'], background: true, columns: ['name']})
        });

        it('an "Export error" alert: its text without HTML as the error, the alert dismissed, no download', async () => {
            const calls = server({body: '<b>Export error</b>: disk full'});

            assert.equal(await exportEntities({appName: 'test'}, {entity: 'Note', extension: 'json', ids: ['1']}), false);
            assert.equal(toasts.at(-1).msg, ' Export error : disk full');
            assert.equal(toasts.at(-1).title, 'Error');
            assert.deepEqual(downloads, []);
            assert.deepEqual(calls.find(c => c.method === 'Alert/set').params, {destroy: [11]})
        });

        it('the window closed while the job ran: the alert stays (it links the file), nothing is downloaded', async () => {
            const calls = server(),
                  owner = {appName: 'test'};

            const exporting = exportEntities(owner, {entity: 'Note', extension: 'json', ids: ['1']});
            await tick(50);
            owner.isDestroyed = true;

            assert.equal(await exporting, false);
            assert.deepEqual(downloads, []);
            assert.ok(!calls.some(c => c.method === 'Alert/set'))
        });

        it('the Export menu: the entity\'s formats in menu order, extra items after a separator; a format exports the store\'s query or the chosen ids', async () => {
            const store = {getJmapFilter: () => ({text: 'x'}), getJmapSort: () => [{property: 'name'}]},
                  item  = exportMenuItem({appName: 'test'}, {entity: 'Note', formats: ['json', 'csv', 'pdf'], store, disabled: 1,
                      items: [{text: 'Labels'}]});

            assert.equal(item.text, 'Export');
            assert.equal(item.disabled, true);
            assert.deepEqual(item.items.map(i => i.text ?? (i.separator && '-')), ['JSON', 'Comma Separated Values', '-', 'Labels'],
                'pdf is no export format');
            assert.deepEqual(item.items.slice(0, 2).map(i => i.icon), ['data_object', 'table_view']);
            assert.equal(exportFormats().vcf.text, 'vCard (Virtual Contact File)');

            const calls = server({ids: []});
            await item.items[0].handler();
            assert.deepEqual(calls.find(c => c.method === 'Note/query').params, {filter: {text: 'x'}, sort: [{property: 'name'}]});

            // chosen rows: exported without a query
            const before = calls.filter(c => c.method === 'Note/query').length,
                  chosen = exportMenuItem({appName: 'test'}, {entity: 'Note', formats: ['json'], ids: () => ['7'], query: () => ({})});
            await chosen.items[0].handler();
            assert.equal(calls.filter(c => c.method === 'Note/query').length, before);
            assert.deepEqual(calls.find(c => c.method === 'Note/export').params.ids, ['7'])
        })
    });

    describe('GO.emailtemplate.GridPanel / GO.pdftemplate.GridPanel', () => {
        const proto = EmailTemplateGrid.prototype;

        /**
         * A template list as the class leaves it, without its table (an ActionTable needs a DOM)
         */
        const grid = (config = {}) => {
            const table = {records: [], sort: [{property: 'name', isAscending: true}]};

            // the class's methods on a plain object: a neo instance's configs need Neo.create()
            const methods = Object.fromEntries(['load', 'getFilter', 'copy', 'paste', 'edit', 'onAction', 'remove', 'loadDialog'].map(name => [name, proto[name]]));

            return Object.assign(methods, {
                appName: 'test', windowId: 'w', entity: 'EmailTemplate', loadCounter: 0, searchText: '',
                templateModule: {package: 'core', name: 'core'}, key: 'k', templateDefaults: null, table,
                getReference: () => table
            }, config)
        };

        it('lists the module\'s templates of its key, with the search text', async () => {
            const me = grid();
            let query;

            client.queryGet = async (entity, params) => (query = {entity, params}, {list: [{id: 1, name: 'A'}]});
            await me.load();

            assert.deepEqual(query.params.filter, {module: {package: 'core', name: 'core'}, key: 'k'});
            assert.deepEqual(query.params.sort, [{property: 'name', isAscending: true}]);
            assert.deepEqual(me.table.records, [{id: 1, name: 'A'}]);

            me.searchText = 'inv';
            me.key        = undefined;
            assert.deepEqual(me.getFilter(), {module: {package: 'core', name: 'core'}, key: null, text: 'inv'})
        });

        it('an older answer (another search) does not replace the newer one; no module, no query', async () => {
            const me = grid(), answers = [];

            client.queryGet = () => new Promise(resolve => answers.push(resolve));
            const first  = me.load(),
                  second = me.load();

            answers[1]({list: [{id: 2, name: 'new'}]});
            answers[0]({list: [{id: 1, name: 'old'}]});
            await Promise.all([first, second]);
            assert.deepEqual(me.table.records, [{id: 2, name: 'new'}]);

            // load() catches errors: count the queries instead
            let queries = 0;
            client.queryGet = async () => (queries++, {list: []});
            await grid({templateModule: null}).load();
            assert.equal(queries, 0, 'queried without a module')
        });

        it('Copy keeps the template without its ids and owner, Paste opens it as a new template of this module and key', async () => {
            const source = grid({entity: 'PdfTemplate'}),
                  target = grid({entity: 'PdfTemplate', key: 'other', templateModule: {package: 'business', name: 'finance'}});

            client.get = async () => [{id: 4, moduleId: 9, key: 'k', permissionLevel: 50, name: 'Invoice', language: 'nl',
                blocks: [{id: 12, pdfTemplateId: 4, content: '<p>x</p>'}], tags: ['a']}];

            await source.copy({id: 4});
            assert.equal(toasts[0].msg, "'Invoice' copied");

            let opened;
            target.edit = (id, values) => opened = {id, values};
            target.paste();

            assert.deepEqual(opened, {id: null, values: {name: 'Invoice', language: 'nl', blocks: [{content: '<p>x</p>'}], tags: ['a']}});

            // the e-mail template list has a clipboard of its own
            const email = grid({entity: 'EmailTemplate'});
            email.edit = () => assert.fail('nothing to paste');
            toasts = [];
            email.paste();
            assert.deepEqual([toasts[0].msg, toasts[0].title], ['Copy one first', 'Error'])
        });

        it('a failed copy shows the error', async () => {
            client.get = async () => { throw new Error('Not found') };
            await grid().copy({id: 1});
            assert.equal(toasts[0].msg, 'Not found')
        });

        it('Add opens the dialog with the defaults, the module and the key; Edit opens the template; a save reloads the list', async () => {
            const me = grid({templateDefaults: {language: 'de', subject: 'Hi'}}),
                  created = [], create = Neo.create;
            let reloads = 0, onSave;

            me.loadDialog = async () => ({default: 'TheDialog'});
            me.load       = () => reloads++;

            Neo.create = (cls, config) => (created.push({cls, config}), {on: (event, fn) => (event === 'save' && (onSave = fn))});

            try {
                await me.edit(null, {name: 'Pasted'});
                await me.edit(3)
            } finally {
                Neo.create = create
            }

            assert.equal(created[0].cls, 'TheDialog');
            assert.deepEqual(created[0].config.values, {language: 'de', subject: 'Hi', name: 'Pasted', module: {package: 'core', name: 'core'}, key: 'k'});
            assert.equal(created[0].config.entityId, null);
            assert.deepEqual([created[1].config.entityId, created[1].config.values], [3, undefined]);
            onSave();
            assert.equal(reloads, 1)
        });

        it('row actions: edit, copy, delete (after a confirmation, then the list reloads)', async () => {
            const me = grid(), done = [];

            me.edit = id => done.push('edit ' + id);
            me.copy = record => done.push('copy ' + record.id);
            me.onAction('edit', {id: 1});
            me.onAction('copy', {id: 2});
            assert.deepEqual(done, ['edit 1', 'copy 2']);

            let reloads = 0, destroyed;
            me.load           = () => reloads++;
            ConfirmDialog.ask = async () => true;
            client.call       = async (method, params) => (destroyed = {method, params}, {destroyed: [5]});

            await me.remove({id: 5, name: 'Old'});
            assert.deepEqual(destroyed, {method: 'EmailTemplate/set', params: {destroy: [5]}});
            assert.equal(reloads, 1)
        });

        it('the PDF template list loads the PDF template dialog', async () => {
            assert.equal(PdfTemplateGrid.config.entity, 'PdfTemplate');
            assert.equal((await PdfTemplateGrid.prototype.loadDialog()).default, PdfTemplateDialog);
            assert.equal((await proto.loadDialog()).default, EmailTemplateDialog)
        })
    });

    describe('GO.emailtemplate template fields and dialogs', () => {
        it('the fields: name, language, subject, body, attachments; without name or language, with a prefix', () => {
            assert.deepEqual(emailTemplateItems().map(i => i.name), ['name', 'language', 'subject', 'body', 'attachments']);
            assert.deepEqual(emailTemplateItems({noName: true, hideLanguage: true, prefix: 'template.'}).map(i => i.name),
                ['template.subject', 'template.body', 'template.attachments']);
            assert.equal(emailTemplateItems()[0].required, true)
        });

        it('a new template is in the user\'s language', () => {
            client.user = {id: 1, language: 'cs'};
            assert.equal(defaultTemplateLanguage(), 'cs');
            client.user = null;
            assert.equal(defaultTemplateLanguage(), Neo.config.goLanguage || 'en')
        });

        it('a new PDF template starts with the classic page settings; a block\'s empty numbers and new id are sent as null', async () => {
            client.user = {id: 1, language: 'en'};

            const dialog = Neo.create(PdfTemplateDialog, {appName: 'test', values: {module: {package: 'core', name: 'core'}, key: 'k', fontSize: 12}});

            try {
                const values = dialog.values;

                assert.deepEqual([values.language, values.pageSize, values.measureUnit, values.fontFamily, values.fontSize, values.footerY, values.blocks],
                    ['en', 'A4', 'mm', 'dejavusans', 12, -10, []]);
                assert.equal(dialog.closeOnSave, false, 'stays open after saving, like ExtJS');

                const data = {blocks: [{id: '', x: '', y: 5, width: undefined, height: 0, content: 'a'}, {id: '7', x: 1, content: 'b'}]};
                dialog.form.fire('beforesave', {data});
                assert.deepEqual(data.blocks, [
                    {id: null, x: null, y: 5, width: null, height: 0, content: 'a'},
                    {id: 7, x: 1, y: null, width: null, height: null, content: 'b'}
                ]);
                dialog.form.fire('beforesave', {data: {}})
            } finally {
                dialog.destroy()
            }
        });

        it('a new e-mail template is in the user\'s language unless one is given', () => {
            client.user = {id: 1, language: 'de'};

            const a = Neo.create(EmailTemplateDialog, {appName: 'test', values: {key: null}}),
                  b = Neo.create(EmailTemplateDialog, {appName: 'test', values: {language: 'fr'}});

            try {
                assert.equal(a.values.language, 'de');
                assert.equal(b.values.language, 'fr')
            } finally {
                a.destroy();
                b.destroy()
            }
        })
    });

    describe('GO.pdf.PdfViewer without a PDF', () => {
        let viewer;

        beforeEach(() => {
            viewer = Neo.create(PdfViewer, {appName: 'test', windowId: 'w'})
        });

        afterEach(() => viewer.destroy());

        const shown = () => ['pages', 'image', 'message'].filter(name => !viewer.getReference(name).cls.includes('go-hidden'));

        it('the zoom buttons step through the zoom steps and stop at either end; the label shows the percentage', () => {
            assert.equal(viewer.getReference('zoomLabel').text, '100 %');

            viewer.zoomBy(1);
            assert.equal(viewer.zoom, 1.25);
            assert.equal(viewer.zoomedByHand, true, 'no longer follows the width');
            assert.equal(viewer.getReference('zoomLabel').text, '125 %');

            viewer.zoom = 99;
            assert.equal(viewer.zoom, 4);
            assert.equal(viewer.getReference('zoomIn').disabled, true);
            viewer.zoom = 0;
            assert.equal(viewer.zoom, 0.25);
            assert.equal(viewer.getReference('zoomOut').disabled, true);
            viewer.zoom = 'x';
            assert.equal(viewer.zoom, 1)
        });

        it('an image shows as an image at the view\'s width, zoomed by the buttons; a file without a preview says so; null shows nothing', async () => {
            viewer.setSource('api/download.php?blob=abc', 'image/png');
            await tick();

            const img = () => viewer.getReference('image').vdom.cn[0];

            assert.deepEqual(shown(), ['image']);
            assert.equal(img().src, 'http://localhost/api/download.php?blob=abc', 'absolute: the page\'s base is neo\'s app folder');
            assert.deepEqual(img().style, {width: '100%'});
            assert.equal(viewer.getTitle(), '');

            viewer.zoomBy(-1);
            assert.deepEqual(img().style, {width: '75%'});

            viewer.setSource('x.docx', 'docx');
            await tick();
            assert.deepEqual(shown(), ['message']);
            assert.equal(viewer.getReference('message').text, 'No preview available for this file.');
            assert.equal(img().src, undefined);

            viewer.setSource(null);
            await tick();
            assert.deepEqual(shown(), []);
            assert.equal(viewer.getReference('message').text, '')
        });

        it('a page list is kept clean (positive whole numbers), empty is the preview', () => {
            viewer.pages = ['3', 4, -1, 'x', 2.5];
            assert.deepEqual(viewer.pages, [3, 4]);
            viewer.pages = [];
            assert.equal(viewer.pages, null)
        })
    });

    describe('GO.pdf.PdfPageExportDialog', () => {
        let dialog, handled;

        const open = (config = {}) => {
            handled = [];
            dialog  = Neo.create(PdfPageExportDialog, {appName: 'test', windowId: 'w', src: 'doc.pdf', numPages: 5,
                pageExportUrl: (range, inline) => 'api/pages.php?range=' + encodeURIComponent(range) + (inline ? '&inline=1' : ''), ...config});
            return dialog
        };

        const button = text => dialog.down({text});

        afterEach(() => dialog?.isDestroyed || dialog?.destroy());

        it('thumbnails of all pages; empty range is every page; Download downloads them and closes; Print prints and stays', async () => {
            open();

            assert.deepEqual(dialog.getReference('thumbs').pages, [1, 2, 3, 4, 5]);
            assert.equal(dialog.getReference('thumbs').thumbnails, true);
            assert.equal(button('Send by email').hidden, true, 'no e-mail handler');
            assert.equal(button('Save as').hidden, true);
            assert.equal(button('Download').ui, 'primary');

            dialog.getReference('range').value = '2-3';
            await dialog.onPrint();
            assert.deepEqual(prints, ['http://localhost/api/pages.php?range=2-3&inline=1']);
            assert.ok(!dialog.isDestroyed);

            dialog.getReference('range').value = '';
            await dialog.onPrimary();
            await tick();
            assert.deepEqual(downloads, ['http://localhost/api/pages.php?range=1-5']);
            assert.equal(dialog.isDestroyed, true)
        });

        it('an invalid range is said under the field and does nothing; the thumbnails follow the last valid range', async () => {
            open();

            dialog.getReference('range').value = '4-9';
            await dialog.onPrint();
            dialog.onDownload();
            assert.equal(dialog.getReference('error').text, 'Invalid page range');
            assert.deepEqual([prints, downloads], [[], []]);

            dialog.getReference('range').value = '5,1-2';
            await dialog.timeout(600);
            assert.deepEqual(dialog.getReference('thumbs').pages, [5, 1, 2]);
            assert.equal(dialog.getReference('error').text, '')
        });

        it('a host with save and e-mail: Save as is the primary action (Enter); both get the range and close', () => {
            open({saveHandler: range => handled.push('save ' + range), emailHandler: range => handled.push('mail ' + range)});

            assert.equal(button('Save as').hidden, false);
            assert.equal(button('Send by email').hidden, false);
            assert.notEqual(button('Download').ui, 'primary');

            dialog.getReference('range').value = '1,3';
            dialog.onPrimary();
            assert.deepEqual(handled, ['save 1,3']);
            assert.equal(dialog.isDestroyed, true);

            open({emailHandler: range => handled.push('mail ' + range)});
            dialog.getReference('range').value = 'x';
            dialog.onHandler(dialog.emailHandler);
            assert.deepEqual(handled, [], 'not with an invalid range');
            dialog.getReference('range').value = '';
            dialog.onHandler(dialog.emailHandler);
            assert.deepEqual(handled, ['mail 1-5'])
        })
    });
});
