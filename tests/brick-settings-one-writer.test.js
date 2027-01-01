/**
 * ONE SETTING, ONE CONTROL (settings-overlap; Fred 2026-12-29: "j'ai demande plusieurs fois de verifier que des reglages ne se
 * chevauchent pas"). Measured on the REAL palette markup and the REAL brick panel (the lay stubbed, as wear-one-slider.test.js):
 * every control of every row the Bricks tab declares (main/brick-tab-sections.js BRICK_TAB_SECTIONS, each region) is actuated
 * once on a fresh board and P.brickSettings is diffed, path by path. Then:
 *   1. a control writes only the paths its row DECLARES (its data-brick-setting: main/brick-panel.js BRICK_SETTING_OF and the
 *      renderers' own), or a SIDE_WRITES entry below, each with its reason;
 *   2. a stored path written by two rows is in SHARED below, with its reason;
 *   3. every stored path of a board (core/state.js DEFAULT.brickSettings, flattened) has a writer, or sits in UNWRITTEN below;
 *   4. no two rows writing different paths carry the same label (two "Accent lift (in)" rows were two settings).
 * Every allowlist entry is a decision or a known, named overlap: shrink them, never grow one without the owner's yes.
 * ornament-families (2026-12-31): the Frame card's Ornaments row is the one writer of frameOrnaments (FAILS on stone-fills
 * fcc09265: no such row).
 * FAILS on 48a760e0 (the base of settings-overlap): Finish also wrote the joints (groutProfileByElement.*, the remembered
 * groutProfileBeforeStyle) and the retired crumble (suppression); two rows were labelled "Accent lift (in)" (the Wall's
 * accent.levelIn and the frame's frameAccentLiftIn), beside each band's and the strokes' own level boxes.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS * 4 }); // the one measurement: ~13 s quiet, MEASURED > 30 s under the fleet's load
// the lay stubbed (a control's WRITES are under test, not the lay)
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (orig) => ({ ...(await orig()),
  runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
// a colour pick picks at once (the mosaic's popover is not under test); the loading card's paint wait runs its work at once
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-color.js', async (orig) => ({ ...(await orig()), openColorMosaic: vi.fn((a, onPick) => onPick('#123456')) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js', async (orig) => ({ ...(await orig()),
  withLoadingStageShownFirst: vi.fn((id, fn) => Promise.resolve(fn())) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
// the undo steps stubbed too (each step snapshots the whole P: MEASURED ~55 MB a control in jsdom, an OOM over the table)
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn(),
  takeSnapshot: vi.fn(), ensureUndoBaseline: vi.fn(), recordStep: vi.fn((label, restores, change) => change()), recordBoardStep: vi.fn((label, change) => change()) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (orig) => ({ ...(await orig()), frameContext: vi.fn(() => ({})) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (orig) => ({ ...(await orig()), frameContourSilhouette: vi.fn(() => ({ primitives: [] })) }));

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as BP from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_TAB_SECTIONS, BRICK_REGIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const clone = (o) => JSON.parse(JSON.stringify(o));

/** A board that shows every control's writes: a 'stand' board (a new one's model) on a frame that lays accents, the Wall's
 *  Raised pattern, a band's and the strokes' accent on, a Flush Wall joint, a crumble and a Wear off the Finish line -- so a
 *  control that also writes the joints, the crumble or the Wear changes a value the board does not already hold. */
const FIXTURE = () => ({ ...clone(DEFAULT.brickSettings), heightModel: 'stand', frameBandPreset: 'three_band', pattern: 'stretcher',
  accent: { ...clone(DEFAULT.brickSettings.accent), preset: 'checker' }, brushAccent: { ...clone(DEFAULT.brickSettings.brushAccent), preset: 'checker' },
  frameBandAccents: [{ ...clone(DEFAULT.brickSettings.brushAccent), preset: 'checker' }],
  groutProfileByElement: { wall: 'flush', frame: null, brush: null }, suppression: 0.3, surfaceStyle: 'weathered', surfaceWear: 0.8, wearIn: 0.01 });

/** Every leaf path of an object ('a.b.0.c' -> value); an empty object / array is a leaf of its own. */
function flatten(o, pre = '', out = {}) {
  if (o && typeof o === 'object' && Object.keys(o).length) { for (const [k, v] of Object.entries(o)) flatten(v, pre ? `${pre}.${k}` : k, out); }
  else out[pre] = JSON.stringify(o);
  return out;
}
const writesOf = (before, after) => {
  const a = flatten(before), b = flatten(after);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((p) => a[p] !== b[p]).sort();
};
const under = (path, decl) => path === decl || path.startsWith(`${decl}.`);

/** The paths a control's own declaration names (its data-brick-setting or its row's: '|' alternatives, '*' = the region's
 *  layer kind, '=<JSON>' = a default, not a path). */
function declaredPaths(el, kind) {
  const host = el.closest('[data-brick-setting]');
  const spec = host ? host.getAttribute('data-brick-setting') : '';
  return spec.split('|').filter((a) => a && !a.startsWith('=')).map((a) => a.replace(/\*/g, kind));
}

/* ---- the allowlists (each a decision or a named, known overlap; settings-overlap 2026-12-29) ---- */
/** A row's writes beyond its declaration: row id -> { path prefix: why }. */
const SIDE_WRITES = Object.freeze({
  // Finish (Fred 2026-12-29 via the advisor, "Finish writes only what it shows"): its Surface + the surface / wear pair
  // (the Wear writes both, owner 2026-12-28 "merge wear into one slider"). Nothing else: no joint profile, no crumble.
  brickFinishRow: { surfaceStyle: 'the Finish itself (the Surface row retired 2026-12-29)', surfaceWear: 'the surface / wear pair', wearIn: 'the surface / wear pair' },
  brickSurfaceWearRow: { wearIn: 'one Wear slider writes the pair (owner 2026-12-28, "merge wear into one slider")' },
  brickReliefHeightRow: { reliefIn: 'the Height (Easy-visible: BRICK_SETTING_OF lists only rows Easy\'s "N changed" counts)' },
  // the pickers' side writes (audit overlaps.md #18, pre-existing, detection only -- not decided)
  brickWallPatternRow: { pattern: 'the picker itself', 'setIds.wall': 'the type follows the pick (_typeFollowsPick)', accent: 'a pattern that cannot take the accent drops it',
    'patternParams': 'a pattern\'s declared params' },
  brickSharedSet: { setIds: 'the type itself', groutByElement: 'a type change keeps the joint: _resetJointsOnSetChange freezes its width', wallStoneSetId: 'a stone wall\'s type',
    frameBandPatterns: 'a rock set on the frame' },
  brickFramePresetRow: { frameBandPreset: 'the picker itself', 'setIds.frame': 'the type follows the pick', frameBandPatterns: 'FRAME_PRESET_LAYOUT_RESETS', frameBandRows: 'FRAME_PRESET_LAYOUT_RESETS', frameBandRidgeAngle: 'FRAME_PRESET_LAYOUT_RESETS',
    frameQuoin: 'an older board\'s L wrap is dropped on a pick', sizeByElement: 'FRAME_PRESET_KEEPS: the look the pick must not move', groutByElement: 'FRAME_PRESET_KEEPS: the look the pick must not move', groutDepthByElement: 'FRAME_PRESET_KEEPS: the look the pick must not move', groutProfileByElement: 'FRAME_PRESET_KEEPS: the look the pick must not move', colourByElement: 'FRAME_PRESET_KEEPS: the look the pick must not move' },
  brickFrameOptionsRow: { frameBandPreset: 'an option is the preset\'s axis', 'setIds.frame': 'the type follows the pick', frameBandPatterns: 'FRAME_PRESET_LAYOUT_RESETS', frameBandRows: 'FRAME_PRESET_LAYOUT_RESETS', frameBandRidgeAngle: 'FRAME_PRESET_LAYOUT_RESETS',
    frameQuoin: 'an older board\'s L wrap is dropped on a pick', sizeByElement: 'FRAME_PRESET_KEEPS: the look the pick must not move', groutByElement: 'FRAME_PRESET_KEEPS: the look the pick must not move', groutDepthByElement: 'FRAME_PRESET_KEEPS: the look the pick must not move', groutProfileByElement: 'FRAME_PRESET_KEEPS: the look the pick must not move', colourByElement: 'FRAME_PRESET_KEEPS: the look the pick must not move' },
  brickWallRotationRow: { groutByElement: 'a type change keeps the joint: _resetJointsOnSetChange freezes its width' },
  brickColourRow: { colourByElement: 'the colours themselves', lookMode: 'a colour option shows the Colour look (audit overlaps.md #18)' },
  brickSeedRow: { seed: 'the seed' },
  brickWallAccentRow: { accent: 'the accent pick (its preset, its tile)' },
  brickAccentActionsRow: { accent: 'Custom... opens the builder: its live tile', pattern: 'a custom bond' },
  brickFrameBandPatternRow: { frameBandPatterns: 'a band\'s pattern', frameBandRows: 'its courses', frameBandAccents: 'its accent pick (preset / clicks: no level)',
    frameBandRidgeAngle: 'its ridge angle', 'setIds.frame': 'a band pattern implies its set' },
  brickBrushAccentRow: { brushAccent: 'the strokes\' accent pick (preset / clicks: no level)', groutByElement: 'a type change keeps the joint: _resetJointsOnSetChange freezes its width' },
  brickGroutPaintRow: { groutPaintByElement: 'the layer\'s grout colour', groutPaint: 'the board\'s, with no layer' },
  brickFrameQuoinRow: { frameQuoin: 'the Corners pick and its params', groutByElement: 'a type change keeps the joint: _resetJointsOnSetChange freezes its width' },
  brickFrameBottomEdgeRow: { frameBottomEdge: 'its toggle', frameSills: 'its Sill size: 0 = no sill (bricks-ui-cleanup item 13, the Sills box merged in)' },
  brickTopModeRow: { brickTopMode: 'its own' },
  // rows with no data-brick-setting of their own (Easy's "N changed" does not count them): their own field
  brickSizeBlock: { reliefIn: 'HEIGHT_FOLLOWS_SIZE, Fred 2026-12-27 (audit overlaps.md #8, not re-decided)', sizeByElement: 'its own' },
  brickPatternBuilder: { accent: 'the builder\'s live tile (its Save writes the Raised pattern)', pattern: 'its base bond is the Wall pattern' },
  brickGroutDepthRow: { groutProfileByElement: 'its Reset: the one joint setting (a depth, or Flush)', groutDepthByElement: 'its Reset' },
  brickFrameOffsetRow: { 'frameOffset.on': 'a distance typed turns the offset on' },
});
/** A stored path several rows write, and why that is one setting (prefix -> why). */
const SHARED = Object.freeze({
  frameBandPreset: 'the frame picker and its Bands / Style / Look options are one pick (an option = an axis of the preset)',
  'setIds.frame': 'Brick type, and the frame picks the type follows (_typeFollowsPick)',
  'setIds.wall': 'Brick type, and the Wall pattern the type follows (_typeFollowsPick)',
  frameQuoin: 'Corners, and a frame preset\'s default corner',
    frameBandPatterns: 'a band\'s pattern, reset by a new preset; a rock type on the frame',
  frameBandRows: 'a band\'s courses, dropped by a new preset', frameBandRidgeAngle: 'a band\'s ridge angle, dropped by a new preset',
  sizeByElement: 'the size box, and a preset pick freezing the frame\'s (FRAME_PRESET_KEEPS)', groutByElement: 'the joint width, and a type change / preset pick keeping it',
  groutDepthByElement: 'the joint depth, and a preset pick keeping it', groutProfileByElement: 'the joint profile, and a preset pick keeping it',
  colourByElement: 'the colours, and a preset pick keeping the frame\'s',
  surfaceWear: 'the Wear slider, and the Finish that sets the surface / wear pair',
  wearIn: 'the Wear slider and the Finish (the pair), and the retired Wear depth row (shown only on a saved board off the line)',
  reliefIn: 'the Height, and HEIGHT_FOLLOWS_SIZE (Fred 2026-12-27)',
  accent: 'the Raised pattern, and its builder (Custom...)', pattern: 'the Wall pattern, and a custom bond the builder saves',
});
/** A stored path with no panel control, and why. */
const UNWRITTEN = Object.freeze({
  frameBandAccents: 'the band accent picks (a preset pick keeps them: Fred 2026-12-31 accents are separate)',
  heights: 'the editor\'s Heights tool (canvas picks)', removals: 'the editor\'s Remove tool', frameBlocks: 'the editor\'s Blocks tool',
  wallAreaWidthIn: 'the editor\'s Area brush chips', userPatterns: 'the pattern builder\'s Save (a library, not a carve)',
  'accent.clicks': 'Pick accent bricks (canvas taps)', 'brushAccent.clicks': 'Pick accent bricks (canvas taps)',
  raisedLevelIn: 'Stroke lift (the context bar, next strokes)', raisedMode: 'the Brick stroke / Grout cut tool', orientation: 'the context bar (next strokes)',
  profile: 'the context bar (next strokes)', brushBandPreset: 'the context bar (next strokes)', 'rusticByElement.brush': 'the context bar (next strokes)',
  frameBandTileFactor: 'saved Greek key boards only (MIGRATIONS greek-key-tile-legacy-1x)', frameBandMeanderCurves: 'saved Greek key boards only',
  frameCornerSize: 'legacy: the Corners pick replaced it', frameCorner: 'legacy: the Corners pick replaced it',
  'setIds.raisedBrush': 'the retired Raised brush\'s (the Brush\'s follows it)', 'setIds.brush': 'the Strokes\' Brick type (written in its region)',
  grout: 'the board-wide grout of a saved board (MIGRATIONS grout-per-element / brick-size-per-element)',
  reliefRule: 'MIGRATIONS new-brick-heights: every board opens on it', uniformBricks: 'MIGRATIONS new-brick-heights', heightModel: 'MIGRATIONS new-brick-heights',
  setShapes: 'MIGRATIONS set-shapes-v1 (a new board is 2)', windowSurround: 'Window surround (Full, More): its picker', frameFanCentre: 'Fan centre (Full, More)',
  frameOffset: 'Offset (Full, More)',  largeStones: 'Large stones (fieldstone only)',
   cover: 'Over features below', invert: 'the retired Bricks are: Raised | Carved (bricks-ui-cleanup item 14): a saved Carved board reads as a negative Height; a Height move drops it', wallRotationDeg: 'Rotation',
  patternParams: 'a pattern\'s own params', frameSills: 'the Sill size > 0 (portal only: bricks-ui-cleanup item 13)',
  wallStoneSetId: 'a fieldstone wall\'s stone type (Brick type, on a stone pattern only: this board is brick)',
  groutPaint: 'the board\'s grout colour, with no layer picked (a layer\'s writes groutPaintByElement)',
  frameOrnamentProfile: 'the Ornaments preset\'s own options (Options row, on that preset only)', frameOrnamentRelief: 'the Ornaments preset\'s own options',
  stripeStyles: 'the Stripes styles (the Brick stroke\'s top-bar options, per stroke)',
  // bricks-ui-cleanup (2027-01-01, the owner's "one setting, one place" via the advisor): rows removed for good -- a saved board
  // keeps its value (it still carves), nothing edits it
  edgeByElement: 'Edge rounding (retired 2026-12-28, its row gone 2027-01-01): a saved board\'s own shoulder, kept',
  suppression: 'Missing bricks (retired 2026-12-28, its row gone 2027-01-01): a saved board\'s crumble, kept (it still lays)',
  clumping: 'Clumping (with Missing bricks: gone 2027-01-01)', topBias: 'Crumble top bias (with Missing bricks: gone 2027-01-01)',
  suppressFrame: 'Crumble frame too (gone 2027-01-01): a saved board\'s, kept, inert (item 10)', frameSuppression: 'its amount (gone 2027-01-01)',
  lookMode: 'the 2D look (retired 2026-12-28, its row gone 2027-01-01): a saved Height grey board\'s; a colour pick sets Colour',
  'elementLevelIn.wall': 'the Wall\'s Lift (retired 2026-12-28, its row gone 2027-01-01): a saved board\'s, kept, inert (item 10)',
});

let saved;
beforeAll(() => {
  saved = [P.brickSettings, P.editorSvg];
  localStorage.clear();
  document.body.innerHTML = BODY;
  window.svgEditor = { setMode: () => {}, _layers: [], _sketchLayer: { node: document.createElement('div') }, _undoStack: [] };
  P.brickSettings = FIXTURE();
  P.editorSvg = '<g data-brick="wall"></g><g data-brick="frame"></g><g data-brick="brush"></g>'; // bricks laid: the Finish / Cover pairs are live
  BP.initBrickPanel();
});
afterAll(() => { [P.brickSettings, P.editorSvg] = saved; window.svgEditor = null; });

/** Each region's rows (General's in the Wall's region: they show in every one) -- the declared table itself. */
const REGION_ROWS = BRICK_REGIONS.map((r) => ({ region: r, rows: [...new Set([...BRICK_TAB_SECTIONS.general.sections, ...BRICK_TAB_SECTIONS[r.tab].sections].flatMap((s) => s.rows))] }));
const kindOf = (region) => region.layerKind;
const LAYER_KINDS = new Set(BRICK_REGIONS.map(kindOf));
const SKIP = new Set(['brickGenerate']); // (not a setting: it re-lays, a new seed is its own row's)

/** The controls of a row, actuated one by one (a number / range input moved, a box ticked, the first two buttons not lit). */
function actuators(row) {
  const out = [];
  for (const el of row.querySelectorAll('input[id], select[id]')) {
    if (el.type === 'number' || el.type === 'range') out.push({ id: el.id, act: (e) => {
      const lo = Number(e.min), hi = Number(e.max), v0 = Number(e.value) || 0;
      const v = Number.isFinite(lo) && Number.isFinite(hi) && e.min !== '' && e.max !== '' && hi > lo ? +(lo + 0.37 * (hi - lo)).toFixed(4) : +(v0 * 1.5 + 0.01).toFixed(4);
      e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
    } });
    else if (el.type === 'checkbox') out.push({ id: el.id, act: (e) => e.click() });
    // a <select> (a picker's source of truth, main/icon-select.js): its first two options not chosen, each picked as a tile picks
    else if (el.tagName === 'SELECT') for (const o of [...el.options].filter((o) => !o.disabled && o.value !== el.value).slice(0, 2))
      out.push({ id: el.id, act: (e) => { e.value = o.value; e.dispatchEvent(new Event('change', { bubbles: true })); } });
  }
  const buttons = [...row.querySelectorAll('button[id]')].filter((b) => !SKIP.has(b.id) && !b.classList.contains('active') && !b.disabled);
  for (const b of buttons.slice(0, 2)) out.push({ id: b.id, act: (e) => e.click() });
  return out;
}

const writes = []; // { region, row, control, paths, declared }
let measuring = null; // one measurement shared by every test (a promise: a later test never reads a half-filled table)
function measureAll() { return (measuring ||= measureOnce()); }
async function measureOnce() {
  for (const { region, rows } of REGION_ROWS) {
    // one load per region (a restore re-renders every picker: MEASURED ~200 MB a time in jsdom); each control then starts
    // from a fresh copy of the board, set as a load sets it (P.brickSettings replaced whole)
    P.brickSettings = FIXTURE();
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    BP.selectBrickRegion(region.id);
    for (const rowId of rows) {
      const probe = $(rowId);
      if (!probe) continue;
      for (const { id, act } of actuators(probe)) {
        P.brickSettings = FIXTURE();
        const el = $(id);
        if (!el) continue;
        const before = clone(P.brickSettings), declared = declaredPaths(el, kindOf(region)); // (read first: a re-render detaches it)
        try { act(el); } catch (_) { continue; }
        const paths = writesOf(before, P.brickSettings);
        await new Promise((r) => setTimeout(r, 5)); // let the commit's deferred work run (it held each board otherwise: OOM)
        const norm = paths.map((p) => p.split('.').map((k) => (k === kindOf(region) ? '*' : k)).join('.')).join(','); // a layer's own row = its kind's
        if (paths.length) writes.push({ region: region.id, row: rowId, control: id, paths, norm, declared, label: labelOf($(rowId)) });
      }
    }
  }
  return writes;
}
function labelOf(row) {
  const l = row && row.querySelector('label.cad-label, .cad-label');
  return l ? l.textContent.replace(/\s+/g, ' ').trim() : '';
}

describe('one stored brick field, one control (measured on the real panel)', () => {
  it('the table is real: rows were actuated and wrote fields in every region', async () => {
    const w = (await measureAll());
    expect(new Set(w.map((x) => x.region))).toEqual(new Set(BRICK_REGIONS.map((r) => r.id)));
    expect(w.length).toBeGreaterThan(30);
  });
  it('1. a control writes only what its row declares, or a SIDE_WRITES entry (with its reason)', async () => {
    const bad = [];
    for (const x of (await measureAll())) {
      const side = Object.keys(SIDE_WRITES[x.row] || {});
      const extra = x.paths.filter((p) => !x.declared.some((d) => under(p, d)) && !side.some((d) => under(p, d)));
      if (extra.length) bad.push(`${x.row} (${x.control}, ${x.region}): ${extra.join(', ')}`);
    }
    expect(bad).toEqual([]);
  });
  it('2. a stored field written by two rows is SHARED (with its reason)', async () => {
    const owners = {};
    for (const x of (await measureAll())) for (const p of x.paths) (owners[p] ||= new Set()).add(x.row);
    const twice = Object.entries(owners).filter(([p, rows]) => rows.size > 1 && !Object.keys(SHARED).some((d) => under(p, d)))
      .map(([p, rows]) => `${p}: ${[...rows].join(', ')}`);
    expect(twice).toEqual([]);
  });
  it('3. every stored field of a board has a writer, or UNWRITTEN says why', async () => {
    const anyKind = (p) => p.split('.').map((k) => (LAYER_KINDS.has(k) ? '*' : k)).join('.'); // a layer's row writes its kind's: one row
    const written = new Set((await measureAll()).flatMap((x) => x.paths.map(anyKind)));
    const fields = Object.keys(flatten(FIXTURE())).filter((p) => !written.has(anyKind(p)));
    const orphans = fields.filter((p) => ![...written].some((w) => under(w, anyKind(p)) || under(anyKind(p), w)) && !Object.keys(UNWRITTEN).some((d) => under(p, d)));
    expect(orphans).toEqual([]);
  });
  it('4. no two rows that write different fields carry the same label', async () => {
    const byLabel = {};
    for (const x of (await measureAll())) if (x.label) (byLabel[x.label] ||= new Map()).set(x.row, x.norm);
    const clash = Object.entries(byLabel).filter(([, rows]) => new Set(rows.values()).size > 1).map(([l, rows]) => `${l}: ${[...rows.keys()].join(', ')}`);
    expect(clash).toEqual([]);
  });
  it('ornament-families (Fred 2026-12-31): the Ornaments row writes frameOrnaments, and no other row writes a stone motif', async () => {
    const w = (await measureAll());
    const orn = w.filter((x) => x.paths.some((p) => under(p, 'frameOrnaments')));
    expect(orn.length).toBeGreaterThan(0);
    expect(new Set(orn.map((x) => x.row))).toEqual(new Set(['brickFrameOrnamentsRow']));
    // (the Corners Custom motif / fill rows retired: Blocks replaced them)
    expect(w.flatMap((x) => x.paths).filter((p) => /^frameQuoin\.motif/.test(p))).toEqual([]);
  });
  it('the one Accent lift: its row writes accentLiftIn, and no other control writes an accent height', async () => {
    const w = (await measureAll());
    const lift = w.filter((x) => x.paths.includes('accentLiftIn'));
    expect(new Set(lift.map((x) => x.row))).toEqual(new Set(['brickAccentLiftRow']));
    expect(w.flatMap((x) => x.paths).filter((p) => /(^|\.)levelIn$/.test(p) || p === 'frameAccentLiftIn')).toEqual([]);
  });
});
