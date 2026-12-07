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
          centerSplitter = part();

    const panel = {
        eastHidden  : false,
        panels      : {west, center, east},
        centerSplitter,
        getReference: name => name === 'centerSplitter' ? centerSplitter : null,
        ...config
    };

    ['setEastHidden', 'activatePanel', 'showCenter'].forEach(name => panel[name] = proto[name]);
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
