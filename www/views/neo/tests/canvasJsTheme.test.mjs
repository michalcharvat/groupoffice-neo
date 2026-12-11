// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// The CanvasJS theme of a chart: Neo.component.wrapper.CanvasJS maps the Neo theme, the main thread addon picks
// light2 / dark2 of neo-theme-go from body.dark and redraws when it changes.
import assert from 'node:assert/strict';
import {JSDOM} from '../../../node_modules/jsdom/lib/api.js';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Wrapper} = await import('../src/component/wrapper/CanvasJS.mjs');
// The main thread addon imports DomAccess and DomEvents: their namespaces hold the App worker's remote proxies
// (set aside while they load), and they listen on the document and the window when created (a jsdom one).
const proxies    = {DomAccess: Neo.main?.DomAccess, DomEvents: Neo.main?.DomEvents},
      bootWindow = new JSDOM('').window,
      hadWindow  = 'window' in globalThis,
      hadDoc     = 'document' in globalThis;
Object.keys(proxies).forEach(name => delete Neo.main?.[name]);
hadDoc || (globalThis.document = bootWindow.document);
hadWindow || (globalThis.window = bootWindow);
const {default: Addon} = await import('../src/main/addon/CanvasJS.mjs');
hadWindow || delete globalThis.window;
hadDoc    || delete globalThis.document;
Object.entries(proxies).forEach(([name, proxy]) => proxy ? (Neo.main[name] = proxy) : delete Neo.main[name]);

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

/**
 * @summary The wrapper's resolveTheme() for a Neo theme, with the default themeMap.
 * @param {String|null} theme
 * @param {Object|null} [chartConfig]
 * @returns {String|Object|null}
 */
function wrapperTheme(theme, chartConfig = null) {
    const wrapper = Neo.create(Wrapper, {appName: 'test', chartConfig});
    wrapper.getTheme = () => theme;

    try {
        return wrapper.resolveTheme()
    } finally {
        wrapper.destroy()
    }
}

describe('CanvasJS theme (Neo.component.wrapper.CanvasJS, main/addon/CanvasJS)', () => {
    const saved = {};
    let doc;

    beforeEach(() => {
        const {window} = new JSDOM('<body class="system"></body>');
        doc = window.document;

        Object.entries({document: doc, MutationObserver: window.MutationObserver, cancelAnimationFrame: () => {}}).forEach(([name, value]) => {
            saved[name] = Object.getOwnPropertyDescriptor(globalThis, name);
            globalThis[name] = value
        })
    });

    afterEach(() => {
        Object.entries(saved).forEach(([name, descriptor]) => {
            descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]
        })
    });

    it('maps neo-theme-go to light2 / dark2 picked by body.dark, keeps the other themes', () => {
        assert.deepEqual(wrapperTheme('neo-theme-go'), {dark: 'dark2', darkClass: 'dark', light: 'light2'});
        assert.equal(wrapperTheme('neo-theme-dark'), 'dark2');
        assert.equal(wrapperTheme('neo-theme-neo-light'), 'light2');
        assert.equal(wrapperTheme('neo-theme-unknown'), null)
    });

    it('resolves the theme from body.dark', () => {
        const theme = wrapperTheme('neo-theme-go');

        assert.equal(Addon.prototype.resolveTheme(theme), 'light2');
        doc.body.classList.add('dark');
        assert.equal(Addon.prototype.resolveTheme(theme), 'dark2');
        assert.equal(Addon.prototype.resolveTheme('light1'), 'light1')
    });

    it('redraws the following charts when body.dark changes, leaves fixed themes and removed charts alone', async () => {
        const renders = [],
              chart   = name => ({options: {theme: 'light2'}, render() {renders.push(name)}, destroy() {}}),
              addon   = {
                  resolveTheme: Addon.prototype.resolveTheme,
                  removeChart : Addon.prototype.removeChart,
                  unwatchTheme: Addon.prototype.unwatchTheme,
                  themeObserver: null,
                  tokens : {},
                  dataMap: {},
                  charts : {
                      go   : {chart: chart('go'), theme: wrapperTheme('neo-theme-go'), follow: true},
                      fixed: {chart: chart('fixed'), theme: 'light2', follow: false}
                  }
              };

        Addon.prototype.watchTheme.call(addon);
        const observer = addon.themeObserver;
        Addon.prototype.watchTheme.call(addon); // a second chart reuses the observer
        assert.equal(addon.themeObserver, observer);

        doc.body.classList.add('dark');         // user setting "dark", or the OS with "system"
        await tick();
        assert.deepEqual(renders, ['go']);
        assert.equal(addon.charts.go.chart.options.theme, 'dark2');
        assert.equal(addon.charts.fixed.chart.options.theme, 'light2');

        doc.body.classList.add('compact');      // another class: no redraw
        await tick();
        assert.deepEqual(renders, ['go']);

        Addon.prototype.destroy.call(addon, {id: 'go'}); // a destroyed chart is not drawn again
        assert.equal(addon.charts.go, undefined);
        doc.body.classList.remove('dark');
        await tick();
        assert.deepEqual(renders, ['go']);
        assert.equal(addon.themeObserver, null) // no chart follows body.dark any more
    });

    it('keeps a theme the caller set (chartConfig, updateChart, setProperty) on create and on a colour scheme switch', async () => {
        doc.body.innerHTML = '<div id="c1"></div><div id="c2"></div><div id="c3"></div>';
        doc.body.classList.add('dark');

        const saved2 = {CanvasJS: globalThis.CanvasJS, ResizeObserver: globalThis.ResizeObserver},
              go     = wrapperTheme('neo-theme-go'),
              addon  = {
                  resolveTheme  : Addon.prototype.resolveTheme,
                  removeChart   : Addon.prototype.removeChart,
                  watchTheme    : Addon.prototype.watchTheme,
                  unwatchTheme  : Addon.prototype.unwatchTheme,
                  setCallerTheme: Addon.prototype.setCallerTheme,
                  loadFiles     : async () => {},
                  themeObserver : null,
                  tokens : {},
                  dataMap: {},
                  charts : {}
              },
              theme  = id => addon.charts[id].chart.options.theme,
              toggle = async () => {doc.body.classList.toggle('dark'); await tick()};

        globalThis.CanvasJS       = {Chart: class {constructor(host, options) {this.options = options} render() {} destroy() {}}};
        globalThis.ResizeObserver = class {observe() {} disconnect() {}};

        try {
            // chartConfig.theme, and an updateChart() change buffered while CanvasJS loads
            await Addon.prototype.create.call(addon, {id: 'c1', options: {theme: 'light1'}, theme: go});
            addon.loadFiles = async () => Addon.prototype.updateData.call(addon, {id: 'c3', data: [], changes: {theme: 'light1'}});
            await Addon.prototype.create.call(addon, {id: 'c3', options: {}, theme: go});
            addon.loadFiles = async () => {};
            await Addon.prototype.create.call(addon, {id: 'c2', options: {}, theme: go});
            assert.deepEqual([theme('c1'), theme('c2'), theme('c3')], ['light1', 'dark2', 'light1']);

            await toggle(); // light
            assert.deepEqual([theme('c1'), theme('c2'), theme('c3')], ['light1', 'light2', 'light1']);

            // updateChart() on a drawn chart: no chart follows any more, the observer goes
            Addon.prototype.updateData.call(addon, {id: 'c2', data: [], changes: {theme: 'light1'}});
            assert.equal(addon.themeObserver, null);
            await toggle(); // dark
            assert.equal(theme('c2'), 'light1');

            // removed again: the mapped theme, followed
            Addon.prototype.updateData.call(addon, {id: 'c2', data: [], changes: {theme: null}});
            assert.equal(theme('c2'), 'dark2');
            await toggle(); // light
            assert.equal(theme('c2'), 'light2');

            Addon.prototype.setProperty.call(addon, {id: 'c2', path: 'theme', value: 'dark1'});
            assert.equal(addon.themeObserver, null);
            await toggle(); // dark
            assert.equal(theme('c2'), 'dark1')
        } finally {
            addon.themeObserver?.disconnect();
            Object.entries(saved2).forEach(([name, value]) => value ? (globalThis[name] = value) : delete globalThis[name])
        }
    })
});

describe('CanvasJS export (exportChart)', () => {
    it('downloads the drawn chart with png / Chart by default, answers false without a drawn chart', async () => {
        const calls = [],
              chart = {exportChart: options => calls.push(options)},
              addon = {charts: {c1: {chart, drawn: true}, c2: {chart}}};

        assert.equal(Addon.prototype.exportChart.call(addon, {id: 'c1'}), true);
        assert.equal(Addon.prototype.exportChart.call(addon, {id: 'c1', format: 'jpg', fileName: 'Wind'}), true);
        assert.equal(Addon.prototype.exportChart.call(addon, {id: 'gone'}), false);
        assert.equal(Addon.prototype.exportChart.call(addon, {id: 'c2'}), false); // created, not drawn yet
        assert.deepEqual(calls, [{format: 'png', fileName: 'Chart'}, {format: 'jpg', fileName: 'Wind'}]);

        const wrapper = Neo.create(Wrapper, {appName: 'test'});

        try {
            assert.equal(await wrapper.exportChart(), false) // not created yet
        } finally {
            wrapper.destroy()
        }
    })
});
