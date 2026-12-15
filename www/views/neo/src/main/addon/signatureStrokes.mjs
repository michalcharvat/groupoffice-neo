/**
 * @summary signature_pad stroke data (pad.toData()) scaled by sx horizontally and sy vertically; line widths
 * and point times follow the horizontal scale (the pad's ink width comes from the speed: it stays the same). Used by GO.main.addon.SignaturePad: a pad with a fixed PNG size keeps its strokes in
 * PNG pixels, so a signature drawn on a narrow pad reopens at the same place on a wide one.
 * @param {Object[]} data
 * @param {Number} sx
 * @param {Number} sy
 * @returns {Object[]}
 */
export function scaleStrokes(data, sx, sy) {
    const by = value => typeof value === 'number' ? value * sx : value;

    return data.map(stroke => ({...stroke, dotSize: by(stroke.dotSize), minWidth: by(stroke.minWidth),
        maxWidth: by(stroke.maxWidth), points: stroke.points.map(p => ({...p, x: p.x * sx, y: p.y * sy, time: by(p.time)}))}))
}
