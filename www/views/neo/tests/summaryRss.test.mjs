// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {parseFeed}    = await import('../../../modules/summary/views/neo/rss.mjs'),
      {webLink}      = await import('../../../modules/summary/views/neo/view/RssFeedGrid.mjs'),
      {decodeRecord} = await import('../../../modules/zpushadmin/views/neo/view/DeviceDetail.mjs');

// the App worker has no DOMParser: summary's News portlet reads the feeds the server fetched with rss.mjs
describe('summary parseFeed()', () => {
    it('reads RSS 2.0 items: CDATA, entities, date, author and description', () => {
        const {title, items} = parseFeed(`<?xml version="1.0"?><rss version="2.0"><channel><title>Feed &amp; news</title>
            <item><title><![CDATA[First <b>item</b>]]></title><link>https://example.com/1</link>
              <pubDate>Tue, 10 Jun 2025 04:00:00 GMT</pubDate><author>a@example.com (Ann)</author>
              <description>&lt;p&gt;Text &#233;&#x20AC;&lt;/p&gt;</description></item>
            <item><title>Second</title><dc:creator>Bob</dc:creator><dc:date>2025-06-11T10:00:00Z</dc:date></item>
            </channel></rss>`);

        assert.equal(title, 'Feed & news');
        assert.equal(items.length, 2);
        assert.equal(items[0].title, 'First <b>item</b>');
        assert.equal(items[0].link, 'https://example.com/1');
        assert.equal(items[0].date.toISOString(), '2025-06-10T04:00:00.000Z');
        assert.equal(items[0].author, 'a@example.com (Ann)');
        // HTML stays HTML for sanitizeHtml(); character references are decoded
        assert.equal(items[0].description, '<p>Text é€</p>');
        assert.equal(items[1].author, 'Bob');
        assert.equal(items[1].date.toISOString(), '2025-06-11T10:00:00.000Z');
        assert.equal(items[1].link, null);
        assert.equal(items[1].description, '')
    });

    it('reads Atom entries: the alternate link, the author\'s name, summary and updated', () => {
        const {title, items} = parseFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom feed</title>
            <entry><title>Entry</title><link rel="self" href="https://example.com/self"/>
              <link rel="alternate" href='https://example.com/a?x=1&amp;y=2'/>
              <author><name>Carol</name></author><updated>2025-01-02T03:04:05Z</updated><summary>Short</summary></entry>
            <entry><title>Only link</title><link href="https://example.com/b"/><content>Long</content></entry></feed>`);

        assert.equal(title, 'Atom feed');
        assert.equal(items[0].link, 'https://example.com/a?x=1&y=2');
        assert.equal(items[0].author, 'Carol');
        assert.equal(items[0].description, 'Short');
        assert.equal(items[0].date.toISOString(), '2025-01-02T03:04:05.000Z');
        assert.equal(items[1].link, 'https://example.com/b');
        assert.equal(items[1].description, 'Long')
    });

    it('an unreadable date is no date, an empty or broken feed has no items', () => {
        assert.equal(parseFeed('<rss><channel><item><title>x</title><pubDate>someday</pubDate></item></channel></rss>').items[0].date, null);
        assert.deepEqual(parseFeed(''), {title: null, items: []});
        assert.deepEqual(parseFeed('<html>not a feed</html>').items, [])
    });

    it('an invalid character reference is dropped, an unknown entity kept', () => {
        assert.equal(parseFeed('<rss><item><title>a&#0;b &foo; &lt;</title></item></rss>').items[0].title, 'ab &foo; <')
    });
});

// RssFeedGrid opens a feed item's link on a double click: only web addresses (a feed's "javascript:" link must not run)
describe('summary webLink()', () => {
    it('keeps http and https links, trimmed, and refuses other schemes', () => {
        assert.equal(webLink(' https://example.com/x '), 'https://example.com/x');
        assert.equal(webLink('HTTP://example.com'), 'HTTP://example.com');
        assert.equal(webLink('javascript:alert(1)'), null);
        assert.equal(webLink('data:text/html,x'), null);
        assert.equal(webLink(null), null)
    });
});

// zpushadmin: the legacy store and display send HTML entities; the grid and the detail show plain text, the errors
// text stays as the server sent it (brToText() turns its <br> into lines)
describe('zpushadmin decodeRecord()', () => {
    it('decodes the entities of every text but deviceErrors and keeps other values', () => {
        assert.deepEqual(decodeRecord({device_id: 'a&amp;b', comment: '&lt;x&gt; &quot;y&quot;', deviceErrors: 'a &amp; b<br />', can_connect: true, id: 3}),
            {device_id: 'a&b', comment: '<x> "y"', deviceErrors: 'a &amp; b<br />', can_connect: true, id: 3});
        assert.deepEqual(decodeRecord(null), {})
    });
});
