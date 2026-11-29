// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// src/map/mapOptions.mjs: the layers, markers and colours GO.map.Map hands to its Leaflet addon
import assert from 'node:assert/strict';
import {DEFAULT_COLOR, WEATHER_LAYERS, exportBox, markerBounds, markerColor, normalizeLayers, normalizeMarkers, pinSvg} from '../src/map/mapOptions.mjs';

describe('mapOptions (GO.map.Map)', () => {
    it('markerColor: hex colours only, as #rrggbb', () => {
        assert.equal(markerColor('#CB2B3E'), '#cb2b3e');
        assert.equal(markerColor('2AAD27'), '#2aad27');   // classic colours have no #
        assert.equal(markerColor('#abc'), '#aabbcc');
        assert.equal(markerColor('red'), null);
        assert.equal(markerColor('#fff" onload="x'), null);
        assert.equal(markerColor(null), null)
    });

    it('normalizeLayers: needs a name and an http(s) or relative URL; one base layer shows', () => {
        const layers = normalizeLayers([
            {name: 'OSM', url: 'https://tile.example/{z}/{x}/{y}.png', attribution: '&copy; OSM', maxZoom: 19, foo: 1},
            {name: 'Proxy', url: 'api/tile/{z}/{x}/{y}.png', visible: true},
            {name: 'Seamarks', url: '//seamark.example/{z}/{x}/{y}.png', overlay: true, visible: true},
            {name: 'Bad', url: 'javascript:alert(1)'},
            {name: 'Data', url: 'data:image/png;base64,AAAA'},
            {url: 'https://no-name.example'},
            null
        ]);

        assert.deepEqual(layers.map(l => l.name), ['OSM', 'Proxy', 'Seamarks']);
        assert.deepEqual(layers.map(l => l.visible), [false, true, true]);
        assert.deepEqual(layers[0].options, {attribution: '&copy; OSM', maxZoom: 19});
        assert.equal(layers[2].overlay, true);
        assert.equal(normalizeLayers([{name: 'A', url: 'a'}, {name: 'B', url: 'b'}])[0].visible, true);
        assert.deepEqual(normalizeLayers(null), [])
    });

    it('normalizeMarkers: valid positions only, ids as strings, default colour', () => {
        const markers = normalizeMarkers([
            {id: 5, lat: '52.1', lng: 4.3, title: 'A', color: 'CB2B3E'},
            {id: 6, lat: null, lng: 4},
            {id: 7, lat: 91, lng: 0},
            {id: 8, lat: 0, lng: ''},
            {id: 9, lat: 0, lng: 0, tooltipHtml: '<b>x</b>'}
        ]);

        assert.deepEqual(markers.map(m => m.id), ['5', '9']);
        assert.equal(markers[0].lat, 52.1);
        assert.equal(markers[0].color, '#cb2b3e');
        assert.equal(markers[1].color, DEFAULT_COLOR);
        assert.equal(markers[1].title, '');
        assert.equal(markers[1].tooltipHtml, '<b>x</b>')
    });

    it('markerBounds: the box around the markers', () => {
        assert.equal(markerBounds([]), null);
        assert.deepEqual(markerBounds(normalizeMarkers([{lat: 1, lng: 5}, {lat: -2, lng: 7}])), [[-2, 5], [1, 7]])
    });

    it('pinSvg: only a checked colour goes into the SVG', () => {
        assert.match(pinSvg('#cb2b3e'), /fill="#cb2b3e"/);
        assert.match(pinSvg('"/><script>'), new RegExp(`fill="${DEFAULT_COLOR}"`))
    });

    it('exportBox: the drawn rectangle in whole pixels, cut to the map', () => {
        assert.deepEqual(exportBox([10.4, 20.6], [110.2, 80.1], 400, 300), {x: 10, y: 20, width: 101, height: 61});
        // corners in any order, a rectangle partly off the map is cut
        assert.deepEqual(exportBox([450, 350], [-20, 100], 400, 300), {x: 0, y: 100, width: 400, height: 200});
        assert.equal(exportBox([500, 10], [600, 50], 400, 300), null);
        assert.equal(exportBox([10, 10], [10, 50], 400, 300), null)
    });

    it('WEATHER_LAYERS: unique keys, fixed https URLs, RainViewer only as time layers', () => {
        const keys = WEATHER_LAYERS.map(layer => layer.key);

        assert.equal(new Set(keys).size, keys.length);
        WEATHER_LAYERS.forEach(layer => {
            assert.ok(layer.name && layer.opacity > 0 && layer.opacity <= 1, layer.key);
            assert.ok(layer.rainviewer ? !layer.url : /^https:\/\/weather\.openportguide\.de\/.*\{z\}\/\{x\}\/\{y\}\.png$/.test(layer.url), layer.key)
        });
        assert.deepEqual(WEATHER_LAYERS.filter(layer => layer.rainviewer).map(layer => layer.rainviewer), ['radar'])
    });
});
