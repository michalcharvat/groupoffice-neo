// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// src/map/mapOptions.mjs: the layers, markers and colours GO.map.Map hands to its Leaflet addon
import assert from 'node:assert/strict';
import {DEFAULT_COLOR, exportBox, markerBounds, markerColor, normalizeLayers, normalizeLines, normalizeMarkers, normalizeWeather, nightPolygon, pinSvg} from '../src/map/mapOptions.mjs';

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

    it('markerBounds: lines count too, longitudes beyond 180 kept', () => {
        const lines = normalizeLines([{points: [[10, 175], [12, 185]]}]);

        assert.deepEqual(markerBounds([], lines), [[10, 175], [12, 185]]);
        assert.deepEqual(markerBounds(normalizeMarkers([{lat: 0, lng: 170}]), lines), [[0, 170], [12, 185]])
    });

    it('normalizeMarkers: longitudes beyond ±180 stay as given (unwrapped tracks)', () => {
        const markers = normalizeMarkers([{id: 1, lat: 10, lng: 190}, {id: 2, lat: 10, lng: -200}, {id: 3, lat: 10, lng: Infinity}]);

        assert.deepEqual(markers.map(m => m.lng), [190, -200])
    });

    it('normalizeMarkers: shapes circle and html, checked radius, size and rotation', () => {
        const [pin, circle, html, bad] = normalizeMarkers([
            {id: 1, lat: 0, lng: 0, shape: 'square', radius: 9},
            {id: 2, lat: 0, lng: 0, shape: 'circle', radius: 6, color: '#f00'},
            {id: 3, lat: 0, lng: 0, shape: 'html', html: '<svg></svg>', size: [20, 40], rotation: 450},
            {id: 4, lat: 0, lng: 0, shape: 'html', html: '<b></b>', size: ['x', -1], rotation: '1;color:red', radius: 'x'}
        ]);

        assert.equal(pin.shape, 'pin');
        assert.equal(pin.html, '');
        assert.equal(circle.shape, 'circle');
        assert.equal(circle.radius, 6);
        assert.equal(circle.color, '#ff0000');
        assert.equal(html.html, '<svg></svg>');
        assert.deepEqual(html.size, [20, 40]);
        assert.equal(html.rotation, 90);
        assert.deepEqual(bad.size, [24, 24]);
        assert.equal(bad.rotation, 0);
        assert.equal(bad.radius, 4);
        assert.deepEqual(normalizeMarkers([{lat: 0, lng: 0, shape: 'html'}]), [])
    });

    it('normalizeLines: two valid points at least, checked colour, weight and opacity', () => {
        const lines = normalizeLines([
            {id: 7, points: [[52, 4], ['52.1', 4.1], [null, 4], [95, 4], 'x'], color: '#FF0000', weight: 2, opacity: .6},
            {points: [[1, 1], [2, 2]], color: 'red', weight: -1, opacity: 2},
            {points: [[1, 1]]},
            null
        ]);

        assert.equal(lines.length, 2);
        assert.deepEqual(lines[0], {id: '7', points: [[52, 4], [52.1, 4.1]], color: '#ff0000', weight: 2, opacity: .6});
        assert.deepEqual(lines[1], {id: '1', points: [[1, 1], [2, 2]], color: DEFAULT_COLOR, weight: 3, opacity: 1});
        assert.deepEqual(normalizeLines(undefined), [])
    });

    it('normalizeMarkers, normalizeLines: generated ids count the kept items only', () => {
        assert.deepEqual(normalizeMarkers([null, {lat: 0, lng: 0}, {id: 1, lat: 0, lng: 0}]).map(m => m.id), ['0', '1']);
        assert.deepEqual(normalizeLines([{points: []}, {points: [[0, 0], [1, 1]]}]).map(l => l.id), ['0'])
    });

    it('markerBounds: many lines without a stack overflow', () => {
        const lines = Array.from({length: 200000}, (v, i) => ({points: [[0, 0], [1, i % 10]]}));
        assert.deepEqual(markerBounds([], lines), [[0, 0], [1, 9]])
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

    it('normalizeWeather: the module\'s overlays, checked like layers, off until switched on', () => {
        const layers = normalizeWeather([
            {name: 'Radar', rainviewer: 'radar', url: 'https://example.org/frames.json', opacity: .7, maxNativeZoom: 7, attribution: 'R'},
            {name: 'Wind', url: 'proxy/wind/{z}/{x}/{y}.png', opacity: .3, visible: true, overlay: false},
            {name: 'Odd type', rainviewer: 'snow', url: '/tiles/{z}/{x}/{y}.png'},
            {name: 'Bad', url: 'javascript:alert(1)'},
            {url: 'https://example.org/{z}/{x}/{y}.png'},
            null
        ]);

        assert.deepEqual(layers.map(layer => [layer.name, layer.rainviewer, layer.overlay, layer.visible]),
            [['Radar', 'radar', true, false], ['Wind', null, true, false], ['Odd type', null, true, false]]);
        assert.deepEqual(layers[0].options, {attribution: 'R', maxNativeZoom: 7, opacity: .7});
        assert.deepEqual(normalizeWeather(null), [])
    });

    it('nightPolygon: the terminator over three worlds, closed over the pole in night (classic L.DayLightLayer)', () => {
        // June solstice, noon UTC: midnight sun north of the polar circle, so the south pole closes the night
        const points = nightPolygon(Date.UTC(2026, 5, 21, 12)),
              at     = lng => points.find(point => point[1] === lng)[0];

        assert.equal(points.length, 720 * 2 + 3);
        assert.deepEqual([points[0], points.at(-1)], [[-90, -360], [-90, 360]]);
        // noon at Greenwich: the terminator lies far south there, midnight at 180 near the north polar circle
        assert.ok(Math.abs(at(0) + 66.6) < .5, at(0));
        assert.ok(Math.abs(at(180) - 66.6) < .5, at(180));
        // December: the north pole is in night
        assert.deepEqual(nightPolygon(Date.UTC(2026, 11, 21), 1)[0], [90, -360])
    });
});
