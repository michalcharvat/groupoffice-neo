// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const base = '../../../go/modules/community/maildomains/views/neo/',
      {default: AutoExpungeField} = await import(base + 'form/AutoExpungeField.mjs'),
      {default: MailboxTable}     = await import(base + 'view/MailboxTable.mjs'),
      {default: AliasTable}       = await import(base + 'view/AliasTable.mjs'),
      {default: DomainTable}      = await import(base + 'view/DomainTable.mjs'),
      {default: SystemSettingsPanel} = await import(base + 'view/SystemSettingsPanel.mjs'),
      {default: SettingsPanel}    = await import('../src/systemsettings/Panel.mjs');

describe('maildomains module components', () => {
    it('SystemSettingsPanel: a core systemsettings Panel over the maildomains settings, field settings.mailHost', () => {
        const panel = Neo.create(SystemSettingsPanel, {appName: 'test'}),
              names = [];

        (function walk(items) { (items || []).forEach(i => { i.name && names.push(i.name); walk(i.items) }) })(panel.items);

        assert.ok(panel instanceof SettingsPanel);
        assert.equal(panel.modulePackage, 'community');
        assert.equal(panel.moduleName, 'maildomains');
        assert.deepEqual(names, ['settings.mailHost']);
        panel.destroy()
    });

    it('AutoExpungeField: "<days>d" / "0" ↔ switch and days', () => {
        assert.deepEqual(AutoExpungeField.toFields('14d'), {enabled: true, days: 14});
        assert.deepEqual(AutoExpungeField.toFields('0'), {enabled: false, days: 30});
        assert.deepEqual(AutoExpungeField.toFields(null), {enabled: true, days: 30});
        assert.equal(AutoExpungeField.toValue({enabled: true, days: '7'}), '7d');
        assert.equal(AutoExpungeField.toValue({enabled: true, days: null}), '30d');
        assert.equal(AutoExpungeField.toValue({enabled: false, days: 7}), '0')
    });

    it('MailboxTable / AliasTable / DomainTable: state id, the ⋮ column of the detail grids', () => {
        [[MailboxTable, 'maildomains-mailboxes', true],
         [AliasTable, 'maildomains-aliases', true],
         [DomainTable, 'maildomains-table', false]].forEach(([cls, stateId, rowMenu]) => {
            assert.equal(cls.config.stateId, stateId);
            assert.equal(cls.config.notifyLoadError, true);
            assert.equal(cls.config.columns.some(c => c.dataField === 'rowMenu'), rowMenu)
        });

        const alias = AliasTable.config.columns.find(c => c.dataField === 'address');
        assert.equal(alias.renderer({value: '@example.com'}), '*@example.com')
    });
});
