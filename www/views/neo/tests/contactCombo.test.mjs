// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {settings}                                    = await import('../../../go/modules/community/addressbook/views/neo/util.mjs'),
      {default: ContactCombo, contactItemHtml}      = await import('../../../go/modules/community/addressbook/views/neo/form/ContactCombo.mjs');

describe('GO.community.addressbook.form.ContactCombo', () => {
    const tick = () => new Promise(resolve => setTimeout(resolve, 0));
    let saved;

    beforeEach(() => {saved = settings.value; settings.value = {sortBy: 'lastName', defaultAddressBookId: 7}});
    afterEach(() => {settings.value = saved});

    const combo = config => Neo.create(ContactCombo, {appName: 'test', ...config});

    it('lists persons the user may write, sorted as the user sorts names', async () => {
        const field = combo();

        assert.equal(field.name, 'contactId');
        // Contact is an AclItemEntity: without addressBookId Contact/get answers notFound
        assert.ok(field.store.properties.includes('addressBookId'));
        assert.deepEqual(field.store.jmapFilter, {permissionLevel: 30, isOrganization: false});
        await tick();
        assert.deepEqual(field.store.jmapSort, [{property: 'lastName', isAscending: true}]);
        assert.deepEqual(field.createValues(field), {isOrganization: false, addressBookId: 7});
        assert.ok(field.settingsReady instanceof Promise);
        field.destroy()
    });

    it('organizations by name, both with null, an address book and the caller jmapFilter on top', async () => {
        const orgs = combo({isOrganization: true, addressBookId: [3], newAddressBookId: 3});
        await tick();
        assert.deepEqual(orgs.store.jmapFilter, {permissionLevel: 30, isOrganization: true, addressBookId: [3]});
        assert.deepEqual(orgs.store.jmapSort, [{property: 'name', isAscending: true}]);
        assert.deepEqual(orgs.createValues(orgs), {isOrganization: true, addressBookId: 3});
        orgs.destroy();

        const both = combo({isOrganization: null, jmapFilter: {permissionLevel: 10}});
        assert.deepEqual(both.store.jmapFilter, {permissionLevel: 10});
        both.destroy()
    });

    it('offers "Create new" through ContactDialog as classic allowNew; createDialog null turns it off', () => {
        const field = combo();
        assert.equal(field.allowNew, true);
        field.destroy();

        const plain = combo({createDialog: null});
        assert.equal(plain.allowNew, null);
        plain.destroy();

        // a caller's explicit allowNew without a dialog still creates nothing from text
        const noDialog = combo({createDialog: null, allowNew: true});
        assert.equal(noDialog.allowNew, null);
        noDialog.destroy()
    });

    it('"Create new" hands the typed name to the dialog once the settings are loaded', async () => {
        const field = combo();
        let got;
        // the core ComboBox.openCreateDialog() opens the dialog: only what ContactCombo forwards matters here
        const proto = Object.getPrototypeOf(Object.getPrototypeOf(field)),
              orig  = proto.openCreateDialog;
        proto.openCreateDialog = async values => { got = values };
        try {
            await field.openCreateDialog({name: 'Alice'});
        } finally {
            proto.openCreateDialog = orig
        }
        assert.deepEqual(got, {name: 'Alice'});
        field.destroy()
    });

    it('setIsOrganization() switches the filter and the sort', async () => {
        const field = combo();
        await tick();
        await field.setIsOrganization(true);
        assert.equal(field.store.jmapFilter.isOrganization, true);
        assert.deepEqual(field.store.jmapSort, [{property: 'name', isAscending: true}]);
        await field.setIsOrganization(null);
        assert.equal(field.store.jmapFilter.isOrganization, undefined);
        field.destroy()
    });

    it('a list row: escaped name as sorted, first e-mail, organizations - address book', () => {
        const html = contactItemHtml({
            name: 'Jan <b>Smit</b>', firstName: 'Jan', lastName: 'Smit<', isOrganization: false,
            emailAddresses: [{email: 'jan@example.com'}, {email: 'x@example.com'}],
            organizations : [{name: 'Acme'}, null, {name: 'B&B'}],
            addressbook   : {name: 'Shared'}
        });

        assert.match(html, /go-principal-name">Smit&lt;, Jan</);
        assert.match(html, /go-principal-description">jan@example\.com</);
        assert.match(html, /go-principal-description">Acme, B&amp;B - Shared</);
        assert.ok(!html.includes('x@example.com'));
        assert.equal((contactItemHtml({name: 'Solo', isOrganization: true}).match(/go-principal-description/g) || []).length, 0)
    });
});
