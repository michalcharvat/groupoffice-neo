// Run from www/views/neo: ../../node_modules/.bin/mocha tests/descriptionListUploadPanel.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: DescriptionList} = await import('../src/component/DescriptionList.mjs'),
      {default: UploadPanel}     = await import('../src/component/UploadPanel.mjs'),
      {default: ModuleRegistry}  = await import('../src/ModuleRegistry.mjs'),
      {default: client}          = await import('../src/jmap/Client.mjs');

describe('GO.component.DescriptionList', () => {
    let list, composed, savedUser, savedCall;

    beforeEach(() => {
        composed  = [];
        savedUser = client.user;
        savedCall = client.call;
        client.user = {id: 7};
        client.call = async () => ({list: [{id: 7, emailSettings: {use_desktop_composer: false}}]});
        ModuleRegistry.register({name: 'dltest', showComposer: async cfg => composed.push(cfg)});
        list = Neo.create(DescriptionList, {appName: 'test', windowId: 'w1'});
        list.update = () => {}
    });

    afterEach(() => {
        ModuleRegistry.unregister('dltest');
        client.user = savedUser;
        client.call = savedCall;
        list.destroy()
    });

    it('a term with its values; text as text, {html} as HTML, a function\'s result; empty lines left out', () => {
        list.records = [
            ['Name', '<b>Anna</b>'],
            ['Size', 0],
            ['Empty', null, '', undefined],
            ['Note', {html: '<i>trusted</i>'}],
            ['No html', {html: ''}],
            ['Computed', () => 'from a function'],
            ['Node', {vdom: {tag: 'span', text: 'v'}}],
            ['Two', 'a', 'b']
        ];

        const cn = list.vdom.cn;

        assert.deepEqual(cn.filter(n => n.tag === 'dt').map(n => n.text), ['Name', 'Size', 'Note', 'Computed', 'Node', 'Two']);
        assert.deepEqual(cn[1], {tag: 'dd', text: '<b>Anna</b>'}, 'text, not HTML');
        assert.deepEqual(cn[3], {tag: 'dd', text: '0'}, '0 is a value');
        assert.deepEqual(cn[5], {tag: 'dd', html: '<i>trusted</i>'});
        assert.deepEqual(cn[7], {tag: 'dd', text: 'from a function'});
        assert.deepEqual(cn[9], {tag: 'dd', cn: [{tag: 'span', text: 'v'}]});
        assert.deepEqual(cn.slice(11).map(n => n.text), ['a', 'b'])
    });

    it('an e-mail address is a button: a click, Enter or Space opens the composer with it; other keys do nothing', async () => {
        list.records = [['E-mail', {email: 'anna@example.com', name: 'Anna', entity: 'Contact', entityId: 5}], ['No mail', {email: ''}]];

        const [dt, dd] = list.vdom.cn,
              link     = dd.cn[0];

        assert.equal(dt.text, 'E-mail');
        assert.equal(list.vdom.cn.length, 2, 'an empty address leaves out its line');
        assert.equal(link.role, 'button');
        assert.equal(link.tabIndex, 0);
        assert.equal(link.href, undefined, 'no mailto: href');
        assert.equal(link.text, 'anna@example.com');

        const path = [{cls: ['go-dl-email'], data: link.data}];

        list.onEmailClick({path});
        await new Promise(r => setTimeout(r, 10));
        assert.equal(composed.length, 1);
        assert.deepEqual(composed[0].values.to, [{name: 'Anna', email: 'anna@example.com'}]);
        assert.equal(composed[0].entity, 'Contact');
        assert.equal(composed[0].entityId, 5);

        const keydown = list.domListeners.find(l => l.keydown).keydown;

        keydown({key: 'Enter', path});
        keydown({key: ' ', path});
        keydown({key: 'a', path});
        await new Promise(r => setTimeout(r, 10));
        assert.equal(composed.length, 3, 'Enter and Space, not "a"');

        list.onEmailClick({path: [{cls: ['other']}]});
        await new Promise(r => setTimeout(r, 10));
        assert.equal(composed.length, 3, 'a click beside the address does nothing')
    });
});

describe('GO.component.UploadPanel', () => {
    let items, aborted, panel;

    const uploader = {
        getItems: windowId => (assert.equal(windowId, 'w1'), items),
        abort   : id => aborted.push(id),
        abortAll: windowId => aborted.push('all ' + windowId)
    };

    beforeEach(() => {
        aborted = [];
        items   = [
            {id: 1, name: 'a.pdf',   size: 1000, loaded: 1000, status: 'done'},
            {id: 2, name: 'b.pdf',   size: 3000, loaded: 500,  status: 'uploading'},
            {id: 3, name: 'c.pdf',   size: 1000, loaded: 0,    status: 'queued'},
            {id: 4, name: 'gone',    size: 9000, loaded: 0,    status: 'aborted'},
            {id: 5, name: 'bad.pdf', size: 1000, loaded: 0,    status: 'failed'}
        ];
        panel = Neo.create(UploadPanel, {appName: 'test', windowId: 'w1', uploader});
        panel.update = () => {}
    });

    afterEach(() => panel.destroy());

    const header = () => panel.vdom.cn[0].cn,
          rows   = () => panel.vdom.cn[2].cn;

    it('shows the total percentage, finished of total files, a row per file; aborted files are left out', () => {
        assert.equal(header()[1].cn[0].text, 'Uploads • 25%', '1500 of 6000 bytes (the aborted file left out)');
        assert.equal(header()[1].cn[1].text, '2 of 4 files', 'done and failed count as finished');
        assert.equal(panel.vdom.cn[1].value, 25);
        assert.deepEqual(rows().map(r => r.cn[0].text), ['a.pdf', 'b.pdf', 'c.pdf', 'bad.pdf']);
        assert.deepEqual(rows().map(r => r.cn[1].text), ['1000 B', '500 B / 2.93 kB', '1000 B', 'Failed']);
        assert.deepEqual(rows().map(r => !r.cn[2].removeDom), [false, true, true, false], 'abort only on running files');
        assert.equal(header()[2].removeDom, false, 'Abort all while files run');
        assert.equal(header()[2].text, 'Abort all')
    });

    it('a file\'s abort button aborts that file, Abort all the window\'s uploads', () => {
        panel.onAbortClick({path: [{cls: ['go-icon']}, {data: {id: '3'}}]});
        panel.onAbortAllClick();
        assert.deepEqual(aborted, [3, 'all w1'])
    });

    it('all done: 100 %, no Abort all; nothing started yet: 0 %', () => {
        items = [{id: 1, name: 'a', size: 0, loaded: 0, status: 'done'}];
        panel.refresh();
        assert.equal(header()[1].cn[0].text, 'Uploads • 100%');
        assert.equal(header()[2].removeDom, true);

        items = [{id: 1, name: 'a', size: 0, loaded: 0, status: 'queued'}];
        panel.refresh();
        assert.equal(header()[1].cn[0].text, 'Uploads • 0%')
    });
});
