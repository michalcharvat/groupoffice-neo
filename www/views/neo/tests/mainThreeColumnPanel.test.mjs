// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: MainThreeColumnPanel} = await import('../src/modules/ModulePanel.mjs');

const {default: Panel} = await import('../node_modules/neo.mjs/src/container/Base.mjs');

const proto = MainThreeColumnPanel.prototype;

/**
 * A stand-in for a ModulePanel: its panels and the center splitter, with the panel
 * methods on it
 */
function fakePanel(config = {}) {
    const part = (cls = []) => ({
              cls,
              hidden   : false,
              toggleCls(name, on) {
                  this.cls = this.cls.filter(c => c !== name).concat(on ? [name] : [])
              }
          }),
          west           = part(),
          center         = {...part(['go-active']), wrapperStyle: {flex: 'none', width: '42rem'}},
          east           = part(),
          centerSplitter = part(),
          westSplitter   = part(),
          refs           = {west, centerSplitter, westSplitter};

    const panel = {
        ...part(),
        eastHidden  : false,
        regionsChanged: new Set(),
        panels      : {west, center, east},
        centerSplitter,
        windowId    : 'w',
        getReference: name => refs[name] ?? null,
        ...config
    };

    ['setEastHidden', 'setWestHidden', 'setRegionHidden', 'restoreRegionState', 'activatePanel', 'showCenter',
        'closeEastButton', 'openEastButton', 'showWestButton'].forEach(name => panel[name] = proto[name]);
    return panel
}

describe('GO.modules.ModulePanel', () => {
    it('hides the east and its splitter and lets the center flex', () => {
        const panel = fakePanel();

        panel.setEastHidden(true);
        assert.equal(panel.panels.east.hidden, true);
        assert.equal(panel.centerSplitter.hidden, true);
        assert.deepEqual(panel.panels.center.wrapperStyle, {flex: '1 1 0%', width: '42rem'});
    });

    it('gives the center back its fixed width when the east shows again', () => {
        const panel = fakePanel();

        panel.setEastHidden(true);
        panel.setEastHidden(true); // twice must not lose the saved flex
        panel.setEastHidden(false);
        assert.equal(panel.panels.east.hidden, false);
        assert.equal(panel.centerSplitter.hidden, false);
        assert.deepEqual(panel.panels.center.wrapperStyle, {flex: 'none', width: '42rem'});
    });

    it('shows a hidden east when a record activates it', () => {
        const panel = fakePanel();

        panel.setEastHidden(true);
        panel.activatePanel('east');
        assert.equal(panel.eastHidden, false);
        assert.equal(panel.panels.east.hidden, false);
        assert.deepEqual(panel.panels.east.cls, ['go-active']);
    });

    it('starts with a fixed center when the east was hidden from the start', () => {
        const panel = fakePanel({eastHidden: true});

        panel.panels.center.wrapperStyle = {flex: '1 1 0%', width: '50rem'};
        panel.panels.east.hidden         = true;
        panel.activatePanel('east');
        assert.equal(panel.panels.center.wrapperStyle.flex, null); // the CSS default again
    });

    it('keeps a configured center flex when the east starts hidden', () => {
        const panel = fakePanel({eastHidden: true, centerFlex: '0 0 24rem'});

        panel.panels.center.wrapperStyle = {flex: '1 1 0%'};
        panel.panels.east.hidden         = true;
        panel.setEastHidden(false);
        assert.equal(panel.panels.center.wrapperStyle.flex, '0 0 24rem');
    });

    it('goes back to the center card when the active east is hidden (phone)', () => {
        const panel = fakePanel();

        panel.activatePanel('east');
        panel.setEastHidden(true);
        assert.deepEqual(panel.panels.center.cls, ['go-active']);
        assert.deepEqual(panel.panels.east.cls, []);
    });
});

describe('GO.modules.ModulePanel closed west / east (GOUI saveState)', () => {
    let stored, getAddon;

    before(() => {
        const app = Neo.ns('Neo.worker.App', true);

        getAddon     = app.getAddon;
        app.getAddon = async () => ({
            readLocalStorageItem  : async ({key}) => ({value: stored[key] ?? null}),
            updateLocalStorageItem: async ({key, value}) => {stored[key] = value}
        });
    });

    after(() => {
        Neo.worker.App.getAddon = getAddon
    });

    beforeEach(() => {
        stored = {}
    });

    const tick = () => new Promise(resolve => setTimeout(resolve, 0));

    it('"Close details" hides the east, the center flexes, the state is saved', async () => {
        const panel  = fakePanel({stateName: 'notes'}),
              button = panel.closeEastButton();

        assert.equal(button.icon, 'right_panel_close');
        assert.ok(button.cls.includes('go-close-east'));
        button.handler();
        await tick();
        assert.equal(panel.panels.east.hidden, true);
        assert.equal(panel.panels.center.wrapperStyle.flex, '1 1 0%');
        assert.ok(panel.cls.includes('go-east-hidden'), 'shows openEastButton() (CSS)');
        assert.deepEqual(JSON.parse(stored['state-main-3-col-notes-east']), {hidden: true});
    });

    it('"Show details" and an opened record show the east again and save it', async () => {
        const panel = fakePanel({stateName: 'notes'});

        panel.closeEastButton().handler();
        panel.openEastButton().handler();
        await tick();
        assert.equal(panel.panels.east.hidden, false);
        assert.ok(!panel.cls.includes('go-east-hidden'));
        assert.deepEqual(JSON.parse(stored['state-main-3-col-notes-east']), {hidden: false});

        panel.closeEastButton().handler();
        panel.activatePanel('east');
        await tick();
        assert.deepEqual(JSON.parse(stored['state-main-3-col-notes-east']), {hidden: false});
    });

    it('restores a closed sidebar and closed details after a reload', async () => {
        stored['state-main-3-col-notes-west'] = '{"hidden":true}';
        stored['state-main-3-col-notes-east'] = '{"hidden":true}';

        const panel = fakePanel({stateName: 'notes'});

        await panel.restoreRegionState();
        assert.equal(panel.panels.west.hidden, true);
        assert.ok(panel.cls.includes('go-west-hidden'));
        assert.equal(panel.panels.east.hidden, true);

        // the sidebar opened again is saved open
        panel.showWestButton().handler();
        await tick();
        assert.equal(panel.panels.west.hidden, false);
        assert.deepEqual(JSON.parse(stored['state-main-3-col-notes-west']), {hidden: false});
    });

    it('a saved open east does not show the east of a view that starts without it', async () => {
        stored['state-main-3-col-board-east'] = '{"hidden":false}';

        const panel = fakePanel({stateName: 'board', eastHidden: true});

        panel.panels.east.hidden = true;
        await panel.restoreRegionState();
        assert.equal(panel.panels.east.hidden, true);
    });

    it('a record opened while the state loads keeps the east open', async () => {
        stored['state-main-3-col-notes-east'] = '{"hidden":true}';

        const panel = fakePanel({stateName: 'notes'}),
              restore = panel.restoreRegionState();

        panel.activatePanel('east');
        await restore;
        assert.equal(panel.panels.east.hidden, false);
    });

    it('"Show details" on a phone also shows the detail card', () => {
        const panel = fakePanel({stateName: 'notes'});

        panel.closeEastButton().handler();
        panel.openEastButton().handler();
        assert.ok(panel.panels.east.cls.includes('go-active'));
    });

    it('saves nothing without a stateName', async () => {
        fakePanel().closeEastButton().handler();
        await tick();
        assert.deepEqual(stored, {});
    });
});

describe('GO.modules.ModulePanel regions', () => {
    class Detail extends Panel {
        static config = {className: 'Test.RegionDetail', cls: ['test-detail']}
    }
    Neo.setupClass(Detail);

    function build(config, name) {
        class Main extends MainThreeColumnPanel {
            static config = {className: `Test.RegionMain${name}`, stateName: 'test', ...config}

            createEast() {
                return {module: Detail}
            }
        }
        return Neo.create(Neo.setupClass(Main), {appName: 'test'})
    }

    it('adds the region classes to the classes a panel declares', () => {
        const main = build({}, 'Cls');

        assert.deepEqual(main.panels.east.cls.filter(c => c.startsWith('test-') || c.startsWith('go-')), ['test-detail', 'go-east']);
        assert.ok(main.panels.center.cls.includes('go-center') && main.panels.center.cls.includes('go-active'));
        assert.equal(main.items.length, 5);
        assert.equal(main.getReference('centerSplitter').resizeTarget, 'previous');
        assert.equal(main.getReference('centerSplitter').stateId, 'test-center-splitter');
        main.destroy()
    });

    it('leaves out the east and its splitter, the center flexes', () => {
        const main = build({regions: {west: {width: 274, minWidth: 274}, center: {width: 0}, east: false}}, 'NoEast');

        assert.equal(main.items.length, 3);
        assert.equal(main.panels.east, undefined);
        assert.equal(main.getReference('centerSplitter'), null);
        assert.equal(main.panels.west.width, '27.4rem');
        assert.equal(main.panels.west.minWidth, '27.4rem');
        assert.equal(main.panels.center.flex, 1);
        main.destroy()
    });

    it('a fixed east beside a flexing center gets the splitter and its own state id', () => {
        const main     = build({regions: {center: {width: 0}, east: {width: 280, minWidth: 200}}}, 'FixedEast'),
              splitter = main.getReference('centerSplitter');

        assert.equal(splitter.resizeTarget, 'next');
        assert.equal(splitter.stateId, 'test-east-splitter');
        assert.equal(main.panels.east.width, '28rem');
        assert.equal(main.panels.center.wrapperStyle.flex, '1 1 0%');
        assert.equal(main.centerFlex, '1 1 0%');
        main.destroy()
    });

    it('ignores the controls of a region left out', () => {
        const main = build({regions: {west: false, east: false}}, 'NoRegions');

        assert.equal(main.items.length, 1);
        main.activatePanel('east');
        main.activatePanel('west');
        main.setEastHidden(true);
        main.setWestHidden(true);
        assert.equal(main.eastHidden, false);
        assert.ok(main.panels.center.cls.includes('go-active'));
        main.destroy()
    });

    it('finds its regions when a plugin appended an item', () => {
        class Main extends MainThreeColumnPanel {
            static config = {className: 'Test.RegionMainAppended'}

            createItems() {
                super.createItems();
                this.add({ntype: 'component'})
            }
        }
        const main = Neo.create(Neo.setupClass(Main), {appName: 'test'});

        assert.equal(main.items.length, 6);
        assert.ok(main.panels.east.cls.includes('go-east'));
        main.destroy()
    });
});
