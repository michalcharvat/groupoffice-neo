// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// src/main/chartJsOptions.mjs: GO.chart.BasicChart's {type, labels, series} as a Chart.js config, the CanvasJS
// formatters as Chart.js tool tip callbacks, colours from GO's tokens
import assert from 'node:assert/strict';
import {clearHoverOutside, htmlToText, resolveConfig, themeConfig, toChartJsConfig, toggleSeries} from '../src/main/chartJsOptions.mjs';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: BasicChart} = await import('../src/chart/BasicChart.mjs');
const {default: ChartJs}    = await import('../src/component/wrapper/ChartJs.mjs');

const ctx    = {locale: 'en-US', timeZone: 'UTC'},
      tokens = {text: '#111', line: '#ccc', background: '#fff', palette: ['#a00', '#0a0', '#00a']};

/**
 * @summary A Chart.js tool tip item of a bar chart.
 * @param {Object} config Chart.js config
 * @param {Number} datasetIndex
 * @param {Number} dataIndex
 * @returns {Object}
 */
function item(config, datasetIndex, dataIndex) {
    const dataset = config.data.datasets[datasetIndex];
    return {dataset, datasetIndex, dataIndex, raw: dataset.data[dataIndex], label: config.data.labels[dataIndex], chart: {data: config.data}}
}

describe('chartJsOptions (GO.chart.BasicChart)', () => {
    it('maps the types: stackedBar stacks both axes, pie has no axes, an unknown type throws', () => {
        const bar     = toChartJsConfig({type: 'bar', labels: ['a'], series: [{name: 'S', values: [1]}]}),
              stacked = toChartJsConfig({type: 'stackedBar'}),
              line    = toChartJsConfig({type: 'line'}),
              pie     = toChartJsConfig({type: 'pie'}),
              donut   = toChartJsConfig({type: 'doughnut'});

        assert.deepEqual([bar.type, stacked.type, line.type, pie.type, donut.type], ['bar', 'bar', 'line', 'pie', 'doughnut']);
        assert.equal(bar.options.scales.x.stacked, false);
        assert.equal(stacked.options.scales.x.stacked, true);
        assert.equal(stacked.options.scales.y.stacked, true);
        assert.equal(pie.options.scales, undefined);
        assert.deepEqual(bar.data, {labels: ['a'], datasets: [{label: 'S', data: [1]}]});
        assert.throws(() => toChartJsConfig({type: 'radar'}), /unknown type radar/);
    });

    it('maps legend, a shared tool tip, the click and a series colour', () => {
        const config = toChartJsConfig({type: 'bar', legend: false, click: true, tooltip: {formatter: 'number', shared: true},
            series: [{name: 'S', values: [1], color: '#123'}]});

        assert.equal(config.options.plugins.legend.display, false);
        // classic: legend below the chart, 13px; axis labels 11px
        assert.deepEqual(toChartJsConfig({type: 'pie'}).options.plugins.legend, {display: true, position: 'bottom', labels: {font: {size: 13}}});
        assert.deepEqual(config.options.scales.x.ticks, {font: {size: 11}});
        assert.deepEqual(themeConfig(structuredClone(config), tokens).options.scales.y.ticks, {font: {size: 11}, color: '#111'});
        assert.deepEqual(config.options.plugins.tooltip, {formatter: {formatter: 'number'}, mode: 'index', intersect: false});
        // shared is the tool tip's only: a click hits one bar
        assert.equal(config.options.interaction, undefined);
        assert.equal(config.options.onClick, 'event');
        assert.equal(config.data.datasets[0].color, '#123');
        // a pie's tool tip is never shared
        assert.equal(toChartJsConfig({type: 'pie', tooltip: {formatter: 'number', shared: true}}).options.plugins.tooltip.mode, undefined);
    });

    it('maps the chart title and the axis titles in the classic font sizes, coloured from the tokens', () => {
        const bar  = toChartJsConfig({type: 'bar', title: 'Activity', axisXTitle: 'Date', axisYTitle: 'Heartbeats'}),
              none = toChartJsConfig({type: 'bar'}),
              pie  = toChartJsConfig({type: 'pie', title: 'Share', axisXTitle: 'ignored'});

        assert.deepEqual(bar.options.plugins.title, {display: true, text: 'Activity', font: {size: 16}});
        assert.deepEqual(bar.options.scales.x.title, {display: true, text: 'Date', font: {size: 13}});
        assert.deepEqual(bar.options.scales.y.title, {display: true, text: 'Heartbeats', font: {size: 13}});
        assert.equal(none.options.plugins.title, undefined);
        assert.equal(none.options.scales.x.title, undefined);
        assert.equal(pie.options.plugins.title.text, 'Share');
        assert.equal(pie.options.scales, undefined);
        themeConfig(bar, tokens);
        assert.equal(bar.options.scales.x.title.color, '#111');
        assert.equal(bar.options.plugins.title.color, '#111');
        // Chart.js' own `title: true` is left alone
        assert.equal(themeConfig({type: 'bar', options: {plugins: {title: true}}}, tokens).options.plugins.title, true);
    });

    it('maps the padding around the chart: none by default, a number or the sides', () => {
        assert.equal(toChartJsConfig({type: 'bar'}).options.layout, undefined);
        assert.deepEqual(toChartJsConfig({type: 'bar', padding: 20}).options.layout, {padding: 20});
        assert.deepEqual(toChartJsConfig({type: 'pie', padding: {top: 4, left: 8}}).options.layout, {padding: {top: 4, left: 8}});
    });

    it('reuses the CanvasJS template formatter: header as title, one line per series, as text', () => {
        const config   = toChartJsConfig({type: 'stackedBar', labels: ['Mon & Tue'], series: [{name: 'Mail <b>', values: [1234.5]}],
                  tooltip: {formatter: 'template', header: '<strong>{label}</strong>', template: '{name}: {y:number}'}}),
              resolved = resolveConfig(config, ctx),
              {title, label} = resolved.options.plugins.tooltip.callbacks;

        assert.deepEqual(title([item(config, 0, 0)]), ['Mon & Tue']);
        assert.deepEqual(label(item(config, 0, 0)), ['Mail <b>: 1,234.5']);
        // the JSON config is left alone
        assert.deepEqual(config.options.plugins.tooltip, {formatter: {formatter: 'template', header: '<strong>{label}</strong>', template: '{name}: {y:number}'}});
    });

    it('reuses the number formatter, no title without a header', () => {
        const config = toChartJsConfig({type: 'line', labels: ['x'], series: [{name: 'S', values: [0.256]}],
                  tooltip: {formatter: 'number', style: 'percent'}}),
              {title, label} = resolveConfig(config, ctx).options.plugins.tooltip.callbacks;

        assert.equal(title([item(config, 0, 0)]), '');
        assert.deepEqual(label(item(config, 0, 0)), ['26%']);
    });

    it('sends a click as {seriesIndex, index, label}, nothing for a click beside the bars', () => {
        const sent   = [],
              config = toChartJsConfig({type: 'bar', labels: ['a', 'b'], click: true}),
              {onClick} = resolveConfig(config, {...ctx, emit: (name, data) => sent.push([name, data])}).options;

        onClick({}, [{datasetIndex: 1, index: 1}], {data: config.data});
        onClick({}, [], {data: config.data});
        assert.deepEqual(sent, [['click', {seriesIndex: 1, index: 1, label: 'b'}]]);
    });

    it('a legend click takes down the tool tip, then hides or shows the series (pie: the slice); hidden series stay out of the tool tip', () => {
        const calls = [],
              chart = {
                  visible: [true, false],
                  tooltip: {setActiveElements: (active, pos) => calls.push(['tooltip', active])},
                  isDatasetVisible: i => chart.visible[i],
                  getDataVisibility: i => i !== 3,
                  hide: i => calls.push(['hide', i]),
                  show: i => calls.push(['show', i]),
                  toggleDataVisibility: i => calls.push(['toggleData', i]),
                  update: () => calls.push(['update'])
              },
              legend = {chart},
              bar = {datasetIndex: 0}, line = {datasetIndex: 1};

        toggleSeries({}, bar, legend);
        toggleSeries({}, line, legend);
        toggleSeries({}, {index: 2}, legend);
        assert.deepEqual(calls, [['tooltip', []], ['hide', 0], ['tooltip', []], ['show', 1], ['tooltip', []], ['toggleData', 2], ['update']]);
        assert.deepEqual([bar.hidden, line.hidden], [true, false]);

        const {legend: legendOptions, tooltip} = resolveConfig(toChartJsConfig({type: 'bar', legend: false}), ctx).options.plugins;

        assert.equal(legendOptions.onClick, toggleSeries);
        assert.equal(legendOptions.display, false);
        assert.deepEqual([0, 1].map(datasetIndex => tooltip.filter({chart, datasetIndex, dataIndex: 0})), [true, false]);
        // a pie slice hidden in the legend (its dataset stays visible)
        assert.equal(tooltip.filter({chart, datasetIndex: 0, dataIndex: 3}), false);

        // plugins switched off stay off
        const off = config => resolveConfig({type: 'bar', options: config}, ctx).options.plugins;
        assert.equal(off({plugins: false}), false);
        assert.deepEqual(off({plugins: {legend: false, tooltip: false}}), {legend: false, tooltip: false});
    });

    it('drops the hover of a pointer move outside the chart area (legend, titles, padding), keeps it inside', () => {
        const chart = {active: [{datasetIndex: 0, index: 0}], getActiveElements: () => chart.active, setActiveElements: a => chart.active = a},
              move  = (type, inChartArea) => {
                  const args = {event: {type}, inChartArea};
                  clearHoverOutside.beforeEvent(chart, args);
                  return args.changed
              };

        assert.equal(move('mousemove', true), undefined);
        assert.equal(chart.active.length, 1);
        // a click on the legend leaves Chart.js' own handling alone
        assert.equal(move('click', false), undefined);
        assert.equal(chart.active.length, 1);
        assert.equal(move('mousemove', false), true);
        assert.deepEqual(chart.active, []);
        assert.equal(move('mousemove', false), undefined);

        assert.deepEqual(resolveConfig(toChartJsConfig({type: 'pie'}), ctx).plugins, [clearHoverOutside]);
    });

    it('colours series from the palette in turn, a pie per slice, text and lines from the tokens', () => {
        const bar = themeConfig(toChartJsConfig({type: 'bar', series: [{name: 'a'}, {name: 'b', color: '#123'}, {name: 'c'}, {name: 'd'}]}), tokens),
              pie = themeConfig(toChartJsConfig({type: 'pie', labels: ['x', 'y', 'z', 'w'], series: [{name: 'p', values: [1, 2, 3, 4]}]}), tokens);

        assert.deepEqual(bar.data.datasets.map(d => d.backgroundColor), ['#a00', '#123', '#00a', '#a00']);
        assert.equal(bar.data.datasets[0].color, undefined);
        assert.equal(bar.options.scales.y.ticks.color, '#111');
        assert.equal(bar.options.scales.x.grid.color, '#ccc');
        assert.equal(bar.options.color, '#111');
        assert.deepEqual(pie.data.datasets[0].backgroundColor, ['#a00', '#0a0', '#00a', '#a00']);
        assert.equal(pie.data.datasets[0].borderColor, '#fff');
    });

    it('formats the axis labels with a formatter of the registry: y the value, a category x its label', () => {
        const config = toChartJsConfig({type: 'bar', labels: ['Jan'], axisYFormat: {formatter: 'template', template: '{value:number} €'},
                  axisXFormat: {formatter: 'template', template: '<b>{label}</b>!'}}),
              {x, y} = resolveConfig(config, ctx).options.scales;

        assert.equal(y.ticks.callback.call({type: 'linear', getLabelForValue: v => String(v)}, 12500), '12,500 €');
        assert.equal(x.ticks.callback.call({type: 'category', getLabelForValue: () => 'Jan'}, 0), 'Jan!');
        assert.equal(y.ticks.formatter, undefined);
        // the JSON config is left alone; no format, no callback; pie has no axes
        assert.deepEqual(config.options.scales.y.ticks.formatter, {formatter: 'template', template: '{value:number} €'});
        assert.equal(resolveConfig(toChartJsConfig({type: 'bar'}), ctx).options.scales.y.ticks.callback, undefined);
        assert.equal(toChartJsConfig({type: 'pie', axisYFormat: 'number'}).options.scales, undefined);
    });

    it('mixes a line into a stacked bar chart: unstacked, drawn on top; pie ignores the series type', () => {
        const config = toChartJsConfig({type: 'stackedBar', labels: ['a', 'b'], series: [{name: 'A', values: [1, 2]},
                  {name: 'B', values: [3, 4]}, {name: 'Paid', values: [2, 5], type: 'line'}]}),
              [a, b, paid] = config.data.datasets;

        assert.equal(config.type, 'bar');
        assert.equal(a.type, undefined);
        assert.equal(b.type, undefined);
        assert.deepEqual({type: paid.type, stack: paid.stack, order: paid.order}, {type: 'line', stack: 'line2', order: -1});
        const lineWithBar = toChartJsConfig({type: 'line', series: [{name: 'B', type: 'bar'}]});

        // bars in a line chart are drawn below the lines
        assert.deepEqual(lineWithBar.data.datasets[0], {label: 'B', data: [], type: 'bar', order: 1});
        assert.equal(lineWithBar.options.plugins.legend.labels.sort, 'series');
        assert.equal(lineWithBar.options.scales.x.offset, true);
        assert.equal(toChartJsConfig({type: 'line'}).options.scales.x.offset, undefined);
        assert.equal(toChartJsConfig({type: 'pie', series: [{name: 'P', type: 'line'}]}).data.datasets[0].type, undefined);
        // legend and tool tip keep the series order, not the drawing order
        const {legend, tooltip} = resolveConfig(config, ctx).options.plugins,
              items = [{datasetIndex: 2}, {datasetIndex: 0}, {datasetIndex: 1}];

        assert.deepEqual([...items].sort(legend.labels.sort).map(i => i.datasetIndex), [0, 1, 2]);
        assert.deepEqual([...items].sort(tooltip.itemSort).map(i => i.datasetIndex), [0, 1, 2]);
        assert.equal(legend.labels.font.size, 13);
        assert.equal(resolveConfig(toChartJsConfig({type: 'bar'}), ctx).options.plugins.legend.labels.sort, undefined);
        // a Chart.js config of its own with an order keeps Chart.js' sorting
        assert.equal(resolveConfig({type: 'bar', data: {datasets: [{order: 10}, {order: 0}]}, options: {plugins: {legend: {}}}}, ctx).options.plugins.legend.labels?.sort, undefined);
    });

    it('hatches a series: every bar, or only those below zero with a plain legend colour', () => {
        const pattern = color => 'hatch(' + color + ')',
              config  = themeConfig(toChartJsConfig({type: 'bar', series: [{name: 'All', values: [1], hatch: true},
                  {name: 'Neg', values: [5, -2], color: ['#111', '#222'], hatch: 'negative'}, {name: 'Plain', values: [1]}]}), tokens, pattern),
              [all, neg, plain] = config.data.datasets,
              data = (raw, dataIndex) => ({type: 'data', raw, dataIndex});

        assert.equal(all.backgroundColor(data(1, 0)), 'hatch(#a00)');
        assert.equal(all.backgroundColor({type: 'dataset'}), 'hatch(#a00)');
        assert.equal(neg.backgroundColor(data(5, 0)), '#111');
        assert.equal(neg.backgroundColor(data(-2, 1)), 'hatch(#222)');
        // a colour array cycles, as in Chart.js
        assert.equal(neg.backgroundColor(data(-1, 2)), 'hatch(#111)');
        // the bar legend takes the first bar's style: 'negative' gets its plain colour back
        const chart = {constructor: {defaults: {plugins: {legend: {labels: {generateLabels: () =>
                  [0, 1, 2].map(datasetIndex => ({datasetIndex, fillStyle: 'style of bar 0'}))}}}}}};
        assert.deepEqual(config.options.plugins.legend.labels.generateLabels(chart).map(item => item.fillStyle), ['style of bar 0', '#111', 'style of bar 0']);
        assert.equal(plain.backgroundColor, '#00a');
        assert.equal(neg.hatch, undefined);
        // without a pattern maker (no canvas): the plain colour
        assert.equal(themeConfig(toChartJsConfig({type: 'bar', series: [{name: 'A', hatch: true}]}), tokens).data.datasets[0].backgroundColor, '#a00');
    });

    it('turns formatter HTML into text lines', () => {
        assert.deepEqual(htmlToText('<strong>a &amp; b</strong><br>c &lt;d&gt;'), ['a & b', 'c <d>']);
    });

    it('BasicChart builds its config once from its configs and again on set()', () => {
        // the default library path resolves against the page (not set when this file runs alone)
        const hadLocation = 'location' in globalThis;
        hadLocation || (globalThis.location = new URL('http://localhost/'));
        const chart = Neo.create(BasicChart, {appName: 'test', type: 'stackedBar', labels: ['a'], series: [{name: 'S', values: [1]}]});

        try {
            assert.equal(chart.chartConfig.type, 'bar');
            assert.equal(chart.chartConfig.options.scales.y.stacked, true);
            assert.equal(chart.chartConfig.options.onClick, 'event');

            chart.set({labels: ['a', 'b'], series: [{name: 'S', values: [1, 2]}], title: 'T', axisYTitle: 'Y'});
            assert.equal(chart.chartConfig.options.plugins.title.text, 'T');
            assert.equal(chart.chartConfig.options.scales.y.title.text, 'Y');
            chart.padding = 20;
            assert.deepEqual(chart.chartConfig.options.layout, {padding: 20});
            assert.deepEqual(chart.chartConfig.data, {labels: ['a', 'b'], datasets: [{label: 'S', data: [1, 2]}]});
            assert.match(chart.downloadPath, /views\/Extjs3\/javascript\/vendor\/chart\.js\?v=4\.4\.0$/);
        } finally {
            chart.destroy();
            hadLocation || delete globalThis.location
        }
    });

    it('a move to another window removes the chart in the old window and creates it in the new one', async () => {
        const calls   = [],
              oldMain = Neo.Main.importAddon,
              oldNs   = Neo.main.addon?.ChartJs;

        Neo.Main.importAddon = async () => {};
        Neo.ns('Neo.main.addon', true).ChartJs = {
            create : async ({windowId}) => {calls.push(['create', windowId]); return true},
            destroy: async ({windowId}) => calls.push(['destroy', windowId]),
            update : async () => true
        };

        const wrapper = Neo.create(ChartJs, {appName: 'test', windowId: 'w1'});
        wrapper.promiseUpdate = async () => {};
        Object.defineProperty(wrapper, 'mounted', {value: true, writable: true});

        try {
            await wrapper.createChart();
            wrapper.windowId = 'w2';
            await new Promise(resolve => setTimeout(resolve, 0));
            assert.deepEqual(calls, [['create', 'w1'], ['destroy', 'w1'], ['create', 'w2']]);
        } finally {
            wrapper.destroy();
            Neo.Main.importAddon = oldMain;
            oldNs ? (Neo.main.addon.ChartJs = oldNs) : delete Neo.main.addon.ChartJs
        }
    });
});
