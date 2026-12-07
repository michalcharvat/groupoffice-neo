import {formatters} from './canvasJsOptions.mjs';

/**
 * Chart.js configs as JSON (functions cannot cross from the App worker to the main thread):
 *
 * - toChartJsConfig() turns GO.chart.BasicChart's {type, labels, series} into a Chart.js config (App worker).
 * - resolveConfig() puts the functions in on the main thread (Neo.main.addon.ChartJs): `options.plugins.tooltip.formatter`
 *   is a formatter spec of the CanvasJS registry ({formatter: 'template', header, template} …, one registry for both
 *   chart libraries), `options.onClick: 'event'` sends {seriesIndex, index, label} to the worker.
 * - themeConfig() colours a config from GO's tokens, read on the main thread.
 *
 * DOM-free, so the App worker tests can import it.
 */

/** BasicChart type → Chart.js type */
const TYPES = {bar: 'bar', stackedBar: 'bar', line: 'line', pie: 'pie', doughnut: 'doughnut'};

/**
 * @summary Is it a pie or doughnut (one colour per label, no axes)?
 * @param {String} type Chart.js type
 * @returns {Boolean}
 */
const isRound = type => type === 'pie' || type === 'doughnut';

/**
 * Font sizes in px of the CanvasJS charts GO screens draw (sf/wakatime Activity: title 16, axis titles and legend 13,
 * axis labels 11)
 */
const FONT_SIZE = {title: 16, axisTitle: 13, legend: 13, label: 11};

/**
 * @summary The Chart.js title of an axis, shown when there is a text.
 * @param {String|null} text
 * @returns {Object} {title} or {}
 */
const axisTitle = text => text ? {title: {display: true, text, font: {size: FONT_SIZE.axisTitle}}} : {};

/**
 * @summary The Chart.js config of a BasicChart.
 * @param {Object} data
 * @param {String} data.type bar, stackedBar, line, pie or doughnut
 * @param {String[]} [data.labels] x labels (pie: slice labels)
 * @param {Object[]} [data.series] [{name, values, color, type, hatch}]; color: a CSS colour, or one per value;
 *     type: 'bar' or 'line' to mix both in a bar / line chart (a line is never stacked and is drawn above the bars);
 *     hatch: true fills the bars with a diagonal hatch of their colour, 'negative' only the bars below zero
 * @param {Boolean} [data.legend=true]
 * @param {String|Object|null} [data.tooltip] formatter spec, e.g. {formatter: 'template', header: '{label}',
 *     template: '{name}: {y:number}', shared: true}; shared: one tool tip for all series at a label
 * @param {Boolean} [data.click=false] send clicks to the worker
 * @param {String|null} [data.title] chart title above the chart
 * @param {String|null} [data.axisXTitle] title below the x axis (not for pie / doughnut)
 * @param {String|null} [data.axisYTitle] title beside the y axis (not for pie / doughnut)
 * @param {Number|Object} [data.padding=0] space in px around the chart, or {top, right, bottom, left}
 * @param {String|Object|null} [data.axisXFormat] formatter spec of the x axis labels ({value} / {label}: the label)
 * @param {String|Object|null} [data.axisYFormat] formatter spec of the y axis labels, e.g. {formatter: 'template',
 *     template: '{value:number} €'} ({value}: the number)
 * @returns {Object} Chart.js config, functions by name
 */
export function toChartJsConfig({type, labels = [], series = [], legend = true, tooltip = null, click = false,
    title = null, axisXTitle = null, axisYTitle = null, padding = 0, axisXFormat = null, axisYFormat = null}) {
    const chartType = TYPES[type];

    if (!chartType) {
        throw new Error('BasicChart: unknown type ' + type)
    }

    const stacked = type === 'stackedBar',
          shared  = !!tooltip?.shared && !isRound(chartType),
          options = {
              responsive         : true,
              maintainAspectRatio: false,
              // legend below the chart, as classic (CanvasJS' default, wakatime's Chart.js `position: 'bottom'`)
              plugins            : {legend: {display: legend !== false, position: 'bottom', labels: {font: {size: FONT_SIZE.legend}}}}
          };

    if (!isRound(chartType)) {
        const ticks = {font: {size: FONT_SIZE.label}};

        options.scales = {x: {stacked, ticks, ...axisTitle(axisXTitle)}, y: {stacked, beginAtZero: true, ticks: {...ticks}, ...axisTitle(axisYTitle)}};
        // resolveConfig() makes the tick callback of the spec
        axisXFormat && (options.scales.x.ticks.formatter = axisXFormat);
        axisYFormat && (options.scales.y.ticks.formatter = axisYFormat);
        // bars in a line chart: half a category of room at both ends, as in a bar chart
        chartType === 'line' && series.some(item => item.type === 'bar') && (options.scales.x.offset = true)
    }

    // inside the canvas: the canvas fills its host absolutely, CSS padding on the component does not reach it
    if (padding) {
        options.layout = {padding: typeof padding === 'object' ? {...padding} : padding}
    }

    if (title) {
        options.plugins.title = {display: true, text: title, font: {size: FONT_SIZE.title}}
    }

    if (tooltip) {
        const {shared: s, ...spec} = typeof tooltip === 'string' ? {formatter: tooltip} : tooltip;
        options.plugins.tooltip = {formatter: spec}
    }

    // the tool tip's only: a click keeps hitting the one bar under the mouse
    if (shared) {
        Object.assign(options.plugins.tooltip, {mode: 'index', intersect: false})
    }

    if (click) {
        options.onClick = 'event'
    }

    // drawn in another order (mixed types): the legend and the tool tip keep the series order (resolveConfig())
    if (!isRound(chartType) && series.some(item => item.type && TYPES[item.type] !== chartType)) {
        options.plugins.legend.labels.sort = 'series';
        options.plugins.tooltip = {...options.plugins.tooltip, itemSort: 'series'}
    }

    return {
        type: chartType,
        data: {
            labels  : [...labels],
            datasets: series.map(({name, values, color, type: seriesType, hatch}, i) => {
                const dataset = {label: name ?? '', data: [...(values || [])]};
                color && (dataset.color = color);
                hatch && (dataset.hatch = hatch);

                if (!isRound(chartType) && (seriesType === 'bar' || seriesType === 'line')) {
                    dataset.type = seriesType;
                    // classic CanvasJS: a line over stacked columns is not stacked on them, and is drawn on top
                    seriesType === 'line' && chartType === 'bar' && Object.assign(dataset, {stack: 'line' + i, order: -1});
                    // bars in a line chart are drawn below the lines
                    seriesType === 'bar' && chartType === 'line' && (dataset.order = 1)
                }

                return dataset
            })
        },
        options
    }
}

/**
 * @summary Plain text of the HTML a CanvasJS formatter makes: Chart.js draws tool tips as canvas text.
 * @param {String} html
 * @returns {String[]} lines
 */
export function htmlToText(html) {
    const entities = {amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' '};

    return String(html ?? '')
        .split(/<br\s*\/?>/i)
        .map(line => line.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m, k) => entities[k]))
}

/**
 * @summary A Chart.js tool tip item as a CanvasJS tool tip entry, so the CanvasJS formatters read it:
 * {name} the series, {label} the x label (pie: the slice), {y} / {value} the value.
 * @param {Object} item Chart.js TooltipItem
 * @returns {Object}
 */
function entryOf(item) {
    const label = item.label ?? item.chart?.data?.labels?.[item.dataIndex],
          y     = item.raw;

    return {dataSeries: {name: item.dataset?.label}, dataPoint: {x: label, y, label}, value: y, label}
}

/**
 * @summary Legend click: hides or shows the series (pie: the slice), like Chart.js' own, and first takes down the
 * tool tip drawn before the click: Chart.js keeps it, with the series just hidden, until the next mouse move.
 * @param {Object} e Chart.js event
 * @param {Object} item legend item: datasetIndex (bar / line) or index (pie / doughnut)
 * @param {Object} legend Chart.js legend
 */
export function toggleSeries(e, item, legend) {
    const chart = legend.chart;

    chart.tooltip?.setActiveElements([], {x: 0, y: 0});

    if (item.datasetIndex === undefined) {
        chart.toggleDataVisibility(item.index);
        chart.update()
    } else if (chart.isDatasetVisible(item.datasetIndex)) {
        chart.hide(item.datasetIndex);
        item.hidden = true
    } else {
        chart.show(item.datasetIndex);
        item.hidden = false
    }
}

/**
 * Inline Chart.js plugin: Chart.js keeps the hovered bar / slice highlighted while the pointer is over the legend,
 * the titles, the axes or the padding (outside the chart area, still on the canvas); this drops the highlight there,
 * as when the pointer leaves the canvas
 * @type {Object}
 */
export const clearHoverOutside = {
    id: 'goClearHoverOutside',

    /**
     * @summary Drops the hover of a pointer move outside the chart area.
     * @param {Object} chart
     * @param {Object} args {event, inChartArea}; changed: true draws the chart again
     */
    beforeEvent(chart, args) {
        if (!args.inChartArea && args.event.type === 'mousemove' && chart.getActiveElements().length) {
            chart.setActiveElements([]);
            args.changed = true
        }
    }
};

/**
 * @summary Copies a config and puts in the functions: the tool tip formatter and filter, the legend click, the
 * hover outside the chart area and the click event.
 * @param {Object} config Chart.js config from toChartJsConfig()
 * @param {Object} ctx {locale, timeZone, hourCycle, emit(name, data)}
 * @returns {Object}
 */
export function resolveConfig(config, ctx) {
    const out     = structuredClone(config),
          options = out.options ??= {},
          spec    = options.plugins?.tooltip?.formatter;

    if (spec) {
        const {formatter, header, ...opts} = typeof spec === 'string' ? {formatter: spec} : spec,
              factory = formatters[formatter];

        delete options.plugins.tooltip.formatter;

        if (factory) {
            const format = factory(opts, ctx, 'contentFormatter'),
                  title  = header ? formatters.template({template: header}, ctx) : null;

            options.plugins.tooltip.callbacks = {
                // without a header: no title line (CanvasJS shows none either)
                title: items => title && items.length ? htmlToText(title({entries: [entryOf(items[0])]})) : '',
                label: item => htmlToText(format({entries: [entryOf(item)], ...entryOf(item)}))
            }
        } else {
            console.warn('Chart.js: unknown formatter ' + formatter)
        }
    }

    Object.values(options.scales || {}).forEach(scale => {
        const tickSpec = scale.ticks?.formatter;

        if (tickSpec) {
            const {formatter, ...opts} = typeof tickSpec === 'string' ? {formatter: tickSpec} : tickSpec,
                  factory = formatters[formatter];

            delete scale.ticks.formatter;

            if (factory) {
                const format = factory(opts, ctx, 'labelFormatter');

                // a category axis gives the index: its label is the value
                scale.ticks.callback = function(value) {
                    const label = this.getLabelForValue?.(value) ?? value;
                    return htmlToText(format({value: this.type === 'category' ? label : value, label})).join(' ')
                }
            } else {
                console.warn('Chart.js: unknown formatter ' + formatter)
            }
        }
    });

    // plugins: false (all) or legend / tooltip: false stay off
    if (options.plugins !== false) {
        const plugins = options.plugins ??= {};

        plugins.legend !== false && (plugins.legend = {...plugins.legend, onClick: toggleSeries});
        // a series (pie: a slice) being hidden still counts as visible while it fades out (Chart.js' hide animation)
        plugins.tooltip !== false && (plugins.tooltip = {...plugins.tooltip,
            filter: item => item.chart.isDatasetVisible(item.datasetIndex) && item.chart.getDataVisibility(item.dataIndex)})
    }

    const bySeries = (a, b) => a.datasetIndex - b.datasetIndex;
    options.plugins?.legend?.labels?.sort === 'series' && (options.plugins.legend.labels.sort = bySeries);
    options.plugins?.tooltip?.itemSort === 'series' && (options.plugins.tooltip.itemSort = bySeries);

    out.plugins = [...(out.plugins || []), clearHoverOutside];

    if (options.onClick === 'event') {
        options.onClick = (e, elements, chart) => {
            const el = elements?.[0];

            el && ctx.emit?.('click', {seriesIndex: el.datasetIndex, index: el.index, label: chart?.data?.labels?.[el.index] ?? null})
        }
    }

    return out
}

/**
 * @summary Colours a config from GO's tokens: series without a colour take the palette in turn (a pie one per
 * slice), text and grid lines the token colours.
 * @param {Object} config Chart.js config, changed in place
 * @param {Object} tokens {text, line, background, palette: String[]}
 * @param {Function|null} [pattern] colour → its hatch (a CanvasPattern, main thread) for the series' `hatch`
 * @returns {Object} config
 */
export function themeConfig(config, {text, line, background, palette}, pattern = null) {
    const round   = isRound(config.type),
          options = config.options ??= {},
          pick    = i => palette[i % palette.length],
          plain   = {};

    config.data?.datasets?.forEach((dataset, i) => {
        const color = dataset.color ?? (round ? (config.data.labels || []).map((l, j) => pick(j)) : pick(i));

        dataset.backgroundColor = color;
        dataset.borderColor     = round ? background : color;

        if (dataset.hatch && pattern) {
            const hatch   = dataset.hatch,
                  // Chart.js cycles a colour array
                  colorAt = j => Array.isArray(color) ? color[(j ?? 0) % color.length] : color;

            dataset.backgroundColor = c => hatch === true || c.raw < 0 ? pattern(colorAt(c.dataIndex)) : colorAt(c.dataIndex);
            hatch === 'negative' && !round && (plain[i] = colorAt(0))
        }

        delete dataset.color;
        delete dataset.hatch
    });

    // the bar legend takes the style of the first bar: a hatched first month would hatch the swatch of 'negative'
    if (Object.keys(plain).length && typeof options.plugins?.legend === 'object') {
        const legend = options.plugins.legend;

        legend.labels = {...legend.labels, generateLabels: chart => {
            const generate = chart.constructor.defaults?.plugins?.legend?.labels?.generateLabels;

            return (generate ? generate(chart) : []).map(item => item.datasetIndex in plain ? {...item, fillStyle: plain[item.datasetIndex]} : item)
        }}
    }

    options.color       = text;
    options.borderColor = line;
    // the title plugin takes Chart.js' default colour, not options.color
    typeof options.plugins?.title === 'object' && (options.plugins.title.color = text);

    Object.values(options.scales || {}).forEach(scale => {
        scale.ticks = {...scale.ticks, color: text};
        scale.grid  = {...scale.grid, color: line};
        scale.border = {...scale.border, color: line};
        scale.title && (scale.title = {...scale.title, color: text})
    });

    return config
}
