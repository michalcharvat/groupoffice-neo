// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.detail.HistoryDetailDialog and historyCells: what a history (LogEntry) row and its changes dialog show
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});
globalThis.location ??= {href: 'http://localhost/views/neo/'};

const {default: HistoryDetailDialog}   = await import('../src/detail/HistoryDetailDialog.mjs'),
      {escapeHtml, formatUserDateTime}  = await import('../src/Format.mjs'),
      {creatorHtml, changesHtml}        = await import('../src/detail/historyCells.mjs');

describe('GO.detail.HistoryDetailDialog', () => {
    let win, getComponent;

    beforeEach(() => {
        getComponent = Neo.getComponent;
        Neo.getComponent = id => Neo.manager.Component.get(id)
    });
    afterEach(() => {
        win?.destroy();
        win = null;
        Neo.getComponent = getComponent
    });

    const open = logEntry => {
              win = Neo.create(HistoryDetailDialog, {appName: 'test', logEntry});
              return win
          },
          body = () => win.items.flatMap(c => c.items || []).find(c => c.cls?.includes('go-history-detail-body')).html;

    it('an update lists each property with its old and new value, escaped, under the entry\'s description', () => {
        open({action: 'update', description: 'Note <x>', createdAt: '2026-12-01T10:00:00Z',
            changes: JSON.stringify({name: ['New <b>', 'Old'], content: ['text', null], flag: [true, false]})});

        assert.equal(win.title, 'Note <x>', 'the title is a text config, neo escapes it');
        assert.match(body(), /<th>Name<\/th><th>Old<\/th><th>New<\/th>/);
        assert.match(body(), /<tr><td>name<\/td><td>Old<\/td><td>New &lt;b&gt;<\/td><\/tr>/);
        // no old value: null in italics, not an empty cell
        assert.match(body(), /<tr><td>content<\/td><td><i>null<\/i><\/td><td>text<\/td><\/tr>/);
        assert.match(body(), /<tr><td>flag<\/td><td>false<\/td><td>true<\/td><\/tr>/)
    });

    it('a create lists the values, objects as key: value lines, dates in the user\'s format', () => {
        open({action: 'create', createdAt: '2026-12-01T10:00:00Z',
            changes: JSON.stringify({start: '2026-12-02T08:30:00Z', address: {city: 'Brno', zip: null}})});

        assert.equal(win.title, 'History', 'without a description');
        assert.doesNotMatch(body(), /<table/);
        assert.doesNotMatch(body(), /2026-12-02T08:30/, 'an ISO date is formatted');
        assert.ok(body().includes(`<b>start:</b> ${escapeHtml(formatUserDateTime('2026-12-02T08:30:00Z'))}<`), 'the start in the user\'s date format');
        assert.match(body(), /<b>address:<\/b> city: Brno<br>zip: <i>null<\/i>/)
    });

    it('says "No changes" for none, and shows the parse error of broken JSON instead of throwing', () => {
        open({action: 'update', createdAt: '2026-12-01T10:00:00Z', changes: null});
        assert.match(body(), /class="go-empty">No changes</);
        win.destroy();

        open({action: 'update', changes: '{broken'});
        assert.match(body(), /^<div class="go-empty">[^<]*JSON[^<]*<\/div>$/)
    });
});

describe('history cells', () => {
    it('the creator: the name, "Unknown user" only for an entry without createdBy', () => {
        assert.match(creatorHtml({creator: {name: 'Ann <b>'}, createdBy: 1}), /<span>Ann &lt;b&gt;<\/span>/);
        assert.match(creatorHtml({createdBy: null}), /<span>Unknown user<\/span>/);
        // a deleted user: createdBy set, no creator: no name, no false "Unknown user"
        assert.match(creatorHtml({createdBy: 5}), /<span><\/span><\/span>$/)
    });

    it('the changes icon only when the entry has changes', () => {
        assert.match(changesHtml('{"a":1}'), /go-history-changes" title="Show changes">note</);
        assert.equal(changesHtml(null), '')
    });
});
