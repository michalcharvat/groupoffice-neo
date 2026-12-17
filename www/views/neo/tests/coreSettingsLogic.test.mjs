// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// The logic of the core settings (card C05, docs/neo-test-coverage.md): what the screens show and send, apart
// from the e2e specs systemSettingsCore, systemSettingsLists and myAccountSettings.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {runTime}                 = await import('../src/cron/SystemSettingsCronGrid.mjs'),
      {default: CronGrid}       = await import('../src/cron/SystemSettingsCronGrid.mjs'),
      {default: ClientsField}   = await import('../src/usersettings/AuthorizedClientsField.mjs'),
      auth                      = await import('../src/systemsettings/authServerFields.mjs'),
      {entityTitle, moduleTitle} = await import('../src/systemsettings/moduleTitles.mjs'),
      {default: ClientDialog}   = await import('../src/oauth/ClientDialog.mjs'),
      {userFormat}              = await import('../src/Format.mjs'),
      {default: SettingsPanel}  = await import('../src/systemsettings/Panel.mjs');

describe('Manage system tasks (GO.cron.SystemSettingsCronGrid)', () => {
    it('shows run times of the legacy jobs as user date and time, nothing for "never"', () => {
        const before = {...userFormat};

        Object.assign(userFormat, {dateFormat: 'd-m-Y', timeFormat: 'G:i'});
        assert.equal(runTime(0), '');
        assert.equal(runTime(-1), '');
        assert.match(runTime(1700000000), /\d{2}-\d{2}-2023 \d{1,2}:\d{2}/);
        // the module schedules send their times as text
        assert.equal(runTime('-'), '');
        assert.equal(runTime(null), '');
        assert.equal(runTime('2026-12-17 10:00'), '2026-12-17 10:00');
        Object.assign(userFormat, before)
    });

    it('lists the jobs by name with decoded text, a module schedule as sent; the store\'s warning on top', () => {
        const grid = Neo.create(CronGrid, {appName: 'test'}),
              table = grid.getReference('table');

        grid.applyStore({
            feedback: "The main cron job doesn't appear to be running",
            results : [
                {id: 2, name: 'b &amp; c', job: 'GO\\Job', error: '&lt;x&gt;', active: '1'},
                {id: 'new:5', name: 'a &amp; schedule', expression: '0 0 * * *', active: 0}
            ]
        });

        assert.deepEqual(table.records.map(r => r.name), ['a &amp; schedule', 'b & c']);
        assert.equal(table.records[1].error, '<x>');
        assert.equal(grid.getReference('feedback').hidden, false);
        assert.equal(grid.getReference('feedback').text, "The main cron job doesn't appear to be running");
        // only legacy jobs can be deleted: the module registers its schedules again
        assert.equal(grid.mayDelete(table.records[0]), false);
        assert.equal(grid.mayDelete(table.records[1]), true);

        // Enabled column: 1/'1'/true Yes, else No, a text as is
        const render = grid.columns.find(c => c.field === 'active').render;

        assert.deepEqual([1, '1', true, 0, '0', false, 'Paused'].map(active => render({active})),
            ['Yes', 'Yes', 'Yes', 'No', 'No', 'No', 'Paused']);

        grid.applyStore({results: []});
        assert.equal(grid.getReference('feedback').hidden, true);
        grid.destroy()
    });

    it('a long error is cut to 20 characters, the whole text in its tooltip', () => {
        const grid = Neo.create(CronGrid, {appName: 'test'}),
              vdom = grid.columns.find(c => c.field === 'error').vdom;

        assert.deepEqual(vdom({error: ''}), []);
        assert.deepEqual(vdom({error: 'short'}), [{tag: 'span', title: 'short', text: 'short'}]);
        assert.equal(vdom({error: 'x'.repeat(25)})[0].text, 'x'.repeat(20) + '…');
        assert.equal(vdom({error: 'x'.repeat(25)})[0].title, 'x'.repeat(25));
        grid.destroy()
    })
});

describe('My account → Authorized clients (GO.usersettings.AuthorizedClientsField)', () => {
    const clients = {
        7: {ip: '10.0.0.7', platform: 'Linux', name: 'Firefox', lastSeen: '2026-12-01T10:00:00Z', status: 'allowed'},
        9: {ip: '10.0.0.9', platform: 'iOS', name: 'Safari', lastSeen: '2026-12-17T10:00:00Z', status: 'new'}
    };

    it('lists the clients last seen first and sends only the changed statuses', () => {
        const field = Neo.create(ClientsField, {appName: 'test'});

        field.applyValue(clients, true);
        assert.deepEqual(field.getRows().map(row => String(row.getSubmitValue().id)), ['9', '7']);
        assert.deepEqual(field.toPatch('clients'), {});

        // a status changed in its row
        field.getRows()[0].down({name: 'status'}).value = 'denied';
        assert.deepEqual(field.toPatch('clients'), {'clients/9/status': 'denied'});
        field.destroy()
    });

    it('"Logout all" empties the list, sent as an empty map (every session ends)', () => {
        const field = Neo.create(ClientsField, {appName: 'test'});
        let changes = 0;

        field.applyValue(clients, true);
        field.on('change', () => changes++);
        field.logoutAll();
        assert.equal(field.getRows().filter(row => row.down({name: 'status'})).length, 0);
        assert.deepEqual(field.toPatch('clients'), {clients: {}});
        assert.equal(changes > 0, true);
        field.destroy()
    })
});

describe('Server fields of the authenticator modules (systemsettings/authServerFields)', () => {
    it('"None" encryption goes to the server as null', () => {
        const data = {imapEncryption: '', smtpEncryption: 'tls'};

        auth.encryptionToServer(data, ['imapEncryption', 'smtpEncryption', 'missing']);
        assert.deepEqual(data, {imapEncryption: null, smtpEncryption: 'tls'})
    });

    it('a typed domain becomes a lower-case chip, blank text none', () => {
        const domains = auth.domains();

        assert.deepEqual(domains.textInputToValue('  Example.COM '), {name: 'example.com'});
        assert.equal(domains.textInputToValue('  '), null);
        assert.equal(domains.chipRenderer({name: 'example.com'}), 'example.com');
        assert.equal(domains.chipRenderer(null), '')
    });

    it('a number field starts at 0 in whole steps; a password field is not filled in by the browser', () => {
        assert.equal(auth.number('port', 'Port').minValue, 0);
        assert.equal(auth.number('port', 'Port', {minValue: 1}).minValue, 1);
        assert.equal(auth.password('pw', 'Password').autoComplete, 'new-password');
        assert.deepEqual(auth.check('ssl', 'SSL'), {module: auth.check('x', 'y').module, name: 'ssl', valueLabel: 'SSL'});
        assert.deepEqual(auth.hint('x').cls, ['go-field-hint'])
    })
});

describe('Module and entity titles (systemsettings/moduleTitles, Default permissions)', () => {
    it('a module without its own "name" translation shows its name', () => {
        assert.equal(moduleTitle({package: 'community', name: 'no-such-module-xyz'}), 'no-such-module-xyz')
    });

    it('an entity name becomes words, only the first capital kept', () => {
        assert.equal(entityTitle('NoteBook', {package: 'community', name: 'no-such-module-xyz'}), 'Note book');
        assert.equal(entityTitle('AddressBook', {name: 'no-such-module-xyz'}), 'Address book')
    })
});

describe('Oauth 2.0 client (GO.oauth.ClientDialog)', () => {
    it('one redirect URI is sent as a string, more as a list', () => {
        const dialog = Neo.create(ClientDialog, {appName: 'test'}),
              field  = dialog.form.down({name: 'redirectUri'});

        field.value = ['https://a.example/cb'];
        assert.equal(field.getSubmitValue(), 'https://a.example/cb');
        field.value = ['https://a.example/cb', 'https://b.example/cb'];
        assert.deepEqual(field.getSubmitValue(), ['https://a.example/cb', 'https://b.example/cb']);
        field.value = [];
        assert.equal(field.getSubmitValue(), '');
        dialog.destroy()
    });

    it('the secret: only for a confidential client, required unless it has one already', () => {
        const dialog = Neo.create(ClientDialog, {appName: 'test'}),
              secret = dialog.getReference('secret');

        dialog.syncSecret(true);
        assert.deepEqual([secret.disabled, secret.required], [false, true]);
        dialog.syncSecret(false);
        assert.equal(secret.disabled, true);

        // a saved confidential client keeps its secret when the field stays empty
        dialog.entityId = 5;
        dialog.loadedConfidential = true;
        dialog.syncSecret(true);
        assert.deepEqual([secret.disabled, secret.required], [false, false]);
        dialog.destroy()
    })
});

describe('Settings locked in config.php (GO.systemsettings.Panel)', () => {
    it('disables the locked settings and shows the note, only when one of its fields is locked', async () => {
        const note   = {hidden: true},
              fields = [{name: 'settings.smtpHost', disabled: false}, {name: 'settings.smtpPort', disabled: false}],
              panel  = {getFields: async () => fields, getReference: () => note};

        await SettingsPanel.prototype.onSettingsLoad.call(panel, {settings: {readOnlyKeys: ['smtpHost', 'license']}});
        assert.deepEqual(fields.map(f => f.disabled), [true, false]);
        assert.equal(note.hidden, false);

        note.hidden = true;
        await SettingsPanel.prototype.onSettingsLoad.call(panel, {settings: {readOnlyKeys: ['license']}});
        assert.equal(note.hidden, true)
    });

    it('a card that did not load saves nothing (it would create a Module) and reports it', async () => {
        const events = [],
              panel  = {currentId: null, fire: (name, data) => events.push([name, data.error.message]), submit: () => assert.fail('submitted')};

        assert.equal(await SettingsPanel.prototype.save.call(panel), false);
        assert.deepEqual(events, [['saveerror', 'Not found']])
    })
});

describe('SMTP account dialog (GO.smtp.AccountDialog)', () => {
    it('opens for a new account with the ExtJS defaults, "None" encryption goes to the server as null', async () => {
        const {default: AccountDialog} = await import('../src/smtp/AccountDialog.mjs'),
              // threw in construct() before (its form did not exist yet): no SMTP account could be added or edited
              dialog = Neo.create(AccountDialog, {appName: 'test', values: {module: {package: 'core', name: 'core'}}}),
              load   = {data: {encryption: null}},
              save   = {data: {encryption: ''}};

        assert.deepEqual(dialog.values, {port: 587, encryption: 'tls', verifyCertificate: true, maxMessagesPerMinute: 0,
            module: {package: 'core', name: 'core'}});

        dialog.form.fire('beforeload', load);
        dialog.form.fire('beforesave', save);
        assert.equal(load.data.encryption, '');
        assert.equal(save.data.encryption, null);
        dialog.destroy()
    })
});

describe('System settings → Notifications (GO.systemsettings.NotificationsPanel)', () => {
    it('"None" is saved as null, a chosen encryption as it is, other settings untouched', async () => {
        const {default: NotificationsPanel} = await import('../src/systemsettings/NotificationsPanel.mjs'),
              save = settings => (NotificationsPanel.prototype.onBeforeSave({data: {settings}}), settings);

        assert.deepEqual(save({smtpEncryption: '', smtpHost: 'x'}), {smtpEncryption: null, smtpHost: 'x'});
        assert.deepEqual(save({smtpEncryption: 'tls'}), {smtpEncryption: 'tls'});
        assert.deepEqual(save({smtpHost: 'x'}), {smtpHost: 'x'})
    })
});

describe('Options with the id \'\' ("None", "Automatic") of the settings combos (GO.form.LocalCombo)', () => {
    it('a loaded \'\' shows its option and is not a change; null stays empty', async () => {
        const {default: LocalCombo} = await import('../src/form/LocalCombo.mjs'),
              combo = Neo.create(LocalCombo, {appName: 'test', name: 'encryption', displayField: 'name', valueField: 'id', value: 'tls',
                  store: {keyProperty: 'id', data: [{id: 'tls', name: 'TLS'}, {id: '', name: 'None'}]}});

        combo.reset('');
        assert.equal(combo.inputValue, 'None');
        assert.equal(combo.isDirty, false);
        assert.equal(combo.cls.includes('neo-is-dirty'), false);
        assert.equal(combo.getSubmitValue(), null);
        combo.reset(null);
        assert.equal(combo.value, null);
        combo.destroy()
    })
});
