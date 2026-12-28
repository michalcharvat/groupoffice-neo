// Run from www/views/neo: ../../node_modules/.bin/mocha tests/addressbookUtil.test.mjs
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client} = await import('../src/jmap/Client.mjs');
const {settings, renderName, transformUrl, indexChar} = await import('../../../go/modules/community/addressbook/views/neo/util.mjs');
const {icdOptions} = await import('../../../go/modules/community/addressbook/views/neo/view/icd.mjs');

// FEATURES.md rows: the grid's name column (sort by last name), online profile links, the index letter,
// "start in: remember", the ICD choices of the Business tab
describe('addressbook util', () => {
    const origSet = client.set, origUser = client.user;
    let sets;

    beforeEach(() => {
        sets       = [];
        client.set = async (entity, args) => (sets.push({entity, args}), {});
        client.user = {id: 7}
    });

    afterEach(() => {
        client.set     = origSet;
        client.user    = origUser;
        settings.value = null
    });

    describe('renderName()', () => {
        it('"Last, First Middle" for a person when the user sorts by last name', () => {
            settings.value = {sortBy: 'lastName'};
            assert.equal(renderName({name: 'Jan Petr Novák', firstName: 'Jan', middleName: 'Petr', lastName: 'Novák'}), 'Novák, Jan Petr');
            assert.equal(renderName({name: 'Jan Novák', firstName: 'Jan', lastName: 'Novák'}), 'Novák, Jan')
        });

        it('the plain name for organizations, persons without a last name, or sorting by name', () => {
            settings.value = {sortBy: 'lastName'};
            assert.equal(renderName({name: 'Acme', lastName: 'X', isOrganization: true}), 'Acme');
            assert.equal(renderName({name: 'Jan', firstName: 'Jan'}), 'Jan');

            settings.value = {sortBy: 'name'};
            assert.equal(renderName({name: 'Jan Novák', firstName: 'Jan', lastName: 'Novák'}), 'Jan Novák');
            assert.equal(renderName({}), '')
        })
    });

    it('transformUrl(): a bare user name becomes the profile URL of its network, a full URL stays', () => {
        assert.equal(transformUrl('jan', 'twitter'), 'https://twitter.com/jan');
        assert.equal(transformUrl('jan', 'facebook'), 'https://www.facebook.com/jan');
        assert.equal(transformUrl('jan', 'linkedin'), 'https://linkedin.com/in/jan');
        assert.equal(transformUrl('jan', 'instagram'), 'https://www.instagram.com/jan');
        assert.equal(transformUrl('example.com', 'homepage'), 'http://example.com');
        assert.equal(transformUrl('HTTPS://example.com/x', 'twitter'), 'HTTPS://example.com/x');
        assert.equal(transformUrl(' https://example.com/x ', 'homepage'), 'https://example.com/x')
    });

    it('indexChar(): the upper case first letter without its accent', () => {
        assert.equal(indexChar('čapek'), 'C');
        assert.equal(indexChar('Ábel'), 'A');
        assert.equal(indexChar(''), '');
        assert.equal(indexChar(null), '')
    });

    describe('settings.rememberLast()', () => {
        it('with startIn "remember" stores a newly shown address book once', () => {
            settings.value = {startIn: 'remember', lastAddressBookId: 3};

            settings.rememberLast('5');
            settings.rememberLast(5);

            assert.equal(settings.value.lastAddressBookId, 5);
            assert.deepEqual(sets, [{entity: 'User', args: {update: {7: {addressBookSettings: {lastAddressBookId: 5}}}}}])
        });

        it('stores nothing with another start or for the book already remembered', () => {
            settings.value = {startIn: 'default', lastAddressBookId: 3};
            settings.rememberLast(5);

            settings.value = {startIn: 'remember', lastAddressBookId: 3};
            settings.rememberLast('3');

            assert.deepEqual(sets, [])
        })
    });

    it('settings.load() reads User.addressBookSettings once; sortBy defaults to name', async () => {
        const origGet = client.get, gets = [];

        client.get = async (...args) => (gets.push(args), [{addressBookSettings: {sortBy: 'lastName'}}]);

        try {
            assert.equal(settings.sortBy, 'name');
            await settings.load();
            await settings.load();
            assert.equal(settings.sortBy, 'lastName');
            assert.deepEqual(gets, [['User', [7], ['addressBookSettings']]])
        } finally {
            client.get = origGet
        }
    })
});

describe('addressbook ICD choices (Business tab)', () => {
    const ids = options => options.map(o => o.id);

    it('the country\'s schemes and the international ones, without removed schemes', () => {
        const de = ids(icdOptions('DE'));

        assert.ok(de.includes('0204'), 'DE Leitweg-ID');
        assert.ok(de.includes('9930'), 'DE VAT');
        assert.ok(de.includes('0088'), 'international GLN');
        assert.ok(!de.includes('9958'), 'removed DE Leitweg-ID');
        assert.ok(!de.includes('9929'), 'another country');
    });

    it('no country: only the international schemes', () => {
        assert.deepEqual(ids(icdOptions(null)), ['0060', '0088', '0130', '0199', '0209', '9912', '9913', '9918'])
    });

    it('a saved value of another country, a removed or an unknown scheme stays visible', () => {
        assert.deepEqual(icdOptions('DE', '9929').find(o => o.id === '9929'), {id: '9929', name: 'Czech Republic VAT number'});
        assert.ok(ids(icdOptions('DE', '9958')).includes('9958'));
        assert.deepEqual(icdOptions('DE', '1234').at(-1), {id: '1234', name: '1234'})
    })
});

describe('addressbook custom field types Contact / MultiContact (System settings → Custom fields)', () => {
    let getFieldType;

    before(async () => {
        ({getFieldType} = await import('../src/customfields/fieldTypes.mjs'));
        await import('../../../go/modules/community/addressbook/views/neo/customFieldsAdmin.mjs')
    });

    it('"Show" all / contacts / organizations is saved as isOrganization null / false / true', () => {
        const save = v => {
            const data = {type: 'Contact', options: {isOrganization: v}};
            getFieldType('Contact').beforeSave(data);
            return data.options.isOrganization
        };

        assert.equal(save('all'), null);
        assert.equal(save(0), false);
        assert.equal(save('0'), false);
        assert.equal(save(1), true)
    });

    it('a saved field without isOrganization loads as "All"; a new field keeps its default', () => {
        const old = {id: 5, options: {}}, fresh = {options: {}};

        getFieldType('Contact').beforeLoad(old);
        getFieldType('MultiContact').beforeLoad(fresh);

        assert.equal(old.options.isOrganization, 'all');
        assert.equal('isOrganization' in fresh.options, false)
    });

    it('"Multiple Contacts" drops the information panel options (they are for one contact)', () => {
        const data = {type: 'MultiContact', options: {isOrganization: 'all', showInformationPanel: true, expandByDefault: true, informationPanelTitle: 'X', allowNew: true}};

        getFieldType('Contact').beforeSave(data);

        assert.deepEqual(data.options, {isOrganization: null, allowNew: true});
        assert.equal(getFieldType('MultiContact').hideInNew, true)
    })
});
