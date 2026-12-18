// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}  = await import('../src/jmap/Client.mjs'),
      {default: StartPage, newInstanceId} = await import('../../../modules/summary/views/neo/view/StartPage.mjs'),
      {default: Portlet} = await import('../../../modules/summary/views/neo/view/Portlet.mjs');

const SP = StartPage.prototype;

describe('GO.legacy.summary.StartPage: several instances of a portlet type', () => {
    const single   = {id: 'portlet-note', title: 'Notes'},
          multiple = {id: 'portlet-due', title: 'Due jobs', multiple: true, settings: {limit: 10}};
    let stored, getAddon, session, page;

    // a start page without components: two plain columns, the registry stubbed
    const fakePage = () => {
        const columns = [0, 1].map(() => ({
            items: [],
            add(cfg) { this.items.push(cfg) },
            insert(i, cfg) { this.items.splice(i, 0, cfg) }
        }));
        return {
            windowId: 1,
            columns,
            available: new Map([[single.id, single], [multiple.id, multiple]]),
            portletConfig: SP.portletConfig,
            activeIds: SP.activeIds,
            saveState: SP.saveState,
            menu: null,
            getReference() { return {set menu(m) { page.menu = m }} },
            updateAddMenu: SP.updateAddMenu
        }
    };

    before(() => {
        const app = Neo.ns('Neo.worker.App', true);
        getAddon  = app.getAddon;
        session   = client.session;
        client.session = null;
        app.getAddon = async () => ({
            readLocalStorageItem  : async ({key}) => ({value: stored[key] ?? null}),
            updateLocalStorageItem: async ({key, value}) => {stored[key] = value}
        })
    });

    after(() => {
        Neo.worker.App.getAddon = getAddon;
        client.session = session
    });

    beforeEach(() => {
        stored = {};
        page   = fakePage()
    });

    it('newInstanceId() gives a new id per call, prefixed by the type', () => {
        const a = newInstanceId('portlet-due'), b = newInstanceId('portlet-due');
        assert.match(a, /^portlet-due-/);
        assert.notEqual(a, b)
    });

    it('load() restores each instance with its id and settings, old {id, col} entries and unknown types', async () => {
        stored['state-summary-active-portlets'] = JSON.stringify({portlets: [
            {id: 'portlet-note', col: 0},
            {id: 'portlet-due-a', col: 1, portletType: 'portlet-due', settings: {vesselId: 1}},
            {id: 'portlet-due-b', col: 1, portletType: 'portlet-due', settings: {vesselId: 2}},
            {id: 'portlet-gone', col: 0}
        ]});
        await SP.load.call(page);

        assert.deepEqual(page.columns.map(c => c.items.map(i => [i.portlet.id, i.instanceId, i.settings])), [
            [['portlet-note', 'portlet-note', null]],
            [['portlet-due', 'portlet-due-a', {vesselId: 1}], ['portlet-due', 'portlet-due-b', {vesselId: 2}]]
        ])
    });

    it('"Add" keeps a multiple type listed while it is on the page, a single one not', () => {
        page.columns[0].add(SP.portletConfig.call(page, single));
        page.columns[0].add(SP.portletConfig.call(page, multiple));
        SP.updateAddMenu.call(page);
        assert.deepEqual(page.menu.map(m => m.text), ['Due jobs'])
    });

    it('addPortlet() of a multiple type twice gives two instances with own ids, saved with type and settings', async () => {
        SP.addPortlet.call(page, multiple);
        SP.addPortlet.call(page, multiple);
        const [a, b] = page.columns[0].items;
        assert.notEqual(a.instanceId, b.instanceId);

        a.settings = {vesselId: 5};
        SP.saveState.call(page);
        await new Promise(r => setTimeout(r, 10));
        assert.deepEqual(JSON.parse(stored['state-summary-active-portlets']).portlets, [
            {id: a.instanceId, col: 0, portletType: 'portlet-due', settings: {vesselId: 5}},
            {id: b.instanceId, col: 0, portletType: 'portlet-due'}
        ])
    });
});

describe('GO.legacy.summary.Portlet settings hook', () => {
    const fake = (editSettings, settings = {vesselId: 1}) => ({
        portlet   : {id: 'portlet-due', title: 'Due jobs', settings: {limit: 10, vesselId: null}, editSettings},
        instanceId: 'portlet-due-a',
        settings,
        saved     : 0,
        titled    : 0,
        view      : {settings: null},
        startPage : {saveState() { this.owner.saved++ }},
        updateTitle() { this.titled++ },
        get mergedSettings() { return Object.getOwnPropertyDescriptor(Portlet.prototype, 'mergedSettings').get.call(this) }
    });

    it('passes the merged settings, saves the answer and hands the view the merged result', async () => {
        let asked;
        const p = fake(async args => (asked = args, {vesselId: 3}));
        p.startPage.owner = p;

        await Portlet.prototype.editSettings.call(p);
        assert.deepEqual(asked.settings, {limit: 10, vesselId: 1});
        assert.equal(asked.instanceId, 'portlet-due-a');
        assert.deepEqual(p.settings, {vesselId: 3});
        assert.deepEqual(p.view.settings, {limit: 10, vesselId: 3});
        assert.equal(p.saved, 1);
        assert.equal(p.titled, 1)
    });

    it('a cancelled dialog changes and saves nothing', async () => {
        const p = fake(async () => null);
        p.startPage.owner = p;

        await Portlet.prototype.editSettings.call(p);
        assert.deepEqual(p.settings, {vesselId: 1});
        assert.equal(p.saved, 0);
        assert.equal(p.view.settings, null)
    });

    it('updateTitle() shows instanceTitle(settings), escaped, and the plain title when it fails', async () => {
        const html = {};
        const p = {
            portlet: {title: 'Due jobs', icon: 'build', settings: {}, instanceTitle: async s => `Due jobs: ${s.name}`},
            settings: {name: '<b>Ship</b>'},
            titleRequest: 0,
            getReference: () => html,
            get mergedSettings() { return {...this.portlet.settings, ...this.settings} }
        };
        await Portlet.prototype.updateTitle.call(p);
        assert.match(html.html, /Due jobs: &lt;b&gt;Ship&lt;\/b&gt;/);

        p.portlet.instanceTitle = async () => { throw new Error('gone') };
        await Portlet.prototype.updateTitle.call(p);
        assert.match(html.html, /<span>Due jobs<\/span>/)
    });

    it('an older, slower title lookup does not overwrite a newer one', async () => {
        const html = {}, wait = ms => new Promise(r => setTimeout(r, ms));
        const p = {
            portlet: {title: 'Due jobs', settings: {}, instanceTitle: async s => (await wait(s.ms), s.name)},
            settings: {name: 'old', ms: 30},
            titleRequest: 0,
            getReference: () => html,
            get mergedSettings() { return {...this.portlet.settings, ...this.settings} }
        };
        const first = Portlet.prototype.updateTitle.call(p);
        p.settings.name = 'new'; p.settings.ms = 0;
        await Promise.all([first, Portlet.prototype.updateTitle.call(p)]);
        assert.match(html.html, /<span>new<\/span>/)
    });
});
