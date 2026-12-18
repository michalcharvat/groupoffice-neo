// Run from www/views/neo: ../../node_modules/.bin/mocha tests/customFieldTypes.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}        = await import('../src/jmap/Client.mjs'),
      {userFormat}             = await import('../src/Format.mjs'),
      {default: DateTimeField} = await import('../src/customfields/fields/DateTimeField.mjs'),
      types                    = await import('../src/customfields/types.mjs');

const {cellHtml, createFormItem, getType, registerType} = types,
      detail = (field, value) => getType(field).detailHtml(field, value);

// What a custom field shows in the detail card and the grid, and the form field it gets in an edit dialog
// (GOUI customfields/Types.ts, ExtJS customfields/type/*.js). Values come from users: the HTML is escaped.
describe('custom field types', () => {
    const format = {...userFormat},
          {get, hasCapability} = client;

    beforeEach(() => Object.assign(userFormat, {dateFormat: 'd-m-Y', timeFormat: 'G:i', decimalSeparator: ',', thousandsSeparator: '.'}));
    afterEach(() => {
        Object.assign(userFormat, format);
        client.get = get;
        client.hasCapability = hasCapability
    });

    it('a text field: the name with prefix and suffix as label, required, hint, max length, the regex check', () => {
        const item = createFormItem({type: 'Text', name: 'Code', databaseName: 'code', prefix: 'EU', suffix: 'kg', required: true,
            hint: 'Two letters', options: {maxLength: '2', validationRegex: '^[a-z]+$', validationModifiers: 'i'}});

        assert.equal(item.name, 'customFields.code');
        assert.equal(item.labelText, 'Code (EU) (kg)');
        assert.equal(item.required, true);
        assert.equal(item.subLabelText, 'Two letters');
        assert.equal(item.maxLength, 2);
        assert.equal(item.goCustomField.databaseName, 'code');
        assert.equal(item.validator({value: 'Ab'}), true);
        assert.equal(item.validator({value: ''}), true);
        assert.equal(item.validator({value: 'a1'}), 'Invalid input');

        // a broken regex written by an admin does not break the form: no check
        assert.equal(createFormItem({type: 'Text', name: 'x', databaseName: 'x', options: {validationRegex: '('}}).validator, undefined)
    });

    it('text and text area values are escaped, a text area keeps its lines in the detail and one line in a cell', () => {
        assert.equal(detail({type: 'Text'}, '<b>x</b>'), '&lt;b&gt;x&lt;/b&gt;');
        assert.equal(detail({type: 'Text'}, ''), null);
        assert.equal(detail({type: 'TextArea'}, 'a\nb'), 'a<br>b');
        assert.equal(cellHtml({type: 'TextArea'}, 'a\r\nb'), 'a b');
        assert.equal(detail({type: 'TemplateField'}, 'x\ny'), 'x<br>y');
        assert.equal(cellHtml({type: 'TemplateField'}, 'x\ny'), 'x y');
        assert.equal(createFormItem({type: 'TemplateField', name: 'T', databaseName: 't'}).goReadOnly, true)
    });

    it('encrypted text is hidden behind "Point to view value" and copied on click', () => {
        assert.equal(detail({type: 'EncryptedText'}, 's3<cr>t'),
            '<span class="go-copy-value" title="s3&lt;cr&gt;t" data-go-copy="s3&lt;cr&gt;t">Point to view value</span>');
        assert.equal(detail({type: 'EncryptedText'}, null), null)
    });

    it('numbers and function results in the user\'s format with the field\'s decimals, zero and negative too', () => {
        assert.equal(detail({type: 'Number', options: {numberDecimals: 1}}, 1234.56), '1.234,6');
        assert.equal(detail({type: 'Number', options: {}}, '7'), '7,00');
        assert.equal(detail({type: 'Number', options: {}}, 'n/a'), 'n/a');
        assert.equal(detail({type: 'Number'}, ''), null);
        assert.equal(cellHtml({type: 'FunctionField', options: {numberDecimals: 0}}, 0), '0');
        assert.equal(cellHtml({type: 'FunctionField', options: {numberDecimals: 0}}, -3), '-3');
        assert.equal(createFormItem({type: 'Number', name: 'N', databaseName: 'n', options: {numberDecimals: '3'}}).decimals, 3);
        // calculated by the server: shown read-only, never submitted
        assert.equal(createFormItem({type: 'FunctionField', name: 'F', databaseName: 'f'}).goReadOnly, true);
        assert.deepEqual(getType({type: 'Number'}).column, {cellAlign: 'right', width: 120})
    });

    it('dates in the user\'s date format, date-times with the time', () => {
        assert.equal(detail({type: 'Date'}, '2026-03-04'), '04-03-2026');
        assert.equal(detail({type: 'Date'}, null), null);
        assert.match(detail({type: 'DateTime'}, '2026-03-04T10:30:00'), /^04-03-2026 \d{1,2}:30$/);
        assert.equal(detail({type: 'DateTime'}, null), null);
        assert.equal(createFormItem({type: 'DateTime', name: 'D', databaseName: 'd'}).module, DateTimeField)
    });

    it('a date-time field edits in local time and submits UTC', () => {
        assert.equal(DateTimeField.toLocal('2026-03-04T10:30:15'), '2026-03-04T10:30');
        assert.equal(DateTimeField.toLocal(null), null);

        const local = DateTimeField.toLocal('2026-03-04T08:30:00Z');

        assert.match(local, /^2026-03-0[34]T\d{2}:30$/);
        assert.equal(DateTimeField.prototype.getSubmitValue.call({value: local}), '2026-03-04T08:30:00Z');
        assert.equal(DateTimeField.prototype.getSubmitValue.call({value: ''}), null);
        assert.equal(DateTimeField.prototype.getSubmitValue.call({value: 'not a date'}), null)
    });

    it('checkbox, yes or no: "Yes" / "No", nothing when not set', () => {
        assert.equal(detail({type: 'Checkbox'}, true), 'Yes');
        assert.equal(detail({type: 'Checkbox'}, false), null);
        assert.equal(createFormItem({type: 'Checkbox', name: 'Done', databaseName: 'done'}).valueLabel, 'Done');
        assert.equal(detail({type: 'YesNo'}, 1), 'Yes');
        assert.equal(detail({type: 'YesNo'}, '-1'), 'No');
        assert.equal(detail({type: 'YesNo'}, null), null);
        assert.deepEqual(createFormItem({type: 'YesNo', name: 'Y', databaseName: 'y'}).store.data,
            [{id: 1, name: 'Yes'}, {id: -1, name: 'No'}])
    });

    it('select and multi select show the option path; a disabled option still names old values but is not offered', () => {
        const options = [{id: 1, text: 'Green', children: [{id: 2, text: 'Light'}]}, {id: 3, text: 'Old', enabled: false}],
              select  = {type: 'Select', name: 'S', databaseName: 's', dataType: {options}},
              multi   = {type: 'MultiSelect', name: 'M', databaseName: 'm', dataType: {options}};

        assert.equal(detail(select, 2), 'Green &gt; Light');
        assert.equal(detail(select, 3), 'Old');
        assert.deepEqual(createFormItem(select).store.data, [{id: 1, name: 'Green'}, {id: 2, name: 'Green > Light'}]);
        assert.equal(detail(multi, [1, 3, 99]), 'Green, Old, 99');
        assert.equal(detail(multi, []), null);
        assert.deepEqual(createFormItem(multi).options.map(o => o.id), [1, 2, 3]);
        assert.deepEqual(getType(multi).column, {sortable: false})
    });

    it('user and group fields show the name the server gives, nothing for none or an error', async () => {
        client.get = async (entity, ids) => entity === 'Group' ? [{id: ids[0], name: 'Sales <EU>'}] : Promise.reject(new Error('forbidden'));

        assert.equal(await detail({type: 'Group'}, 4), 'Sales &lt;EU&gt;');
        assert.equal(await detail({type: 'User'}, 4), null);
        assert.equal(await detail({type: 'User'}, ''), null);
        assert.equal(createFormItem({type: 'User', name: 'U', databaseName: 'u'}).principalEntity, 'User');
        // grid cells take the names gridColumns.mjs loaded
        assert.equal(cellHtml({type: 'Group'}, 4, new Map([['Group:4', 'Sales']])), 'Sales');
        assert.equal(cellHtml({type: 'MultiContact'}, [1, 2], new Map([['Contact:1', 'Ann'], ['Contact:2', 'Bob']])), 'Ann, Bob');
        assert.equal(cellHtml({type: 'User'}, null, new Map()), '')
    });

    it('contacts as links in the order of the value, "Not found or no access" when none can be read', async () => {
        client.hasCapability = name => name === 'go:community:addressbook';
        client.get = async () => [{id: 2, name: 'Bob'}, {id: 1, name: 'Ann & Co'}];

        assert.equal(await detail({type: 'MultiContact'}, [1, 2]),
            '<a href="#addressbook/contact/1">Ann &amp; Co</a>, <a href="#addressbook/contact/2">Bob</a>');
        assert.equal(await detail({type: 'Contact'}, 2), 'Bob');

        client.get = async () => [];
        assert.equal(await detail({type: 'MultiContact'}, [5]), 'Not found or no access');
        client.get = async () => Promise.reject(new Error('x'));
        assert.equal(await detail({type: 'MultiContact'}, [5]), 'Not found or no access');

        client.hasCapability = () => false;
        assert.equal(await detail({type: 'MultiContact'}, [5]), null);
        assert.equal(createFormItem({type: 'MultiContact', name: 'C', databaseName: 'c'}).goReadOnly, true)
    });

    it('HTML is sanitized in the detail and shown as plain text in a cell', () => {
        assert.equal(detail({type: 'Html'}, '<p>a<script>x()</script></p>'), '<p>a</p>');
        assert.equal(detail({type: 'Html'}, ''), null);
        assert.equal(cellHtml({type: 'Html'}, '<p>a &amp;</p><p>b</p>'), 'a &amp; b')
    });

    it('notes: the admin\'s form and detail text, no value and no grid column', () => {
        const notes = {type: 'Notes', name: 'N', databaseName: 'n', options: {formNotes: '<b>Fill</b><img src=x onerror=y>', detailNotes: '<i>See</i>'}};

        assert.equal(createFormItem(notes).html, '<b>Fill</b><img src="x" alt="">');
        assert.equal(detail(notes), '<i>See</i>');
        assert.equal(createFormItem({...notes, options: {}}), null);
        assert.equal(detail({type: 'Notes'}), null);
        assert.equal(getType(notes).noColumn, true)
    });

    it('attachments as download links, thumbnails when the field takes images, the names in a cell', () => {
        const files = [{blobId: 'b1', name: 'a.pdf', description: 'Offer'}, {blobId: 'b 2', name: 'b<.png'}];

        const links = detail({type: 'Attachments', options: {}}, files);
        assert.match(links, /^<span class="go-cf-attachments"><a class="go-cf-attachment"[^>]*href="[^"]*download\.php\?blob=b1&amp;inline=1"/);
        assert.match(links, /<span class="go-icon">attachment<\/span>Offer<\/a>/);
        assert.match(links, /blob=b%202/);
        assert.match(links, /b&lt;\.png/);

        const thumbs = detail({type: 'Attachments', options: {accept: 'image/*'}}, files);
        assert.match(thumbs, /^<span class="go-cf-thumbs">/);
        assert.match(thumbs, /api\/thumb\.php\?blob=b1&amp;w=480&amp;h=270&amp;zc=1/);
        assert.equal(detail({type: 'Attachments', options: {}}, []), null);
        assert.equal(cellHtml({type: 'Attachments'}, files), 'Offer, b&lt;.png');
        assert.equal(cellHtml({type: 'Attachments'}, null), '');

        const item = createFormItem({type: 'Attachments', name: 'A', databaseName: 'a', options: {accept: '*/*', multiFileSelect: 1}});
        assert.equal(item.accept, null);
        assert.equal(item.multiple, true)
    });

    it('data fields render their JSON: lists, "key value" lines, date-times; text that is no JSON as text', () => {
        assert.equal(detail({type: 'Data'}, '{"a":[1,null],"b<":"x"}'), '<b>a</b> <ul class="go-cf-data-list"><li>1</li><li><i>null</i></li></ul><br><b>b&lt;</b> x');
        assert.match(detail({type: 'Data'}, {at: '2026-03-04T10:30:00'}), /^<b>at<\/b> 04-03-2026 \d{1,2}:30$/);
        assert.equal(detail({type: 'Data'}, 'not json\n<x>'), 'not json<br>&lt;x&gt;');
        assert.equal(detail({type: 'Data'}, ''), null);
        assert.equal(cellHtml({type: 'Data'}, {a: 1}), '{&quot;a&quot;:1}');
        assert.equal(cellHtml({type: 'Data'}, null), '')
    });

    it('a module type fills in the read-only fallback; an unknown type shows its value as text', () => {
        registerType('E2eTestType', {detailHtml: (f, v) => 'port ' + v});

        const field = {type: 'E2eTestType', name: 'P', databaseName: 'p'};
        assert.equal(detail(field, 3), 'port 3');
        assert.equal(createFormItem(field).goReadOnly, true);

        assert.equal(detail({type: 'Nope'}, {a: '<'}), '{&quot;a&quot;:&quot;&lt;&quot;}');
        assert.equal(detail({type: 'Nope'}, []), null);
        // an async detail has no cell: empty rather than "[object Promise]"
        assert.equal(cellHtml({type: 'User'}, 1), '')
    })
});

// Grid cells of user, group and contact fields show names loaded per load of the grid (gridColumns.mjs loadNames())
describe('custom field grid columns', () => {
    const {get, hasCapability} = client;

    afterEach(() => {
        client.get = get;
        client.hasCapability = hasCapability
    });

    it('a column per field with its name, width, hidden state; a cell shows the loaded names, again after a rename or delete', async () => {
        const {createColumn, loadNames} = await import('../src/customfields/gridColumns.mjs'),
              field  = {type: 'Group', name: 'Team', databaseName: 'team', hiddenInGrid: true},
              column = createColumn(field),
              rec    = {customFields: {team: 4}},
              asked  = [];

        assert.deepEqual({dataField: column.dataField, text: column.text, hidden: column.hidden}, {dataField: 'customFields.team', text: 'Team', hidden: true});
        assert.equal(createColumn({type: 'Notes', name: 'N', databaseName: 'n'}), null);

        let name = 'Sales';
        client.get = async (entity, ids) => (asked.push(entity + ids), name ? [{id: 4, name}] : []);
        client.hasCapability = () => false;

        assert.equal(await loadNames([field, {type: 'Contact', databaseName: 'c'}], [rec, {customFields: {c: 9}}]), true);
        assert.equal(column.renderer({record: rec}), 'Sales');
        // no address book: a contact gets no name and is not asked for
        assert.deepEqual(asked, ['Group4']);

        assert.equal(await loadNames([field], [rec]), false, 'nothing changed');
        name = 'Sales EU';
        assert.equal(await loadNames([field], [rec]), true);
        assert.equal(column.renderer({record: rec}), 'Sales EU');
        name = null;
        assert.equal(await loadNames([field], [rec]), true);
        assert.equal(column.renderer({record: rec}), '');

        // a failing request keeps what is shown
        client.get = async () => Promise.reject(new Error('offline'));
        assert.equal(await loadNames([field], [rec]), false)
    })
});
