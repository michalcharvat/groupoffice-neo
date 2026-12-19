// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs'),
      {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs'),
      {default: Dialog}         = await import('../src/systemsettings/Dialog.mjs');

const NAMES = ['ordA', 'ordB', 'ordC', 'ordD', 'ordE'];

/**
 * Registers test modules with a systemSettings card each; a panel resolves after `delay` ms, so cards
 * load in another order than they registered
 * @param {Array[]} defs [name, title, delay]
 */
function registerModules(defs) {
    defs.forEach(([name, title, delay]) => ModuleRegistry.register({
        name, package: 'test', capability: 'go:test:' + name,
        systemSettings: {title, panel: () => new Promise(resolve => setTimeout(() => resolve({default: class {}}), delay))}
    }))
}

/**
 * Runs the dialog's addCards() on a stub and returns the card headers it added
 * @returns {Promise<Object[]>}
 */
async function addedHeaders() {
    const headers = [],
          stub    = {
              itemIds: [],
              cards  : {add: config => { headers.push(config.header); return {items: [{on() {}}]} }}
          };

    await Dialog.prototype.addCards.call(stub);
    return headers.filter(header => header.text !== undefined)
}

describe('Settings cards of modules: A-Z under a separator', () => {
    let user, session, language;

    before(() => { user = client.user; session = client.session; language = Neo.config.goLanguage });
    afterEach(() => {
        client.user = user; client.session = session; Neo.config.goLanguage = language;
        NAMES.forEach(name => ModuleRegistry.unregister(name))
    });

    const as = (core = {}) => {
        client.user    = {id: 9, isAdmin: false};
        client.session = {capabilities: {'go:core:core': core, ...Object.fromEntries(NAMES.map(n => ['go:test:' + n, {mayManage: true}]))}}
    };

    const titles = async () => (await ModuleRegistry.loadSettingsPanels('systemSettings'))
        .filter(entry => NAMES.includes(entry.module.name)).map(entry => entry.title);

    it('sorts by title, not by registration or load order', async () => {
        as();
        registerModules([['ordA', 'Zebra', 0], ['ordB', 'apple', 30], ['ordC', 'Mango', 10]]);
        assert.deepEqual(await titles(), ['apple', 'Mango', 'Zebra'])
    });

    it('sorts Czech titles with Czech rules ("Č" after "C", "Ch" after "H")', async () => {
        as();
        Neo.config.goLanguage = 'cs';
        registerModules([['ordA', 'Chat', 0], ['ordB', 'Hlasování', 0], ['ordC', 'Čas', 0], ['ordD', 'Cena', 0], ['ordE', 'Data', 0]]);
        assert.deepEqual(await titles(), ['Cena', 'Čas', 'Data', 'Hlasování', 'Chat'])
    });

    it('takes GO\'s regional language codes ("pt_br"); equal titles by itemId', async () => {
        as();
        Neo.config.goLanguage = 'pt_br';
        registerModules([['ordB', 'Same', 0], ['ordA', 'Same', 10], ['ordC', 'Ábaco', 0]]);

        const entries = (await ModuleRegistry.loadSettingsPanels('systemSettings')).filter(entry => NAMES.includes(entry.module.name));

        assert.deepEqual(entries.map(entry => entry.module.name), ['ordC', 'ordA', 'ordB'])
    });

    it('has no separator above the first card when the user sees no core card', async () => {
        as();
        registerModules([['ordA', 'Zebra', 0], ['ordB', 'Apple', 0]]);

        const headers = await addedHeaders();

        assert.deepEqual(headers.map(header => header.text), ['Apple', 'Zebra']);
        assert.ok(headers.every(header => !header.cls.includes('go-settings-group-start')))
    });

    it('puts the separator on the first module card, after the core cards', async () => {
        // a group manager: the core "Groups" card, then the modules' cards
        as({mayChangeGroups: true});
        registerModules([['ordA', 'Zebra', 20], ['ordB', 'Apple', 0]]);

        const headers = await addedHeaders(),
              marked  = headers.filter(header => header.cls.includes('go-settings-group-start'));

        assert.deepEqual(headers.map(header => header.text).slice(-2), ['Apple', 'Zebra']);
        assert.equal(marked.length, 1);
        assert.equal(marked[0].text, 'Apple');
        assert.ok(headers.indexOf(marked[0]) > 0, 'core cards come first')
    });

    it('has no separator without module cards', async () => {
        as({mayChangeGroups: true});

        const headers = await addedHeaders();

        assert.ok(headers.length > 0);
        assert.ok(headers.every(header => !header.cls.includes('go-settings-group-start')))
    });
});
