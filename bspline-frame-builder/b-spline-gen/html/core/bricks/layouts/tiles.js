/**
 * core/bricks/layouts/tiles.js — PORTABLE (see rng.js). F35 item 14: the TILE / PAVER patterns DRAWN on Fred's sheet 3
 * (shots/fred/ref_paver_tile_sheet.jpg), each CLOSED-FORM (no packing), the basketweave.js contract: board inches,
 * every joint the set's grout g, clipped to the real outline at the end. The UNIT size U = the set's brick length
 * (the brick size slider scales it); each unit is one cell, so it gets its own sample, centre-cropped, never stretched.
 *
 *   square grid            U x U squares on a U + g grid.
 *   octagon + dot          octagons (a U x U square, corners cut) with a small square "dot" where four meet. The
 *                          dot's diagonal / U is DATA (`ratio`, TILE_PARAMS); `rotationDeg` turns the whole lattice:
 *                          0 = flats horizontal, dots as diamonds (the sheet's "square with small diamond inserts");
 *                          45 = the sheet's "octagon + small square" (octagons on a diagonal lattice, dots square).
 *   hexagon                regular pointy-top hexagons, U across the flats, g between neighbours.
 *   lozenge                tall diamonds, U wide x TILE_PARAMS.lozenge.aspect U high, offset rows, g between edges.
 *   framed square          a U x U square, a W-wide bar on its right and below, a W x W square where the bars cross.
 *
 * `set.layoutParams` = the pattern's resolved params (main side: the declared defaults + the user's pick).
 */
import { rectPolygon } from '../geometry.js';
import { clipRegionCellParts, recordCellParts } from '../cell-parts.js';

/** The tile patterns' declared parameters: the options the sheet shows, one default each. */
export const TILE_PARAMS = Object.freeze({
  // the dot's diagonal / U, read off the sheet's three drawings of each (small, medium, large dot)
  octagonDot: Object.freeze({ ratio: Object.freeze({ label: 'Dot size', options: Object.freeze([0.15, 0.3, 0.58]), default: 0.3 }) }),
  squareDiamond: Object.freeze({ ratio: Object.freeze({ label: 'Diamond size', options: Object.freeze([0.15, 0.3, 0.58]), default: 0.15 }) }),
  lozenge: Object.freeze({ aspect: 1.6 }), // height / width of the sheet's lozenge
});

const bbox = (outline) => {
  const xs = outline.map((p) => p.x), ys = outline.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
};
function pushCell(cells, outline, poly, courseIndex) {
  const c = poly.reduce((a, p) => ({ x: a.x + p.x / poly.length, y: a.y + p.y / poly.length }), { x: 0, y: 0 });
  const { main: clipped, extra } = clipRegionCellParts(poly, outline, c); // every part (cell-parts.js); today's piece first
  if (clipped.length < 3) return;
  const cell = { id: cells.length, polygon: clipped, courseIndex, cx: c.x, cy: c.y, neighbors: {} };
  cells.push(cell);
  recordCellParts(cells, cell, extra);
}
const rect = (x0, y0, w, h) => rectPolygon(x0 + w / 2, y0 + h / 2, w / 2, h / 2, 1, 0);

export function squareGridLayout(outline, set) {
  const U = set.brickLengthIn, g = set.grout.widthIn;
  const { minX, maxX, minY, maxY } = bbox(outline);
  const cells = [];
  for (let j = 0, y = minY; y < maxY; j++, y += U + g) for (let x = minX; x < maxX; x += U + g) pushCell(cells, outline, rect(x, y, U, U), j);
  return { cells };
}

/** Octagons + dots; `ratio` = the dot's diagonal / U, `rotationDeg` turns the lattice about the board's centre. */
export function octagonDotLayout(outline, set) {
  const U = set.brickLengthIn, g = set.grout.widthIn;
  const lp = set.layoutParams || {};
  const ratio = Number.isFinite(lp.ratio) ? lp.ratio : TILE_PARAMS.octagonDot.ratio.default;
  const h = (ratio * U) / 2; // the dot's half-diagonal
  const c = Math.min(U / 2, h + g * (Math.SQRT2 - 1)); // the octagon's corner cut: its diagonal edge sits g off the dot's
  const a = ((lp.rotationDeg || 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const { minX, maxX, minY, maxY } = bbox(outline);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const rot = (p) => ({ x: cx + (p.x - cx) * ca - (p.y - cy) * sa, y: cy + (p.x - cx) * sa + (p.y - cy) * ca });
  const P = U + g, R = Math.hypot(maxX - minX, maxY - minY) / 2 + P; // covers the board at any turn
  const n = Math.ceil(R / P) + 1;
  const cells = [];
  for (let j = -n; j <= n; j++) {
    for (let i = -n; i <= n; i++) {
      const x0 = cx + i * P - U / 2, y0 = cy + j * P - U / 2;
      pushCell(cells, outline, [
        { x: x0 + c, y: y0 }, { x: x0 + U - c, y: y0 }, { x: x0 + U, y: y0 + c }, { x: x0 + U, y: y0 + U - c },
        { x: x0 + U - c, y: y0 + U }, { x: x0 + c, y: y0 + U }, { x: x0, y: y0 + U - c }, { x: x0, y: y0 + c },
      ].map(rot), j);
      if (h > 0) { // the dot where four octagons meet
        const kx = x0 + U + g / 2, ky = y0 + U + g / 2;
        pushCell(cells, outline, [{ x: kx, y: ky - h }, { x: kx + h, y: ky }, { x: kx, y: ky + h }, { x: kx - h, y: ky }].map(rot), j);
      }
    }
  }
  return { cells };
}

export function hexagonLayout(outline, set) {
  const U = set.brickLengthIn, g = set.grout.widthIn;
  const r = U / Math.sqrt(3); // circumradius of a pointy-top hexagon U across the flats
  const dx = U + g, dy = (U + g) * (Math.sqrt(3) / 2);
  const { minX, maxX, minY, maxY } = bbox(outline);
  const cells = [];
  for (let j = 0, y = minY; y < maxY + r; j++, y += dy) {
    for (let x = minX + (j % 2) * dx / 2; x < maxX + dx; x += dx) {
      const poly = [];
      for (let k = 0; k < 6; k++) { const t = Math.PI / 2 + (k * Math.PI) / 3; poly.push({ x: x + r * Math.cos(t), y: y + r * Math.sin(t) }); }
      pushCell(cells, outline, poly, j);
    }
  }
  return { cells };
}

export function lozengeLayout(outline, set) {
  const U = set.brickLengthIn, g = set.grout.widthIn;
  const A = TILE_PARAMS.lozenge.aspect;
  const w = U, hgt = A * U; // the tiling diamond (joint included) ...
  const d = (w / 2 * hgt / 2) / Math.hypot(w / 2, hgt / 2); // ... its centre-to-edge distance
  const s = Math.max(0, (d - g / 2) / d); // shrunk so the gap across every edge is g
  const { minX, maxX, minY, maxY } = bbox(outline);
  const cells = [];
  for (let j = 0, y = minY - hgt / 2; y < maxY + hgt / 2; j++, y += hgt / 2) {
    for (let x = minX + (j % 2) * w / 2; x < maxX + w; x += w) {
      pushCell(cells, outline, [
        { x, y: y - s * hgt / 2 }, { x: x + s * w / 2, y }, { x, y: y + s * hgt / 2 }, { x: x - s * w / 2, y },
      ], j);
    }
  }
  return { cells };
}

export function framedSquareLayout(outline, set) {
  const U = set.brickLengthIn, W = set.brickHeightIn, g = set.grout.widthIn;
  const P = U + g + W + g;
  const { minX, maxX, minY, maxY } = bbox(outline);
  const cells = [];
  for (let j = 0, y = minY; y < maxY; j++, y += P) {
    for (let x = minX; x < maxX; x += P) {
      pushCell(cells, outline, rect(x, y, U, U), j); // the square
      pushCell(cells, outline, rect(x + U + g, y, W, U), j); // its bar on the right
      pushCell(cells, outline, rect(x, y + U + g, U, W), j); // its bar below
      pushCell(cells, outline, rect(x + U + g, y + U + g, W, W), j); // where the bars cross
    }
  }
  return { cells };
}

/**
 * Wall presets (Fred picked C off the 2026-12-28 sheet, matched to his reference photo): the EUROPEAN FAN. Fans of radius R
 * on a lattice of 2R across and R / 2 down, each row offset by R (half a fan). A fan in FRONT (lower on the board) covers
 * the ones behind it, so a fan is its own disc less the three discs in front of it that reach it: the fan directly below
 * (centre R down: its arc is the floor the fan's small key sits on) and the two below-beside (R across, R / 2 down: the
 * fan's sides). Each fan closes against those arcs and every meeting point is a real corner -- two arcs of radius R whose
 * centres are R or 1.118 R apart cross at 68 deg or more, never tangent -- so there is no cusp and no gap filler.
 * The setts: a key (FAN_LAYOUT.keyPieces pieces round the centre) then rings one sett deep; each ring is shared out
 * evenly between where it meets the arcs (the count grows with the ring, the length stays near FAN_LAYOUT.aspect setts),
 * the radial joints run through the fan's centre (setts taper inward) and the end setts are cut by the arcs: four-sided,
 * whole-size pieces. Every joint is the set's grout g (a ring's edges sit g / 2 off its neighbours', the fan's outer
 * edge g / 2 inside its disc, the arcs it closes on g / 2 outside theirs).
 */
export const FAN_LAYOUT = Object.freeze({
  settsPerBrick: 3, // a sett is a third of a brick (the brick size slider scales it)
  rings: 6, // the key + 5 rings (Fred's photo: 5 to 6)
  keyPieces: 2, // the key: a half disc in 2 pieces, as the photo
  aspect: 1.1, // a ring sett's length over its depth, near square
});
export function europeanFanLayout(outline, set) {
  const U = set.brickLengthIn, g = set.grout.widthIn;
  const w = U / FAN_LAYOUT.settsPerBrick, p = w + g;
  const R = FAN_LAYOUT.rings * p, reach = R + g / 2; // a fan's disc; a disc in front, one half joint out
  // the discs in front, from a fan's centre: (distance, direction) in math angles (y up, the board's y flipped)
  const FRONT = [[0, -R], [-R, -R / 2], [R, -R / 2]].map(([x, y]) => ({ d: Math.hypot(x, y), phi: Math.atan2(y, x) + 2 * Math.PI }));
  /** the arc of radius r the fan shows, [lo, hi] (lo < pi/2 < hi), or null where the discs in front cover it all */
  const shown = (r) => {
    let lo = -Infinity, hi = Infinity;
    for (const { d, phi } of FRONT) {
      if (r + d <= reach) return null;
      if (d - r >= reach) continue;
      const a = Math.acos(Math.max(-1, Math.min(1, (r * r + d * d - reach * reach) / (2 * r * d))));
      hi = Math.min(hi, phi - a); lo = Math.max(lo, phi + a - 2 * Math.PI);
    }
    return lo < hi ? [lo, hi] : null;
  };
  const SIDE_STEPS = 8, ARC_STEP_IN = 0.04;
  /** one sett of a ring [r0, r1]: between the radial joints a0 / a1 (null = the arc it meets), as a polygon */
  const sett = (cx, cy, r0, r1, a0, a1) => {
    const lim = (r) => {
      const s = shown(r);
      if (!s) return null;
      const half = Math.asin(Math.min(1, g / 2 / r));
      const lo = a0 === null ? s[0] : Math.max(s[0], a0 + half), hi = a1 === null ? s[1] : Math.min(s[1], a1 - half);
      return lo < hi ? [lo, hi] : null;
    };
    const rs = Array.from({ length: SIDE_STEPS + 1 }, (_, k) => r0 + ((r1 - r0) * k) / SIDE_STEPS).filter((r) => lim(r));
    if (rs.length < 2) return null;
    const at = (r, t) => ({ x: cx + r * Math.cos(t), y: cy - r * Math.sin(t) });
    const arc = (r, from, to) => { const n = Math.max(1, Math.ceil((Math.abs(to - from) * r) / ARC_STEP_IN)); return Array.from({ length: n + 1 }, (_, k) => at(r, from + ((to - from) * k) / n)); };
    const top = rs[rs.length - 1], bot = rs[0], lt = lim(top), lb = lim(bot);
    return [
      ...arc(top, lt[0], lt[1]),
      ...rs.slice(1, -1).reverse().map((r) => at(r, lim(r)[1])),
      ...arc(bot, lb[1], lb[0]),
      ...rs.slice(1, -1).map((r) => at(r, lim(r)[0])),
    ];
  };
  const { minX, maxX, minY, maxY } = bbox(outline);
  const midX = (minX + maxX) / 2;
  const cells = [];
  const rows = Math.ceil((maxY - minY + R) / (R / 2)) + 2;
  for (let j = -1; j <= rows; j++) {
    const cy = minY + (j * R) / 2;
    const off = (((j % 2) + 2) % 2) * R;
    const span = Math.ceil((maxX - minX) / (2 * R)) + 2;
    for (let i = -span; i <= span; i++) {
      const cx = midX + 2 * i * R + off;
      if (cx + R < minX || cx - R > maxX || cy - R > maxY) continue;
      for (let k = 0; k < FAN_LAYOUT.rings; k++) {
        const r0 = k === 0 ? g : k * p + g / 2, r1 = (k + 1) * p - g / 2;
        const s = shown((r0 + r1) / 2);
        if (!s) continue;
        const n = k === 0 ? FAN_LAYOUT.keyPieces : Math.max(1, Math.round((((r0 + r1) / 2) * (s[1] - s[0])) / (w * FAN_LAYOUT.aspect)));
        for (let q = 0; q < n; q++) {
          const a0 = q === 0 ? null : s[0] + ((s[1] - s[0]) * q) / n, a1 = q === n - 1 ? null : s[0] + ((s[1] - s[0]) * (q + 1)) / n;
          const poly = sett(cx, cy, r0, r1, a0, a1);
          if (poly) pushCell(cells, outline, poly, j);
        }
      }
    }
  }
  return { cells };
}
