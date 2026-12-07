import Base      from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';
import DomAccess from '../../../node_modules/neo.mjs/src/main/DomAccess.mjs';
import DomEvents from '../../../node_modules/neo.mjs/src/main/DomEvents.mjs';
import {resolveConfig, themeConfig} from '../chartJsOptions.mjs';

/**
 * Palette tokens in order; a theme without them gets FALLBACK
 */
const PALETTE = ['--fg-main', '--hue-orange', '--hue-green', '--hue-red', '--hue-purple', '--hue-cyan', '--hue-pink',
    '--hue-brown', '--hue-yellow', '--hue-bluegrey'];

const FALLBACK = {
    text      : '#666',
    line      : 'rgba(0, 0, 0, 0.12)',
    background: '#fff',
    palette   : ['#1652a1', '#fb8c00', '#43a047', '#e57373', '#8e24aa', '#00acc1', '#ec407a', '#6d4c41', '#fdd170', '#607d8b']
};

/**
 * @summary Main thread side of Neo.component.wrapper.ChartJs: Chart.js draws on a canvas in the real DOM.
 *
 * - The library (UMD build, `globalThis.Chart`) loads once per window on the first create(), from the wrapper's
 *   `downloadPath`.
 * - Configs arrive as JSON and get their functions from resolveConfig() (src/main/chartJsOptions.mjs); a click sends
 *   the DOM event `chartJsEvent` {name, seriesIndex, index, label} to the worker.
 * - Colours come from the page's CSS tokens (--fg-secondary-text, --fg-line, --bg-lowest, --fg-main and the
 *   --hue-* palette) and follow the body's class (GO's `dark`) live.
 * - Chart.js resizes with its host itself (`responsive`, its own ResizeObserver).
 * @class Neo.main.addon.ChartJs
 * @extends Neo.main.addon.Base
 */
class ChartJs extends Base {
    static config = {
        className: 'Neo.main.addon.ChartJs',
        // the library loads on the first create(), from the path the wrapper sends
        preloadFilesDelay: false,
        remote: {
            app: [
                'create',
                'destroy',
                'update'
            ]
        }
    }

    /**
     * host id → {chart, config, ctx}; config is the JSON as sent, coloured again on a colour scheme switch
     * @member {Object} charts={}
     */
    charts = {}

    /**
     * host id → token of its latest create(); destroy() drops it, so a create waiting for the library gives up
     * @member {Object} tokens={}
     */
    tokens = {}

    /**
     * host id → config of an update() that arrived while its chart was still being created
     * @member {Object} pending={}
     */
    pending = {}

    /**
     * The library load while or after it runs; a failed load is forgotten so the next create tries again
     * @member {Promise<void>|null} loading=null
     */
    loading = null

    /**
     * Watches the body's class while charts exist
     * @member {MutationObserver|null} themeObserver=null
     */
    themeObserver = null

    /**
     * @summary Loads Chart.js once per window.
     * @param {String} downloadPath
     * @returns {Promise<void>}
     */
    loadFiles(downloadPath) {
        let me = this;

        me.loading ??= DomAccess.loadScript(downloadPath).then(() => {
            if (!globalThis.Chart?.register) {
                throw new Error('Chart.js did not load')
            }
        }).catch(e => {
            me.loading = null;
            throw new Error('Chart.js: ' + (e?.message || 'the script did not load'))
        });

        return me.loading
    }

    /**
     * @summary The colours of the page's tokens now.
     * @returns {Object} {text, line, background, palette}
     */
    readTokens() {
        const style = getComputedStyle(document.body),
              get   = name => style.getPropertyValue(name).trim(),
              palette = PALETTE.map(get).filter(Boolean);

        return {
            text      : get('--fg-secondary-text') || FALLBACK.text,
            line      : get('--fg-line') || FALLBACK.line,
            background: get('--bg-lowest') || FALLBACK.background,
            palette   : palette.length ? palette : FALLBACK.palette
        }
    }

    /**
     * @summary The Chart.js config to draw: functions in, coloured.
     * @param {Object} entry {config, ctx}
     * @returns {Object}
     */
    buildConfig({config, ctx}) {
        return themeConfig(resolveConfig(config, ctx), this.readTokens(), color => this.hatch(color))
    }

    /**
     * colour → its hatch pattern, made once per colour
     * @member {Object} hatches={}
     */
    hatches = {}

    /**
     * @summary A diagonal hatch in a colour over a light fill of it (classic amd invoices OverviewSummaryPanel hatch()).
     * @param {String} color
     * @returns {CanvasPattern|String} the colour itself where a canvas has no 2d context
     */
    hatch(color) {
        let me = this;

        if (!me.hatches[color]) {
            const size   = 6,
                  canvas = document.createElement('canvas'),
                  ctx    = canvas.getContext('2d');

            if (!ctx) {
                return color
            }

            canvas.width = canvas.height = size;
            ctx.globalAlpha = .25;
            ctx.fillStyle   = color;
            ctx.fillRect(0, 0, size, size);
            ctx.globalAlpha = 1;
            ctx.strokeStyle = color;
            ctx.lineWidth   = size / 4;
            ctx.beginPath();
            // the corner strokes continue the diagonal across the tile edges
            ctx.moveTo(0, size);         ctx.lineTo(size, 0);
            ctx.moveTo(-size / 2, size / 2); ctx.lineTo(size / 2, -size / 2);
            ctx.moveTo(size / 2, size * 1.5); ctx.lineTo(size * 1.5, size / 2);
            ctx.stroke();
            me.hatches[color] = ctx.createPattern(canvas, 'repeat')
        }

        return me.hatches[color]
    }

    /**
     * @summary Creates (or replaces) the chart in a host element.
     * @param {Object} data
     * @param {String} data.id            host element id
     * @param {Object} data.config        Chart.js config, see chartJsOptions.mjs
     * @param {String} data.downloadPath  URL of chart.umd.js
     * @param {String|null} [data.locale]   locale of the named formatters
     * @param {String|null} [data.timeZone] time zone of the date formatters
     * @param {String|null} [data.hourCycle]
     * @returns {Promise<Boolean>} false when the host is gone or a newer create or a destroy came first
     */
    async create({id, config, downloadPath, locale = null, timeZone = null, hourCycle = null}) {
        let me    = this,
            token = me.tokens[id] = {},
            host, canvas, entry;

        delete me.pending[id];
        await me.loadFiles(downloadPath);

        host = DomAccess.getElement(id);

        if (me.tokens[id] !== token || !host) {
            return false
        }

        me.removeChart(id);

        config = me.pending[id] ?? config;
        delete me.pending[id];

        entry  = {config, ctx: {locale, timeZone, hourCycle, emit: (name, data) => me.emit(id, name, data)}};
        canvas = document.createElement('canvas');
        host.appendChild(canvas);

        // published only once drawn: a config that throws (a bad Intl option) leaves nothing half made behind
        try {
            entry.chart = new globalThis.Chart(canvas, me.buildConfig(entry))
        } catch (e) {
            globalThis.Chart.getChart(canvas)?.destroy();
            canvas.remove();
            throw e
        }

        me.charts[id] = entry;

        me.watchTheme();
        return true
    }

    /**
     * @summary Draws a created chart with a new config; a new type creates the chart again.
     * @param {Object} data
     * @param {String} data.id
     * @param {Object} data.config
     * @returns {Boolean} false without a chart
     */
    update({id, config}) {
        let me    = this,
            entry = me.charts[id];

        if (!entry) {
            me.tokens[id] && (me.pending[id] = config);
            return false
        }

        entry.config = config;
        me.redraw(entry);
        return true
    }

    /**
     * @summary Draws a chart from its config again (new data, colours); a changed type needs a new Chart.
     * @param {Object} entry
     * @param {Boolean} [keepHidden=false] series hidden by a legend click stay hidden (a colour switch)
     */
    redraw(entry, keepHidden = false) {
        const built = this.buildConfig(entry),
              chart = entry.chart;

        // new dataset objects get new metas: copy what the legend hid (pie slices are kept by the chart itself)
        keepHidden && built.data.datasets.forEach((dataset, i) => !chart.isDatasetVisible(i) && (dataset.hidden = true));

        if (chart.config.type !== built.type) {
            const canvas = chart.canvas;

            chart.destroy();
            entry.chart = new globalThis.Chart(canvas, built)
        } else {
            chart.data    = built.data;
            chart.options = built.options;
            chart.update()
        }
    }

    /**
     * @summary Removes the chart of a host and a create still waiting for the library.
     * @param {Object} data
     * @param {String} data.id
     */
    destroy({id}) {
        delete this.tokens[id];
        delete this.pending[id];
        this.removeChart(id)
    }

    /**
     * @summary Destroys a drawn chart and its canvas.
     * @param {String} id
     */
    removeChart(id) {
        const entry = this.charts[id];

        if (entry) {
            const canvas = entry.chart.canvas;

            entry.chart.destroy();
            canvas?.remove();
            delete this.charts[id];
            this.unwatchTheme()
        }
    }

    /**
     * @summary Sends a chart event to the App worker as the DOM event `chartJsEvent`.
     * @param {String} id host id
     * @param {String} name e.g. 'click'
     * @param {Object} data {seriesIndex, index, label}
     */
    emit(id, name, data) {
        const host = DomAccess.getElement(id);

        host && DomEvents.sendMessageToApp({
            ...data,
            id,
            name,
            path: DomEvents.getPathFromElement(host).map(el => DomEvents.getTargetData(el)),
            type: 'chartJsEvent'
        })
    }

    /**
     * @summary Colours the charts again when the body's class or style changes (GO's light / dark switch, a colour preview).
     */
    watchTheme() {
        let me = this;

        if (!me.themeObserver) {
            me.themeObserver = new MutationObserver(() => Object.values(me.charts).forEach(entry => me.redraw(entry, true)));
            // style: Appearance previews --fg-main on body.style
            me.themeObserver.observe(document.body, {attributes: true, attributeFilter: ['class', 'style']})
        }
    }

    /**
     * @summary Stops watching the body's class once no chart is left.
     */
    unwatchTheme() {
        let me = this;

        if (me.themeObserver && !Object.keys(me.charts).length) {
            me.themeObserver.disconnect();
            me.themeObserver = null
        }
    }
}

export default Neo.setupClass(ChartJs);
