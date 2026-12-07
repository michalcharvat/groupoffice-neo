import Component from '../../../node_modules/neo.mjs/src/component/Base.mjs';

/**
 * @summary Renders a Chart.js chart through the main thread's ChartJs addon (src/main/addon/ChartJs.mjs).
 *
 * `chartConfig` is a Chart.js config as JSON (see src/main/chartJsOptions.mjs: the tool tip formatter by name,
 * `options.onClick: 'event'` fires `chartEvent` {name, seriesIndex, index, label} here). A new `chartConfig` draws
 * the chart again (a new type creates it again). Chart.js follows the component's size itself.
 *
 *     {module: ChartJs, downloadPath: url, chartConfig: {type: 'bar', data: {labels, datasets}, options: {onClick: 'event'}}}
 * @class Neo.component.wrapper.ChartJs
 * @extends Neo.component.Base
 */
class ChartJs extends Component {
    static config = {
        className: 'Neo.component.wrapper.ChartJs',
        ntype    : 'chartjs',
        /**
         * Name of the main thread addon for Neo.Main.importAddon(); 'WS/': the addon lives in this workspace
         * @member {String} addonName='WS/ChartJs'
         */
        addonName: 'WS/ChartJs',
        /**
         * Chart.js config, functions by name
         * @member {Object|null} chartConfig_=null
         * @reactive
         */
        chartConfig_: null,
        /**
         * URL of the Chart.js UMD build (chart.umd.js)
         * @member {String|null} downloadPath=null
         */
        downloadPath: null,
        /**
         * Hour cycle of the date formatters ('h23', 'h12'); null: the locale's
         * @member {String|null} hourCycle=null
         */
        hourCycle: null,
        /**
         * Locale of the named formatters; null: the browser's
         * @member {String|null} locale=null
         */
        locale: null,
        style: {
            height: '100%'
        },
        /**
         * Time zone of the date formatters; null: the browser's
         * @member {String|null} timeZone=null
         */
        timeZone: null,
        /**
         * The addon draws into the child; it has no vdom children, so an update leaves the chart alone
         * @member {Object} _vdom
         */
        _vdom:
        {style: {position: 'relative'}, cn: [
            {style: {position: 'absolute', inset: 0}}
        ]}
    }

    /**
     * Counts the creates and removals; an older create that is still waiting for its addon gives up
     * @member {Number} #request=0
     * @private
     */
    #request = 0

    /**
     * Window of the chart the addon holds, null when it holds none
     * @member {String|null} #chartWindowId=null
     * @private
     */
    #chartWindowId = null

    /**
     * @summary The addon's remote methods, once imported.
     * @returns {Object|null}
     */
    get addon() {
        return Neo.ns('Neo.main.addon.ChartJs')
    }

    /**
     * @summary Id of the element the addon draws into.
     * @returns {String}
     */
    get chartId() {
        return this.id + '__chart'
    }

    /**
     * @summary Gives the chart element its id and listens for the addon's events.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.vdom.cn[0].id = me.chartId;
        me.addDomListeners([{chartJsEvent: me.onChartJsEvent, scope: me}])
    }

    /**
     * @summary Draws a created chart with the new config (a create still on its way reads it itself).
     * @param {Object|null} value
     * @param {Object|null} oldValue
     * @protected
     */
    afterSetChartConfig(value, oldValue) {
        let me = this;

        if (oldValue !== undefined && me.#chartWindowId) {
            me.addon?.update({id: me.chartId, config: me.getChartConfig(), windowId: me.#chartWindowId}).catch(() => {})
        }
    }

    /**
     * @summary Creates the chart on mount, removes it on unmount.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        if (value) {
            this.createChart()
        } else if (oldValue !== undefined) {
            this.removeChart()
        }
    }

    /**
     * @summary A move to another window retires the chart in the old one (a cross-window move may skip the unmount);
     * the mount in the new window creates it again.
     * @param {String|null} value
     * @param {String|null} oldValue
     * @protected
     */
    afterSetWindowId(value, oldValue) {
        super.afterSetWindowId(value, oldValue);

        let me = this;

        if (oldValue && value !== oldValue && me.#request) {
            me.removeChart();
            me.mounted && me.createChart()
        }
    }

    /**
     * @summary Imports the addon of this window and creates the chart there. Only the latest create goes out.
     * @returns {Promise<void>}
     * @protected
     */
    async createChart() {
        let me         = this,
            request    = ++me.#request,
            {windowId} = me,
            created;

        try {
            await Neo.Main.importAddon({name: me.addonName, windowId});
            // the chart element may still be on its way to the DOM
            await me.promiseUpdate();

            if (request !== me.#request || !me.mounted || me.isDestroyed || me.windowId !== windowId) {
                return
            }

            me.#chartWindowId = windowId;

            created = await me.addon.create({
                id          : me.chartId,
                config      : me.getChartConfig(),
                downloadPath: me.downloadPath,
                hourCycle   : me.hourCycle,
                locale      : me.locale,
                timeZone    : me.timeZone,
                windowId
            })
        } catch (e) {
            request === me.#request && !me.isDestroyed && me.handleLoadError(String(e?.message || e));
            return
        }

        created && request === me.#request && !me.isDestroyed && me.onChartMounted()
    }

    /**
     * @summary Removes the chart from the addon.
     * @param {...*} args
     */
    destroy(...args) {
        this.removeChart();
        super.destroy(...args)
    }

    /**
     * @summary The Chart.js config sent to the addon.
     * @returns {Object}
     */
    getChartConfig() {
        return this.chartConfig ?? {type: 'bar', data: {labels: [], datasets: []}}
    }

    /**
     * @summary Fires `chartEvent` for a click of a config with `options.onClick: 'event'`.
     * @param {Object} data {name, seriesIndex, index, label}
     * @protected
     */
    onChartJsEvent({name, seriesIndex, index, label}) {
        this.fire('chartEvent', {name, seriesIndex, index, label})
    }

    /**
     * @summary Hook: the chart is created in the main thread.
     */
    onChartMounted() {
    }

    /**
     * @summary Fires `loadError` {error} when the library or the chart could not be created.
     * @param {String} error
     */
    handleLoadError(error) {
        console.warn(error);
        this.fire('loadError', {error})
    }

    /**
     * @summary Removes the chart the addon holds; a create still waiting gives up.
     * @protected
     */
    removeChart() {
        let me = this;

        me.#request++;

        if (me.#chartWindowId) {
            me.addon?.destroy({id: me.chartId, windowId: me.#chartWindowId}).catch(() => {});
            me.#chartWindowId = null
        }
    }
}

export default Neo.setupClass(ChartJs);
