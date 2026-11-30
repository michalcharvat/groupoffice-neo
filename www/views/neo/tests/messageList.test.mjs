// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: MessageList}  = await import('../src/list/MessageList.mjs');
const {default: BottomAnchor} = await import('../src/main/addon/BottomAnchor.mjs');

const rows = (...ids) => ids.map(id => ({id, text: 'm' + id}));

describe('GO.list.MessageList', () => {
    let list, calls;

    beforeEach(() => {
        calls = [];
        list  = Neo.create(MessageList, {appName: 'test', rowRenderer: (row, prev) => `${row.text}<${prev?.id ?? '-'}`});
        // the addon log; html of the rows at the moment of each call shows whether it came before the update
        list.callAnchor    = async (method, args={}) => {calls.push({method, args, html: list.vdom.cn[0].cn.map(n => n.html)}); return true};
        list.promiseUpdate = async () => {};
        list.anchorReady   = Promise.resolve(true)
    });

    afterEach(() => list.destroy());

    const html = () => list.vdom.cn[0].cn.map(n => n.html);

    it('setRows renders each row with the row above it, drops repeated ids and sticks to the bottom before the update', async () => {
        await list.setRows(rows(1, 2, 2, 3));

        assert.deepEqual(html(), ['m1<-', 'm2<1', 'm3<2']);
        assert.deepEqual(list.vdom.cn[0].cn[1].data, {row: '2'});
        assert.equal(list.vdom.cn[0].cn[1].id, list.getRowDomId(2));
        assert.deepEqual(calls.map(c => [c.method, c.html.length]), [['scrollToBottom', 0]])
    });

    it('setRows with scrollToId scrolls that row to the top after the update, and remembers it while not anchored', async () => {
        await list.setRows(rows(1, 2, 3), {scrollToId: 2});
        assert.deepEqual(calls.map(c => [c.method, c.args.targetId]), [['scrollToElement', list.getRowDomId(2)]]);

        list.anchorReady = null;
        assert.equal(await list.scrollToRow(3), false);
        assert.equal(list.scrollTarget, 3);
        assert.equal(await list.scrollToRow(99), false)
    });

    it('prependRows asks the addon to keep the position before the rows reach the vdom and re-renders the old first row', async () => {
        await list.setRows(rows(3, 4));
        calls = [];

        assert.equal(await list.prependRows(rows(1, 2, 3)), 2);
        assert.deepEqual(html(), ['m1<-', 'm2<1', 'm3<2', 'm4<3']);
        assert.deepEqual(list.rows.map(r => r.id), [1, 2, 3, 4]);
        assert.deepEqual(calls.map(c => [c.method, c.html.length]), [['keepPosition', 2]]);

        calls = [];
        assert.equal(await list.prependRows(rows(1, 2)), 0, 'repeats only');
        assert.deepEqual(calls, [], 'no keepPosition without new rows')
    });

    it('appendRows follows the row above; forceBottom scrolls down before the update', async () => {
        await list.setRows(rows(1));
        calls = [];

        assert.equal(await list.appendRows(rows(2)), 1);
        assert.deepEqual(calls, []);
        assert.equal(await list.appendRows(rows(2, 3), {forceBottom: true}), 1);
        assert.deepEqual(html(), ['m1<-', 'm2<1', 'm3<2']);
        assert.deepEqual(calls.map(c => [c.method, c.html.length]), [['scrollToBottom', 2]])
    });

    it('loadOlderRows asks for the page before the oldest row, one at a time; an empty page or repeats end it', async () => {
        const asked = [];
        let release;

        list.loadOlder = oldest => {asked.push(oldest.id); return new Promise(resolve => release = resolve)};
        await list.setRows(rows(5, 6));

        const first = list.loadOlderRows();
        assert.equal(await list.loadOlderRows(), 0, 'second call while loading');
        release(rows(3, 4));
        assert.equal(await first, 2);
        assert.deepEqual(asked, [5]);

        const second = list.loadOlderRows();
        release(rows(3));
        assert.equal(await second, 0);
        assert.equal(list.hasMoreOlder, false);
        assert.equal(await list.loadOlderRows(), 0);
        assert.deepEqual(asked, [5, 3])
    });

    it('drops a loadOlder result that arrives after setRows (channel switch)', async () => {
        let release;

        list.loadOlder = () => new Promise(resolve => release = resolve);
        await list.setRows(rows(5, 6));

        const pending = list.loadOlderRows();
        await list.setRows(rows(50, 60));
        release(rows(3, 4));

        assert.equal(await pending, 0);
        assert.deepEqual(list.rows.map(r => r.id), [50, 60]);
        assert.equal(list.hasMoreOlder, true);
        assert.equal(list.loadingOlder, false)
    });

    it('a slow addon during a channel switch: no load older with the old cursor, no own row of the old channel', async () => {
        const asked = [];
        let release;

        list.loadOlder = oldest => {asked.push(oldest.id); return Promise.resolve([])};
        await list.setRows(rows(5, 6));
        list.callAnchor = method => {calls.push({method}); return method === 'scrollToBottom' ? new Promise(r => release = r) : Promise.resolve(true)};

        const own    = list.appendRows(rows(7), {forceBottom: true}),
              ownRel = release,
              sw     = list.setRows(rows(50, 60));

        assert.equal(await list.loadOlderRows(), 0, 'old rows are gone while switching');
        ownRel(true);
        assert.equal(await own, 0);
        release(true);
        await sw;

        assert.deepEqual(asked, []);
        assert.deepEqual(list.rows.map(r => r.id), [50, 60]);
        assert.deepEqual(html(), ['m50<-', 'm60<50'])
    });

    it('a prepend dropped after keepPosition cancels it', async () => {
        await list.setRows(rows(5));
        const origCall = list.callAnchor;

        list.callAnchor = async (method, args={}) => {
            const r = await origCall(method, args);
            method === 'keepPosition' && args.keep === undefined && list.rowsVersion++;
            return r
        };

        assert.equal(await list.prependRows(rows(3)), 0);
        assert.deepEqual(calls.map(c => [c.method, c.args.keep]).slice(-2), [['keepPosition', undefined], ['keepPosition', false]])
    });

    it('a scroll of the list itself near the top loads older rows, nested scrollers do not', async () => {
        let loads = 0;

        list.loadOlderRows = async () => {loads++; return 0};
        list.onListScroll({target: {id: 'inner'}, scrollTop: 0});
        list.onListScroll({target: {id: list.id}, scrollTop: 500});
        list.onListScroll({target: {id: list.id}, scrollTop: 40});
        assert.equal(loads, 1)
    });

    it('rowClick gets the row and the innermost data-* element, else the row; a data-row inside the html is no row', async () => {
        const fired = [];

        await list.setRows(rows(7));
        list.on('rowClick', ({row, target}) => fired.push([row.id, target.data]));

        const rowNode = {id: list.getRowDomId(7), data: {row: '7'}},
              body    = {id: list.id + '__body', data: {}};

        list.onRowClick({path: [{tagName: 'i', data: {}}, {tagName: 'span', data: {action: 'pin', id: '3'}}, {data: {chip: '1'}}, rowNode, body]});
        list.onRowClick({path: [{tagName: 'p', data: {}}, rowNode, body]});
        list.onRowClick({path: [{data: {row: '7'}}, body]});

        assert.deepEqual(fired, [[7, {action: 'pin', id: '3'}], [7, {row: '7'}]])
    });
});

describe('GO.main.addon.BottomAnchor', () => {
    const adjust = BottomAnchor.prototype.adjust,
          record = BottomAnchor.prototype.record,
          addon  = {record};

    const state = (scrollTop, scrollHeight, clientHeight=200) =>
        ({el: {scrollTop, scrollHeight, clientHeight}, threshold: 150, keep: false});

    it('records whether the user is within the threshold of the bottom', () => {
        const s = state(700, 1000);
        record.call(addon, s);
        assert.equal(s.atBottom, true);

        s.el.scrollTop = 600;
        record.call(addon, s);
        assert.equal(s.atBottom, false);
        assert.equal(s.fromBottom, 400)
    });

    it('keeps the distance from the bottom after keepPosition (rows prepended)', () => {
        const s = state(20, 1000);
        record.call(addon, s);
        s.keep = true;
        s.el.scrollHeight = 3000;
        adjust.call(addon, s);
        assert.equal(s.el.scrollTop, 2020);
        assert.equal(s.keep, false)
    });

    it('keepPosition({keep: false}) cancels a pending keep', () => {
        const s = state(20, 1000), a = {record, lists: new Map([['x', s]])};

        BottomAnchor.prototype.keepPosition.call(a, {id: 'x'});
        BottomAnchor.prototype.keepPosition.call(a, {id: 'x', keep: false});
        assert.equal(s.keep, false)
    });

    it('sticks to the bottom when the user was there, and leaves a scrolled up list alone', () => {
        const bottom = state(800, 1000), up = state(100, 1000);

        record.call(addon, bottom);
        record.call(addon, up);
        bottom.el.scrollHeight = up.el.scrollHeight = 1300;
        adjust.call(addon, bottom);
        adjust.call(addon, up);
        assert.equal(bottom.el.scrollTop, 1300);
        assert.equal(up.el.scrollTop, 100)
    });
});
