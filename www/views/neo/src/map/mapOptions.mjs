/**
 * DOM-free helpers of GO.map.Map and its main thread addon (src/main/addon/Leaflet.mjs): they check the layers and
 * markers a caller passes, so the addon only gets values it can hand to Leaflet as they are.
 */

/** Pin colour of a marker without a valid `color` (Leaflet's blue) */
export const DEFAULT_COLOR = '#2a81cb';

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

/** Frame types of a RainViewer frame list */
const RAINVIEWER_TYPES = ['radar', 'satellite'];

/**
 * @summary The weather overlays of a map, from the module that turns them on (core holds no third-party URL): checked
 * like `layers` (normalizeLayers()), always overlays and off until the user switches one on.
 * @param {Object[]|null} layers [{name, url, attribution, opacity, maxZoom, maxNativeZoom, rainviewer}]; `rainviewer`
 * ('radar' or 'satellite') makes it a time layer whose `url` is the RainViewer frame list (weather-maps.json)
 * @returns {Object[]} {name, url, overlay: true, visible: false, options, rainviewer}; rainviewer null for a tile layer
 */
export function normalizeWeather(layers) {
    return (Array.isArray(layers) ? layers : []).flatMap(layer =>
        normalizeLayers([{...layer, overlay: true, visible: false}]).map(result => ({
            ...result,
            rainviewer: RAINVIEWER_TYPES.includes(layer.rainviewer) ? layer.rainviewer : null
        })))
}

/** Marker shapes: Leaflet's pin as an SVG, a circle marker, or the caller's HTML */
const MARKER_SHAPES = ['pin', 'circle', 'html'];

/**
 * @summary A number within limits, else a default.
 * @param {*} value
 * @param {Number} min
 * @param {Number} max
 * @param {Number} fallback
 * @returns {Number}
 */
function inRange(value, min, max, fallback) {
    const number = value === null || value === '' ? NaN : Number(value);
    return Number.isFinite(number) && number >= min && number <= max ? number : fallback
}

/**
 * @summary A map position as [lat, lng]: a finite latitude in -90…90 and any finite longitude (an unwrapped track
 * crosses ±180 to the neighbouring world copy; it is never wrapped back).
 * @param {*} lat
 * @param {*} lng
 * @returns {Number[]|null} null when it is no position
 */
export function latLng(lat, lng) {
    // null and '' are no position (Number() would make them 0)
    if (lat === null || lat === '' || lng === null || lng === '') {
        return null
    }

    lat = Number(lat);
    lng = Number(lng);

    return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 ? [lat, lng] : null
}

/**
 * @summary The markers a map can show (a valid position: latLng()); ids as strings.
 * @param {Object[]|null} markers [{id, lat, lng, title, tooltipHtml, color, shape, radius, html, size, rotation}]:
 * `shape` 'pin' (default), 'circle' (`radius` px, default 4) or 'html' (`html` the caller escaped, `size` [w, h] px
 * default [24, 24], centred on the position, turned by `rotation` degrees clockwise)
 * @returns {Object[]} {id, lat, lng, title, tooltipHtml, color, shape, radius, html, size, rotation}; color as `#rrggbb`
 */
export function normalizeMarkers(markers) {
    return (Array.isArray(markers) ? markers : []).flatMap(marker => {
        const position = latLng(marker?.lat, marker?.lng),
              shape    = MARKER_SHAPES.includes(marker?.shape) ? marker.shape : 'pin',
              size     = Array.isArray(marker?.size) ? marker.size : [];

        // an html marker without html would be an empty box
        if (!position || (shape === 'html' && !marker.html)) {
            return []
        }

        return [{
            id         : marker.id,
            lat        : position[0],
            lng        : position[1],
            title      : marker.title == null ? '' : String(marker.title),
            tooltipHtml: marker.tooltipHtml == null ? '' : String(marker.tooltipHtml),
            color      : markerColor(marker.color) || DEFAULT_COLOR,
            shape,
            radius     : inRange(marker.radius, 1, 100, 4),
            html       : shape === 'html' ? String(marker.html) : '',
            size       : [inRange(size[0], 1, 500, 24), inRange(size[1], 1, 500, 24)],
            rotation   : inRange(marker.rotation, -Infinity, Infinity, 0) % 360
        }]
    }).map((marker, index) => ({...marker, id: String(marker.id ?? index)}))
}

/**
 * @summary The lines a map can show: points with a valid position (latLng()), at least two; ids as strings.
 * @param {Object[]|null} lines [{id, points: [[lat, lng], …], color, weight, opacity}]
 * @returns {Object[]} {id, points, color, weight, opacity}; color as `#rrggbb` (default DEFAULT_COLOR), weight in px
 * (default 3), opacity 0…1 (default 1)
 */
export function normalizeLines(lines) {
    return (Array.isArray(lines) ? lines : []).flatMap(line => {
        const points = (Array.isArray(line?.points) ? line.points : [])
            .map(point => Array.isArray(point) ? latLng(point[0], point[1]) : null)
            .filter(Boolean);

        return points.length < 2 ? [] : [{
            id     : line.id,
            points,
            color  : markerColor(line.color) || DEFAULT_COLOR,
            weight : inRange(line.weight, 0.1, 50, 3),
            opacity: inRange(line.opacity, 0, 1, 1)
        }]
    }).map((line, index) => ({...line, id: String(line.id ?? index)}))
}

/**
 * @summary The box around the markers and lines.
 * @param {Object[]} markers normalised markers
 * @param {Object[]} [lines=[]] normalised lines
 * @returns {Number[][]|null} [[south, west], [north, east]], null without markers and lines
 */
export function markerBounds(markers, lines = []) {
    const points = (markers || []).map(({lat, lng}) => [lat, lng]);

    // a loop: spreading many lines into concat() overflows the call stack
    (lines || []).forEach(line => line.points.forEach(point => points.push(point)));

    if (!points.length) {
        return null
    }

    // one pass: spreading a large list into Math.min() overflows the call stack
    return points.reduce(([[s, w], [n, e]], [lat, lng]) =>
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

/**
 * @summary The night side of the earth at a time, as a polygon for Leaflet (classic sf/leaflet's L.DayLightLayer,
 * low precision sun position: http://en.wikipedia.org/wiki/Position_of_the_Sun). The terminator runs over three
 * worlds (-360…360) so the neighbouring world copies are dark too, closed over the pole that is in night.
 * @param {Number|Date} [time=Date.now()]
 * @param {Number} [resolution=2] points per degree of longitude
 * @returns {Number[][]} [[lat, lng], …]
 */
export function nightPolygon(time = Date.now(), resolution = 2) {
    const D2R = Math.PI / 180,
          R2D = 180 / Math.PI,
          // days since J2000.0 (Julian date - 2451545), UNIX epoch based, no leap seconds
          n   = Number(time) / 86400000 + 2440587.5 - 2451545.0,
          // Greenwich mean sidereal time in hours
          gst = (18.697374558 + 24.06570982441908 * n) % 24,
          // the sun's mean longitude and mean anomaly, its ecliptic longitude
          L   = (280.460 + 0.9856474 * n) % 360,
          g   = (357.528 + 0.9856003 * n) % 360,
          lambda = L + 1.915 * Math.sin(g * D2R) + 0.02 * Math.sin(2 * g * D2R),
          // obliquity of the ecliptic (short term expression)
          T   = n / 36525,
          eps = 23.43929111 - T * (46.836769 / 3600 - T * (0.0001831 / 3600 + T * (0.00200340 / 3600 -
                T * (0.576e-6 / 3600 - T * 4.34e-8 / 3600)))),
          // the sun's declination and right ascension (in the quadrant of lambda)
          delta = Math.asin(Math.sin(eps * D2R) * Math.sin(lambda * D2R)) * R2D;

    let alpha = Math.atan(Math.cos(eps * D2R) * Math.tan(lambda * D2R)) * R2D;
    alpha += Math.floor(lambda / 90) * 90 - Math.floor(alpha / 90) * 90;

    const pole   = delta < 0 ? 90 : -90,
          points = [[pole, -360]];

    for (let i = 0; i <= 720 * resolution; i++) {
        const lng = -360 + i / resolution,
              ha  = (gst + lng / 15) * 15 - alpha;

        points.push([Math.atan(-Math.cos(ha * D2R) / Math.tan(delta * D2R)) * R2D, lng])
    }

    points.push([pole, 360]);
    return points
}
