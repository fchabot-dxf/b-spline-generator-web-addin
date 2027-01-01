/**
 * EVERY TERM THAT ADDS TO A BRICK'S TOP (settings-overlap; Fred 2026-12-29: "i ve been complaining about brick height since 3
 * days and the preset still have hardcoded height mixed in"). A brick's top z on a 'stand' board is the Height plus its
 * heightOffset (editor/editor-brick-height-mask.js: faces[...] = standH + heightOffset), so every place the app WRITES a
 * heightOffset is a term of the top. TOP_Z_TERMS below declares each one: either a control the user sees (a row the Bricks tab
 * declares -- main/brick-tab-sections.js BRICK_TAB_SECTIONS -- or a row of the editor's top bar, main/editor-tool-bar.js
 * EDITOR_TOOL_BAR, or a canvas tool of main/brick-panel.js), or ALLOWED with its reason (a term that is 0 on every new and
 * every migrated board, a relief rule's own step, or a known bug pending the owner).
 *   1. every heightOffset write in the brick code is claimed by exactly one declared term (a new hidden lift fails here);
 *   2. every declared site still exists (a stale entry fails);
 *   3. a term with a control names a row the UI declares;
 *   4. MEASURED on the real lay: a board as a new one opens (stand, uniform bricks, the ratio rule, Clean) with Uneven lengths
 *      at 1 on the Wall, the Frame and the strokes lays every top at the Height exactly, and Weathered's top jitter is 0 at
 *      Wear 0 (it follows the Wear: today's 0.012 at the old 0.5).
 * FAILS on 48a760e0 (the base of settings-overlap): Uneven lengths lifted / sank each re-cut brick (library.js RUSTIC.levelIn,
 * up to +-0.02 in: fill-shape.js, primitive-ribbon.js, arc-voussoir.js -- three unclaimed sites), and Weathered jittered every
 * top by up to 0.012 in whatever its Wear.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { pascalLike, layBoard } from './brick-legacy-board-helpers.js';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { EDITOR_TOOL_BAR } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { styleAtWear, surfaceStyleById, styleTopJitter } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-surface-styles.js';
import { bricksForStroke, STROKE_LAY } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const ROOT = 'bspline-frame-builder/b-spline-gen/html/';
const HTML = readFileSync(`${ROOT}bspline_gen_palette.html`, 'utf8');

/** The terms. `sites`: [file, a regex of its write line] -- each heightOffset write of the brick code, claimed once.
 *  `control`: { row } (a declared row id) | { tool } (a brick canvas tool's button id); or `allowed`: why it has none. */
const TOP_Z_TERMS = Object.freeze([
  { id: 'height', what: 'the Height: every top stands at it (stand); the pass depth', control: { row: 'brickReliefHeightRow' }, sites: [] },
  { id: 'element-lift', what: 'a layer\'s Lift (elementLevelIn: the Brick frame\'s; the Wall\'s retired, a saved board\'s only)', control: { row: 'brickLevelRow_frame' },
    sites: [['editor/editor-brick-height-mask.js', /levels\[n\.getAttribute\(BRICK_ATTR\)\]/]] },
  { id: 'accent-lift', what: 'the ONE Accent lift (accentLiftIn): the Wall\'s Raised pattern, a band\'s and the strokes\' accents (the mask), the frame\'s and a raising wall\'s raised pieces (the engine\'s liftAccents)',
    control: { row: 'brickAccentLiftRow' }, sites: [['editor/editor-brick-height-mask.js', /wall\[k\]\.heightOffset \+= lift/], ['editor/editor-brick-height-mask.js', /bricks\[k\]\.heightOffset \+= lift/],
      ['core/bricks/band-motif.js', /heightOffset: \(b\.heightOffset \|\| 0\) \+ shift \}/]] }, // (accent-lift-only: every accent the same signed lift)
  { id: 'heights', what: 'a picked brick\'s own height (brickSettings.heights records)', control: { tool: 'brickTool_heights' },
    sites: [['editor/editor-brick-height-mask.js', /all\[k\]\.heightOffset \+= level/]] },
  { id: 'stroke-lift', what: 'Stroke lift (a stroke\'s frozen levelIn)', control: { row: 'brickRaisedLevelRow' },
    sites: [['editor/editor-brick-tool.js', /heightOffset: \(b\.heightOffset \|\| 0\) \+ level \}/]] },
  { id: 'weathered-jitter', what: 'Weathered\'s uneven tops (topJitterIn, scaled by the Wear: 0 at 0, 0.012 at 0.5)', control: { row: 'brickSurfaceWearRow' },
    sites: [['editor/editor-brick-height-mask.js', /b\.heightOffset \+= styleTopJitter\(/]] },
  // the relief LEVELS: a piece's declared relief tag (raised / recessed), the board's relief rule turns it into its step; the Accent
  // lift then sets how far the lead level stands (accent-lift above) -- a tag, not a height of its own
  { id: 'relief-tags', what: 'a piece\'s relief tag (RELIEF_LEVELS): motif bands, the arch\'s raised rows and keystone, springers, a fill cell\'s top, a recessed panel',
    allowed: 'a TAG the relief rule replaces by its step (ratio: raised at the Height, flush 0.8 H, recessed 0.64 H; band-motif.js ratioRelief / shareRelief), its lead step then the Accent lift',
    sites: [['core/bricks/band-motif.js', /heightOffset: \(p\.heightOffset \|\| 0\) \+ \(RELIEF_LEVELS\[relief\] \|\| 0\), \.\.\.raisedLook/],
      ['core/bricks/band-motif.js', /heightOffset: \(p\.heightOffset \|\| 0\) - was \+ \(RELIEF_LEVELS\[relief\]/],
      ['core/bricks/band-motif.js', /heightOffset: \(b\.heightOffset \|\| 0\) \+ level \}/],
      // (the full Arch: its keystone's tag; all around, its corner stones' -- the Corners pick's relief, a tag as the rest)
      ['core/bricks/arch-surround.js', /heightOffset: jitter\(id\) \+ \(st\.part === 'keystone' \? RELIEF_LEVELS\[spec\.keystoneRelief\] \|\| 0 : isCorner\(st\.part\) && cornerRelief \? RELIEF_LEVELS\[cornerRelief\] \|\| 0 : 0\)/],
      ['core/bricks/arch-surround.js', /heightOffset: jitter\(id\) \+ \(st\.part === 'keystone' \? RELIEF_LEVELS\[spec\.keystoneRelief\] \|\| 0 : st\.relief/],
      ['core/bricks/arch-surround.js', /const relieved = /],
      ['core/bricks/fill-shape.js', /\.heightOffset \+= RELIEF_LEVELS\[cell\.relief\]/]] },
  { id: 'relief-rule', what: 'the relief rule\'s steps (share / ratio) replacing the tags', allowed: 'the rule itself: its steps are shares of the Height (reliefRule, MIGRATIONS new-brick-heights: every board on ratio)',
    sites: [['core/bricks/band-motif.js', /heightOffset: own \+ \(tag \? RELIEF_SHARE_LEVELS/], ['core/bricks/band-motif.js', /heightOffset: own \+ \(reliefRatioShare\(steps\) - 1\) \* maxIn/]] },
  { id: 'quoin-relief', what: 'a raised / recessed Corners pick\'s relief tag on its pieces', allowed: 'a tag as relief-tags: the pick\'s level REPLACES the piece\'s own (one level per piece, never stacked on a raised motif band -- Fred 2026-12-29/30, MIGRATIONS quoin-one-level; frame-accent-lift.test.js)',
    sites: [['core/bricks/contour-bands.js', /relief: qLay\.relief, heightOffset: \(b\.heightOffset \|\| 0\) - was \+ lift/]] },
  { id: 'set-jitter', what: 'a set\'s own per-brick jitter (heightJitterIn) and a sample\'s (samples.js): wall, bands, arch, ribbon, block pieces',
    allowed: '0 on every new and migrated board: uniform bricks (library.js uniformSet heightJitterIn 0; MIGRATIONS new-brick-heights opens every board on uniformBricks)',
    // (bricks-ui-cleanup item 1: each jitter draws only when the set has a jitter -- no jitter, no seeded draw, the offset 0)
    sites: [['core/bricks/samples.js', /const heightOffset = jitter \? \(mulberry32\(seedFor\(seed, 'jitter', cell\.id\)\)\(\) \* 2 - 1\) \* jitter : 0/], ['core/bricks/fill-shape.js', /heightOffset: sample \? sample\.heightOffset : 0,/],
      ['core/bricks/band-course.js', /const heightOffset = \(set\.heightJitterIn \? \(mulberry32/], ['core/bricks/arc-voussoir.js', /const heightOffset = \(set\.heightJitterIn \? \(mulberry32/],
      ['core/bricks/primitive-ribbon.js', /const heightOffset = \(set\.heightJitterIn \? \(mulberry32\(seedFor\(seed, 'bricks-jitter', nextId\)\)\(\) \* 2 - 1\) \* set\.heightJitterIn : 0\);$/],
      ['core/bricks/primitive-ribbon.js', /const heightOffset = \(set\.heightJitterIn \? \(mulberry32\(seedFor\(seed, 'bricks-jitter', nextId\)\)\(\) \* 2 - 1\) \* set\.heightJitterIn : 0\);$/],
      ['core/bricks/primitive-ribbon.js', /'bricks-block-jitter'/], ['core/bricks/along-path.js', /const heightOffset = \(set\.heightJitterIn \? \(mulberry32/]] },
  { id: 'stroke-undulation', what: 'a Continuous stroke\'s slow wave (2 x the set\'s heightJitterIn, along-path.js)', allowed: 'the set\'s jitter as set-jitter: 0 under uniform bricks',
    sites: [['core/bricks/along-path.js', /heightOffset: undulation,/]] },
  { id: 'quoin-probe', what: 'a Corners icon\'s flat probe (heightOffset 0)', allowed: 'sets 0 to READ a quoin top (editor-brick-tool.js quoin icons): adds nothing',
    sites: [['editor/editor-brick-tool.js', /const flat = \{ \.\.\.b, heightOffset: 0 \}/]] },
]);

/** Every heightOffset WRITE in the brick code (an assignment, a += / -=, an object key; not a comment, not a read). */
const FILES = [...readdirSync(`${ROOT}core/bricks`).filter((f) => f.endsWith('.js')).map((f) => `core/bricks/${f}`),
  'editor/editor-brick-height-mask.js', 'editor/editor-brick-tool.js'];
const WRITE = /heightOffset\s*(\+=|-=|=(?!=)|:)/;
function writeSites() {
  const out = [];
  for (const f of FILES) readFileSync(ROOT + f, 'utf8').split('\n').forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '');
    if (/^\s*(\*|\/\*|\/\/)/.test(line) || !WRITE.test(code)) return;
    if (/heightOffset\s*:\s*number/.test(code)) return; // a JSDoc shape
    out.push({ file: f, line: i + 1, text: line.trim() });
  });
  return out;
}

describe('every term of a brick\'s top z is a control, or allowed with its reason', () => {
  it('1. every heightOffset write in the brick code is claimed by exactly one declared term', () => {
    const claims = writeSites().map((s) => ({ s, by: TOP_Z_TERMS.filter((t) => t.sites.some(([f, re]) => f === s.file && re.test(s.text))).map((t) => t.id) }));
    expect(claims.filter((c) => c.by.length !== 1).map((c) => `${c.s.file}:${c.s.line} [${c.by.join(',') || 'UNCLAIMED'}] ${c.s.text.slice(0, 110)}`)).toEqual([]);
    expect(claims.length).toBeGreaterThan(15);
  });
  it('2. every declared site still exists, as many times as declared', () => {
    const sites = writeSites();
    const stale = [];
    for (const t of TOP_Z_TERMS) {
      const want = new Map();
      for (const [f, re] of t.sites) want.set(`${f}|${re}`, { f, re, n: (want.get(`${f}|${re}`)?.n || 0) + 1 });
      for (const { f, re, n } of want.values()) {
        const got = sites.filter((s) => s.file === f && re.test(s.text)).length;
        if (got !== n) stale.push(`${t.id}: ${f} ${re} x${got} (declared x${n})`);
      }
    }
    expect(stale).toEqual([]);
  });
  it('3. a term with a control names a row the UI declares (or a brick canvas tool); every other term says why', () => {
    const tabRows = new Set(Object.values(BRICK_TAB_SECTIONS).flatMap((t) => t.sections.flatMap((s) => s.rows)));
    const barText = JSON.stringify(EDITOR_TOOL_BAR);
    const bad = [];
    for (const t of TOP_Z_TERMS) {
      if (t.control) {
        const id = t.control.row || t.control.tool;
        const declared = t.control.row ? tabRows.has(id) || barText.includes(`"${id}"`) : readFileSync(`${ROOT}main/brick-panel.js`, 'utf8').includes(`buttonId: '${id}'`);
        if (!declared) bad.push(`${t.id}: ${id} is not a declared row / tool`);
        if (t.control.row && !HTML.includes(`id="${id}"`) && !/_(wall|frame|brush)$/.test(id)) bad.push(`${t.id}: ${id} not in the palette`);
      } else if (!(typeof t.allowed === 'string' && t.allowed.length > 20)) bad.push(`${t.id}: neither a control nor a reason`);
    }
    expect(bad).toEqual([]);
  });
});

describe('MEASURED: a board as a new one opens lays every top at the Height', () => {
  // a new board's model (MIGRATIONS new-brick-heights): stand, uniform bricks, the ratio rule; Clean; Uneven lengths at 1 everywhere
  const NEW = (over = {}) => pascalLike({ setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, sizeByElement: { wall: null, frame: null, brush: null },
    edgeByElement: { wall: null, frame: null, brush: null }, frameBandPatterns: [], seed: 7, pattern: 'stretcher', heightModel: 'stand', uniformBricks: true,
    reliefRule: 'ratio', rusticByElement: { wall: 1, frame: 1, brush: 1 }, ...over });
  it('Uneven lengths changes LENGTHS only: every Wall and plain Frame piece at offset 0 (Fred 2026-12-29, "Longueurs seulement")', () => {
    const r = layBoard(NEW({ frameBandPreset: 'plain_soldier_1' }), { templateId: null, W: 9, H: 12 });
    expect(r.bricks.length).toBeGreaterThan(50);
    expect(r.frameBricks.length).toBeGreaterThan(50);
    const off = [...r.bricks, ...r.frameBricks, ...(r.archBricks || [])].map((b) => b.heightOffset || 0).filter((h) => Math.abs(h) > 1e-12);
    expect({ moved: off.length, maxIn: Math.max(0, ...off.map(Math.abs)) }).toEqual({ moved: 0, maxIn: 0 });
  });
  it('a stroke at Uneven lengths 1: each brick at the offset it has at 0 (its lengths change, never its height)', () => {
    const s = { setId: 1, brickLengthIn: 0.75, suppression: 0, clumping: 0, seed: 7, reliefIn: 0.125, orientation: 'stretcher', grout: { widthIn: 0.034 },
      profile: 'bricks', brushBandPreset: 'stretcher_1', brushStripes: 2, strokeLay: STROKE_LAY.current };
    const line = [{ x: 0.5, y: 2 }, { x: 8.5, y: 2 }];
    const base = bricksForStroke(line, { ...s, rustic: 0 }), uneven = bricksForStroke(line, { ...s, rustic: 1 });
    const baseOff = new Map(base.map((b) => [b.id, b.heightOffset || 0]));
    const key = (b) => b.polygon.map((q) => `${q.x.toFixed(6)},${q.y.toFixed(6)}`).join(' '), kept = new Set(base.map(key));
    const recut = uneven.filter((b) => !kept.has(key(b)));
    expect(recut.length).toBeGreaterThan(3); // (Uneven lengths re-cut these)
    expect(recut.filter((b) => Math.abs((b.heightOffset || 0) - baseOff.get(b.id)) > 1e-12).map((b) => b.id)).toEqual([]);
  });
  it('Weathered\'s top jitter follows the Wear: 0 at Wear 0, today\'s 0.012 in at 0.5, 0.024 at 1 (linear)', () => {
    const w = surfaceStyleById('weathered');
    const amp = (wear) => Math.max(...Array.from({ length: 400 }, (_, i) => Math.abs(styleTopJitter(styleAtWear(w, wear), 3, `b${i}`))));
    expect(amp(0)).toBe(0);
    expect(amp(0.5)).toBeGreaterThan(0.0115);
    expect(amp(0.5)).toBeLessThanOrEqual(0.012 + 1e-12);
    expect(amp(1)).toBeGreaterThan(0.023);
    expect(amp(1)).toBeLessThanOrEqual(0.024 + 1e-12);
  });
});
