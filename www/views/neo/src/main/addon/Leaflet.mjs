import Base      from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';
import DomAccess from '../../../node_modules/neo.mjs/src/main/DomAccess.mjs';
import DomEvents from '../../../node_modules/neo.mjs/src/main/DomEvents.mjs';
import {pinSvg}  from '../../map/mapOptions.mjs';

/**
 * Scripts in load order, relative to views/neo/: Leaflet and markercluster from node_modules (package.json), the
 * measure plugin (ptma/Leaflet.Measure, MIT, the copy of amd/leaflet) vendored in lib/. `?v=` busts the cache.
 * @type {String[]}
 */
const SCRIPTS = [
    'node_modules/leaflet/dist/leaflet.js?v=1.9.4',
    'node_modules/leaflet.markercluster/dist/leaflet.markercluster.js?v=1.5.3',
    'lib/leaflet-measure/leaflet.measure.js?v=1'
];

/** @type {String[]} */
/** Zoom limit of a map whose layers set none (markercluster needs one); Leaflet's tile layer default */
const DEFAULT_MAX_ZOOM = 18;

/**
 * @summary Escapes text for innerHTML (Leaflet's layer control writes layer names as HTML).
 * @param {String} text
 * @returns {String}
 */
const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);

const STYLES = [
    'node_modules/leaflet/dist/leaflet.css?v=1.9.4',
    'node_modules/leaflet.markercluster/dist/MarkerCluster.css?v=1.5.3',
    'node_modules/leaflet.markercluster/dist/MarkerCluster.Default.css?v=1.5.3',
    'lib/leaflet-measure/leaflet.measure.css?v=1'
];

/**
 * @summary Main thread side of GO.map.Map: Leaflet needs the real DOM. Loaded per window by the map:
 *
 *     await Neo.Main.importAddon({name: 'WS/Leaflet', windowId})
 *
 * The library loads on the first create() from views/neo (no amd/leaflet, no CDN). A map follows the size of its
 * host (ResizeObserver: shown again, resized), and sends the DOM events `leafletMarkerClick` {markerId} and
 * `leafletMove` {center, zoom} to the App worker.
 * @class GO.main.addon.Leaflet
 * @extends Neo.main.addon.Base
 */
class Leaflet extends Base {
    static config = {
        className: 'GO.main.addon.Leaflet',
        // the library is loaded on the first create()
        preloadFilesDelay: false,
        remote: {
            app: [
                'create',
                'destroy',
                'fitBounds',
                'setMarkers',
                'setView'
            ]
        }
    }

    /**
     * host id → {map, markerLayer, observer, frame}
     * @member {Object} maps={}
     */
    maps = {}

    /**
     * host id → token of its latest create(); destroy() drops it, so a create waiting for the library gives up
     * @member {Object} tokens={}
     */
    tokens = {}

    /**
     * The library load while or after it runs; a failed load is forgotten so the next create tries again
     * @member {Promise<void>|null} loading=null
     */
    loading = null

    /**
     * True once the style sheets are in the page (a retry of a failed script load adds them only once)
     * @member {Boolean} stylesAdded=false
     */
    stylesAdded = false

    /**
     * @summary Loads Leaflet, its plugins and styles in order, once per window.
     * @param {String} baseUrl URL of views/neo/ with a trailing slash
     * @returns {Promise<void>}
     */
    loadLibrary(baseUrl) {
        let me = this;

        me.loading ??= (async () => {
            me.stylesAdded || STYLES.forEach(file => {
                const link = document.createElement('link');

                link.rel  = 'stylesheet';
                link.href = baseUrl + file;
                document.head.appendChild(link)
            });
            me.stylesAdded = true;

            for (const file of SCRIPTS) {
                await DomAccess.loadScript(baseUrl + file)
            }

            if (!globalThis.L?.markerClusterGroup || !globalThis.L.Control?.Measure) {
                throw new Error('Leaflet did not load')
            }
        })().catch(e => {
            me.loading = null;
            throw new Error('Leaflet: ' + (e?.message || 'the script did not load'))
        });

        return me.loading
    }

    /**
     * @summary Creates (or replaces) the map in a host element.
     * @param {Object} data
     * @param {String} data.id host element id
     * @param {String} data.baseUrl URL of views/neo/
     * @param {Number[]} data.center [lat, lng]
     * @param {Number} data.zoom
     * @param {Object[]} data.layers normalised layers (mapOptions.mjs), absolute URLs
     * @param {Object[]} data.markers normalised markers
     * @param {Boolean} data.cluster markers in clusters
     * @param {Boolean} data.mousePosition
     * @param {Boolean} data.measure
     * @param {Object} data.texts translated texts: measure {…L.Measure}, mousePositionEmpty
     * @returns {Promise<Boolean>} false when the host is gone or a newer create or a destroy came first
     */
    async create({id, baseUrl, center, zoom, layers = [], markers = [], cluster = true, mousePosition = true, measure = true, texts = {}}) {
        let me    = this,
            token = me.tokens[id] = {},
            L, host, map, entry, maxZoom, base = Object.create(null), overlays = Object.create(null);

        await me.loadLibrary(baseUrl);

        host = DomAccess.getElement(id);

        if (me.tokens[id] !== token || !host) {
            return false
        }

        me.removeMap(id);

        L       = globalThis.L;
        // markercluster needs a finite zoom limit, also on a map without layers
        maxZoom = Math.max(...layers.map(layer => layer.options.maxZoom ?? DEFAULT_MAX_ZOOM), DEFAULT_MAX_ZOOM);
        map     = L.map(host, {zoomControl: true, maxZoom});
        entry   = me.maps[id] = {map, cluster, markerLayer: null, observer: null, frame: 0};

        try {
            map.setView(center, zoom);
            map.attributionControl.setPrefix(false);

            layers.forEach(layer => {
                const tiles = L.tileLayer(layer.url, layer.options);

                (layer.overlay ? overlays : base)[escapeHtml(layer.name)] = tiles;
                layer.visible && tiles.addTo(map)
            });

            // hideSingleBase: one base layer alone shows no choice, an overlay always can be switched
            if (Object.keys(overlays).length || Object.keys(base).length > 1) {
                L.control.layers(base, overlays, {hideSingleBase: true}).addTo(map)
            }

            if (measure) {
                Object.assign(L.Measure, texts.measure || {});
                L.control.measure({position: 'topleft', title: texts.measure?.title || ''}).addTo(map)
            }

            mousePosition && me.mousePositionControl(L, texts.mousePositionEmpty || '').addTo(map);

            me.setMarkers({id, markers});
        } catch (e) {
            // a half built map would keep the host ("Map container is already initialized")
            me.removeMap(id);
            throw e
        }

        map.on('moveend', () => {
            const c = map.getCenter();
            me.emit(id, 'leafletMove', {center: [c.lat, c.lng], zoom: map.getZoom()})
        });

        // created in a hidden card, shown again or resized: Leaflet measures again
        entry.observer = new ResizeObserver(() => {
            cancelAnimationFrame(entry.frame);
            entry.frame = requestAnimationFrame(() => host.clientWidth && host.clientHeight && map.invalidateSize())
        });
        entry.observer.observe(host);

        return true
    }

    /**
     * @summary A control with the coordinates under the mouse.
     * @param {Object} L Leaflet
     * @param {String} emptyText shown while the mouse is outside the map
     * @returns {Object} L.Control
     */
    mousePositionControl(L, emptyText) {
        const Control = L.Control.extend({
            options: {position: 'bottomleft'},

            onAdd(map) {
                const el = this._container = L.DomUtil.create('div', 'leaflet-control-mouseposition');

                L.DomEvent.disableClickPropagation(el);
                el.textContent = emptyText;
                this._move = e => el.textContent = L.Util.formatNum(e.latlng.lat, 5) + ' : ' + L.Util.formatNum(e.latlng.lng, 5);
                this._out  = () => el.textContent = emptyText;
                map.on('mousemove', this._move).on('mouseout', this._out);
                return el
            },

            onRemove(map) {
                map.off('mousemove', this._move).off('mouseout', this._out)
            }
        });

        return new Control()
    }

    /**
     * @summary Replaces the markers of a map.
     * @param {Object} data
     * @param {String} data.id
     * @param {Object[]} data.markers normalised markers (mapOptions.mjs); tooltipHtml is HTML the caller escaped
     * @returns {Boolean} false without a map
     */
    setMarkers({id, markers = []}) {
        let me    = this,
            entry = me.maps[id],
            L     = globalThis.L,
            layer;

        if (!entry) {
            return false
        }

        entry.markerLayer?.remove();
        layer = entry.markerLayer = entry.cluster ? L.markerClusterGroup() : L.layerGroup();

        markers.forEach(marker => {
            const item = L.marker([marker.lat, marker.lng], {
                title: marker.tooltipHtml ? '' : marker.title,
                icon : L.divIcon({className: 'go-map-pin', html: pinSvg(marker.color), iconSize: [25, 41], iconAnchor: [12, 41], tooltipAnchor: [0, -30]})
            });

            // Leaflet's alt is for <img> icons only; the element is created again when a cluster opens
            marker.title && item.on('add', () => item.getElement()?.setAttribute('aria-label', marker.title));
            marker.tooltipHtml && item.bindTooltip(marker.tooltipHtml, {direction: 'top'});
            // Leaflet fires click for Enter on a focused marker too
            item.on('click', () => me.emit(id, 'leafletMarkerClick', {markerId: marker.id}));
            layer.addLayer(item)
        });

        layer.addTo(entry.map);
        return true
    }

    /**
     * @summary Moves the map.
     * @param {Object} data
     * @param {String} data.id
     * @param {Number[]} data.center [lat, lng]
     * @param {Number|null} [data.zoom] null keeps the zoom
     * @returns {Boolean} false without a map
     */
    setView({id, center, zoom = null}) {
        const map = this.maps[id]?.map;

        map?.setView(center, zoom ?? map.getZoom());
        return !!map
    }

    /**
     * @summary Shows a box.
     * @param {Object} data
     * @param {String} data.id
     * @param {Number[][]} data.bounds [[south, west], [north, east]]
     * @param {Number} [data.padding=20] px around the box
     * @param {Number|null} [data.maxZoom] highest zoom, e.g. for a single marker
     * @returns {Boolean} false without a map
     */
    fitBounds({id, bounds, padding = 20, maxZoom = null}) {
        const map = this.maps[id]?.map;

        map?.fitBounds(bounds, {padding: [padding, padding], ...(maxZoom === null ? {} : {maxZoom})});
        return !!map
    }

    /**
     * @summary Removes the map of a host and a create still waiting for it.
     * @param {Object} data
     * @param {String} data.id
     */
    destroy({id}) {
        delete this.tokens[id];
        this.removeMap(id)
    }

    /**
     * @summary Removes a created map and stops watching its host.
     * @param {String} id
     */
    removeMap(id) {
        const entry = this.maps[id];

        if (entry) {
            cancelAnimationFrame(entry.frame);
            entry.observer?.disconnect();
            // remove() ends a running pan with a moveend: no view of a map that is going away
            entry.map.off('moveend');
            entry.map.remove();
            delete this.maps[id]
        }
    }

    /**
     * @summary Sends an event to the App worker as a DOM event of the host.
     * @param {String} id host id
     * @param {String} type
     * @param {Object} data
     */
    emit(id, type, data) {
        const host = DomAccess.getElement(id);

        host && DomEvents.sendMessageToApp({
            ...data,
            id,
            path: DomEvents.getPathFromElement(host).map(el => DomEvents.getTargetData(el)),
            type
        })
    }
}

export default Neo.setupClass(Leaflet);
