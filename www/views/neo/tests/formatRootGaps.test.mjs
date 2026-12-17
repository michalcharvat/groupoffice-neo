// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// Format.mjs and Markdown.mjs behaviour no other test asserted (coverage card C01).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}                                  = await import('../src/jmap/Client.mjs'),
      {fileSize, formatUserDateTime, sanitizeHtml, userFormat} = await import('../src/Format.mjs'),
      {contentToHtml}                                    = await import('../src/Markdown.mjs');

describe('sanitizeHtml(): entity-encoded scripts in URLs', () => {
    it('drops a link whose href is "javascript:" written with hex, decimal or named entities', () => {
        ['javascript&#x3a;alert(1)', 'javascript&#X3A alert(1)', 'java&#x09;script&#58;alert(1)', 'javascript&colon;alert(1)']
            .forEach(href => assert.equal(sanitizeHtml(`<a href="${href}">x</a>`), '<a>x</a>', href))
    });

    it('decodes an entity-encoded safe URL and keeps it', () => {
        assert.equal(sanitizeHtml('<a href="https&#x3a;//example.com/?a=1&amp;b=2">x</a>'),
            '<a href="https://example.com/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">x</a>')
    });

    it('an invalid code point does not throw and does not let a script through', () => {
        assert.equal(sanitizeHtml('<a href="javascript&#x110000;:x">x</a>'), '<a>x</a>')
    });
});

describe('formatUserDateTime(): weekday and seconds of an instant in a time zone', () => {
    it('takes the weekday and the seconds of the zone\'s wall time, not of the browser\'s', () => {
        const {dateFormat, timeFormat} = userFormat;

        userFormat.dateFormat = 'D d-m-Y';
        userFormat.timeFormat = 'H:i:s';

        try {
            // Monday 20:00:07 UTC is Tuesday 04:00:07 in Singapore
            assert.equal(formatUserDateTime('2026-06-15T20:00:07Z', 'Asia/Singapore'), 'Tue 16-06-2026 04:00:07');
            assert.equal(formatUserDateTime('2026-06-15T20:00:07Z', 'America/New_York'), 'Mon 15-06-2026 16:00:07')
        } finally {
            Object.assign(userFormat, {dateFormat, timeFormat})
        }
    });
});

describe('fileSize() (GOUI Format.fileSize)', () => {
    it('shows bytes without decimals and larger sizes with two, up to TB', () => {
        assert.equal(fileSize(0), '');
        assert.equal(fileSize(null), '');
        assert.equal(fileSize(512), '512 B');
        assert.equal(fileSize(1536), '1.50 kB');
        assert.equal(fileSize(5 * 1024 * 1024), '5.00 MB');
        assert.equal(fileSize(3 * 1024 ** 5), '3072.00 TB')
    });
});

describe('contentToHtml() (notes, comments: HTML or Markdown content)', () => {
    it('renders Markdown sanitised, so raw HTML in it cannot run a script', () => {
        const html = contentToHtml('**bold** <img src=x onerror="alert(1)">', 'markdown');

        assert.match(html, /<strong>bold<\/strong>/);
        assert.doesNotMatch(html, /onerror/)
    });

    it('returns HTML content as it is, with pasted images pointing at their blob instead of a dead object URL', () => {
        const blobId = 'a'.repeat(40);

        assert.equal(contentToHtml('<p>x</p>'), '<p>x</p>');
        assert.equal(contentToHtml(null), '');
        assert.equal(contentToHtml(`<img data-blob-id="${blobId}" src="blob:http://go/1">`),
            `<img src="${client.apiUrl}download.php?blob=${blobId}" data-blob-id="${blobId}">`)
    });
});
