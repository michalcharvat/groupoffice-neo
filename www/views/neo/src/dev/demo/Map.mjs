import Button       from '../../button/Button.mjs';
import Container    from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import LeafletMap   from '../../map/Map.mjs';
import {escapeHtml} from '../../Format.mjs';
import Page, {code, output, p} from './Page.mjs';

const COLORS = ['#2a81cb', '#cb2b3e', '#2aad27', '#cb8427', '#9c2bcb'];

/** Tile base of the openportguide weather layers (dev demo only: core holds no third-party URL) */
const OPENPORTGUIDE = 'https://weather.openportguide.de/tiles/actual/';

/**
 * Weather overlays as amd/leaflet's map has them (dev demo only; a module passes its own). Names are not translated
 * here: a module translates them with its own t().
 * @type {Object[]}
 */
const WEATHER = [
    // RainViewer serves radar up to zoom 7 (enlarged above) and no satellite frames since 2026
    {name: 'Radar', rainviewer: 'radar', url: 'https://api.rainviewer.com/public/weather-maps.json', opacity: .7, maxNativeZoom: 7,
        attribution: '<a href="https://www.rainviewer.com/api.html" rel="noopener noreferrer" target="_blank">RainViewer</a>'},
    ...[0, 6, 12, 24, 36].map(hours => ({name: hours ? `Precipitation in ${hours} h` : 'Precipitation now',
        url: OPENPORTGUIDE + `precipitation_shaded/${hours}h/{z}/{x}/{y}.png`, opacity: .3})),
    {name: 'Wind',                    url: OPENPORTGUIDE + 'wind_stream/5/{z}/{x}/{y}.png',             opacity: .3},
    {name: 'Air temperature',         url: OPENPORTGUIDE + 'air_temperature/5/{z}/{x}/{y}.png',         opacity: .3},
    {name: 'Surface pressure',        url: OPENPORTGUIDE + 'surface_pressure/5/{z}/{x}/{y}.png',        opacity: .3},
    {name: 'Precipitation',           url: OPENPORTGUIDE + 'precipitation/5/{z}/{x}/{y}.png',           opacity: .3},
    {name: 'Significant wave height', url: OPENPORTGUIDE + 'significant_wave_height/5/{z}/{x}/{y}.png', opacity: .3}
];

/**
 * @summary Markers spread over the North Sea from a seed, so "New markers" shows others.
 * @param {Number} seed
 * @returns {Object[]}
 */
function sampleMarkers(seed) {
    return Array.from({length: 40}, (v, i) => {
        const r = n => Math.abs(Math.sin(seed * 97 + i * 13 + n));
        return {
            id         : seed * 100 + i,
            lat        : 51 + r(1) * 6,
            lng        : 1 + r(2) * 7,
            title      : `Vessel ${i + 1}`,
            tooltipHtml: `<b>${escapeHtml(`Vessel ${i + 1} <test>`)}</b>`,
            color      : COLORS[i % COLORS.length]
        }
    })
}

/** A plain arrow for the html marker (the vessel symbol is amd/leaflet's) */
const ARROW = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 40" width="20" height="40" aria-hidden="true">' +
    '<path d="M10 0 20 40 10 32 0 40z" fill="#f1c40f" stroke="#000"/></svg>';

/**
 * @summary A track east over the antimeridian near Fiji, unwrapped (longitudes past 180 as they are).
 * @returns {Number[][]} [[lat, lng], …]
 */
function sampleTrack() {
    return Array.from({length: 30}, (v, i) => [-17 + Math.sin(i / 4) * .8, 176 + i * .3])
}

/**
 * @summary Dev demo of GO.map.Map: tile layers with a layer control, clustered coloured markers with tooltips,
 * markerClick, lines, circle and rotated html markers over the antimeridian, fitBounds(), setView(), the mask, weather overlays with the time control and the draw export.
 * @class GO.dev.demo.Map
 * @extends GO.dev.demo.Page
 */
class MapDemo extends Page {
    static config = {
        className: 'GO.dev.demo.Map',
        heading  : 'Map'
    }

    /**
     * @summary The map with buttons for its methods.
     * @returns {Object[]}
     */
    pageItems() {
        return [
            p('GO.map.Map draws a Leaflet map (views/neo node_modules, no amd/leaflet) in a main thread addon. Core has no default tile layer; this demo loads tiles from openstreetmap.org and sea marks from openseamap.org directly. Click a marker: markerClick comes back to the worker. Pan, switch to another demo and back: the map opens where you left it.'),
            p('weather: the overlays the module passes (core holds no URL; this demo passes RainViewer and openportguide) go into the layer control; the Radar frames play in the time control bottom left. Nothing is asked before an overlay is on. dayNight: true adds the "Day and night" overlay (the night side, computed in the browser). drawExport: true adds the square button top left: draw a rectangle and that area downloads as map-export.png.'),
            {
                module: Container,
                layout: {ntype: 'hbox', align: 'center', wrap: 'wrap'},
                cls   : ['go-gap-sm'],
                items : [
                    {module: Button, ui: 'secondary', text: 'Fit markers',    handler: 'up.onFit'},
                    {module: Button, ui: 'secondary', text: 'Amsterdam',      handler: 'up.onAmsterdam'},
                    {module: Button, ui: 'secondary', text: 'New markers',    handler: 'up.onNewMarkers'},
                    {module: Button, ui: 'secondary', text: 'Track over 180°', handler: 'up.onTrack'},
                    {module: Button, ui: 'secondary', text: 'Toggle cluster', handler: 'up.onCluster'},
                    {module: Button, ui: 'secondary', text: 'Toggle weather', handler: 'up.onWeather'},
                    {module: Button, ui: 'secondary', text: 'Mask 2 s',       handler: 'up.onMask'}
                ]
            },
            {
                module   : LeafletMap,
                reference: 'map',
                style    : {height: '420px'},
                center   : [54, 4.5],
                zoom     : 5,
                layers   : [
                    {name: 'OpenStreetMap', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom: 19,
                        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'},
                    {name: 'Sea marks', url: 'https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', overlay: true, visible: true, maxZoom: 18}
                ],
                markers  : sampleMarkers(1),
                weather   : WEATHER,
                dayNight  : true,
                drawExport: true,
                listeners: {markerClick: 'up.onMarkerClick', loadError: 'up.onLoadError'}
            },
            output(),
            code(`{module: Map, flex: 1, center: [54, 4.5], zoom: 5,
 layers : [{name: 'OpenStreetMap', url: '…/{z}/{x}/{y}.png', attribution: '&copy; …', maxZoom: 19},
           {name: 'Sea marks', url: '…', overlay: true, visible: true}],
 markers: [{id: 5, lat: 52.1, lng: 4.3, title: 'Vessel', tooltipHtml: escapeHtml(name), color: '#cb2b3e'},
           {id: 'start', lat, lng, shape: 'circle', radius: 4, color: '#ff0000'},
           {id: 'ship', lat, lng: 184.7, shape: 'html', html: svg, size: [20, 40], rotation: 75}],  // html: escaped by you
 lines  : [{id: 'track', points: [[lat, lng], …], color: '#ff0000', weight: 2, opacity: .6}],  // lng past ±180 kept
 weather: [{name: t('Radar'), rainviewer: 'radar', url: '…/weather-maps.json', attribution: '…'},
          {name: t('Wind'), url: '…/{z}/{x}/{y}.png', opacity: .3}],  // the module's URLs; off by default
 dayNight: true,    // "Day and night" overlay, computed in the browser
 drawExport: true,  // rectangle → map-export.png
 listeners: {markerClick: ({id, marker}) => …}}

map.markers   = list;           // draws them again
map.fitBounds();                // all markers
map.setView([52.37, 4.9], 11);
map.isLoading = 'Loading...';   // mask`)
        ]
    }

    /**
     * @summary Shows all markers.
     */
    async onFit() {
        this.log('fitBounds: ' + await this.getReference('map').fitBounds())
    }

    /**
     * @summary Moves the map to Amsterdam.
     */
    async onAmsterdam() {
        this.log('setView: ' + await this.getReference('map').setView([52.37, 4.9], 11))
    }

    /**
     * @summary Replaces the markers.
     */
    onNewMarkers() {
        this.getReference('map').markers = sampleMarkers(Math.round(Math.random() * 50) + 2);
        this.log('markers: new set')
    }

    /**
     * @summary Shows a red track over the antimeridian with a start dot and a rotated arrow at its end, or the
     * vessels again.
     */
    async onTrack() {
        const map   = this.getReference('map'),
              track = sampleTrack(),
              end   = track.at(-1);

        if (map.lines.length) {
            map.lines   = [];
            map.markers = sampleMarkers(1)
        } else {
            map.lines   = [{id: 'track', points: track, color: '#ff0000', weight: 2, opacity: .6}];
            map.markers = [
                {id: 'start', lat: track[0][0], lng: track[0][1], shape: 'circle', radius: 4, color: '#ff0000', title: 'Start'},
                {id: 'ship', lat: end[0], lng: end[1], shape: 'html', html: ARROW, size: [20, 40], rotation: 75,
                    tooltipHtml: escapeHtml('Vessel <at 184.7°>')}
            ]
        }

        this.log('fitBounds: ' + await map.fitBounds())
    }

    /**
     * @summary Turns clustering off or on (creates the map again).
     */
    onCluster() {
        const map = this.getReference('map');

        map.cluster = !map.cluster;
        this.log('cluster: ' + map.cluster)
    }

    /**
     * @summary Turns the weather overlays and the time control off or on (creates the map again).
     */
    onWeather() {
        const map = this.getReference('map');

        map.weather = map.weather ? null : WEATHER;
        this.log('weather: ' + (map.weather ? 'on' : 'off'))
    }

    /**
     * @summary Masks the map for two seconds.
     */
    onMask() {
        const map = this.getReference('map');

        map.isLoading = 'Loading...';
        setTimeout(() => map.isLoading = false, 2000)
    }

    /**
     * @summary Logs a marker click.
     * @param {Object} data
     */
    onMarkerClick({id, marker}) {
        this.log(`markerClick ${id}: ${marker.title} (${marker.lat.toFixed(3)}, ${marker.lng.toFixed(3)})`)
    }

    /**
     * @summary Logs a failed load.
     * @param {Object} data
     */
    onLoadError({error}) {
        this.log('loadError: ' + error)
    }
}

export default Neo.setupClass(MapDemo);
