import Base      from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';
import DomAccess from '../../../node_modules/neo.mjs/src/main/DomAccess.mjs';
import DomEvents from '../../../node_modules/neo.mjs/src/main/DomEvents.mjs';
import {EXPORT_FILE_NAME, exportBox, nightPolygon, pinSvg} from '../../map/mapOptions.mjs';

/**
 * Scripts in load order, relative to views/neo/: Leaflet, markercluster and leaflet-draw from node_modules
 * (package.json); vendored in lib/: the measure plugin (ptma/Leaflet.Measure, MIT, the copy of amd/leaflet) and
 * Leaflet.TimeDimension 1.1.1 (MIT) with iso8601-js-period 0.2.1 (Apache 2.0) and the RainViewer layer (MIT,
 * changed: lib/leaflet-timedimension/rainviewer.js); TimeDimension needs a package of its own, which the release
 * build does not keep (buildScripts/release.mjs). `?v=` busts the cache.
 * @type {String[]}
 */
const SCRIPTS = [
    'node_modules/leaflet/dist/leaflet.js?v=1.9.4',
    'node_modules/leaflet.markercluster/dist/leaflet.markercluster.js?v=1.5.3',
    'node_modules/leaflet-draw/dist/leaflet.draw.js?v=1.0.4',
    'lib/leaflet-measure/leaflet.measure.js?v=1',
    'lib/leaflet-timedimension/iso8601.js?v=0.2.1',
    'lib/leaflet-timedimension/leaflet.timedimension.min.js?v=1.1.1',
    'lib/leaflet-timedimension/rainviewer.js?v=3'
];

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
    'node_modules/leaflet-draw/dist/leaflet.draw.css?v=1.0.4',
    'lib/leaflet-measure/leaflet.measure.css?v=1',
    'lib/leaflet-timedimension/leaflet.timedimension.control.css?v=1'
];

/** Longest wait of an export for the tiles of the drawn area, in ms; also per image it loads again */
const EXPORT_TILE_WAIT = 10000;

/** Wait of an export for the fade in of the last tiles, in ms (Leaflet's fade is 200 ms) */
const EXPORT_FADE_WAIT = 300;

/**
 * @summary Main thread side of GO.map.Map: Leaflet needs the real DOM. Loaded per window by the map:
 *
 *     await Neo.Main.importAddon({name: 'WS/Leaflet', windowId})
 *
 * The library loads on the first create() from views/neo (no amd/leaflet, no CDN). A map follows the size of its
 * host (ResizeObserver: shown again, resized), and sends the DOM events `leafletMarkerClick` {markerId},
 * `leafletMove` {center, zoom} and `leafletExport` {state: 'start'|'error'|'end', error} (always an `end`) to the App
 * worker.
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
                'setLines',
                'setMarkers',
                'setView'
            ]
        }
    }

    /**
     * host id → {map, lineLayer, markerLayer, observer, frame}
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

            if (!globalThis.L?.markerClusterGroup || !globalThis.L.Control?.Measure || !globalThis.L.Control.Draw ||
                !globalThis.L.timeDimension?.layer?.rainviewer) {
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
     * @param {Object[]} data.lines normalised lines
     * @param {Object[]} data.markers normalised markers
     * @param {Boolean} data.cluster markers in clusters
     * @param {Boolean} data.mousePosition
     * @param {Boolean} data.measure
     * @param {Boolean} data.layerControl false: no layer control
     * @param {Object[]} data.weather normalised weather overlays (normalizeWeather()), absolute URLs; a RainViewer one adds
     * the time control
     * @param {Boolean} data.drawExport draw control whose rectangle exports that part of the map as a PNG
     * @param {Boolean} data.dayNight the night side as an overlay, off until switched on, redrawn every minute
     * @param {Object} data.texts translated texts: measure {…L.Measure}, mousePositionEmpty, dayNight,
     * draw {button, start, end, cancel, cancelTitle}
     * @returns {Promise<Boolean>} false when the host is gone or a newer create or a destroy came first
     */
    async create({id, baseUrl, center, zoom, layers = [], layerControl = true, lines = [], markers = [], cluster = true, mousePosition = true, measure = true,
                  weather = [], drawExport = false, dayNight = false, texts = {}}) {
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
        map     = L.map(host, {zoomControl: true, maxZoom, ...(weather.some(layer => layer.rainviewer) ? me.timeDimensionOptions() : {})});
        entry   = me.maps[id] = {map, cluster, lineLayer: null, markerLayer: null, observer: null, frame: 0, exporting: false, nightTimer: 0};

        try {
            map.setView(center, zoom);
            map.attributionControl.setPrefix(false);
            // a pane under the overlay pane: lines drawn again stay under circle markers (also vectors)
            map.createPane('goLines').style.zIndex = 350;

            layers.forEach(layer => {
                const tiles = L.tileLayer(layer.url, layer.options);

                (layer.overlay ? overlays : base)[escapeHtml(layer.name)] = tiles;
                layer.visible && tiles.addTo(map)
            });

            weather.forEach(layer => {
                overlays[escapeHtml(layer.name)] = layer.rainviewer ?
                    L.timeDimension.layer.rainviewer(layer.url, {...layer.options, type: layer.rainviewer}) :
                    L.tileLayer(layer.url, layer.options)
            });

            // without the layer control nobody could switch it on
            if (dayNight && layerControl) {
                // classic L.DayLightLayer's look: black at half opacity, no outline
                const night = L.polygon(nightPolygon(), {interactive: false, stroke: false, fillColor: '#000', fillOpacity: .5}),
                      draw  = () => night.setLatLngs(nightPolygon());

                overlays[escapeHtml(texts.dayNight || '')] = night;
                night.on('add', draw);
                entry.nightTimer = setInterval(() => map.hasLayer(night) && draw(), 60000)
            }

            // hideSingleBase: one base layer alone shows no choice, an overlay always can be switched
            if (layerControl && (Object.keys(overlays).length || Object.keys(base).length > 1)) {
                L.control.layers(base, overlays, {hideSingleBase: true}).addTo(map)
            }

            if (measure) {
                Object.assign(L.Measure, texts.measure || {});
                L.control.measure({position: 'topleft', title: texts.measure?.title || ''}).addTo(map)
            }

            mousePosition && me.mousePositionControl(L, texts.mousePositionEmpty || '').addTo(map);
            drawExport && me.addDrawExport(id, L, map, texts.draw || {});

            me.setLines({id, lines});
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
     * @summary Map options of the time control that plays the frames of the time layers (classic amd/leaflet's).
     * @returns {Object}
     */
    timeDimensionOptions() {
        return {
            timeDimension              : true,
            timeDimensionControl       : true,
            timeDimensionControlOptions: {
                position     : 'bottomleft',
                playerOptions: {transitionTime: 1000, loop: true},
                timeZones    : ['Local']
            }
        }
    }

    /**
     * @summary Adds the draw control with only the rectangle: a drawn rectangle exports that part of the map.
     * @param {String} id host id
     * @param {Object} L Leaflet
     * @param {Object} map
     * @param {Object} texts {button, start, end, cancel, cancelTitle}
     */
    addDrawExport(id, L, map, texts) {
        let me    = this,
            local = L.drawLocal;

        // leaflet-draw reads its texts from one global object when a toolbar or handler is created; the titles are
        // innerHTML (a button title also goes into its screen reader span)
        texts.button      && (local.draw.toolbar.buttons.rectangle = escapeHtml(texts.button));
        texts.start       && (local.draw.handlers.rectangle.tooltip.start = escapeHtml(texts.start));
        texts.end         && (local.draw.handlers.simpleshape.tooltip.end = escapeHtml(texts.end));
        texts.cancel      && (local.draw.toolbar.actions.text = escapeHtml(texts.cancel));
        texts.cancelTitle && (local.draw.toolbar.actions.title = escapeHtml(texts.cancelTitle));

        map.addControl(new L.Control.Draw({
            draw: {rectangle: {showArea: false}, polyline: false, polygon: false, circle: false, marker: false, circlemarker: false}
        }));

        map.on(L.Draw.Event.CREATED, e => me.exportArea(id, e.layer.getBounds()))
    }

    /**
     * @summary Shows the drawn box, waits for its tiles and downloads it as map-export.png.
     * @param {String} id host id
     * @param {Object} bounds L.LatLngBounds of the drawn rectangle
     * @returns {Promise<void>}
     */
    async exportArea(id, bounds) {
        let me    = this,
            entry = me.maps[id],
            map   = entry?.map,
            blob;

        if (!map || entry.exporting) {
            return
        }

        entry.exporting = true;
        me.emit(id, 'leafletExport', {state: 'start'});

        try {
            map.fitBounds(bounds, {animate: false});
            await me.tilesLoaded(map);

            blob = await me.renderPng(map, bounds);

            // a map removed or created again meanwhile: its worker side cleared the mask
            if (me.maps[id] !== entry) {
                return
            }

            if (!blob) {
                throw new Error('The drawn area is not on the map')
            }

            me.saveBlob(blob, EXPORT_FILE_NAME)
        } catch (e) {
            console.warn(e);
            me.maps[id] === entry && me.emit(id, 'leafletExport', {state: 'error', error: String(e?.message || e)})
        } finally {
            entry.exporting = false;
            me.maps[id] === entry && me.emit(id, 'leafletExport', {state: 'end'})
        }
    }

    /**
     * @summary Waits until no tile layer of the map loads any more, at most EXPORT_TILE_WAIT.
     * @param {Object} map
     * @returns {Promise<void>}
     */
    async tilesLoaded(map) {
        const end     = Date.now() + EXPORT_TILE_WAIT,
              loading = () => {
                  let busy = false;
                  map.eachLayer(layer => busy ||= !!layer.isLoading?.());
                  return busy
              };

        // the first frame lets Leaflet start the tiles of the new view
        do {
            await new Promise(resolve => setTimeout(resolve, 100))
        } while (loading() && Date.now() < end);

        // Leaflet fades a loaded tile in for 200 ms: opacity is read from the DOM
        await new Promise(resolve => setTimeout(resolve, EXPORT_FADE_WAIT))
    }

    /**
     * @summary Draws what the map shows inside the box on a canvas: the tiles and marker images in their opacity,
     * the SVG markers and the vector overlay (measured lines, shapes). Images without CORS are left out (they would
     * make the canvas unreadable); cluster bubbles are HTML and left out too.
     * @param {Object} map
     * @param {Object} bounds L.LatLngBounds
     * @returns {Promise<Blob|null>} null when the box is not on the map
     */
    async renderPng(map, bounds) {
        const container = map.getContainer(),
              rect      = container.getBoundingClientRect(),
              nw        = map.latLngToContainerPoint(bounds.getNorthWest()),
              se        = map.latLngToContainerPoint(bounds.getSouthEast()),
              box       = exportBox([nw.x, nw.y], [se.x, se.y], rect.width, rect.height),
              items     = [];

        if (!box) {
            return null
        }

        container.querySelectorAll('img.leaflet-tile-loaded, .leaflet-marker-pane img, .leaflet-marker-pane svg, .leaflet-goLines-pane svg, .leaflet-overlay-pane svg')
            .forEach(el => {
                const opacity = this.visibleOpacity(el, container),
                      r       = el.getBoundingClientRect();

                if (opacity > 0 && r.width && r.height) {
                    const src = el.tagName.toLowerCase() === 'img' ? el.src :
                        'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(el));

                    items.push({src, opacity, order: this.stackOrder(el), x: r.left - rect.left - box.x,
                        y: r.top - rect.top - box.y, width: r.width, height: r.height})
                }
            });

        // stable: same order keeps the DOM order
        items.sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2]);

        const canvas  = document.createElement('canvas'),
              context = canvas.getContext('2d'),
              images  = await Promise.all(items.map(item => this.loadImage(item.src)));

        canvas.width  = box.width;
        canvas.height = box.height;

        items.forEach((item, i) => {
            if (images[i]) {
                context.globalAlpha = item.opacity;
                context.drawImage(images[i], item.x, item.y, item.width, item.height)
            }
        });

        return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    }

    /**
     * @summary Where an element is painted: its pane's z-index, then its tile layer's (a base layer switched on later
     * comes later in the DOM but stays under the overlays).
     * @param {HTMLElement} el
     * @returns {Number[]} [pane, layer]
     */
    stackOrder(el) {
        const z = node => Number.parseInt(node ? getComputedStyle(node).zIndex : '', 10) || 0;

        // Leaflet stacks marker icons by their own z-index (southern on top)
        return [z(el.closest('.leaflet-pane:not(.leaflet-map-pane)')), z(el.closest('.leaflet-layer')), z(el)]
    }

    /**
     * @summary The opacity an element shows with: its own and that of its parents up to the map, 0 when hidden.
     * @param {HTMLElement} el
     * @param {HTMLElement} container the map
     * @returns {Number}
     */
    visibleOpacity(el, container) {
        let opacity = 1;

        for (let node = el; node && node !== container; node = node.parentElement) {
            const style = getComputedStyle(node);

            if (style.display === 'none' || style.visibility === 'hidden') {
                return 0
            }

            opacity *= Number(style.opacity)
        }

        return opacity
    }

    /**
     * @summary Loads an image for the canvas, with CORS.
     * @param {String} src
     * @returns {Promise<HTMLImageElement|null>} null when it fails or its server allows no CORS
     */
    loadImage(src) {
        return new Promise(resolve => {
            const image = new Image(),
                  timer = setTimeout(() => {image.src = ''; resolve(null)}, EXPORT_TILE_WAIT);

            image.crossOrigin = 'anonymous';
            image.onload      = () => {clearTimeout(timer); resolve(image)};
            image.onerror     = () => {clearTimeout(timer); resolve(null)};
            image.src         = src
        })
    }

    /**
     * @summary Hands a file to the browser's download.
     * @param {Blob} blob
     * @param {String} fileName
     */
    saveBlob(blob, fileName) {
        const a   = document.createElement('a'),
              url = URL.createObjectURL(blob);

        a.href     = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 0)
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
     * @summary A Leaflet layer for a marker: the pin, a circle marker or a div icon with the caller's HTML.
     * @param {Object} L Leaflet
     * @param {Object} marker normalised marker (mapOptions.mjs)
     * @returns {Object} L.Marker or L.CircleMarker
     * @protected
     */
    createMarker(L, marker) {
        const latLng = [marker.lat, marker.lng],
              title  = marker.tooltipHtml ? '' : marker.title,
              [w, h] = marker.size;

        if (marker.shape === 'circle') {
            return L.circleMarker(latLng, {radius: marker.radius, color: marker.color, fillOpacity: .8})
        }

        // rotation is a checked number; the wrapper turns the HTML about the centre, which sits on the position
        return L.marker(latLng, {title, icon: marker.shape === 'html' ?
            L.divIcon({className: 'go-map-pin', iconSize: [w, h], iconAnchor: [w / 2, h / 2], tooltipAnchor: [0, -h / 2],
                html: `<div style="width:${w}px;height:${h}px;transform:rotate(${marker.rotation}deg)">${marker.html}</div>`}) :
            L.divIcon({className: 'go-map-pin', html: pinSvg(marker.color), iconSize: [25, 41], iconAnchor: [12, 41], tooltipAnchor: [0, -30]})
        })
    }

    /**
     * @summary Replaces the lines of a map; they lie under the markers (pane goLines below the overlay pane).
     * @param {Object} data
     * @param {String} data.id
     * @param {Object[]} data.lines normalised lines (mapOptions.mjs)
     * @returns {Boolean} false without a map
     */
    setLines({id, lines = []}) {
        const entry = this.maps[id],
              L     = globalThis.L;

        if (!entry) {
            return false
        }

        entry.lineLayer?.remove();
        entry.lineLayer = L.layerGroup(lines.map(line =>
            L.polyline(line.points, {pane: 'goLines', color: line.color, weight: line.weight, opacity: line.opacity}))).addTo(entry.map);
        return true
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
            const item = me.createMarker(L, marker);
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
            clearInterval(entry.nightTimer);
            // remove() ends a running pan with a moveend: no view of a map that is going away
            entry.map.off('moveend');
            // the time control's player runs on an interval that remove() does not stop
            entry.map.timeDimensionControl?._player?.stop();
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
