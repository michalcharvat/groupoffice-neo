// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {markdownToHtml, addImageSize} = await import('../src/Markdown.mjs');

describe('markdownToHtml() images (GOUI Markdown.styleImage())', () => {
    it('sets the aspect ratio from the size addImageSize() put in the URL', () => {
        const html = markdownToHtml(`![pic](${addImageSize('api/download.php?blob=abc', 640, 480)})`);

        assert.match(html, /<img width="640" height="480" style="max-width: 100%; height: auto; aspect-ratio: 640 \/ 480" src="api\/download\.php\?blob=abc&amp;w=640&amp;h=480"/);
    });

    it('fits an image without a size to the width', () => {
        assert.match(markdownToHtml('![pic](https://example.com/a.png)'), /<img style="max-width: 100%; height: auto" src="https:\/\/example\.com\/a\.png"/);
    });

    it('takes no style from the content', () => {
        const html = markdownToHtml('<img src="a.png?w=1&h=2" style="position:fixed">');

        assert.doesNotMatch(html, /position/);
        assert.match(html, /aspect-ratio: 1 \/ 2/);
    });
});
