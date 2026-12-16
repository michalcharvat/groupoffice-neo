import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';
import client    from '../jmap/Client.mjs';
import {t}       from '../Translate.mjs';
import {notifyError} from '../Notify.mjs';
import {markerBounds, normalizeLayers, normalizeLines, normalizeMarkers, normalizeWeather} from './mapOptions.mjs';

/**
 * @summary A Leaflet map, drawn by the main thread addon src/main/addon/Leaflet.mjs (Leaflet, marker cluster and
 * measure from views/neo; core needs no amd/leaflet). Tile layers are config only: core has no default layer, a
 * map without `layers` shows no tiles (a default would send the user's IP to a third party).
 *
 *     {module: Map, reference: 'map', flex: 1, center: [52.37, 4.9], zoom: 8,
 *      layers : [{name: 'OpenStreetMap', url: '…/{z}/{x}/{y}.png', attribution: '&copy; OpenStreetMap', maxZoom: 19},
 *                {name: 'Sea marks', url: '…', overlay: true, visible: true}],
 *      markers: [{id: 5, lat: 52.1, lng: 4.3, title: 'Vessel', tooltipHtml: escapeHtml(name), color: '#cb2b3e'},
 *                {id: 'start', lat: 52, lng: 4, shape: 'circle', radius: 4, color: '#ff0000'},
 *                {id: 'ship', lat: 52.2, lng: 4.4, shape: 'html', html: svg, size: [20, 40], rotation: cog}],
 *      lines  : [{id: 'track', points: [[52, 4], [52.2, 4.4]], color: '#ff0000', weight: 2, opacity: .6}],
 *      listeners: {markerClick: ({id, marker}) => …}}
 *
 *     map.markers   = list;               // draws them again (clustered unless cluster: false)
 *     map.lines     = list;               // draws the lines again (never clustered)
 *     map.fitBounds();                    // shows all markers and lines
 *     map.setView([lat, lng], 12);
 *     map.isLoading = t('Loading...');    // mask (neo's own), false removes it
 *
 * Options of amd/leaflet's map, off by default because they talk to third parties or add controls:
 *
 *     weather   : [      // weather overlays in the layer control; the module passes the URLs (core holds none)
 *         {name: t('Radar'), rainviewer: 'radar', url: '…/weather-maps.json', attribution: '…', opacity: .7, maxNativeZoom: 7},
 *         {name: t('Wind'), url: '…/{z}/{x}/{y}.png', opacity: .3}
 *     ],                  // a `rainviewer` layer (url: its frame list) adds a time control bottom left that plays
 *                         // its frames; nothing loads before the user switches an overlay on
 *     dayNight  : true,  // "Day and night" overlay in the layer control (the night side, computed here)
 *     drawExport: true   // draw control with a rectangle: the drawn area is shown, its tiles loaded and downloaded
 *                        // as map-export.png (mask while it runs; tiles of a server without CORS are left out)
 *
 * `attribution`, `tooltipHtml` and a marker's `html` are HTML: the caller escapes what it did not write. Longitudes
 * beyond ±180 stay as given (Leaflet draws them on the neighbouring world copy, so an unwrapped track stays short). Layer URLs are http(s) or
 * relative to GO (e.g. a module's tile proxy). The map draws again when it is shown or resized; neo takes a hidden
 * card out of the DOM, so the map is created again on show, at the view it had. Demo: Dev module, "Map".
 * @class GO.map.Map
 * @extends Neo.component.Base
 */
class LeafletMap extends Component {
    static config = {
        className: 'GO.map.Map',
        ntype    : 'go-map',
        baseCls  : ['go-map'],
        /**
         * Map centre [lat, lng]; follows the user's panning
         * @member {Number[]} center_=[0, 0]
         * @reactive
         */
        center_: [0, 0],
        /**
         * Markers in clusters
         * @member {Boolean} cluster_=true
         * @reactive
         */
        cluster_: true,
        /**
         * "Day and night" overlay in the layer control (classic sf/leaflet's Day Light layer): the night side of the
         * earth, off until the user switches it on, redrawn every minute (none with `layerControl: false`). Computed in the browser, nothing goes out
         * @member {Boolean} dayNight_=false
         * @reactive
         */
        dayNight_: false,
        /**
         * Draw control whose rectangle downloads that part of the map as map-export.png
         * @member {Boolean} drawExport_=false
         * @reactive
         */
        drawExport_: false,
        /**
         * Tile layers [{name, url, attribution, overlay, visible, maxZoom, maxNativeZoom, minZoom, opacity, subdomains}];
         * one base layer shows (the first with `visible`, else the first), overlays with `visible`. More than one
         * layer gets a layer control
         * @member {Object[]} layers_=[]
         * @reactive
         */
        layers_: [],
        /**
         * Layer control when there is a choice (more than one base layer, or an overlay); false shows none (a small
         * map in a detail card)
         * @member {Boolean} layerControl_=true
         * @reactive
         */
        layerControl_: true,
        /**
         * Lines [{id, points: [[lat, lng], …], color, weight, opacity}] (normalizeLines() in mapOptions.mjs), under the
         * markers
         * @member {Object[]} lines_=[]
         * @reactive
         */
        lines_: [],
        /**
         * Markers [{id, lat, lng, title, tooltipHtml, color, shape, radius, html, size, rotation}] (normalizeMarkers()
         * in mapOptions.mjs: shape 'pin', 'circle' or 'html'); one without a valid position is left out
         * @member {Object[]} markers_=[]
         * @reactive
         */
        markers_: [],
        /**
         * Distance and area measure control
         * @member {Boolean} measure_=true
         * @reactive
         */
        measure_: true,
        /**
         * Coordinates under the mouse, bottom left
         * @member {Boolean} mousePosition_=true
         * @reactive
         */
        mousePosition_: true,
        /**
         * Weather overlays [{name, url, attribution, opacity, maxZoom, maxNativeZoom, rainviewer}] (normalizeWeather() in
         * mapOptions.mjs); a `rainviewer` layer ('radar' or 'satellite', `url` is its frame list) adds the time control
         * that plays its frames. Third-party servers: the module passes them, core has none
         * @member {Object[]|null} weather_=null
         * @reactive
         */
        weather_: null,
        /**
         * Zoom level; follows the user's zooming
         * @member {Number} zoom_=2
         * @reactive
         */
        zoom_: 2,
        /**
         * The addon draws into the child; it has no vdom children, so an update leaves the map alone
         * @member {Object} _vdom
         */
        _vdom:
        {style: {position: 'relative'}, cn: [
            {cls: ['go-map-host'], style: {position: 'absolute', inset: 0}}
        ]}
    }

    /**
     * Counts the creates and removals; an older create still waiting for its addon gives up
     * @member {Number} #request=0
     * @private
     */
    #request = 0

    /**
     * Window of the map the addon holds, null when it holds none
     * @member {String|null} #mapWindowId=null
     * @private
     */
    #mapWindowId = null

    /**
     * True while center and zoom take the view the user moved to (no setView back)
     * @member {Boolean} #fromMap=false
     * @private
     */
    #fromMap = false

    /**
     * Normalised markers by id, for markerClick
     * @member {Object} #markerMap={}
     * @private
     */
    #markerMap = {}

    /**
     * Normalised lines, for fitBounds()
     * @member {Object[]} #lines=[]
     * @private
     */
    #lines = []

    /**
     * True while the addon exports a drawn area (the map is masked)
     * @member {Boolean} #exporting=false
     * @private
     */
    #exporting = false

    /**
     * @summary The addon's remote methods, once imported.
     * @returns {Object|null}
     */
    get addon() {
        return Neo.ns('GO.main.addon.Leaflet')
    }

    /**
     * @summary Id of the element the addon draws into.
     * @returns {String}
     */
    get mapId() {
        return this.id + '__map'
    }

    /**
     * @summary Gives the map element its id and listens for the addon's events.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.vdom.cn[0].id = me.mapId;
        me.addDomListeners([
            {leafletExport     : me.onLeafletExport,      scope: me},
            {leafletMarkerClick: me.onLeafletMarkerClick, scope: me},
            {leafletMove       : me.onLeafletMove,        scope: me}
        ])
    }

    /**
     * @summary Moves the drawn map, unless the map itself reported the view.
     * @param {Number[]} value
     * @param {Number[]} oldValue
     * @protected
     */
    afterSetCenter(value, oldValue) {
        oldValue !== undefined && !this.#fromMap && this.callAddon('setView', {center: value, zoom: this.zoom})
    }

    /**
     * @summary Creates the map again with the new setting.
     * @param {*} value
     * @param {*} oldValue
     * @protected
     */
    afterSetCluster(value, oldValue) {
        oldValue !== undefined && this.mounted && this.createMap()
    }

    /**
     * @summary Creates the map again with the new setting.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetDayNight(value, oldValue) {
        oldValue !== undefined && this.mounted && this.createMap()
    }

    /**
     * @summary Creates the map again with the new setting.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetDrawExport(value, oldValue) {
        oldValue !== undefined && this.mounted && this.createMap()
    }

    /**
     * @summary Creates the map again with the new layers.
     * @param {Object[]} value
     * @param {Object[]} oldValue
     * @protected
     */
    afterSetLayers(value, oldValue) {
        oldValue !== undefined && this.mounted && this.createMap()
    }

    /**
     * @summary Draws the new lines.
     * @param {Object[]} value
     * @param {Object[]} oldValue
     * @protected
     */
    afterSetLines(value, oldValue) {
        oldValue !== undefined && this.callAddon('setLines', {lines: this.getLines()})
    }

    /**
     * @summary Draws the new markers.
     * @param {Object[]} value
     * @param {Object[]} oldValue
     * @protected
     */
    afterSetMarkers(value, oldValue) {
        oldValue !== undefined && this.callAddon('setMarkers', {markers: this.getMarkers()})
    }

    /**
     * @summary Creates the map again with the new setting.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMeasure(value, oldValue) {
        oldValue !== undefined && this.mounted && this.createMap()
    }

    /**
     * @summary Creates the map again with the new setting.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMousePosition(value, oldValue) {
        oldValue !== undefined && this.mounted && this.createMap()
    }

    /**
     * @summary Creates the map again with the new setting.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetLayerControl(value, oldValue) {
        oldValue !== undefined && this.mounted && this.createMap()
    }

    /**
     * @summary Creates the map on mount, removes it on unmount.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        if (value) {
            this.createMap()
        } else if (oldValue !== undefined) {
            this.removeMap()
        }
    }

    /**
     * @summary Creates the map again with the new setting.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetWeather(value, oldValue) {
        oldValue !== undefined && this.mounted && this.createMap()
    }

    /**
     * @summary Zooms the drawn map, unless the map itself reported the view.
     * @param {Number} value
     * @param {Number} oldValue
     * @protected
     */
    afterSetZoom(value, oldValue) {
        oldValue !== undefined && !this.#fromMap && this.callAddon('setView', {center: this.center, zoom: value})
    }

    /**
     * @summary Calls a remote method of the addon for this map; nothing without a drawn map.
     * @param {String} method
     * @param {Object} data
     * @returns {Promise<Boolean>} false without a map
     * @protected
     */
    async callAddon(method, data) {
        let me = this;
        return me.#mapWindowId ? me.addon[method]({...data, id: me.mapId, windowId: me.#mapWindowId}).catch(() => false) : false
    }

    /**
     * @summary Imports the addon of this window and creates the map there. Only the latest create goes out.
     * @returns {Promise<void>}
     * @protected
     */
    async createMap() {
        let me         = this,
            request    = ++me.#request,
            {windowId} = me,
            created, sent;

        // the addon replaces the map and sends no `end` for its running export
        if (me.#exporting) {
            me.#exporting = false;
            me.isLoading  = false
        }

        try {
            await Neo.Main.importAddon({name: 'WS/Leaflet', windowId});
            // the map element may still be on its way to the DOM
            await me.promiseUpdate();

            if (request !== me.#request || !me.mounted || me.isDestroyed || me.windowId !== windowId) {
                return
            }

            me.#mapWindowId = windowId;
            sent = {center: me.center, lines: me.lines, markers: me.markers, zoom: me.zoom};

            created = await me.addon.create({
                id           : me.mapId,
                baseUrl      : client.baseUrl + 'views/neo/',
                center       : me.center,
                zoom         : me.zoom,
                cluster      : me.cluster,
                layerControl : me.layerControl,
                layers       : normalizeLayers(me.layers).map(layer => ({...layer, url: me.layerUrl(layer.url)})),
                lines        : me.getLines(),
                markers      : me.getMarkers(),
                measure      : me.measure,
                mousePosition: me.mousePosition,
                weather      : normalizeWeather(me.weather).map(layer => ({...layer, url: me.layerUrl(layer.url)})),
                drawExport   : me.drawExport,
                dayNight     : me.dayNight,
                texts        : me.getTexts(),
                windowId
            })
        } catch (e) {
            if (request === me.#request && !me.isDestroyed) {
                console.warn(e);
                me.fire('loadError', {error: String(e?.message || e)})
            }
            return
        }

        if (created && request === me.#request && !me.isDestroyed) {
            // changed while the library loaded: the addon had no map to take them yet
            me.lines   !== sent.lines   && await me.callAddon('setLines', {lines: me.getLines()});
            me.markers !== sent.markers && await me.callAddon('setMarkers', {markers: me.getMarkers()});
            (me.center !== sent.center || me.zoom !== sent.zoom) && await me.callAddon('setView', {center: me.center, zoom: me.zoom});
            // removed or created again while the resends ran
            request === me.#request && !me.isDestroyed && me.fire('mapReady', {component: me})
        }
    }

    /**
     * @summary Removes the map from the addon.
     * @param {...*} args
     */
    destroy(...args) {
        this.removeMap();
        super.destroy(...args)
    }

    /**
     * @summary Shows all markers and lines, or a box.
     * @param {Number[][]|null} [bounds=null] [[south, west], [north, east]]; null: around the markers and lines
     * @param {Object} [options={}]
     * @param {Number} [options.padding=20] px around the box
     * @param {Number} [options.maxZoom=15] highest zoom (one marker would zoom in all the way)
     * @returns {Promise<Boolean>} false without a map, markers or lines
     */
    async fitBounds(bounds = null, {padding = 20, maxZoom = 15} = {}) {
        bounds ??= markerBounds(Object.values(this.#markerMap), this.#lines);
        return bounds ? this.callAddon('fitBounds', {bounds, padding, maxZoom}) : false
    }

    /**
     * @summary The lines for the addon, kept for fitBounds().
     * @returns {Object[]}
     * @protected
     */
    getLines() {
        return this.#lines = normalizeLines(this.lines)
    }

    /**
     * @summary The markers for the addon, and the id map for markerClick.
     * @returns {Object[]}
     * @protected
     */
    getMarkers() {
        const markers = normalizeMarkers(this.markers);

        this.#markerMap = Object.fromEntries(markers.map(marker => [marker.id, marker]));
        return markers
    }

    /**
     * @summary The translated texts of the controls.
     * @returns {Object}
     * @protected
     */
    getTexts() {
        return {
            draw: {
                button     : t('Export an area as image'),
                start      : t('Click and drag to draw the area to export'),
                end        : t('Release the mouse to export'),
                cancel     : t('Cancel'),
                cancelTitle: t('Cancel')
            },
            dayNight          : t('Day and night'),
            mousePositionEmpty: '',
            measure: {
                title            : t('Measure'),
                linearMeasurement: t('Distance measurement'),
                areaMeasurement  : t('Area measurement'),
                start            : t('Start')
            }
        }
    }

    /**
     * @summary A layer URL template; a relative one (no scheme, no leading slash) is below GO's root.
     * @param {String} url
     * @returns {String} with the {z}/{x}/{y} placeholders as they were
     * @protected
     */
    layerUrl(url) {
        return /^(https?:|\/)/i.test(url) ? url : client.baseUrl + url
    }

    /**
     * @summary Masks the map while the drawn area is exported; tells the user when it failed.
     * @param {Object} data {state: 'start'|'error'|'end', error}
     * @protected
     */
    onLeafletExport({state, error}) {
        let me = this;

        if (state === 'start') {
            me.#exporting = true;
            me.isLoading  = t('Exporting...')
        } else if (state === 'end') {
            me.#exporting = false;
            me.isLoading  = false
        } else if (state === 'error') {
            // the addon's detail is English: console only
            console.warn('GO.map.Map export:', error);
            notifyError(me, new Error(t('The map could not be exported')))
        }
    }

    /**
     * @summary Fires `markerClick` {id, marker} for a click (or Enter) on a marker.
     * @param {Object} data {markerId}
     * @protected
     */
    onLeafletMarkerClick({markerId}) {
        const marker = this.#markerMap[markerId];
        marker && this.fire('markerClick', {component: this, id: marker.id, marker})
    }

    /**
     * @summary Takes the view the user moved to, so a map created again (shown again) opens there.
     * @param {Object} data {center, zoom}
     * @protected
     */
    onLeafletMove({center, zoom}) {
        let me = this;

        me.#fromMap = true;
        me.set({center, zoom});
        me.#fromMap = false
    }

    /**
     * @summary Removes the map the addon holds; a create still waiting gives up.
     * @protected
     */
    removeMap() {
        let me = this;

        me.#request++;

        // the addon sends no `end` for the export of a map it removes
        if (me.#exporting) {
            me.#exporting = false;
            me.isDestroyed || (me.isLoading = false)
        }

        if (me.#mapWindowId) {
            me.addon?.destroy({id: me.mapId, windowId: me.#mapWindowId}).catch(() => {});
            me.#mapWindowId = null
        }
    }

    /**
     * @summary Moves the map.
     * @param {Number[]} center [lat, lng]
     * @param {Number|null} [zoom=null] null keeps the zoom
     * @returns {Promise<Boolean>} false without a drawn map (it opens at the new view)
     */
    setView(center, zoom = null) {
        let me = this;

        me.#fromMap = true;
        me.set(zoom === null ? {center} : {center, zoom});
        me.#fromMap = false;

        return me.callAddon('setView', {center, zoom})
    }
}

export default Neo.setupClass(LeafletMap);
