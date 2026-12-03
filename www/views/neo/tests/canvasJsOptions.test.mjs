// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// src/main/canvasJsOptions.mjs: formatter names in CanvasJS options become functions on the main thread
import assert from 'node:assert/strict';
import {applyChanges, enableCrosshair, eventData, hourCycleOf, mergeChanges, nearestIndex, resolveOptions} from '../src/main/canvasJsOptions.mjs';

const ctx = {locale: 'en-US', timeZone: 'UTC'};

describe('canvasJsOptions (GO.chart.Chart)', () => {
    it('replaces formatter names of function options only, deep, and copies the rest', () => {
        const options = {
                  title: {text: 'labelFormatter'},
                  axisX: {labelFormatter: 'date', valueFormatString: 'DD'},
                  data : [{type: 'line', click: 'event', dataPoints: [{x: new Date(0), y: 1}]}]
              },
              out = resolveOptions(options, ctx);

        assert.equal(out.title.text, 'labelFormatter');
        assert.equal(typeof out.axisX.labelFormatter, 'function');
        assert.equal(out.axisX.valueFormatString, 'DD');
        assert.equal(typeof out.data[0].click, 'function');
        assert.ok(out.data[0].dataPoints[0].x instanceof Date);
        assert.notEqual(out.data, options.data);
        assert.equal(options.axisX.labelFormatter, 'date');
    });

    it('formats numbers and dates in the locale and time zone', () => {
        const {axisX, axisY} = resolveOptions({
            axisX: {labelFormatter: {formatter: 'date', dateStyle: 'short'}},
            axisY: {labelFormatter: {formatter: 'number', maximumFractionDigits: 1}}
        }, ctx);

        assert.equal(axisY.labelFormatter({value: 1234.56}), '1,234.6');
        assert.equal(axisX.labelFormatter({value: Date.UTC(2026, 10, 28, 23, 30)}), '11/28/26');
        assert.equal(axisX.labelFormatter({value: null}), '');
    });

    it('template: one escaped line per tool tip entry, fields with formatters', () => {
        const {toolTip} = resolveOptions({toolTip: {contentFormatter: {formatter: 'template', template: '{name}: {y:number} {meta.unit}'}}}, ctx);

        assert.equal(toolTip.contentFormatter({entries: [
            {dataSeries: {name: '<b>Air</b>'}, dataPoint: {y: 1000.5, meta: {unit: '°C'}}},
            {dataSeries: {name: 'Water'}, dataPoint: {y: 2}}
        ]}), '&lt;b&gt;Air&lt;/b&gt;: 1,000.5 °C<br>Water: 2 ');
    });

    it('date formatters use ctx.hourCycle unless the spec sets its own', () => {
        const at = Date.UTC(2026, 10, 28, 20, 5),
              {axisX, axisY} = resolveOptions({axisX: {labelFormatter: 'time'}, axisY: {labelFormatter: {formatter: 'time', hourCycle: 'h12'}}},
                  {...ctx, hourCycle: 'h23'});

        assert.equal(axisX.labelFormatter({value: at}), '20:05');
        assert.equal(axisY.labelFormatter({value: at}), '8:05 PM');
        assert.equal(resolveOptions({axisX: {labelFormatter: 'time'}}, ctx).axisX.labelFormatter({value: at}), '8:05 PM');
    });

    it('hourCycleOf: 12 hour only for g / h, 24 hour otherwise and for an empty format', () => {
        assert.equal(hourCycleOf('G:i'), 'h23');
        assert.equal(hourCycleOf('H:i'), 'h23');
        assert.equal(hourCycleOf('g:i a'), 'h12');
        assert.equal(hourCycleOf('h:i A'), 'h12');
        assert.equal(hourCycleOf(null), 'h23');
        assert.equal(hourCycleOf(undefined), 'h23');
        assert.equal(hourCycleOf(''), 'h23');
        assert.equal(hourCycleOf('g:i \\H'), 'h12');
        assert.equal(hourCycleOf('i \\h'), 'h23');
    });

    it('template: header once from the first entry, in ctx.hourCycle', () => {
        const {toolTip} = resolveOptions({toolTip: {contentFormatter: {formatter: 'template', header: '<b>{x:time}</b>', template: '{name}: {y}'}}},
                  {...ctx, hourCycle: 'h23'}),
              x = Date.UTC(2026, 10, 28, 20, 5);

        assert.equal(toolTip.contentFormatter({entries: [
            {dataSeries: {name: 'Air'}, dataPoint: {x, y: 1}},
            {dataSeries: {name: 'Water'}, dataPoint: {x, y: 2}}
        ]}), '<b>20:05</b><br>Air: 1<br>Water: 2');
        assert.equal(toolTip.contentFormatter({entries: []}), '');
    });

    it('event sends plain data to ctx.emit, unknown formatters are left to CanvasJS', () => {
        const sent = [],
              out  = resolveOptions({data: [{click: 'event', mouseover: 'nope'}]}, {...ctx, emit: (name, data) => sent.push([name, data])});

        assert.equal(out.data[0].mouseover, undefined);
        out.data[0].click({chart: {}, dataSeries: {name: 'Air', index: 1}, dataPoint: {x: 1, y: 2}, dataPointIndex: 4});
        assert.deepEqual(sent, [['click', {
            dataPoint: {x: 1, y: 2}, dataPointIndex: 4, dataSeriesIndex: 1, seriesName: 'Air', trigger: null, axisX: null, axisY: null
        }]]);
    });

    it('eventData drops what cannot be posted', () => {
        assert.deepEqual(eventData({dataPoint: {x: 1, click: () => 1}}).dataPoint, {x: 1});
        assert.equal(eventData({dataPoint: {s: Symbol('s')}}).dataPoint, null);
        assert.deepEqual(eventData({trigger: 'zoom', axisX: [{viewportMinimum: 1, viewportMaximum: 5, chart: {}}]}).axisX,
            [{viewportMinimum: 1, viewportMaximum: 5}]);
    });

    it('a point of its own with click: event sends its fields', () => {
        const sent = [],
              out  = resolveOptions({data: [{dataPoints: [{label: 'Q1', y: 3, click: 'event'}]}]}, {...ctx, emit: (name, data) => sent.push(data)}),
              point = out.data[0].dataPoints[0];

        point.click({dataPoint: point, dataPointIndex: 0, dataSeries: {index: 0}});
        assert.deepEqual(sent[0].dataPoint, {label: 'Q1', y: 3});
    });

    it('toggleSeries hides and shows a series', () => {
        let renders = 0;
        const {legend} = resolveOptions({legend: {itemclick: 'toggleSeries'}}, ctx),
              e = {chart: {render: () => renders++}, dataSeries: {}};

        legend.itemclick(e);
        assert.equal(e.dataSeries.visible, false);
        legend.itemclick(e);
        assert.equal(e.dataSeries.visible, true);
        assert.equal(renders, 2);
    });

    it('applyChanges sets dot paths, null removes, copy leaves the source alone', () => {
        const config = {axisX: {stripLines: [1], title: 'x'}, axisY: [{}], axisY2: [{}]},
              out    = applyChanges({...config}, {'axisX.stripLines': [2], axisY: [{maximum: 5}], axisY2: null, '__proto__.x': 1}, undefined, true);

        assert.deepEqual(out, {axisX: {stripLines: [2], title: 'x'}, axisY: [{maximum: 5}]});
        assert.deepEqual(config.axisX.stripLines, [1]);
        assert.ok(config.axisY2);
        assert.equal({}.x, undefined);

        const plain = {};
        applyChanges(plain, {'toString.polluted': 1});
        assert.equal(Object.prototype.toString.polluted, undefined);
        assert.deepEqual(plain.toString, {polluted: 1});

        const live = {axisX: {}};
        applyChanges(live, {'axisY.labelFormatter': 'number'}, (v, key) => resolveOptions(v, ctx, key));
        assert.equal(typeof live.axisY.labelFormatter, 'function');
    });

    it('nearestIndex finds the nearest x of numbers or Dates', () => {
        const points = [{x: 0}, {x: 10}, {x: new Date(20)}];

        assert.equal(nearestIndex(points, 12), 1);
        assert.equal(nearestIndex(points, new Date(17)), 2);
        assert.equal(nearestIndex([], 5), -1);
    });

    it('mergeChanges: a replaced parent drops older child paths, a later child applies after it', () => {
        const merged = mergeChanges(mergeChanges({'axisY.maximum': 10}, {axisY: {title: 'Y'}}), {'axisY.maximum': 20});

        assert.deepEqual(Object.keys(merged), ['axisY', 'axisY.maximum']);
        assert.deepEqual(applyChanges({}, merged).axisY, {title: 'Y', maximum: 20});
    });

    it('enableCrosshair keeps the crosshair options given, leaves an axisX array alone', () => {
        const opts = {axisX: {title: 'x', crosshair: {lineDashType: 'dash'}}};

        enableCrosshair(opts);
        assert.deepEqual(opts.axisX, {title: 'x', crosshair: {enabled: true, snapToDataPoint: true, lineDashType: 'dash'}});
        const arr = {axisX: [{}]};
        enableCrosshair(arr);
        assert.deepEqual(arr.axisX, [{}]);
    });
});
