// Weekly boards: WHERE a content item (a Vector / Pixel / Mesh feature) goes on a board, and how big -- computed in Node from
// the app's own frame geometry, so a recipe stays plain JSON with the place written in it (an edit is a changed number).
//
// The frame OPENING is the app's own inner edge of the wood bars (editor/editor-frame-profile.js frameInnerProfile: the true
// inward offset of the cut profile by frame_thickness, the same edge the 3D bars and the SVG download draw), sampled by the
// app's own sampleOutline (core/preview/frame-mesh.js). A Brick frame lays its bands inside that edge, so the opening left for
// content is that edge moved in by the bands' width (FRAME_PRESETS bands, scaled by the frame brick size) plus a margin.
//
// SPOTS: the largest circle that fits the opening ('centre'), or only its upper / lower half ('upper' / 'lower': an
// hourglass's two chambers, a flask's belly). An item's size = `scale` x that circle's diameter, so it never touches the bars
// or the brick bands whatever the template, board size or bricks. Pure (no DOM), deterministic.
import FRAME_DEFS from '../../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { frameInnerProfile, frameSolidSpec } from '../../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { jambsOf, ARCH_SPECS } from '../../bspline-frame-builder/b-spline-gen/html/core/bricks/arch-surround.js';
import { sampleOutline } from '../../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';
import { FRAME_PRESETS, BRICK_PATTERN_DEFAULTS, BRICK_SETS, scaledSet } from '../../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { frameContourSilhouette } from '../../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { buildRibbonPrimitives } from '../../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { bricksContourBands } from '../../bspline-frame-builder/b-spline-gen/html/core/bricks/contour-bands.js';
import { FAN_LAYOUT } from '../../bspline-frame-builder/b-spline-gen/html/core/bricks/layouts/tiles.js';

/** The placement numbers (declared once). */
export const PLACEMENT = Object.freeze({
  marginIn: 0.15,       // clear of the bars / brick bands, all round
  coarseStepIn: 0.1,    // the circle search's grid, then a fine pass round the best point
  fineStepIn: 0.01,
  roundIn: 0.05,        // sizes are written rounded to this
  // a spot = the half-planes it keeps (its centre at least that far from each line): +y upper, -y lower, -x left, +x right
  spots: Object.freeze(['centre', 'upper', 'lower', 'left', 'right', 'upperLeft', 'upperRight', 'lowerLeft', 'lowerRight']),
});
const SPOT_SIDES = Object.freeze({ centre: [], upper: ['y+'], lower: ['y-'], left: ['x-'], right: ['x+'],
  upperLeft: ['y+', 'x-'], upperRight: ['y+', 'x+'], lowerLeft: ['y-', 'x-'], lowerRight: ['y-', 'x+'] });
const SIDE_DIST = Object.freeze({ 'y+': (x, y) => y, 'y-': (x, y) => -y, 'x+': (x) => x, 'x-': (x) => -x });

/** The opening inside the frame bars as a polygon of board points [X, Y] (inches from the board centre, +Y up -- the Pixel
 *  feature's own frame, core/height/layer.js), or null (no template / the frame does not fit the board). */
export const openingErrors = new Map(); // "template WxH" -> the app solver's message (a template it cannot lay at that size)
const _openings = new Map(); // template + board -> polygon (the same week asks for the same boards many times)
export function openingPolygon(templateId, board, params = {}) {
  const key = `${templateId}|${board.widthIn}|${board.heightIn}|${JSON.stringify(params)}`;
  if (!_openings.has(key)) _openings.set(key, openingPolygonOf(templateId, board, params));
  return _openings.get(key);
}
function openingPolygonOf(templateId, board, params) {
  // the app's own solver can refuse a template at a board size (it throws): no opening, so nothing is placed there (the
  // build reports the frame itself); the week's other boards go on
  let prof;
  try { prof = frameInnerProfile(FRAME_DEFS, { templateId, params }, board); } catch (e) {
    openingErrors.set(`${templateId} ${board.widthIn}x${board.heightIn}`, String((e && e.message) || e));
    return null;
  }
  if (!prof) return null;
  const real = prof.primitives.filter((p) => !p.collapsed);
  if (real.length < 2) return null;
  // editor frame: origin top-left, y down (editor-frame-profile.js) -> board frame
  return sampleOutline(real).map((p) => [p.x - board.widthIn / 2, board.heightIn / 2 - p.y]);
}

/** The Brick frame's band depth inside the bars (inches): the preset's bands' widths, scaled up when the frame bricks are
 *  bigger than the new-board size. 0 with no brick frame. */
export function brickBandIn(bricks) {
  if (!bricks || !bricks.framePreset || bricks.framePreset === 'none') return 0;
  const bands = FRAME_PRESETS[bricks.framePreset];
  if (!Array.isArray(bands)) return 0;
  const sum = bands.reduce((s, b) => s + (Number(b && b.widthIn) || 0), 0);
  const size = Number(bricks.size && bricks.size.frame) || BRICK_PATTERN_DEFAULTS.sizeIn;
  return sum * Math.max(1, size / BRICK_PATTERN_DEFAULTS.sizeIn);
}

function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function edgeDist(poly, x, y, floor = -Infinity) {
  let d = Infinity; // stops once d <= floor (the point cannot beat the best circle so far)
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i], ex = bx - ax, ey = by - ay, L = ex * ex + ey * ey;
    const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / L)) : 0;
    d = Math.min(d, Math.hypot(x - (ax + t * ex), y - (ay + t * ey)));
    if (d <= floor) return d;
  }
  return d;
}

/** The largest circle inside `poly` (and inside the spot's half), as { at: [X, Y], r } (r before any inset), or null. */
const _circles = new WeakMap(); // polygon -> spot -> circle
export function largestCircle(poly, spot = 'centre') {
  if (!poly || poly.length < 3) return null;
  const memo = _circles.get(poly) || new Map();
  _circles.set(poly, memo);
  if (!memo.has(spot)) memo.set(spot, largestCircleOf(poly, spot));
  return memo.get(spot);
}
function largestCircleOf(poly, spot) {
  const sides = (SPOT_SIDES[spot] || []).map((k) => SIDE_DIST[k]);
  const band = (x, y) => sides.reduce((m, f) => Math.min(m, f(x, y)), Infinity); // distance to the spot's lines
  // the radius at (x, y), or anything <= floor when it cannot beat floor (pruned: the same best, found much faster)
  const radius = (x, y, floor) => {
    const b = band(x, y);
    if (b <= floor) return b;
    const d = edgeDist(poly, x, y, floor); // pruned first: most points stop near an edge, before the inside test
    return d <= floor ? d : inside(poly, x, y) ? Math.min(d, b) : -1;
  };
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  let best = { x: 0, y: 0, r: -1 };
  const scan = (x0, x1, y0, y1, step) => {
    for (let y = y0; y <= y1 + 1e-9; y += step) for (let x = x0; x <= x1 + 1e-9; x += step) {
      const r = radius(x, y, best.r - 2e-9);
      // ties: the point nearer the board's centre line (symmetric templates give a centred spot)
      if (r > best.r + 1e-9 || (Math.abs(r - best.r) <= 1e-9 && Math.abs(x) < Math.abs(best.x))) best = { x, y, r };
    }
  };
  const S = PLACEMENT.coarseStepIn, F = PLACEMENT.fineStepIn;
  scan(Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys), S);
  if (best.r <= 0) return null;
  const c = { ...best };
  scan(c.x - S, c.x + S, c.y - S, c.y + S, F);
  const r4 = (v) => +v.toFixed(4);
  return { at: [r4(best.x), r4(best.y)], r: r4(best.r) };
}

/** Where an item goes on `recipe`'s board: { at: [X, Y], sizeIn, widthIn, fitIn } or null when nothing fits. fitIn = the free
 *  circle's diameter there (after the margin and the brick bands); the item's box (`aspect` = width / height, default 1 = a
 *  square picture; a word is wide) has its DIAGONAL = `scale` x fitIn (default 0.85), so the box stays inside the circle.
 *  sizeIn = the box height (a picture's side, a text's font size), widthIn = its width. `item.spot`: PLACEMENT.spots. */
export function placeItem(recipe, item) {
  const poly = openingPolygon(recipe.frame, recipe.board);
  const c = largestCircle(poly, item.spot || 'centre');
  if (!c) return null;
  const free = c.r - PLACEMENT.marginIn - brickBandIn(recipe.bricks);
  if (!(free > 0)) return null;
  const q = PLACEMENT.roundIn, fitIn = +(2 * free).toFixed(4), aspect = item.aspect || 1;
  const h = Math.max(q, Math.floor((fitIn * (item.scale ?? 0.85)) / Math.hypot(aspect, 1) / q + 1e-9) * q);
  return { at: [+c.at[0].toFixed(2), +c.at[1].toFixed(2)], sizeIn: +h.toFixed(2), widthIn: +(h * aspect).toFixed(2), fitIn };
}

/** Whether the app builds FRAME BARS for this template at this board size: its own 3D frame spec (editor-frame-profile.js
 *  frameSolidSpec: the cut profile fits, the bars profile has no defects) gives an inner edge. MEASURED 2026-12-30 (Ally, week
 *  20261231): Diamond 4.5 x 12 and Sand Timer 4 x 9 have none -- the board was built with no bars at all (Fred: every board has
 *  frame bars). */
const _bars = new Map();
export function frameBarsBuild(templateId, board, params = {}) {
  const key = `${templateId}|${board.widthIn}|${board.heightIn}|${JSON.stringify(params)}`;
  if (!_bars.has(key)) {
    let ok = false;
    try { const spec = frameSolidSpec(FRAME_DEFS, { templateId, params }, board); ok = !!(spec && spec.inner); } catch (_) { ok = false; }
    _bars.set(key, ok);
  }
  return _bars.get(key);
}

/** Whether a Brick frame preset's arch can lay here: an arch over the head (ARCH_SPECS[..].head) stands on the frame's two
 *  straight vertical JAMBS, found by the app's own jambsOf (core/bricks/arch-surround.js; else the app warns archNoJambs:
 *  'Arch head needs straight vertical sides (jambs)...') on the frame's inner edge. A preset with no arch, or a full arch: true. */
const _jambs = new Map();
export function frameArchFits(framePreset, templateId, board, params = {}) {
  const arch = FRAME_PRESETS[framePreset] && FRAME_PRESETS[framePreset].arch;
  if (!arch || !(ARCH_SPECS[arch] && ARCH_SPECS[arch].head)) return true;
  const key = `${templateId}|${board.widthIn}|${board.heightIn}|${JSON.stringify(params)}`;
  if (!_jambs.has(key)) {
    let ok = false;
    try {
      const prims = frameInnerProfile(FRAME_DEFS, { templateId, params }, board).primitives.filter((p) => !p.collapsed);
      const lines = prims.map((p) => (p.type === 'L' ? { type: 'line', p0: p.p0, p1: p.p1 } : { type: 'curve' })); // the engine's line shape
      const contour = sampleOutline(prims), xs = contour.map((p) => p.x);
      ok = !!jambsOf(lines, contour, (Math.min(...xs) + Math.max(...xs)) / 2);
    } catch (_) { ok = false; }
    _jambs.set(key, ok);
  }
  return _jambs.get(key);
}

/** The brick type a new board lays with when a recipe names none (MEASURED 2026-12-30, Ally facts of week 20261231 #6:
 *  setIds { wall: 1, frame: 1 }: Brick 1 (red)). */
export const NEW_BOARD_SET_ID = 1;

/** The WALL's outline as the app lays it (core/bricks/engine.js generateBricks: the Brick frame PLANNED by bricksContourBands on
 *  the frame's contour -- main/brick-panel.js frameBandContour: the frame's OUTER edge, frameContourSilhouette at offset 0 --
 *  its inner path is the wall's outline), in editor inches (origin top-left, y down), with the wall's scaled set; null when
 *  the recipe lays no wall or the frame gives no contour. Sizes: the brick panel's length per element (editor-brick-tool.js
 *  scaleFor: length / the type's own length); the frame band's set = the frame's, at the frame's length. */
export function wallPlanOf(recipe) {
  const b = recipe && recipe.bricks;
  if (!b || !b.wall || b.wall === 'none' || !recipe.frame || !recipe.board) return null;
  const setOf = (kind) => BRICK_SETS.find((x) => x.id === ((b.set && b.set[kind]) ?? NEW_BOARD_SET_ID));
  const wallBase = setOf('wall'), frameBase = setOf('frame');
  if (!wallBase || !frameBase) return null;
  const lenOf = (kind, base) => Number(b.size && b.size[kind]) || base.brickLengthIn;
  const scale = lenOf('wall', wallBase) / wallBase.brickLengthIn;
  const frameScale = lenOf('frame', frameBase) / frameBase.brickLengthIn;
  const sil = frameContourSilhouette({ defs: FRAME_DEFS, record: { templateId: recipe.frame, params: {} }, board: recipe.board }, 0, 0);
  if (sil.error || !sil.primitives) return null;
  const bands = b.framePreset && b.framePreset !== 'none' ? FRAME_PRESETS[b.framePreset] || [] : [];
  const plan = bricksContourBands(buildRibbonPrimitives(sil.primitives), bands, { set: scaledSet(frameBase, frameScale / scale), seed: b.seed ?? 0, scale, planOnly: true });
  if (!plan || !Array.isArray(plan.innerPath) || plan.innerPath.length < 3) return null;
  return { outline: plan.innerPath, set: scaledSet({ ...wallBase, layout: b.wall }, scale) };
}

/** The European fan wall's fan CENTRES on `recipe`'s board (board inches, +Y up, centre origin), each fan a half disc of radius
 *  `r` opening upward from its centre (its hinge): the grid of core/bricks/layouts/tiles.js europeanFanLayout (FAN_LAYOUT:
 *  R = rings x (length / settsPerBrick + joint); centres at the outline box's middle + 2iR (+R on odd rows), rows R/2 apart
 *  from the box's top), only the fans whose centre lies inside the wall. [] when the wall is not the European fan. The test
 *  pins this against the layout's own key pieces (tests/weekly-boards-ideas.test.js). */
export function fanCentres(recipe) {
  if (!recipe || !recipe.bricks || recipe.bricks.wall !== 'european_fan') return [];
  const plan = wallPlanOf(recipe);
  if (!plan) return [];
  const { outline, set } = plan, g = set.grout.widthIn;
  const R = FAN_LAYOUT.rings * (set.brickLengthIn / FAN_LAYOUT.settsPerBrick + g);
  const xs = outline.map((p) => p.x), ys = outline.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys), midX = (minX + maxX) / 2;
  const poly = outline.map((p) => [p.x, p.y]), out = [];
  for (let j = 0; minY + (j * R) / 2 <= maxY; j++) {
    const cy = minY + (j * R) / 2, off = (j % 2) * R;
    for (let i = -Math.ceil((maxX - minX) / (2 * R)) - 1; i <= Math.ceil((maxX - minX) / (2 * R)) + 1; i++) {
      const cx = midX + 2 * i * R + off;
      if (cx < minX - 1e-9 || cx > maxX + 1e-9 || !(inside(poly, cx, cy) || edgeDist(poly, cx, cy) < 1e-6)) continue;
      out.push({ at: [+(cx - recipe.board.widthIn / 2).toFixed(4), +(recipe.board.heightIn / 2 - cy).toFixed(4)], r: +R.toFixed(4), row: j });
    }
  }
  return out;
}
