/**
 * DOM-free helpers of GO.map.Map and its main thread addon (src/main/addon/Leaflet.mjs): they check the layers and
 * markers a caller passes, so the addon only gets values it can hand to Leaflet as they are.
 */

/** Pin colour of a marker without a valid `color` (Leaflet's blue) */
export const DEFAULT_COLOR = '#2a81cb';

/** Frame list of the RainViewer radar layer */
export const RAINVIEWER_URL = 'https://api.rainviewer.com/public/weather-maps.json';

/** Tile base of the openportguide weather layers */
const OPENPORTGUIDE_URL = 'https://weather.openportguide.de/tiles/actual/';

/**
 * Weather overlays of `weather: true`, as amd/leaflet's map has them (without its satellite layer). The URLs are fixed here (the addon builds the
 * layers from this list, a caller passes no URL); `name` is the English text, `hours` goes into
 * "Precipitation in {hours} h". `rainviewer` layers are time layers: the time control plays their frames.
 * @type {Object[]} {key, name, hours, rainviewer, maxNativeZoom, url, opacity}
 */
export const WEATHER_LAYERS = [
    // RainViewer serves radar up to zoom 7 (enlarged above) and no satellite frames since 2026
    {key: 'radar', name: 'Radar', rainviewer: 'radar', opacity: .7, maxNativeZoom: 7},
    ...[0, 6, 12, 24, 36].map(hours => ({
        key: 'precipitationShaded' + hours, name: hours ? 'Precipitation in {hours} h' : 'Precipitation now', hours,
        url: OPENPORTGUIDE_URL + `precipitation_shaded/${hours}h/{z}/{x}/{y}.png`, opacity: .3
    })),
    {key: 'wind',          name: 'Wind',                    url: OPENPORTGUIDE_URL + 'wind_stream/5/{z}/{x}/{y}.png',             opacity: .3},
    {key: 'airTemperature', name: 'Air temperature',         url: OPENPORTGUIDE_URL + 'air_temperature/5/{z}/{x}/{y}.png',         opacity: .3},
    {key: 'pressure',      name: 'Surface pressure',        url: OPENPORTGUIDE_URL + 'surface_pressure/5/{z}/{x}/{y}.png',        opacity: .3},
    {key: 'precipitation', name: 'Precipitation',           url: OPENPORTGUIDE_URL + 'precipitation/5/{z}/{x}/{y}.png',           opacity: .3},
    {key: 'waveHeight',    name: 'Significant wave height', url: OPENPORTGUIDE_URL + 'significant_wave_height/5/{z}/{x}/{y}.png', opacity: .3}
];

/** File name of the draw control's export */
export const EXPORT_FILE_NAME = 'map-export.png';

/**
 * @summary The pixel box of the export: the drawn rectangle on the map, whole pixels, inside the map.
 * @param {Number[]} nw container point [x, y] of the north west corner
 * @param {Number[]} se container point [x, y] of the south east corner
 * @param {Number} width map width in px
 * @param {Number} height map height in px
 * @returns {Object|null} {x, y, width, height}; null when nothing of it is on the map
 */
export function exportBox(nw, se, width, height) {
    const x1 = Math.max(0, Math.floor(Math.min(nw[0], se[0]))),
          y1 = Math.max(0, Math.floor(Math.min(nw[1], se[1]))),
          x2 = Math.min(width,  Math.ceil(Math.max(nw[0], se[0]))),
          y2 = Math.min(height, Math.ceil(Math.max(nw[1], se[1])));

    return x2 > x1 && y2 > y1 ? {x: x1, y: y1, width: x2 - x1, height: y2 - y1} : null
}

/** Tile layer options passed on to Leaflet as they are */
const LAYER_OPTIONS = ['attribution', 'maxZoom', 'maxNativeZoom', 'minZoom', 'opacity', 'subdomains'];

/**
 * @summary A marker colour as `#rrggbb`: accepts `#rgb`, `#rrggbb` and the classic six digits without `#`.
 * @param {String|null|undefined} color
 * @returns {String|null} null when it is not a hex colour
 */
export function markerColor(color) {
    let hex = String(color ?? '').trim().replace(/^#/, '');

    if (/^[0-9a-f]{3}$/i.test(hex)) {
        hex = hex.replace(/./g, c => c + c)
    }

    return /^[0-9a-f]{6}$/i.test(hex) ? '#' + hex.toLowerCase() : null
}

/**
 * @summary The tile layers a map can show: each needs a name and an http(s) or relative URL template.
 * @param {Object[]|null} layers [{name, url, attribution, overlay, visible, maxZoom, maxNativeZoom, minZoom, opacity, subdomains}]
 * @returns {Object[]} {name, url, overlay, visible, options}; the first base layer is visible
 */
export function normalizeLayers(layers) {
    const result = (Array.isArray(layers) ? layers : []).filter(layer =>
        layer && typeof layer.name === 'string' && layer.name &&
        // no javascript: or data: templates; a relative URL has no scheme
        typeof layer.url === 'string' && /^(https?:\/\/|\/\/|[^:]*$)/i.test(layer.url)
    ).map(layer => {
        const options = {};

        LAYER_OPTIONS.forEach(key => layer[key] !== undefined && layer[key] !== null && (options[key] = layer[key]));

        return {name: layer.name, url: layer.url, overlay: !!layer.overlay, visible: !!layer.visible, options}
    });

    // one base layer shows: the first one asked for, else the first one
    const bases = result.filter(layer => !layer.overlay),
          shown = bases.find(layer => layer.visible) || bases[0];

    bases.forEach(layer => layer.visible = layer === shown);

    return result
}

/**
 * @summary The markers a map can show: a finite latitude in -90…90 and longitude in -180…180; ids as strings.
 * @param {Object[]|null} markers [{id, lat, lng, title, tooltipHtml, color}]
 * @returns {Object[]} {id, lat, lng, title, tooltipHtml, color}; color as `#rrggbb`
 */
export function normalizeMarkers(markers) {
    return (Array.isArray(markers) ? markers : []).filter(marker => {
        const lat = Number(marker?.lat),
              lng = Number(marker?.lng);

        // null and '' are no position (Number() would make them 0)
        return marker?.lat !== null && marker?.lat !== '' && marker?.lng !== null && marker?.lng !== '' &&
            Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    }).map((marker, index) => ({
        id         : String(marker.id ?? index),
        lat        : Number(marker.lat),
        lng        : Number(marker.lng),
        title      : marker.title == null ? '' : String(marker.title),
        tooltipHtml: marker.tooltipHtml == null ? '' : String(marker.tooltipHtml),
        color      : markerColor(marker.color) || DEFAULT_COLOR
    }))
}

/**
 * @summary The box around the markers.
 * @param {Object[]} markers normalised markers
 * @returns {Number[][]|null} [[south, west], [north, east]], null without markers
 */
export function markerBounds(markers) {
    if (!markers?.length) {
        return null
    }

    // one pass: spreading a large list into Math.min() overflows the call stack
    return markers.reduce(([[s, w], [n, e]], {lat, lng}) =>
        [[Math.min(s, lat), Math.min(w, lng)], [Math.max(n, lat), Math.max(e, lng)]],
        [[Infinity, Infinity], [-Infinity, -Infinity]])
}

/**
 * @summary SVG of a map pin in a colour, for an L.divIcon (25 × 41 like Leaflet's own marker).
 * @param {String} color `#rrggbb` (from markerColor())
 * @returns {String}
 */
export function pinSvg(color) {
    const fill = markerColor(color) || DEFAULT_COLOR;

    return '<svg xmlns="http://www.w3.org/2000/svg" width="25" height="41" viewBox="0 0 25 41" aria-hidden="true">' +
        `<path d="M12.5 0C5.6 0 0 5.6 0 12.5 0 21.9 12.5 41 12.5 41S25 21.9 25 12.5C25 5.6 19.4 0 12.5 0z" fill="${fill}" stroke="rgba(0,0,0,.35)"/>` +
        '<circle cx="12.5" cy="12.5" r="4.5" fill="#fff"/></svg>'
}
