// Run from www/views/neo: ../../node_modules/.bin/mocha tests/swipeActions.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: SwipeItem} = await import('../src/list/SwipeItem.mjs');

const leading  = [{text: 'Flag', icon: 'flag', fullSwipe: true}, {text: 'Read'}],
      trailing = [{text: 'Archive', fullSwipe: true}, {text: 'Delete', confirmText: 'Delete?'}, {text: 'More'}];

describe('GO.list.SwipeItem swipe painting', () => {
    const paint = (state) => {
              const row = Neo.create(SwipeItem, {});
              row.swipe = {leading, trailing, ...state};
              const [lead, trail, front] = row.vdom.cn,
                    widths = panel => panel.cn.map(b => b.style.width);
              const result = {front: front.style.transform, lead: lead.style.width, trail: trail.style.width,
                  leadButtons: widths(lead), trailButtons: widths(trail), texts: trail.cn.map(b => b.cn[1].text),
                  refs: trail.cn.map(b => b.data.swipeAction)};
              row.destroy();
              return result
          };

    it('shares the revealed width between the buttons of the side', () => {
        const r = paint({offset: -120});
        assert.equal(r.front, 'translateX(-120px)');
        assert.equal(r.trail, '120px');
        assert.equal(r.lead, '0px');
        assert.deepEqual(r.trailButtons, ['40px', '40px', '40px']);
        assert.deepEqual(r.refs, ['trailing:0', 'trailing:1', 'trailing:2'])
    });

    it('gives an armed full swipe all of it to the edge action', () => {
        assert.deepEqual(paint({offset: -300, armed: true}).trailButtons, ['300px', '0px', '0px']);
        assert.deepEqual(paint({offset: 200, armed: true}).leadButtons, ['200px', '0px'])
    });

    it('widens a confirming action and shows its confirmText', () => {
        const r = paint({offset: -240, confirming: 'trailing:1'});
        assert.deepEqual(r.trailButtons, ['0px', '240px', '0px']);
        assert.deepEqual(r.texts, ['Archive', 'Delete?', 'More'])
    });

    it('keeps the button nodes when only the offset changes', () => {
        const row = Neo.create(SwipeItem, {});
        row.swipe = {leading, trailing, offset: -10};
        const node = row.vdom.cn[1].cn[1];
        row.swipe = {leading, trailing, offset: -90};
        assert.equal(row.vdom.cn[1].cn[1], node);
        row.destroy()
    });

    it('takes text and icon from the record when they are functions, none without a record', () => {
        const read = [{text: r => r.seen ? 'Unread' : 'Read', icon: r => r.seen ? 'mark_email_unread' : 'mark_email_read'}],
              texts = record => {
                  const row = Neo.create(SwipeItem, {record});
                  row.swipe = {leading: [], trailing: read, offset: -80};
                  const button = row.vdom.cn[1].cn[0],
                        result = [button.cn[0].text, button.cn[1].text, !!button.cn[0].removeDom];
                  row.destroy();
                  return result
              };

        assert.deepEqual(texts({seen: true}), ['mark_email_unread', 'Unread', false]);
        assert.deepEqual(texts({seen: false}), ['mark_email_read', 'Read', false]);
        assert.deepEqual(texts(null), ['', '', true])
    });
});
