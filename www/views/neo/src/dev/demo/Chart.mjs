import BasicChart from '../../chart/BasicChart.mjs';
import Button    from '../../button/Button.mjs';
import Chart     from '../../chart/Chart.mjs';
import Container from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import Page, {code, h3, output, p} from './Page.mjs';

const DAY = 86400000;

/**
 * @summary Two series of a week of hourly values from a seed, so a reload shows other data.
 * @param {Number} seed
 * @returns {Object[]} CanvasJS data series
 */
function sampleSeries(seed) {
    const start = Date.UTC(2026, 10, 20),
          line  = (name, base, amp) => ({
              type: 'line', name, showInLegend: true, xValueType: 'dateTime', click: 'event', markerSize: 0,
              dataPoints: Array.from({length: 7 * 24}, (v, i) => ({
                  x: start + i * DAY / 24,
                  y: Math.round((base + amp * Math.sin((i + seed) / 12) + Math.sin(i * seed)) * 10) / 10
              }))
          });

    return [line('Air', 8, 4), line('Water', 11, 1.5)]
}

/**
 * @summary A week of three series from a seed, for the BasicChart demo.
 * @param {Number} seed
 * @returns {Object[]} BasicChart series
 */
function basicSeries(seed) {
    const values = base => Array.from({length: 7}, (v, i) => Math.round(base + base * Math.abs(Math.sin(i + seed))));

    return [{name: 'Mail', values: values(20)}, {name: 'Calls', values: values(8)}, {name: 'Meetings', values: values(4), color: '#8E24AA'}]
}

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * @summary Dev demo of GO.chart.Chart: a time line chart with zoom and legend toggles, a column chart, new data
 * and clicks as worker events.
 * @class GO.dev.demo.Chart
 * @extends GO.dev.demo.Page
 */
class ChartDemo extends Page {
    static config = {
        className: 'GO.dev.demo.Chart',
        heading  : 'Chart'
    }

    /**
     * @summary The charts with buttons for new data and an option change.
     * @returns {Object[]}
     */
    pageItems() {
        return [
            p('GO.chart.Chart draws a CanvasJS chart (sf/canvasjs) in a main thread addon. Options are JSON: formatters by name, clicks come back as the chartEvent event. Switch the colour scheme in your settings: the chart follows it. Resize the window: it draws again.'),
            {
                module: Container,
                layout: {ntype: 'hbox', align: 'center', wrap: 'wrap'},
                cls   : ['go-gap-sm'],
                items : [
                    {module: Button, ui: 'secondary', text: 'New data',          handler: 'up.onNewData'},
                    {module: Button, ui: 'secondary', text: 'Y axis 0 – 20',     handler: 'up.onAxis'},
                    {module: Button, ui: 'secondary', text: 'Export PNG',        handler: 'up.onExport'},
                    {module: Button, ui: 'secondary', text: 'Column chart type', handler: 'up.onColumns'}
                ]
            },
            {
                module     : Chart,
                reference  : 'lineChart',
                style      : {height: '360px'},
                chartConfig: {
                    zoomEnabled  : true,
                    exportEnabled: true,
                    title  : {text: 'Temperature', fontSize: 16},
                    axisX  : {labelFormatter: 'date'},
                    axisY  : {suffix: ' °C', labelFormatter: {formatter: 'number', maximumFractionDigits: 1}},
                    toolTip: {shared: true, contentFormatter: {formatter: 'template', header: '<strong>{x:dateTime}</strong>', template: '{name}: {y:number} °C'}},
                    legend : {cursor: 'pointer', itemclick: 'toggleSeries'}
                },
                chartData: sampleSeries(1),
                listeners: {chartEvent: 'up.onChartEvent', loadError: 'up.onLoadError'}
            },
            h3('Column chart'),
            {
                module     : Chart,
                reference  : 'columnChart',
                style      : {height: '280px'},
                chartConfig: {axisY: {labelFormatter: {formatter: 'number', style: 'currency', currency: 'EUR', maximumFractionDigits: 0}}},
                chartData  : [{type: 'column', click: 'event', indexLabel: '{y}', dataPoints: [
                    {label: 'Q1', y: 1200}, {label: 'Q2', y: 1850}, {label: 'Q3', y: 940}, {label: 'Q4', y: 2310}
                ]}],
                listeners: {chartEvent: 'up.onChartEvent'}
            },
            h3('Synced crosshair'),
            p('Both charts have crosshairGroup: \'demo\'. Hover one: the other shows its crosshair and tool tip at the same time, at its nearest point. "Day lines / 2nd axis" changes axisX.stripLines and toggles axisY2 with new data, without creating the chart again.'),
            {
                module : Button, ui: 'secondary', text: 'Day lines / 2nd axis', handler: 'up.onAxes', style: {alignSelf: 'start'}
            },
            {
                module        : Chart,
                reference     : 'syncAir',
                crosshairGroup: 'demo',
                style         : {height: '220px'},
                chartConfig   : {axisX: {labelFormatter: 'date'}, toolTip: {shared: true}},
                chartData     : sampleSeries(3).slice(0, 1)
            },
            {
                module        : Chart,
                reference     : 'syncWater',
                crosshairGroup: 'demo',
                style         : {height: '220px'},
                chartConfig   : {axisX: {labelFormatter: 'date'}, toolTip: {shared: true}},
                // every third hour: the other chart's x values are not all here
                chartData     : sampleSeries(5).slice(1).map(series => ({...series, dataPoints: series.dataPoints.filter((pt, i) => i % 3 === 0)}))
            },
            h3('BasicChart (Chart.js, no sf/canvasjs)'),
            p('GO.chart.BasicChart draws with the Chart.js copy core ships: bar, stackedBar, line, pie and doughnut, colours from the theme tokens (follows the colour scheme), legend clicks toggle a series, clicks come back as chartEvent {seriesIndex, index, label}. The tool tip takes the CanvasJS formatters.'),
            {
                module: Container,
                layout: {ntype: 'hbox', align: 'center', wrap: 'wrap'},
                cls   : ['go-gap-sm'],
                items : ['stackedBar', 'bar', 'line'].map(type => ({module: Button, ui: 'secondary', text: type, handler: () => this.getReference('basicChart').type = type}))
                    .concat({module: Button, ui: 'secondary', text: 'New data', handler: 'up.onBasicData'})
            },
            {
                module       : BasicChart,
                reference    : 'basicChart',
                style        : {height: '300px'},
                type         : 'stackedBar',
                title        : 'Weekly activity',
                axisXTitle   : 'Day',
                axisYTitle   : 'Count',
                padding      : 20,
                labels       : WEEK,
                series       : basicSeries(1),
                tooltipFormat: {formatter: 'template', header: '<strong>{label}</strong>', template: '{name}: {y:number}', shared: true},
                listeners    : {chartEvent: 'up.onBasicEvent', loadError: 'up.onLoadError'}
            },
            p('Mixed series, hatch and axis label format (classic invoices overview): stacked columns per chapter, a negative month hatched (hatch: \'negative\'), the payments as an unstacked line on top (series type: \'line\'), y labels in € (axisYFormat).'),
            {
                module       : BasicChart,
                reference    : 'basicMixed',
                style        : {height: '300px'},
                type         : 'stackedBar',
                padding      : 20,
                labels       : ['01/2026', '02/2026', '03/2026', '04/2026'],
                series       : [
                    {name: 'Crew', values: [12000, 9500, -1800, 11000], hatch: 'negative'},
                    {name: 'Fuel', values: [4000, 5200, 4800, 3900], hatch: 'negative'},
                    {name: 'Owner payments', values: [15000, 15000, 5000, 15000], type: 'line', color: '#2E7D32'}
                ],
                axisYFormat  : {formatter: 'template', template: '{value:number} €'},
                tooltipFormat: {formatter: 'template', header: '{label}', template: '{name}: {y:number} €', shared: true},
                listeners    : {chartEvent: 'up.onBasicEvent'}
            },
            {
                module       : BasicChart,
                reference    : 'basicPie',
                style        : {height: '240px'},
                type         : 'doughnut',
                labels       : ['Mail', 'Calls', 'Meetings'],
                series       : [{name: 'Share', values: [62, 25, 13]}],
                tooltipFormat: {formatter: 'template', template: '{label}: {y} %'},
                listeners    : {chartEvent: 'up.onBasicEvent'}
            },
            output(),
            code(`{module: BasicChart, type: 'stackedBar',          // bar, stackedBar, line, pie, doughnut
 labels: ['Mon', 'Tue'], series: [{name: 'Mail', values: [3, 5]}, {name: 'Calls', values: [1, 0], color: '#E57373'}],
 title: 'Weekly activity', axisXTitle: 'Day', axisYTitle: 'Count', padding: 20,   // padding: px around the chart
 tooltipFormat: {formatter: 'template', header: '<strong>{label}</strong>', template: '{name}: {y:number}', shared: true},
 listeners: {chartEvent: ({name, seriesIndex, index, label}) => …}}

// mixed: a line over stacked columns, a negative bar hatched, y labels in €
{module: BasicChart, type: 'stackedBar', labels: ['01/2026', '02/2026'], series: [{name: 'Crew', values: [12000, -1800], hatch: 'negative'},
     {name: 'Owner payments', values: [15000, 5000], type: 'line'}],
 axisYFormat: {formatter: 'template', template: '{value:number} €'}}

basicChart.set({labels, series});             // draws again
basicChart.type = 'line';`),
            code(`{module: Chart, style: {height: '360px'},
 chartConfig: {zoomEnabled: true, exportEnabled: true,
     axisX  : {labelFormatter: 'date'},                    // date, dateTime, time, number: Intl in the user's language / time zone,
                                                           // times in the hour cycle of the user's time format
     axisY  : {labelFormatter: {formatter: 'number', maximumFractionDigits: 1}},
     toolTip: {shared: true, contentFormatter: {formatter: 'template',
         header: '<strong>{x:dateTime}</strong>', template: '{name}: {y:number} °C'}},   // header: once, from the first entry
     legend : {itemclick: 'toggleSeries'}},
 chartData: [{type: 'line', xValueType: 'dateTime', click: 'event', dataPoints}],
 listeners: {chartEvent: ({name, dataPoint, dataSeriesIndex}) => …, loadError: ({error}) => …}}

chart.chartData = series;                    // draws again
chart.setProperty('axisY.maximum', 20);       // one option of the drawn chart
chart.exportChart({format: 'jpg', fileName: 'Temperature'});  // downloads the drawn chart (png by default)
chart.chartConfig = {...};                    // creates the chart again
chart.updateChart(series, {'axisX.stripLines': lines, axisY2: null});  // data and options, one redraw
{module: Chart, crosshairGroup: 'iot', …}     // hover syncs the crosshair of the group`)
        ]
    }

    /**
     * @summary Logs a click on a data point.
     * @param {Object} data
     */
    onChartEvent({name, dataPoint, dataSeriesIndex, seriesName}) {
        this.log(`chartEvent ${name}: series ${seriesName ?? dataSeriesIndex}, ${JSON.stringify(dataPoint)}`)
    }

    /**
     * @summary Logs a click on a BasicChart.
     * @param {Object} data
     */
    onBasicEvent({name, seriesIndex, index, label}) {
        this.log(`BasicChart chartEvent ${name}: series ${seriesIndex}, index ${index}, label ${label}`)
    }

    /**
     * @summary New series for the BasicChart.
     */
    onBasicData() {
        this.getReference('basicChart').series = basicSeries(Math.round(Math.random() * 20) + 2);
        this.log('BasicChart: new series')
    }

    /**
     * @summary Logs a failed load.
     * @param {Object} data
     * @param {String} data.error
     */
    onLoadError({error}) {
        this.log('loadError: ' + error)
    }

    /**
     * @summary Replaces the data series of the line chart.
     */
    onNewData() {
        this.getReference('lineChart').chartData = sampleSeries(Math.round(Math.random() * 20) + 2);
        this.log('chartData: new series')
    }

    /**
     * @summary Limits the y axis of the drawn line chart.
     */
    async onAxis() {
        const chart = this.getReference('lineChart');

        await chart.setProperty('axisY.minimum', 0);
        this.log('setProperty: ' + await chart.setProperty('axisY.maximum', 20))
    }

    /**
     * @summary Downloads the drawn line chart as a PNG.
     */
    async onExport() {
        this.log('exportChart: ' + await this.getReference('lineChart').exportChart({fileName: 'Temperature'}))
    }

    /**
     * @summary Replaces the data of the second synced chart with day lines and, every other click, a second Y axis.
     */
    onAxes() {
        const me      = this,
              chart   = me.getReference('syncWater'),
              second  = me.secondAxis = !me.secondAxis,
              series  = sampleSeries(Math.round(Math.random() * 20) + 2),
              lines   = Array.from({length: 6}, (v, i) => ({value: Date.UTC(2026, 10, 21 + i), color: '#999', lineDashType: 'dash', thickness: 1}));

        chart.updateChart(second ? series.map((s, i) => ({...s, axisYType: i ? 'secondary' : 'primary'})) : series, {
            'axisX.stripLines': lines,
            axisY2            : second ? {title: 'Water', suffix: ' °C'} : null
        });
        me.log('updateChart: day lines, ' + (second ? 'with' : 'without') + ' axisY2')
    }

    /**
     * @summary Turns the line series into columns: a new chartConfig would recreate, new data only redraws.
     */
    onColumns() {
        const chart = this.getReference('lineChart');

        chart.chartData = sampleSeries(1).map(series => ({...series, type: 'column', dataPoints: series.dataPoints.filter((pt, i) => i % 24 === 12)}));
        this.log('chartData: column series')
    }
}

export default Neo.setupClass(ChartDemo);
