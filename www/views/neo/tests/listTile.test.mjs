// Run from www/views/neo: ../../node_modules/.bin/mocha tests/listTile.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: ListTile} = await import('../src/list/ListTile.mjs');

describe('GO.list.ListTile slots', () => {
    const tileOf = (record, tile, lines = 2) => {
        const list = {lines, tile},
              row  = Neo.create(class extends ListTile {get list() {return list}}, {});
        row.record = record;
        const [lead, text]               = row.vdom.cn[2].cn,
              [img, avatar, icon]        = lead.cn,
              [line, subtitle, body]     = text.cn;
        return {row, lead, img, avatar, icon, title: line.cn[0], trailing: line.cn[1], subtitle, subIcon: subtitle.cn[0], subText: subtitle.cn[1], body, list}
    };

    it('fills title, subtitle and trailing and leaves the empty slots out', () => {
        const r = tileOf({id: 1}, () => ({title: 'Note', subtitle: 'text', trailing: '10:00'}));
        assert.equal(r.title.text, 'Note');
        assert.equal(r.subText.text, 'text');
        assert.equal(r.subIcon.removeDom, true);
        assert.equal(r.trailing.text, '10:00');
        assert.equal(r.lead.removeDom, true);
        assert.equal(r.body.removeDom, true);
        r.row.destroy()
    });

    it('shows the body only with 3 lines, and again after a repaint', () => {
        const r = tileOf({id: 1}, () => ({title: 'a', body: 'Book'}), 3);
        assert.equal(r.body.removeDom, false);
        assert.equal(r.body.text, 'Book');
        r.list.lines = 2;
        r.row.repaint();
        assert.equal(r.body.removeDom, true);
        r.row.destroy()
    });

    it('paints an initials avatar, a photo or an icon, keeping the nodes', () => {
        let leading = {name: 'Ann Lee'};
        const r = tileOf({id: 1}, () => ({title: 'x', leading}));
        assert.equal(r.avatar.text, 'AL');
        assert.equal(r.avatar.removeDom, false);
        assert.equal(r.img.removeDom, true);
        assert.ok(r.avatar.style.backgroundColor.startsWith('#'));
        leading = {name: 'Ann', blobId: 'abc'};
        r.row.repaint();
        assert.equal(r.img.removeDom, false);
        assert.equal(r.avatar.removeDom, true);
        leading = 'lock';
        r.row.repaint();
        assert.equal(r.icon.text, 'lock');
        assert.equal(r.icon.removeDom, false);
        assert.equal(r.img.removeDom, true);
        assert.equal(r.row.vdom.cn[2].cn[0], r.lead);
        r.row.destroy()
    });

    it('makes the avatar square with leading.square and round again on a reused row', () => {
        let leading = {name: 'Acme', icon: 'business', square: true};
        const r = tileOf({id: 1}, () => ({title: 'x', leading}));
        assert.deepEqual(r.avatar.cls, ['go-avatar', 'go-icon', 'go-avatar-square']);
        leading = {name: 'Acme', blobId: 'abc', square: true};
        r.row.repaint();
        assert.ok(r.img.cls.includes('go-avatar-square'));
        leading = {name: 'Ann', blobId: 'abc'};
        r.row.repaint();
        assert.ok(!r.img.cls.includes('go-avatar-square'));
        leading = {name: 'Ann'};
        r.row.repaint();
        assert.deepEqual(r.avatar.cls, ['go-avatar']);
        r.row.destroy()
    });

    it('shows a subtitle icon with its text', () => {
        const r = tileOf({id: 1}, () => ({title: 'x', subtitle: 'Encrypted', subtitleIcon: 'lock'}));
        assert.equal(r.subIcon.text, 'lock');
        assert.equal(r.subIcon.removeDom, false);
        r.row.destroy()
    });
});
