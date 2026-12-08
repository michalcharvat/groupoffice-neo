import ChartJs         from '../component/wrapper/ChartJs.mjs';
import client          from '../jmap/Client.mjs';
import {userFormat}    from '../Format.mjs';
import {hourCycleOf}   from '../main/canvasJsOptions.mjs';
import {toChartJsConfig} from '../main/chartJsOptions.mjs';
import {goUrl}         from '../pdf/PdfViewer.mjs';
import {language}      from '../Translate.mjs';

/**
 * Chart.js UMD build core ships for the classic go.chart.* (MIT); the version busts the cache
 */
const LIBRARY = 'views/Extjs3/javascript/vendor/chart.js?v=4.4.0';

/**
 * @summary A simple chart without sf/canvasjs (classic core go.chart.BarChart / LineChart / PieChart): Chart.js,
 * which core ships, in GO's colours (the --fg-main / --hue-* palette, text and lines from the tokens, following
 * the user's colour scheme live). Legend items toggle their series. For zoom, date axes, strip lines or a synced
 * crosshair use GO.chart.Chart (CanvasJS).
 *
 *     {module: BasicChart, type: 'stackedBar', labels: ['Mon', 'Tue'],
 *      series: [{name: t('Mail'), values: [3, 5]}, {name: t('Calls'), values: [1, 0], color: '#E57373'}],
 *      title: t('Daily activity'), axisXTitle: t('Date'), axisYTitle: t('Count'), padding: 20,
 *      axisYFormat: {formatter: 'template', template: '{value:number} €'},
 *      tooltipFormat: {formatter: 'template', header: '{label}', template: '{name}: {y:number}', shared: true},
 *      listeners: {chartEvent: ({name, seriesIndex, index, label}) => …}}
 *
 * The tool tip takes a formatter of the CanvasJS registry (src/main/canvasJsOptions.mjs: template, number, date …;
 * fields {name}, {label}, {y}); its HTML is shown as text. Demo: Dev module, "Chart".
 * @class GO.chart.BasicChart
 * @extends Neo.component.wrapper.ChartJs
 */
class BasicChart extends ChartJs {
    static config = {
        className: 'GO.chart.BasicChart',
        /**
         * Formatter spec of the x axis labels (classic CanvasJS `axisX.labelFormatter`), like tooltipFormat; {value}
         * and {label} are the label. Not for pie / doughnut
         * @member {String|Object|null} axisXFormat_=null
         * @reactive
         */
        axisXFormat_: null,
        /**
         * Title below the x axis (classic Chart.js `scales.x.title`, CanvasJS `axisX.title`); not for pie / doughnut
         * @member {String|null} axisXTitle_=null
         * @reactive
         */
        axisXTitle_: null,
        /**
         * Formatter spec of the y axis labels (classic CanvasJS `axisY.suffix` / `labelFormatter`), e.g.
         * {formatter: 'template', template: '{value:number} €'} or {formatter: 'number', maximumFractionDigits: 0}.
         * Not for pie / doughnut
         * @member {String|Object|null} axisYFormat_=null
         * @reactive
         */
        axisYFormat_: null,
        /**
         * Title beside the y axis (classic Chart.js `scales.y.title`, CanvasJS `axisY.title`); not for pie / doughnut
         * @member {String|null} axisYTitle_=null
         * @reactive
         */
        axisYTitle_: null,
        /**
         * Labels of the x axis (pie / doughnut: of the slices)
         * @member {String[]} labels_=[]
         * @reactive
         */
        labels_: [],
        /**
         * Shows the legend; a click on an item hides or shows its series (pie: its slice)
         * @member {Boolean} legend_=true
         * @reactive
         */
        legend_: true,
        /**
         * Space in px around the chart, or {top, right, bottom, left} (classic: `padding: 20px` on the panel around
         * the chart; CSS padding does not reach the canvas, which fills the component absolutely)
         * @member {Number|Object} padding_=0
         * @reactive
         */
        padding_: 0,
        /**
         * [{name, values, color, type, hatch}], values in the order of labels; without color the series takes the next
         * palette colour (pie / doughnut: one per slice; color may be one per value). type 'line' or 'bar' mixes a
         * series of the other kind in (a line over stacked bars, unstacked, drawn on top; classic CanvasJS series
         * type); hatch: true fills its bars with a diagonal hatch of their colour, 'negative' only the bars below zero
         * @member {Object[]} series_=[]
         * @reactive
         */
        series_: [],
        /**
         * Chart title above the chart (classic Chart.js `plugins.title`, CanvasJS `title.text`)
         * @member {String|null} title_=null
         * @reactive
         */
        title_: null,
        /**
         * Tool tip formatter spec, e.g. {formatter: 'template', header: '{label}', template: '{name}: {y:number}'};
         * shared: true shows all series of a label in one tool tip (bar / line). null: Chart.js' own
         * @member {String|Object|null} tooltipFormat_=null
         * @reactive
         */
        tooltipFormat_: null,
        /**
         * bar, stackedBar, line, pie or doughnut
         * @member {String} type_='bar'
         * @reactive
         */
        type_: 'bar'
    }

    /**
     * False while the configs are being set in the constructor: the config is built once, in onConstructed()
     * @member {Boolean} #ready=false
     * @private
     */
    #ready = false

    /**
     * @summary Sets the library path, locale, time zone and hour cycle of the user, and the first config.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.downloadPath ??= goUrl(LIBRARY);
        me.locale       ??= language().replace('_', '-');
        me.timeZone     ??= client.user?.timezone || null;
        me.hourCycle    ??= hourCycleOf(userFormat.timeFormat);
        me.#ready         = true;
        me.buildChartConfig()
    }

    /**
     * @summary The Chart.js config of type, labels, series, legend and tool tip format; set() of several draws once.
     * @protected
     */
    buildChartConfig() {
        let me = this;

        if (me.#ready) {
            me.chartConfig = toChartJsConfig({type: me.type, labels: me.labels, series: me.series, legend: me.legend, tooltip: me.tooltipFormat, click: true,
                title: me.title, axisXTitle: me.axisXTitle, axisYTitle: me.axisYTitle, padding: me.padding,
                axisXFormat: me.axisXFormat, axisYFormat: me.axisYFormat})
        }
    }

    /**
     * @summary Draws the chart with the new x axis label format.
     * @param {String|Object|null} value
     * @param {String|Object|null} oldValue
     * @protected
     */
    afterSetAxisXFormat(value, oldValue) {
        this.buildChartConfig()
    }

    /**
     * @summary Draws the chart with the new y axis label format.
     * @param {String|Object|null} value
     * @param {String|Object|null} oldValue
     * @protected
     */
    afterSetAxisYFormat(value, oldValue) {
        this.buildChartConfig()
    }

    /**
     * @summary Draws the chart with the new x axis title.
     * @param {String|null} value
     * @param {String|null} oldValue
     * @protected
     */
    afterSetAxisXTitle(value, oldValue) {
        this.buildChartConfig()
    }

    /**
     * @summary Draws the chart with the new y axis title.
     * @param {String|null} value
     * @param {String|null} oldValue
     * @protected
     */
    afterSetAxisYTitle(value, oldValue) {
        this.buildChartConfig()
    }

    /**
     * @summary Draws the chart with the new labels.
     * @param {String[]} value
     * @param {String[]} oldValue
     * @protected
     */
    afterSetLabels(value, oldValue) {
        this.buildChartConfig()
    }

    /**
     * @summary Draws the chart with the new legend.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetLegend(value, oldValue) {
        this.buildChartConfig()
    }

    /**
     * @summary Draws the chart with the new padding.
     * @param {Number|Object} value
     * @param {Number|Object} oldValue
     * @protected
     */
    afterSetPadding(value, oldValue) {
        this.buildChartConfig()
    }

    /**
     * @summary Draws the chart with the new series.
     * @param {Object[]} value
     * @param {Object[]} oldValue
     * @protected
     */
    afterSetSeries(value, oldValue) {
        this.buildChartConfig()
    }

    /**
     * @summary Draws the chart with the new title.
     * @param {String|null} value
     * @param {String|null} oldValue
     * @protected
     */
    afterSetTitle(value, oldValue) {
        this.buildChartConfig()
    }

    /**
     * @summary Draws the chart with the new tool tip format.
     * @param {String|Object|null} value
     * @param {String|Object|null} oldValue
     * @protected
     */
    afterSetTooltipFormat(value, oldValue) {
        this.buildChartConfig()
    }

    /**
     * @summary Draws the chart with the new type.
     * @param {String} value
     * @param {String} oldValue
     * @protected
     */
    afterSetType(value, oldValue) {
        this.buildChartConfig()
    }
}

export default Neo.setupClass(BasicChart);
