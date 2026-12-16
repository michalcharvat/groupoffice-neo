// Run from www/views/neo: ../../node_modules/.bin/mocha tests/columnTile.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {columnTile, avatarFromHtml} = await import('../src/list/columnTile.mjs');
const {avatarHtml, escapeHtml, shortDate} = await import('../src/Format.mjs');
const {default: GridPanel}         = await import('../src/grid/GridPanel.mjs');

describe('columnTile(): a phone list tile from grid columns', () => {
    const record = {id: 7, name: 'Ann &amp; Bob', email: 'ann@example.com', modifiedAt: '2025-03-04T10:00:00Z', enabled: true,
                    photoBlobId: 'abc', org: {name: 'Acme'}};

    it('title, subtitle and trailing date; check, action, ⋮ and hidden columns are skipped', () => {
        const columns = [
            {dataField: 'enabled', text: 'Enabled', type: 'check'},
            {dataField: 'sel', text: 'Sel', selection: true},
            {dataField: 'secret', text: 'Secret', hidden: true},
            {dataField: 'modifiedAt', text: 'Modified', type: 'datecolumn'},
            {dataField: 'name', text: 'Name', renderer: ({value}) => `<b>${value}</b>`},
            {dataField: 'org.name', text: 'Organization'},
            {dataField: 'email', text: 'E-mail'},
            GridPanel.actionColumn({icon: 'star', handler() {}}),
            GridPanel.rowMenuColumn()
        ];

        assert.deepEqual(columnTile(columns, record), {title: 'Ann & Bob', subtitle: 'Acme', trailing: shortDate(record.modifiedAt), leading: null})
    });

    it('an empty text column gives way to the next one; columns without header text (icons) are skipped', () => {
        const columns = [
            {dataField: 'id', text: '', renderer: () => '<i class="go-icon">star</i>'},
            {dataField: 'missing', text: 'Missing'},
            {dataField: 'email', text: 'E-mail'}
        ];

        assert.deepEqual(columnTile(columns, record), {title: 'ann@example.com', subtitle: '', trailing: '', leading: null})
    });

    it('an avatar column becomes leading; a throwing renderer falls back to the raw value', () => {
        const columns = [
            {dataField: 'photoBlobId', text: '', renderer: ({record}) => avatarHtml(record.name, ['go-avatar-small'], {blobId: record.photoBlobId})},
            {dataField: 'email', text: 'E-mail', renderer: ({store}) => store.getAt(0)}
        ];

        assert.deepEqual(columnTile(columns, record), {title: 'ann@example.com', subtitle: '', trailing: '',
            leading: {name: 'Ann &amp; Bob', blobId: 'abc', color: null, icon: null}})
    });

    it('text that mentions go-avatar stays text; icons are dropped, an avatar with a name gives both; ISO values are dates', () => {
        const columns = [
            {dataField: 'name', text: 'Name', renderer: () => escapeHtml('Fix go-avatar spacing <img class="go-avatar" src="?blob=%">')},
            {dataField: 'enabled', text: 'Active', renderer: ({value}) => `<i class="go-icon">${value ? 'check' : 'close'}</i>`},
            {dataField: 'due', text: 'Due', renderer: ({value}) => `<span>${value}</span>`},
            {dataField: 'email', text: 'Responsible', renderer: ({record}) => avatarHtml('Ann', []) + ' Ann'}
        ];

        assert.deepEqual(columnTile(columns, {...record, due: '2025-03-05'}), {title: 'Fix go-avatar spacing <img class="go-avatar" src="?blob=%">',
            subtitle: 'Ann', trailing: shortDate('2025-03-05'), leading: {name: 'Ann', blobId: null, color: avatarFromHtml(avatarHtml('Ann')).color, icon: null}})
    });

    it('renders through the grid\'s column instance (its class renderer) with the real row index', () => {
        const instance = {dataField: 'price', renderer({value, rowIndex}) { return `<b>€ ${value.toFixed(2)}</b> #${rowIndex}` }},
              grid     = {columns: {get: field => field === 'price' ? instance : null}},
              store    = {indexOf: () => 3};

        assert.equal(columnTile([{dataField: 'price', text: 'Price', type: 'valutacolumn'}], {price: 5}, {gridContainer: grid, store}).title, '€ 5.00 #3')
    });

    it('avatarFromHtml() reads colour and icon of an avatar without photo', () => {
        assert.deepEqual(avatarFromHtml(avatarHtml('Acme', [], {color: 'ff0000', icon: 'business'})),
            {name: 'Acme', blobId: null, color: '#ff0000', icon: 'business'});
        assert.equal(avatarFromHtml('<b>x</b>'), null)
    })
});
