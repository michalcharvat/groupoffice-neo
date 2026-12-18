// Run from www/views/neo: ../../node_modules/.bin/mocha ../../go/modules/community/marketplace/views/neo/tests/render.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../../../../../../../views/neo/node_modules/neo.mjs/test/playwright/setup.mjs';
import '../../../../../../../views/neo/node_modules/neo.mjs/src/Neo.mjs';
import '../../../../../../../views/neo/node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {availabilityHtml, dateText, installedHtml, licenseHtml, priceHtml, typeLabel, versionHtml} = await import('../render.mjs');

const DAY = 24 * 60 * 60;

describe('marketplace render: the shared catalogue cells', () => {
    it('type and version: "Collection" / "Module", a version escaped or a neutral "-"', () => {
        assert.equal(typeLabel({type: 'collection'}), 'Collection');
        assert.equal(typeLabel({type: 'module'}), 'Module');
        assert.equal(versionHtml('1.0<b>'), '1.0&lt;b&gt;');
        assert.match(versionHtml(null), /go-neutral|neutral/);
        assert.match(versionHtml(null), />-</);
    });

    it('installed version: "-" when not downloaded, the warning colour with a tooltip when the latest is newer', () => {
        assert.match(installedHtml({installedVersion: null}), />-</);
        assert.equal(installedHtml({installedVersion: '1.2', latestVersion: '1.2'}), '1.2');
        assert.equal(installedHtml({installedVersion: '1.10', latestVersion: '1.9'}), '1.10');

        const outdated = installedHtml({installedVersion: '1.0', latestVersion: '1.0.1'});
        assert.match(outdated, /title="Update available"/);
        assert.match(outdated, /warning/);
    });

    it('price: Free (success), amount with two decimals and currency, "-" without a price', () => {
        assert.match(priceHtml({free: true, price: 5}), /success.*Free/);
        assert.equal(priceHtml({price: 10, currency: 'EUR'}), '10.00 EUR');
        assert.equal(priceHtml({price: '7.5'}), '7.50');
        assert.match(priceHtml({price: null}), />-</);
        assert.match(priceHtml({price: ''}), />-</);
    });

    it('license: expired (danger, with its date), expiring within 30 days (warning), later (neutral), none', () => {
        const now = Math.floor(Date.now() / 1000);

        assert.match(licenseHtml({licenseExpired: true, licenseExpiresAt: now - DAY}), new RegExp(`danger.*License expired — ${dateText(now - DAY).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
        assert.match(licenseHtml({licenseExpired: true}), /danger">License expired</);
        assert.match(licenseHtml({licenseExpiresAt: now + 5 * DAY}), /warning.*Expires/);
        assert.match(licenseHtml({licenseExpiresAt: now + 90 * DAY}), /neutral.*Expires/);
        assert.equal(licenseHtml({}), '');
    });

    it('availability: a chip per published branch, the build version in the tooltip, the running branch bold', () => {
        const html = availabilityHtml({moduleName: 'a', availability: {'26': '1.1', '27': '1.0'}}, ['25', '26', '27'], '26.0');

        assert.equal((html.match(/class="go-status /g) || []).length, 3);
        assert.match(html, /title="25 – |title="No build for Group-Office 25 yet"/);
        assert.match(html, /title="26 – 1.1"><b>/);
        assert.match(html, /title="27 – 1.0"><span/);
        // no published list: the module's own branches
        assert.equal((availabilityHtml({moduleName: 'a', availability: {'26': '1'}}, [], null).match(/class="go-status /g) || []).length, 1);
        // a collection (no module) and a module without branches: "-"
        assert.match(availabilityHtml({availability: {'26': '1'}}, ['26'], '26'), />-</);
        assert.match(availabilityHtml({moduleName: 'a'}, [], null), />-</);
    });

    it('escapes what the server sends', () => {
        assert.doesNotMatch(priceHtml({price: 1, currency: '<i>'}), /<i>/);
        assert.doesNotMatch(availabilityHtml({moduleName: 'a', availability: {'"x': '<b>'}}, [], null), /<b>|"x/);
    });
});
