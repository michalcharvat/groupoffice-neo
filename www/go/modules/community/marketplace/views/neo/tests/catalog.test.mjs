// node --test go/modules/community/marketplace/views/neo/tests/
import assert from 'node:assert/strict';
import test   from 'node:test';
import {buildRows, compareVersions, defaultTargetBranch, filterRows, installedModules, isCurrentBranch, isHttpsUrl,
    moduleActions, readiness, updatable} from '../catalog.mjs';

const response = {
    products  : [
        {id: 1, moduleName: 'a', title: 'A', type: 'module', free: true, release: {version: '1.2.0', changelog: 'x'}},
        {id: 2, moduleName: 'b', title: 'B', type: 'module', owned: true, release: {version: '2.0'}},
        {id: 3, moduleName: 'c', title: 'C', type: 'module', price: 10, logoUrl: 'javascript:alert(1)'},
        {id: 4, moduleName: 'd', title: 'D', type: 'module', free: true, release: {version: '1.0'}, logoUrl: 'https://x/l.png'},
        {id: 5, title: 'Pack', type: 'collection', free: true, modules: ['a', 'd']}
    ],
    downloaded: {a: '1.1.9', d: '1.0'},
    installed : {a: true}
};

test('isHttpsUrl: https only, no quotes or spaces', () => {
    assert.equal(isHttpsUrl('https://example.com/x'), true);
    assert.equal(isHttpsUrl('http://example.com'), false);
    assert.equal(isHttpsUrl('javascript:alert(1)'), false);
    assert.equal(isHttpsUrl('https://a"b'), false);
    assert.equal(isHttpsUrl(null), false);
});

test('compareVersions / isCurrentBranch', () => {
    assert.ok(compareVersions('1.10', '1.9') > 0);
    assert.equal(compareVersions('1.0', '1'), 0);
    assert.ok(compareVersions('1.0.0', '1.0.1') < 0);
    assert.equal(isCurrentBranch('25.0', '25'), true);
    assert.equal(isCurrentBranch('25.0', '2'), false);
    assert.equal(isCurrentBranch(null, '25'), false);
    assert.equal(defaultTargetBranch(['25', '26'], '25.0'), '26');
    assert.equal(defaultTargetBranch(['25'], '25.0'), '25');
});

test('buildRows: states, logo filter, actions for a manager', () => {
    const rows = buildRows(response, true),
          by   = Object.fromEntries(rows.map(r => [r.moduleName || r.title, r]));

    assert.equal(by.a.state, 'update');
    assert.deepEqual(by.a.actions, ['download', 'changelog']);   // installed in GO: no install
    assert.equal(by.b.state, 'ownedNotDownloaded');
    assert.equal(by.c.state, 'buy');
    assert.equal(by.c.logoUrl, null);
    assert.deepEqual(by.c.actions, ['buy']);
    assert.equal(by.d.state, 'installed');
    assert.deepEqual(by.d.actions, ['download', 'install']);    // downloaded, not installed in GO
    assert.equal(by.d.logoUrl, 'https://x/l.png');
    assert.deepEqual(by.Pack.actions, ['downloadCollection']);
});

test('moduleActions: without manage only buy and changelog stay', () => {
    const rows = buildRows(response, false),
          by   = Object.fromEntries(rows.map(r => [r.moduleName || r.title, r]));

    assert.deepEqual(by.a.actions, ['changelog']);
    assert.deepEqual(by.c.actions, ['buy']);
    assert.deepEqual(by.d.actions, []);
    assert.deepEqual(by.Pack.actions, []);
    assert.deepEqual(moduleActions({type: 'collection', state: 'buy'}), ['buy']);
});

test('moduleActions: no Download without a release for the running branch', () => {
    assert.deepEqual(moduleActions({moduleName: 'x', state: 'free', release: null}, {canManage: true}), []);
    assert.deepEqual(moduleActions({moduleName: 'x', state: 'free', release: {version: '1.0.0'}}, {canManage: true}), ['download']);
});

test('filterRows, updatable, installedModules, readiness', () => {
    const rows = buildRows(response, true);

    assert.deepEqual(filterRows(rows, {ownedOnly: true}).map(r => r.id), ['1', '2', '4']);
    assert.deepEqual(filterRows(rows, {type: 'collection'}).map(r => r.id), ['5']);
    assert.deepEqual(updatable(rows), [{module: 'a', version: '1.2.0'}]);

    const mods = installedModules(rows);
    assert.deepEqual(mods.map(m => m.moduleName), ['a', 'd']);

    mods[0].availability = {26: '1.3'};
    const r = readiness(mods, '26');
    assert.equal(r.ready, 1);
    assert.equal(r.total, 2);
    assert.deepEqual(r.rows.map(row => row.title), ['D', 'A']); // missing first
});
