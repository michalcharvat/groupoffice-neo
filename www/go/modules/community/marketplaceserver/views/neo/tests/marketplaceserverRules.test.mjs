import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ACTIVITY_TYPES, amountText, customerName, customerStatus, isRetired, isZip, labelOf, parseBranches,
    PRODUCT_TYPES, releaseTitle, webhookUrl} from '../marketplaceserverRules.mjs';

const t = s => '«' + s + '»';

test('labels: known codes translated, unknown ones as stored', () => {
    assert.equal(labelOf(PRODUCT_TYPES, 'collection', t), '«Collection»');
    assert.equal(labelOf(ACTIVITY_TYPES, 'subscription_canceled', t), '«Subscription canceled»');
    assert.equal(labelOf(ACTIVITY_TYPES, 'other', t), 'other');
    assert.equal(labelOf(ACTIVITY_TYPES, null, t), '');
});

test('customer status: enabled wins, then verified = disabled, else pending', () => {
    assert.deepEqual(customerStatus({enabled: true, verifiedAt: null}), {text: 'Active', tone: 'success'});
    assert.deepEqual(customerStatus({enabled: false, verifiedAt: '2026-01-01'}), {text: 'Disabled', tone: 'danger'});
    assert.deepEqual(customerStatus({enabled: false}), {text: 'Pending verification', tone: 'warning'});
});

test('customer name: company, display name, #id', () => {
    assert.equal(customerName({id: 3, companyName: 'ACME', displayName: 'Ann'}), 'ACME');
    assert.equal(customerName({id: 3, companyName: '', displayName: 'Ann'}), 'Ann');
    assert.equal(customerName({id: 3}), '#3');
    assert.equal(customerName(null), '-');
});

test('branches: trimmed, no empties, no duplicates, 6.8 is not swallowed by 16.8.1', () => {
    assert.deepEqual(parseBranches(' 6.8, 25,,26 ,6.8'), ['6.8', '25', '26']);
    assert.deepEqual(parseBranches('16.8.1,6.8'), ['16.8.1', '6.8']);
    assert.deepEqual(parseBranches(null), []);
});

test('release title', () => {
    assert.equal(releaseTitle('Release', {}), 'Release');
    assert.equal(releaseTitle('Release', {branch: '6.8', module: 'Tours', version: '1.0'}), 'Release: [6.8] Tours 1.0');
    assert.equal(releaseTitle('Release', {version: '2'}), 'Release: 2');
});

test('retired after the end of the available day', () => {
    const day = '2026-12-10';
    assert.equal(isRetired(day, new Date('2026-12-10T12:00:00')), false);
    assert.equal(isRetired(day + 'T00:00:00+00:00', new Date('2026-12-11T00:00:01')), true);
    assert.equal(isRetired(null, new Date()), false);
});

test('amount in cents', () => {
    assert.equal(amountText(1999, 'EUR'), '19.99 EUR');
    assert.equal(amountText(0, null), '0.00 ');
    assert.equal(amountText(null, 'EUR'), '');
});

test('webhook URL keeps the subdirectory', () => {
    assert.equal(webhookUrl('https://x.test/go'), 'https://x.test/go/api/page.php/community/marketplaceserver/paymentWebhook/stripe');
    assert.equal(webhookUrl('https://x.test/'), 'https://x.test/api/page.php/community/marketplaceserver/paymentWebhook/stripe');
});

test('zip detection by name or type', () => {
    assert.equal(isZip({name: 'Tours-1.0.ZIP'}), true);
    assert.equal(isZip({name: 'x', type: 'application/x-zip-compressed'}), true);
    assert.equal(isZip({name: 'x.tar.gz', type: 'application/gzip'}), false);
});
