// Frame stress sweep (Fred 2026-12-31, "what else can we test for frame to see if we get other unpredictable results"): the
// sweep's declared tables and helpers -- the axis table (AXES), the case builder, the lay (the app's own path: settings ->
// frameBandsOf -> brickLayInput -> generateBricks, as tests/brick-legacy-board-helpers.js lays) and the checks per case.
// The model is the curve-end exceptions sweep (curve-end-wider, 1170 lays): its narrow-end measure (narrowEndOf), its needle /
// sliver / bit rules and its "only the odd cases, grouped by cause" report. The other checks are the repo's own: the overlap
// sweep's pair test (tests/helpers/polygon-overlap.js boxes + geometry.js polygonIntersection), the gap sweep's bare ground
// (tests/bare-ground.js) and its outside-the-outline test, the engine's own disc test (stone-slabs.js discFits).
// Headless node, no browser. Run by tools/frame-stress/sweep.mjs; the sheet is tools/frame-stress/sheet.mjs.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// (node's own path + url helpers: under vitest the global URL is happy-dom's, which resolves against the page)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HTML = 'bspline-frame-builder/b-spline-gen/html/';
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);

// ── the checks' thresholds, declared once ─────────────────────────────────────────────────────────────────────────────
export const CHECKS = Object.freeze({
  needleOver: 1.5, // a piece's narrow end runs past 1.5 x the short grain (the curve-end sweep's B rule)
  shortGrainOfHeight: 1 / 3, // the short grain: a third of the frame brick's height (the curve-end sweep's minW)
  thinRowShare: 0.6, // in a thin row the disc is capped at 0.6 x the row's own thickness (arch-surround.js sliverOf)
  thinRowMinPieces: 3, // ... only a row of at least 3 pieces has a thickness of its own
  bitUnder: 0.25 * 0.9, // a brick bit: under a quarter of its row's median area (the curve-end sweep's G rule)
  bitRowShareMax: 0.25, // a row where over a quarter of the pieces are "bits" is a pattern of short pieces, not a bit
  thinRowFlagShare: 0.25, thinRowFlagMin: 8, // a row of 8+ pieces with over a quarter of them slivers / needles: reported once, as the row
  pictureMaxPieces: 1200, // a bigger lay keeps only the pieces round its first flagged ones
  overlapSqIn: 1e-4, // two pieces overlap past this (the overlap sweep's OVERLAP_SQIN)
  holeSqIn: 1e-3, // a piece reaches into the window past this
  edgeTolIn: 0.02, // a piece is outside the outline past one joint, at least this
  slowMs: 1500, // a lay over 1.5 s needs a loading card
  jumpDWIn: 0.05, // the small change: the board 0.05 in wider
  jumpCountShare: 0.12, jumpCountMin: 3, // ... the frame's piece count moves by more than 12 % (and more than 3 pieces)
  jumpAreaShare: 0.05, // ... or the frame's laid area by more than 5 %
  examplesPerCause: 5, // pictures kept per cause, per process and per shard file (the first odd case of each axis + preset)
});

/** The causes an odd case is grouped under, in the sheet's order. */
export const CAUSES = Object.freeze({
  error: 'The lay threw an error',
  contour: 'The frame outline could not be built',
  notLaid: 'Frame not laid: the preset has bands, no frame piece came out',
  archNotLaid: 'Arch not laid: it does not fit the board',
  surroundNotLaid: 'Window surround not laid',
  nondeterministic: 'Not deterministic: the same board laid twice gives different pieces',
  jump: 'Wild jump: the board 0.05 in wider lays a very different frame',
  overlap: 'Frame pieces overlap',
  fanOverlap: 'Corner fan slices overlap each other',
  surroundOverlap: 'Window surround overlaps the frame',
  wallOverlap: 'A wall brick overlaps a frame or surround piece',
  inHole: 'Pieces inside the window opening',
  acrossWindow: 'Frame pieces run across the window (surround None)',
  outside: 'Frame pieces outside the outline',
  outsideBoard: 'Pieces outside the board',
  gap: 'Bare gap: a patch with no brick, over 5 % of a brick face',
  sliver: 'Sliver: a piece with no room for a short-grain disc',
  fanSliver: 'Corner fan slice too thin for a short-grain disc',
  needle: 'Needle: a piece with a long narrow end',
  bit: 'Brick bit: a piece under a quarter of its row',
  thinRow: 'A row made mostly of thin or pointed pieces (may be the pattern\'s own)',
  ornamentNone: 'Ornament pick took no piece',
  slow: 'Slow lay: over 1.5 s (needs a loading card)',
});

// ── pure helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** All-pairs sample: rows over `factors` ({ name: [values] }) in which every pair of values of two different factors appears
 *  at least once (greedy, seeded: the same rows every run and on every node). */
export function pairwise(factors, seed = 1) {
  const names = Object.keys(factors), rnd = mulberry32(seed), n = names.length;
  if (n === 1) return factors[names[0]].map((v) => ({ [names[0]]: v }));
  const key = (i, a, j, b) => (i < j ? `${i}:${a}|${j}:${b}` : `${j}:${b}|${i}:${a}`);
  const open = new Set();
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let a = 0; a < factors[names[i]].length; a++) for (let b = 0; b < factors[names[j]].length; b++) open.add(key(i, a, j, b));
  const rows = [];
  while (open.size) {
    const [l, r] = open.values().next().value.split('|').map((s) => s.split(':').map(Number));
    const row = new Array(n).fill(-1); row[l[0]] = l[1]; row[r[0]] = r[1];
    const rest = names.map((_, i) => i).filter((i) => row[i] < 0).sort(() => rnd() - 0.5);
    for (const f of rest) {
      let best = [], bestN = -1;
      for (let v = 0; v < factors[names[f]].length; v++) {
        let c = 0;
        for (let g = 0; g < n; g++) if (row[g] >= 0 && open.has(key(f, v, g, row[g]))) c++;
        if (c > bestN) { bestN = c; best = [v]; } else if (c === bestN) best.push(v);
      }
      row[f] = best[Math.floor(rnd() * best.length)];
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) open.delete(key(i, row[i], j, row[j]));
    rows.push(Object.fromEntries(names.map((nm, i) => [nm, factors[nm][row[i]]])));
  }
  return rows;
}

/** The cases of shard i of n (1-based; every n-th case, so each shard gets a share of every axis), then of sub-part k of m. */
export function shardOf(cases, i = 1, n = 1, k = 1, m = 1) {
  return cases.filter((_, idx) => idx % n === i - 1).filter((_, idx) => idx % m === k - 1);
}
export function parseShard(text) {
  const m = /^(\d+)\/(\d+)$/.exec(String(text || '1/1'));
  if (!m || +m[1] < 1 || +m[1] > +m[2]) throw new Error(`bad shard "${text}" (want i/n, 1 <= i <= n)`);
  return [+m[1], +m[2]];
}

const area2 = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p.x * q.y - q.x * p.y; } return a / 2; };
export const areaOf = (P) => (P && P.length >= 3 ? Math.abs(area2(P)) : 0);
const perimeterOf = (P) => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + Math.hypot(q.x - p.x, q.y - p.y); }, 0);
/** A piece's thickness read as a rectangle of its area and perimeter (arch-surround.js sliverOf reads a row's this way). */
export const rectThicknessOf = (P) => { const A = areaOf(P), q = perimeterOf(P) / 4; return q - Math.sqrt(Math.max(0, q * q - A)); };
const segDist = (p, a, b) => { const ex = b.x - a.x, ey = b.y - a.y, l = ex * ex + ey * ey || 1e-12, t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l)); return Math.hypot(a.x + t * ex - p.x, a.y + t * ey - p.y); };
const rectPoly = (r) => [{ x: r.x1, y: r.y1 }, { x: r.x2, y: r.y1 }, { x: r.x2, y: r.y2 }, { x: r.x1, y: r.y2 }];
const r3 = (v) => Math.round(v * 1000) / 1000;

// ── the app ───────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The app's modules, loaded once. Plain node has no DOM: a happy-dom window first, as the vitest environment gives
 *  (tools/repro/curve_end_stones_sheet.mjs does the same). */
export async function loadApp({ migrations = false } = {}) {
  if (typeof document === 'undefined') {
    const { Window } = await import('happy-dom');
    const win = new Window({ url: 'http://localhost/' });
    for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'DOMParser', 'CustomEvent', 'Event',
      'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'matchMedia']) {
      if (k in globalThis && k !== 'navigator') continue;
      Object.defineProperty(globalThis, k, { value: typeof win[k] === 'function' && /^[a-z]/.test(k) ? win[k].bind(win) : win[k], configurable: true, writable: true });
    }
  }
  const [state, lib, defs, rec, cff, engine, tool, geom, slabs, quoins, orn, inset, bare, boxes] = await Promise.all([
    imp(HTML + 'core/state.js'), imp(HTML + 'core/bricks/library.js'), imp(HTML + 'data/frame-defs.js'), imp(HTML + 'core/frame-record.js'),
    imp(HTML + 'editor/contour-from-frame.js'), imp(HTML + 'core/bricks/engine.js'), imp(HTML + 'editor/editor-brick-tool.js'), imp(HTML + 'core/bricks/geometry.js'),
    imp(HTML + 'core/bricks/stone-slabs.js'), imp(HTML + 'core/bricks/quoin-types.js'), imp(HTML + 'core/bricks/ornament-families.js'), imp(HTML + 'core/inset-window.js'),
    imp('tests/bare-ground.js'), imp('tests/helpers/polygon-overlap.js')]);
  // the controls' declared ranges: the size field and the frame offset (main/brick-panel.js, main/brick-frame-panel.js), the joint fields (the palette's inputs)
  const panel = ['main/brick-panel.js', 'main/brick-frame-panel.js'].map((f) => readFileSync(path.join(ROOT, HTML, f), 'utf8')).join('\n'), page = readFileSync(path.join(ROOT, HTML, 'bspline_gen_palette.html'), 'utf8');
  const decl = (re, src, what) => { const m = re.exec(src); if (!m) throw new Error(`frame-stress: the declared ${what} was not found`); return m; };
  const sz = decl(/BRICK_SIZE_FIELD = Object\.freeze\(\{ minIn: ([\d.]+), maxIn: ([\d.]+)/, panel, 'brick size range');
  const fo = decl(/FRAME_OFFSET_RANGE = Object\.freeze\(\{ min: (-?[\d.]+), max: (-?[\d.]+)/, panel, 'frame offset range');
  const field = (id) => { const m = decl(new RegExp(`id="${id}"[^>]*min="([\\d.]+)"[^>]*max="([\\d.]+)"`), page, `${id} range`); return { min: +m[1], max: +m[2] }; };
  const app = { DEFAULT: state.DEFAULT, ...lib, FRAME_DEFS: defs.default, normalizeFrameRecord: rec.normalizeFrameRecord, frameContourSilhouette: cff.frameContourSilhouette,
    generateBricks: engine.generateBricks, tool, pointInPolygon: geom.pointInPolygon, polygonIntersection: geom.polygonIntersection,
    discFits: slabs.discFits, QUOIN_TYPES_ALL: quoins.QUOIN_TYPES, QUOIN_PARAMS: quoins.QUOIN_PARAMS, ORNAMENT_FAMILIES: orn.ORNAMENT_FAMILIES, ORNAMENT_FILL_PARAMS: orn.ORNAMENT_FILL_PARAMS,
    ornamentFamilyMotifs: orn.ornamentFamilyMotifs, insetWindowOuterRect: inset.insetWindowOuterRect, rectToPrimitives: inset.rectToPrimitives,
    tess: bare.tess, bareGround: bare.bareGround, PATCH_MAX_FACE: bare.PATCH_MAX_FACE, bboxOf: boxes.bboxOf, boxesMeet: boxes.boxesMeet,
    RANGES: { size: { min: +sz[1], max: +sz[2] }, offset: { min: +fo[1], max: +fo[2] }, groutWidth: field('brickGroutWidth'), groutDepth: field('brickGroutDepth') } };
  if (migrations) app.runMigrations = (await imp(HTML + 'main/app-init.js')).runMigrations;
  return app;
}

// ── the axis table ────────────────────────────────────────────────────────────────────────────────────────────────────
/** Boards, inches. The extreme ones (Fred's plan: 3x4, large, narrow, landscape) and the two usual ones. */
export const BOARDS = Object.freeze({ tiny: [3, 4], large: [16, 20], narrow: [3, 12], landscape: [12, 9], strip: [12, 3], usual: [9, 12], small: [4.5, 6.5] });
/** The inset window's rectangles, as shares of the board: centre offset (from the board's centre, +y up) and outer size. */
export const WINDOWS = Object.freeze({
  tiny: { cx: 0, cy: 0, w: 0.06, h: 0.06 }, small: { cx: 0, cy: 0, w: 0.25, h: 0.3 }, half: { cx: 0, cy: 0, w: 0.5, h: 0.5 },
  nearBoard: { cx: 0, cy: 0, w: 0.94, h: 0.94 }, tall: { cx: 0, cy: 0, w: 0.14, h: 0.8 }, wide: { cx: 0, cy: 0, w: 0.8, h: 0.14 },
  offCentre: { cx: 0.18, cy: 0.15, w: 0.3, h: 0.3 }, nearLeft: { cx: -0.3, cy: 0, w: 0.3, h: 0.4 }, onLeftEdge: { cx: -0.38, cy: 0, w: 0.24, h: 0.3 },
  topCorner: { cx: 0.32, cy: 0.34, w: 0.3, h: 0.26 }, bottomEdge: { cx: 0, cy: -0.4, w: 0.4, h: 0.2 }, pastBoard: { cx: 0.45, cy: 0, w: 0.3, h: 0.3 },
});
/** One frame preset per look (the hosts the targeted axes lay on). */
export const HOST_PRESETS = Object.freeze(['plain_soldier_1', 'plain_soldier_2', 'plain_stretcher_3', 'three_band', 'dentil_corbel', 'crenellated_battlement', 'greek_key_mosaic',
  'ornamental_band', 'twin_runner', 'arch_keystone', 'arch_head', 'arch_head_all', 'arch_bead_all', 'arch_banded_all']);

const sizesOf = (app) => ({ min: app.RANGES.size.min, max: app.RANGES.size.max });
const templatesOf = (app) => [null, ...app.FRAME_DEFS.templates.map((t) => t.id).filter((k) => /^template_\d+$/.test(k))];
const presetsOf = (app) => Object.keys(app.FRAME_PRESETS).filter((p) => p !== 'none');
const boardsOf = (names) => names.map((n) => BOARDS[n]);
const SMALL_SIZES = [0.375, 0.5, 1, 1.5];

/** The axes: each { id, what, cases(app) -> [case fields] }. A case's fields: tpl (null = no template), board [W, H], preset,
 *  size (frame brick inches; null = the preset's own), set, quoin, rows, sill, offset, window (a WINDOWS key), surround
 *  { preset, corner }, grout { width, depth }, ornaments, jump (also lay the board 0.05 in wider). */
export const AXES = Object.freeze([
  { id: 'boards', what: 'Extreme boards (3x4, 16x20, 3x12, 12x9, 12x3) x every template x every frame preset x brick size min / own / 1.5 (all pairs, 3 rounds)',
    cases: (app) => [11, 12, 13].flatMap((seed) => pairwise({ board: boardsOf(['tiny', 'large', 'narrow', 'landscape', 'strip']), tpl: templatesOf(app), preset: presetsOf(app), size: [sizesOf(app).min, null, 1.5] }, seed)) },
  { id: 'size', what: 'Brick size min and max x every frame preset (9x12 and 4.5x6.5, 4 templates each, in turn)',
    cases: (app) => { const T = templatesOf(app); let n = 0; return presetsOf(app).flatMap((preset) => [sizesOf(app).min, sizesOf(app).max].flatMap((size) => boardsOf(['usual', 'small']).flatMap((board) => [0, 1, 2, 3].map(() => ({ preset, size, board, tpl: T[(n++ * 7) % T.length] }))))); } },
  { id: 'bands', what: 'Bands 1 - 3 (Plain stretcher / soldier / header) x courses 1 - 5 per band x brick size 0.375 - 1.5',
    cases: (app) => { const T = templatesOf(app); let n = 0; return ['stretcher', 'soldier', 'header'].flatMap((st) => [1, 2, 3].flatMap((b) => [1, 2, 3, 4, 5].flatMap((rows) => SMALL_SIZES.flatMap((size) => [0, 1, 2, 3, 4, 5].map((k) => ({ preset: `plain_${st}_${b}`, rows, size, board: k % 2 ? BOARDS.small : BOARDS.usual, tpl: T[(n++ * 5) % T.length] })))))); } },
  { id: 'corners', what: 'Every Corners pick x stones at curve ends off / on x corner size own / min / max x brick size x template (all pairs, 6 rounds)',
    cases: (app) => [21, 22, 23, 24, 25, 26].flatMap((seed) => pairwise({ quoinType: Object.keys(app.QUOIN_TYPES_ALL).filter((t) => t !== 'none'), curveEnds: ['off', 'on'], quoinSize: [null, app.QUOIN_PARAMS.size.min, app.QUOIN_PARAMS.size.max],
      size: SMALL_SIZES, preset: ['plain_soldier_1', 'plain_soldier_3', 'three_band', 'dentil_cornice', 'florentine_architrave', 'arch_head', 'arch_head_all', 'arch_keystone_all'], tpl: templatesOf(app), board: boardsOf(['usual', 'small', 'large']) }, seed))
      .map(({ quoinType, curveEnds, quoinSize, ...c }) => ({ ...c, quoin: { type: quoinType, curveEnds, ...(quoinSize ? { size: quoinSize } : {}) } })) },
  { id: 'sill', what: 'Portal (bottom edge off): no sills, Sill size min / own / max x host presets x template x brick size (all pairs, 3 rounds)',
    cases: (app) => [31, 32, 33].flatMap((seed) => pairwise({ sill: ['open', 'min', 'own', 'max'], preset: HOST_PRESETS, tpl: templatesOf(app), size: [sizesOf(app).min, null, 1.5], board: boardsOf(['usual', 'small', 'tiny']) }, seed)) },
  { id: 'window-surround', what: 'Inset window: every surround preset (and Follow) x every frame preset; window, offset, corner, template, board, size drawn in turn',
    cases: (app) => { const rnd = mulberry32(41), T = templatesOf(app), W = Object.keys(WINDOWS), pick = (l) => l[Math.floor(rnd() * l.length)];
      return [app.tool.SURROUND_FOLLOW, ...presetsOf(app)].flatMap((sp) => presetsOf(app).map((preset) => ({ preset, surround: { preset: sp, corner: pick(app.tool.SURROUND_CORNER_LIST).id }, window: pick(W), offset: pick([0, 0, app.RANGES.offset.max]), tpl: pick(T), board: pick(boardsOf(['usual', 'usual', 'small', 'large'])), size: pick([null, null, 0.5]) }))); } },
  { id: 'window-geometry', what: 'Inset window: size tiny to near the board, off-centre, on an edge, past the board x offset min / 0 / max x surround corner x template (all pairs, 4 rounds)',
    cases: (app) => [43, 44, 45, 46].flatMap((seed) => pairwise({ window: Object.keys(WINDOWS), offset: [app.RANGES.offset.min, 0, app.RANGES.offset.max], corner: app.tool.SURROUND_CORNER_LIST.map((c) => c.id), tpl: templatesOf(app),
      preset: ['plain_soldier_2', 'three_band', 'arch_head_all', 'arch_keystone', 'dentil_corbel', 'none'], sp: [app.tool.SURROUND_FOLLOW, 'three_band', 'plain_soldier_1', 'none'], size: [sizesOf(app).min, null, 1.5], board: boardsOf(['usual', 'small', 'tiny', 'landscape']) }, seed))
      .map(({ corner, sp, ...c }) => ({ ...c, surround: { preset: sp, corner } })) },
  { id: 'window-probe', what: 'Inset window: does the surround take the Corners pick, the stones at curve ends and the ornament families?',
    cases: () => ['plain_soldier_2', 'three_band', 'arch_head_all'].flatMap((preset) => ['mitre', 'block'].map((corner) => ({ preset, surround: { preset: 'follow', corner }, window: 'half', offset: 0, tpl: 'template_11', board: BOARDS.usual, size: null,
      quoin: { type: 'long_short', curveEnds: 'on' }, ornaments: { blocks: { motif: 'rosette' }, curve: { motif: 'fill_diaper' }, bands: { motif: 'fill_reeding' } }, probe: true }))) },
  { id: 'offset', what: 'Offset from frame min / half / max x every frame preset x 3 templates in turn (no window)',
    cases: (app) => { const T = templatesOf(app); let n = 0; return presetsOf(app).flatMap((preset) => [app.RANGES.offset.min, app.RANGES.offset.max / 2, app.RANGES.offset.max].flatMap((offset) => [0, 1, 2].map(() => ({ preset, offset, tpl: T[1 + ((n++ * 7) % (T.length - 1))], board: n % 3 ? BOARDS.usual : BOARDS.small, size: null })))); } },
  { id: 'grout', what: 'Joint width 0 / 0.005 / 0.25 / max and depth 0 / max x host presets x template x brick size (all pairs, 3 rounds)',
    cases: (app) => [51, 52, 53].flatMap((seed) => pairwise({ width: [0, 0.005, 0.25, app.RANGES.groutWidth.max], depth: [0, app.RANGES.groutDepth.max], preset: HOST_PRESETS, tpl: templatesOf(app), size: [sizesOf(app).min, null, 1.5], board: boardsOf(['usual', 'small']) }, seed))
      .map(({ width, depth, ...c }) => ({ ...c, grout: { width, depth } })) },
  { id: 'sets', what: 'Every frame brick type (bricks, rocks, stone, ashlar) x host presets x template x brick size (all pairs, 3 rounds)',
    cases: (app) => [61, 62, 63].flatMap((seed) => pairwise({ set: app.BRICK_SETS.map((s) => s.id), preset: HOST_PRESETS, tpl: templatesOf(app), size: [sizesOf(app).min, null, 1.5], board: boardsOf(['usual', 'small']) }, seed)) },
  { id: 'ornaments', what: 'Every ornament motif and stone fill on each stone family (Blocks, Curve stones, Bands) x fill scale / border ends',
    cases: (app) => { const rnd = mulberry32(71), pick = (l) => l[Math.floor(rnd() * l.length)], F = app.ORNAMENT_FILL_PARAMS;
      const hosts = { blocks: [['plain_soldier_2', 'template_11'], ['arch_head_all', 'template_2'], ['three_band', null]], curve: [['arch_keystone', 'template_8'], ['arch_alt_all', 'template_10'], ['arch_gauged', 'template_2']], bands: [['three_band', 'template_1'], ['arch_banded_all', 'template_11'], ['plain_header_2', null]] };
      return app.ORNAMENT_FAMILIES.flatMap((fam) => ['none', ...app.ornamentFamilyMotifs(fam.key)].flatMap((motif) => hosts[fam.key].flatMap(([preset, tpl]) => [null, 0.5, 1.5].map((size) => ({ preset, tpl, board: pick(boardsOf(['usual', 'small'])), size,
        quoin: { type: pick(['long_short', 'plain', 'rusticated']), curveEnds: 'on' }, sill: fam.key === 'blocks' && preset !== 'three_band' ? 'own' : undefined,
        ornaments: { [fam.key]: { motif, ...(motif.startsWith('fill_') ? { scale: pick([undefined, F.scale.min, F.scale.max]), border: pick([undefined, F.border.min, F.border.max]) } : {}) } }, ornamentFamily: fam.key }))))); } },
  { id: 'stability', what: 'Small change: the board 0.05 in wider lays a similar frame (frame presets x template x board x size, all pairs, 2 rounds)',
    cases: (app) => [81, 82].flatMap((seed) => pairwise({ preset: presetsOf(app), tpl: templatesOf(app), board: boardsOf(['usual', 'small', 'tiny', 'large']), size: [0.5, null, 1.5] }, seed)).map((c) => ({ ...c, jump: true })) },
]);

const sizeWord = (c) => (c.size == null ? 'own size' : `${c.size} in`);
/** A case's short title: the board, then what is laid. */
export function caseTitle(c) {
  const parts = [`${c.tpl || 'no template'} ${c.board[0]}x${c.board[1]}`, `${c.preset} at ${sizeWord(c)}`];
  if (c.set != null) parts.push(`brick type ${c.set}`);
  if (c.rows) parts.push(`${c.rows} course${c.rows > 1 ? 's' : ''} per band`);
  if (c.quoin) parts.push(`Corners ${c.quoin.type}${c.quoin.size ? ` x${c.quoin.size}` : ''}${c.quoin.curveEnds === 'on' ? ' + curve-end stones' : ''}`);
  if (c.sill) parts.push(c.sill === 'open' ? 'bottom edge off' : `bottom edge off, Sill size ${c.sill}`);
  if (c.offset) parts.push(`offset ${c.offset}`);
  if (c.window) parts.push(`window ${c.window}`, `surround ${c.surround ? `${c.surround.preset} / ${c.surround.corner}` : 'follow'}`);
  if (c.grout) parts.push(`joint ${c.grout.width} wide, ${c.grout.depth} deep`);
  if (c.ornaments) parts.push(`ornaments ${Object.entries(c.ornaments).map(([k, v]) => `${k}: ${v.motif}${v.scale ? ` x${v.scale}` : ''}${v.border != null ? ` border ${v.border}` : ''}`).join(', ')}`);
  if (c.project) parts.push(`saved project "${c.project}"`);
  return parts.join('; ');
}

/** Every case of the sweep, in the table's order: { id, axis, ...fields, title }. `only` = axis ids to keep. */
export function buildCases(app, { only = null } = {}) {
  const out = [];
  for (const ax of AXES) {
    if (only && !only.includes(ax.id)) continue;
    ax.cases(app).forEach((c, i) => { const k = { id: `${ax.id}-${i + 1}`, axis: ax.id, ...c }; out.push({ ...k, title: caseTitle(k) }); });
  }
  return out;
}

/** The optional saved-projects axis: every project file of a folder ({ P: { widthIn, heightIn, frame, brickSettings } }, the
 *  app's own Save file) as one case, laid as a load lays it (runMigrations). */
export function projectCases(files) {
  return files.map(({ name, json }, i) => {
    const P = json && json.P ? json.P : json;
    const c = { id: `projects-${i + 1}`, axis: 'projects', project: name, P, board: [Number(P && P.widthIn) || 0, Number(P && P.heightIn) || 0], tpl: (P && P.frame && P.frame.templateId) || null,
      preset: (P && P.brickSettings && P.brickSettings.frameBandPreset) || '(none saved)', size: P && P.brickSettings && P.brickSettings.sizeByElement ? P.brickSettings.sizeByElement.frame : null };
    return { ...c, title: caseTitle(c) };
  });
}

// ── the lay ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const clone = (v) => JSON.parse(JSON.stringify(v));
const editorOf = (W, H) => ({ _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] });

/** A new board's brickSettings (core/state.js DEFAULT) with the case's fields written the way the Brick tab writes them. */
export function settingsOf(app, c) {
  if (c.P) { const P = clone(c.P); if (app.runMigrations) app.runMigrations(P); return P.brickSettings || clone(app.DEFAULT.brickSettings); }
  const s = clone(app.DEFAULT.brickSettings);
  s.frameBandPreset = c.preset;
  s.sizeByElement = { ...s.sizeByElement, frame: c.size ?? null };
  if (c.set != null) s.setIds = { ...s.setIds, frame: c.set };
  if (c.quoin) s.frameQuoin = c.quoin;
  if (c.rows) s.frameBandRows = (app.FRAME_PRESETS[c.preset] || []).map(() => c.rows);
  if (c.ornaments) s.frameOrnaments = c.ornaments;
  s.frameOffset = { on: true, distance: c.offset || 0 };
  if (c.surround) s.windowSurround = { ...c.surround };
  if (c.grout) { s.groutByElement = { ...s.groutByElement, wall: c.grout.width, frame: c.grout.width }; s.groutDepthByElement = { ...s.groutDepthByElement, wall: c.grout.depth, frame: c.grout.depth }; }
  if (c.sill) {
    s.frameBottomEdge = false;
    if (c.sill !== 'open') { s.frameSills = true; const R = app.tool.frameSillRangeFor(s); s.frameSillSizeIn = c.sill === 'min' ? R.min : c.sill === 'max' ? R.max : app.tool.SILL_SIZE_DEFAULT; }
  }
  return s;
}

/** The case's frame geometry, as main/brick-panel.js resolveFrameGeom builds it: the band contour (the template's silhouette at
 *  the Offset from frame, or the board rectangle with no template) and the inset window's outer rect. */
export function frameGeomOf(app, c, s, dW = 0) {
  const W = c.board[0] + dW, H = c.board[1], off = s.frameOffset || { on: true, distance: 0 };
  const record = c.P ? app.normalizeFrameRecord(c.P.frame || {}) : c.tpl ? app.normalizeFrameRecord({ templateId: c.tpl }) : null;
  const rect = () => app.rectToPrimitives({ x1: 0, y1: 0, x2: W, y2: H });
  let contour;
  if (off.on === false || !record || !record.templateId) contour = rect();
  else { const sil = app.frameContourSilhouette({ defs: app.FRAME_DEFS, record, board: { widthIn: W, heightIn: H } }, Number(off.distance) || 0, 0); if (!sil || sil.error || !sil.primitives) return { W, H, error: (sil && sil.error) || 'no outline' }; contour = sil.primitives; }
  const win = c.window ? WINDOWS[c.window] : null, saved = record && record.insetWindow && record.insetWindow.enabled ? record.insetWindow : null;
  const insetRect = win ? app.insetWindowOuterRect({ cx: win.cx * W, cy: win.cy * H, w: win.w * W, h: win.h * H }, W, H) : saved ? app.insetWindowOuterRect(saved, W, H) : null;
  return { W, H, primitives: app.tool.buildRibbonPrimitives(contour), insetRect };
}

const digestOf = (r) => createHash('sha1').update(JSON.stringify([r.frameBricks, r.archBricks || [], r.surroundBricks || [], r.bricks].map((l) => l.map((b) => b.polygon.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5)]))))).digest('hex').slice(0, 16);

/** Lay the case once: { W, H, s, geom, r, ms, digest } or { error }. */
export function layCase(app, c, dW = 0) {
  const s = settingsOf(app, c), geom = frameGeomOf(app, c, s, dW);
  if (geom.error) return { W: geom.W, H: geom.H, s, contourError: String(geom.error) };
  const t0 = performance.now();
  const r = app.generateBricks(app.tool.brickLayInput(editorOf(geom.W, geom.H), s, { primitives: geom.primitives, bands: app.tool.frameBandsOf(s), insetRect: geom.insetRect }));
  const ms = performance.now() - t0;
  return { W: geom.W, H: geom.H, s, geom, r, ms, digest: digestOf(r) };
}

// ── the checks ────────────────────────────────────────────────────────────────────────────────────────────────────────
const STONE_PARTS = new Set(['keystone', 'springer', 'sillBlock', 'voussoirStone', 'cornerStone']);
const isStone = (b) => !!(b.mitreStone || b.quoinPart || b.frameBlock || STONE_PARTS.has(b.part));

/** The curve-end sweep's narrow-end measure (its zz-sweep-lib narrowEndOf): the farthest a vertex lies from the nearest place a
 *  disc `w` wide fits, in units of w; Infinity = no room for the disc at all (a sliver). */
export function narrowEndOf(poly, w, pointInPolygon) {
  const xs = poly.map((v) => v.x), ys = poly.map((v) => v.y), bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
  const st = Math.max(w / 8, Math.sqrt((bw * bh) / 30000)), centres = [];
  const edgeDist = (q) => { let d = Infinity; for (let i = 0; i < poly.length; i++) d = Math.min(d, segDist(q, poly[i], poly[(i + 1) % poly.length])); return d; };
  for (let x = Math.min(...xs) + st / 2; x < Math.max(...xs); x += st) for (let y = Math.min(...ys) + st / 2; y < Math.max(...ys); y += st) if (pointInPolygon(x, y, poly) && edgeDist({ x, y }) >= w / 2) centres.push({ x, y });
  if (!centres.length) return Infinity;
  return Math.max(...poly.map((v) => Math.min(...centres.map((c) => Math.hypot(c.x - v.x, c.y - v.y))))) / w;
}

/** Whether a polygon has a corner sharp enough to end in a needle (under 40 degrees): the needle measure runs only on those. */
export function hasSharpCorner(poly, maxDeg = 40) {
  const n = poly.length, cosMax = Math.cos((maxDeg * Math.PI) / 180);
  for (let i = 0; i < n; i++) {
    const p = poly[i], a = poly[(i + n - 1) % n], b = poly[(i + 1) % n], ux = a.x - p.x, uy = a.y - p.y, vx = b.x - p.x, vy = b.y - p.y, lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (lu < 1e-9 || lv < 1e-9) continue;
    if ((ux * vx + uy * vy) / (lu * lv) > cosMax) return true;
  }
  return false;
}

/** Overlapping pairs among `items` ({ polygon, box }) past CHECKS.overlapSqIn: [[i, j, sqIn]] (i < j; `pairOk` filters pairs). */
export function overlapPairs(app, items, pairOk = null) {
  const out = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    if (!app.boxesMeet(items[i].box, items[j].box) || (pairOk && !pairOk(items[i], items[j]))) continue;
    const ov = areaOf(app.polygonIntersection(items[i].polygon, items[j].polygon));
    if (ov > CHECKS.overlapSqIn) out.push([i, j, ov]);
  }
  return out;
}

/** Every finding of one lay: [{ cause, note, pieces: [index into `items`], n }]. `items` = the pieces checked (frame, arch,
 *  surround, wall), each { polygon, kind, b, box }. */
export function checkLay(app, c, lay) {
  const { r, s, geom, W, H } = lay, found = [], add = (cause, note, pieces = [], n = pieces.length || 1) => found.push({ cause, note, pieces: pieces.slice(0, 40), n });
  const item = (kind) => (b) => ({ polygon: b.polygon, kind, b, box: app.bboxOf(b.polygon) });
  const frame = [...r.frameBricks.map(item('frame')), ...(r.archBricks || []).map(item('arch'))], surround = (r.surroundBricks || []).map(item('surround')), wall = r.bricks.map(item('wall'));
  const items = [...frame, ...surround, ...wall], idx = new Map(items.map((it, i) => [it, i])), ids = (list) => list.map((it) => idx.get(it));
  const bands = app.tool.frameBandsOf(s), arch = app.tool.frameArchOf(s);
  const fs = app.tool.elementSettings(s, 'frame'), fset = app.scaledSet(app.tool.resolvedSetFor(fs), app.tool.scaleFor(fs)), ws = app.tool.elementSettings(s, 'wall'), wset = app.scaledSet(app.tool.resolvedSetFor(ws), app.tool.scaleFor(ws));
  const J = Math.max(fset.grout.widthIn || 0, wset.grout.widthIn || 0), tol = Math.max(J, CHECKS.edgeTolIn);
  // the frame fails to lay
  if (bands.length && !r.frameBricks.length && !(arch && (r.archBricks || []).length)) add('notLaid', `${bands.length} band(s) asked, none laid${r.bandsReduced ? ` (fit rule kept ${r.bandsReduced.kept} of ${r.bandsReduced.requested})` : ''}`);
  if (arch && !(r.archBricks || []).length) add('archNotLaid', `the arch gave no piece${r.archFit ? ` (${r.archFit})` : ''}`);
  const sur = app.tool.windowSurroundOf(s);
  if (geom.insetRect && sur.preset !== app.tool.SURROUND_NONE && !surround.length) add('surroundNotLaid', `surround ${sur.preset} / ${sur.corner} gave no piece`);
  // overlaps: frame x frame (fan x fan apart), surround x frame, wall x frame / surround (wall x wall is the wall's own sweep)
  const fsw = [...frame, ...surround];
  for (const [i, j, ov] of overlapPairs(app, fsw)) {
    const a = fsw[i], b = fsw[j], cause = a.kind === 'surround' || b.kind === 'surround' ? (a.kind === b.kind ? 'overlap' : 'surroundOverlap') : a.b.fan && b.b.fan ? 'fanOverlap' : 'overlap';
    add(cause, `${a.b.id || a.kind} x ${b.b.id || b.kind}: ${ov.toFixed(4)} sq in (${Math.round((100 * ov) / Math.max(1e-9, Math.min(areaOf(a.polygon), areaOf(b.polygon))))} % of the smaller)`, ids([a, b]), 1);
  }
  const both = [...fsw, ...wall];
  for (const [i, j, ov] of overlapPairs(app, both, (a, b) => (a.kind === 'wall') !== (b.kind === 'wall'))) add('wallOverlap', `${both[i].b.id || both[i].kind} x ${both[j].b.id || both[j].kind}: ${ov.toFixed(4)} sq in`, ids([both[i], both[j]]), 1);
  // the window: pieces inside its opening; with surround None the frame's pieces across it
  if (geom.insetRect) {
    const R = geom.insetRect, hole = rectPoly({ x1: R.x1 + tol, y1: R.y1 + tol, x2: R.x2 - tol, y2: R.y2 - tol }), hb = app.bboxOf(hole);
    if (R.x2 - R.x1 > 2 * tol && R.y2 - R.y1 > 2 * tol) {
      const inside = (list) => list.filter((it) => app.boxesMeet(it.box, hb) && areaOf(app.polygonIntersection(it.polygon, hole)) > CHECKS.holeSqIn);
      if (surround.length) { const inn = inside(items); if (inn.length) add('inHole', `${inn.length} piece(s) reach into the window: ${[...new Set(inn.map((it) => it.kind))].join(', ')}`, ids(inn)); }
      else if (sur.preset === app.tool.SURROUND_NONE) { const inn = inside(frame); if (inn.length) add('acrossWindow', `${inn.length} frame piece(s) lie in the window's rectangle`, ids(inn)); }
    }
  }
  // outside the outline (the gap sweep's test: a vertex outside it and more than a joint from it), outside the board
  const contour = app.tess(geom.primitives);
  const off = (p) => !app.pointInPolygon(p.x, p.y, contour) && Math.min(...contour.map((a, i) => segDist(p, a, contour[(i + 1) % contour.length]))) > tol;
  const out = frame.filter((it) => it.polygon.some(off));
  if (out.length) add('outside', `${out.length} frame piece(s) more than ${tol.toFixed(3)} in outside the outline`, ids(out));
  const offBoard = items.filter((it) => it.box.x0 < -tol || it.box.y0 < -tol || it.box.x1 > W + tol || it.box.y1 > H + tol);
  if (offBoard.length) add('outsideBoard', `${offBoard.length} piece(s) past the board's edge: ${[...new Set(offBoard.map((it) => it.kind))].join(', ')}`, ids(offBoard));
  // bare ground (the gap sweep's measure: the largest bare patch as a share of one wall brick face); the window's opening is not ground
  if (items.length && s.pattern !== 'none') {
    const cover = surround.length && geom.insetRect ? [{ polygon: rectPoly(geom.insetRect) }] : [];
    const bare = app.bareGround(contour, [...items, ...cover], J, { W, H }), face = bare.largestSqIn / (wset.brickLengthIn * wset.brickHeightIn);
    if (face > app.PATCH_MAX_FACE) add('gap', `largest bare patch ${bare.largestSqIn.toFixed(3)} sq in = ${face.toFixed(2)} of a wall brick face (bare in all ${bare.sqIn.toFixed(2)} sq in)`, [], 1);
  }
  // slivers, needles, bits: the frame's, arch's and surround's pieces, row by row
  const minW = fset.brickHeightIn * CHECKS.shortGrainOfHeight, rows = new Map();
  for (const it of fsw) { const k = `${it.kind}|${it.b.part || ''}|${it.b.bandIndex ?? ''}|${it.b.rowIndex ?? ''}`; if (!rows.has(k)) rows.set(k, []); rows.get(k).push(it); }
  const slivers = [], fanSlivers = [], needles = [], bits = [], thinRows = [];
  for (const row of rows.values()) {
    const areas = row.map((it) => areaOf(it.polygon)), sorted = [...areas].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
    const thick = row.length >= CHECKS.thinRowMinPieces ? rectThicknessOf(row[areas.indexOf(sorted[sorted.length - 1])].polygon) : Infinity, w = Math.min(minW, CHECKS.thinRowShare * thick);
    // (a corner fan's slices are small and end in a point by design -- Fan centre: Needle -- so they are no bits and no needles)
    const rowBits = row.filter((it, i) => !isStone(it.b) && !it.b.fan && areas[i] < CHECKS.bitUnder * med);
    if (rowBits.length && rowBits.length <= CHECKS.bitRowShareMax * row.length) bits.push(...rowBits);
    if (!(w > 1e-4)) continue;
    const rowSl = [], rowNe = [];
    for (const it of row) {
      if (!app.discFits(it.polygon, w)) { (it.b.fan ? fanSlivers : rowSl).push(it); continue; }
      if (it.b.fan || !hasSharpCorner(it.polygon)) continue;
      const n = narrowEndOf(it.polygon, w, app.pointInPolygon);
      if (n === Infinity) rowSl.push(it); else if (n > CHECKS.needleOver) rowNe.push({ it, n });
    }
    if (row.length >= CHECKS.thinRowFlagMin && rowSl.length + rowNe.length > CHECKS.thinRowFlagShare * row.length) thinRows.push({ row, flagged: [...rowSl, ...rowNe.map((x) => x.it)] });
    else { slivers.push(...rowSl); needles.push(...rowNe); }
  }
  const whatOf = (it) => it.b.mitreStone || it.b.part || (it.b.quoinPart ? 'corner stone' : it.kind);
  if (slivers.length) add('sliver', `${slivers.length} piece(s) with no room for a ${minW.toFixed(3)} in disc: ${[...new Set(slivers.map(whatOf))].join(', ')}`, ids(slivers));
  if (fanSlivers.length) add('fanSliver', `${fanSlivers.length} fan slice(s) with no room for a ${minW.toFixed(3)} in disc`, ids(fanSlivers));
  if (needles.length) { needles.sort((a, b) => b.n - a.n); add('needle', `${needles.length} piece(s) with a narrow end; the longest ${needles[0].n.toFixed(1)} x the short grain (${whatOf(needles[0].it)})`, ids(needles.map((x) => x.it))); }
  if (bits.length) add('bit', `${bits.length} brick bit(s) under a quarter of their row`, ids(bits));
  if (thinRows.length) add('thinRow', `${thinRows.length} row(s): ${thinRows.map((t) => `${t.flagged.length} of ${t.row.length} ${whatOf(t.row[0])} pieces (band ${t.row[0].b.bandIndex ?? '-'})`).slice(0, 4).join('; ')}`, ids(thinRows.flatMap((t) => t.flagged)), thinRows.length);
  // an ornament pick that no piece took
  if (c.ornaments && c.ornamentFamily) {
    const motif = c.ornaments[c.ornamentFamily].motif;
    if (motif !== 'none' && frame.length && !frame.some((it) => JSON.stringify({ ...it.b, polygon: 0 }).includes(`"${motif}"`))) add('ornamentNone', `${c.ornamentFamily}: ${motif} is on no piece (${frame.length} frame pieces)`);
  }
  return { found, items, facts: { frame: r.frameBricks.length, arch: (r.archBricks || []).length, surround: surround.length, wall: wall.length,
    ...(r.bandsReduced ? { bandsKept: `${r.bandsReduced.kept}/${r.bandsReduced.requested}` } : {}), ...(r.archFit ? { archFit: r.archFit } : {}),
    ...(c.probe ? { probe: { corner: sur.corner, surroundPicks: Object.values(c.ornaments || {}).map((o) => o.motif).filter((m) => surround.some((it) => JSON.stringify({ ...it.b, polygon: 0 }).includes(`"${m}"`))),
      framePicks: Object.values(c.ornaments || {}).map((o) => o.motif).filter((m) => frame.some((it) => JSON.stringify({ ...it.b, polygon: 0 }).includes(`"${m}"`))) } } : {}),
    ...(surround.length ? { surroundTags: [...new Set(surround.flatMap((it) => ['quoinPart', 'quoinChain', 'quoinLook', 'curveEnd', 'mitreStone', 'ornament', 'frameBlock', 'fan'].filter((k) => it.b[k] != null)))] } : {}) } };
}

const frameAreaOf = (r) => [...r.frameBricks, ...(r.archBricks || [])].reduce((a, b) => a + areaOf(b.polygon), 0);

/** One case, start to end: lay it twice (determinism, the lay time), check it, and with `jump` lay it 0.05 in wider.
 *  -> { id, axis, title, ms, facts, causes: [{ cause, note, n }], picture? } -- `picture(found)` decides whether one is kept. */
export function runCase(app, c, { wantPicture = () => true } = {}) {
  const row = { id: c.id, axis: c.axis, title: c.title, tpl: c.tpl, board: c.board, preset: c.preset, size: c.size ?? null, causes: [] };
  let lay, checked = null;
  try {
    lay = layCase(app, c);
    if (lay.contourError) { row.causes.push({ cause: 'contour', note: lay.contourError, n: 1 }); return row; }
    const again = layCase(app, c);
    row.ms = Math.round(Math.min(lay.ms, again.ms));
    if (again.digest !== lay.digest) row.causes.push({ cause: 'nondeterministic', note: `two lays of the same board differ (${lay.digest} / ${again.digest}); frame pieces ${lay.r.frameBricks.length} / ${again.r.frameBricks.length}`, n: 1 });
    if (row.ms > CHECKS.slowMs) row.causes.push({ cause: 'slow', note: `the lay took ${row.ms} ms (the faster of two)`, n: 1 });
    checked = checkLay(app, c, lay);
    row.facts = checked.facts;
    for (const f of checked.found) { const have = row.causes.find((x) => x.cause === f.cause); if (have) { have.n += f.n; have.more = (have.more || 0) + 1; } else row.causes.push({ cause: f.cause, note: f.note, n: f.n }); }
    if (c.jump) {
      const wide = layCase(app, c, CHECKS.jumpDWIn);
      if (wide.contourError) row.causes.push({ cause: 'jump', note: `${CHECKS.jumpDWIn} in wider: the outline could not be built (${wide.contourError})`, n: 1 });
      else {
        const n0 = lay.r.frameBricks.length + (lay.r.archBricks || []).length, n1 = wide.r.frameBricks.length + (wide.r.archBricks || []).length, a0 = frameAreaOf(lay.r), a1 = frameAreaOf(wide.r);
        const k0 = lay.r.bandsReduced ? lay.r.bandsReduced.kept : null, k1 = wide.r.bandsReduced ? wide.r.bandsReduced.kept : null, why = [];
        if (Math.abs(n1 - n0) > Math.max(CHECKS.jumpCountMin, CHECKS.jumpCountShare * n0)) why.push(`frame pieces ${n0} -> ${n1}`);
        if (Math.abs(a1 - a0) > CHECKS.jumpAreaShare * Math.max(a0, 1e-9)) why.push(`frame area ${a0.toFixed(2)} -> ${a1.toFixed(2)} sq in`);
        if (k0 !== k1) why.push(`bands kept ${k0 ?? 'all'} -> ${k1 ?? 'all'}`);
        if ((lay.r.archFit || null) !== (wide.r.archFit || null)) why.push(`arch ${lay.r.archFit || 'laid'} -> ${wide.r.archFit || 'laid'}`);
        if (why.length) row.causes.push({ cause: 'jump', note: `${CHECKS.jumpDWIn} in wider: ${why.join('; ')}`, n: 1 });
      }
    }
  } catch (e) {
    row.causes.push({ cause: 'error', note: String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ').slice(0, 300), n: 1 });
  }
  if (row.causes.length && checked && wantPicture(row)) row.picture = pictureOf(lay, checked);
  return row;
}

/** What the sheet draws of an odd case: the frame's, arch's and surround's pieces (the wall's faint), the outline, the window,
 *  and per cause the flagged pieces. Coordinates to 0.001 in. */
export function pictureOf(lay, checked) {
  const q = (P) => P.map((p) => [r3(p.x), r3(p.y)]);
  const flags = {}; for (const f of checked.found) (flags[f.cause] ||= []).push(...f.pieces);
  const first = Object.values(flags).find((v) => v.length) || [];
  // the zoom: round the first flagged pieces (at most a quarter of the board), else the whole board
  let zoom = null;
  if (first.length) {
    const seed = checked.items[first[0]].box, span = Math.max(lay.W, lay.H) / 4, bx = first.map((i) => checked.items[i].box).filter((b) => Math.abs(b.x0 - seed.x0) < span && Math.abs(b.y0 - seed.y0) < span);
    const x0 = Math.min(...bx.map((b) => b.x0)), y0 = Math.min(...bx.map((b) => b.y0)), x1 = Math.max(...bx.map((b) => b.x1)), y1 = Math.max(...bx.map((b) => b.y1)), m = Math.max(0.35, 0.5 * Math.max(x1 - x0, y1 - y0));
    zoom = [x0 - m, y0 - m, x1 + m, y1 + m].map(r3);
  }
  const partial = checked.items.length > CHECKS.pictureMaxPieces && !!zoom, keepBox = zoom && { x0: zoom[0], y0: zoom[1], x1: zoom[2], y1: zoom[3] };
  const keep = checked.items.map((it, i) => (!partial || (it.box.x0 <= keepBox.x1 && keepBox.x0 <= it.box.x1 && it.box.y0 <= keepBox.y1 && keepBox.y0 <= it.box.y1) ? i : -1)).filter((i) => i >= 0), at = new Map(keep.map((i, k) => [i, k]));
  return { W: lay.W, H: lay.H, zoom, partial, window: lay.geom.insetRect ? [lay.geom.insetRect.x1, lay.geom.insetRect.y1, lay.geom.insetRect.x2, lay.geom.insetRect.y2].map(r3) : null,
    pieces: keep.map((i) => { const it = checked.items[i]; return { k: it.kind === 'wall' ? 'w' : it.kind === 'surround' ? 's' : isStone(it.b) ? 't' : it.b.fan ? 'n' : 'f', q: q(it.polygon) }; }),
    flags: Object.fromEntries(Object.entries(flags).map(([k, v]) => [k, [...new Set(v)].filter((i) => at.has(i)).map((i) => at.get(i))])) };
}
