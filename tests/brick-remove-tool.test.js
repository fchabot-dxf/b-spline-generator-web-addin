/**
 * Fred 2026-12-28, the REMOVE tool (the automatic "Missing bricks" retired; hand removal replaces it). A tap takes the brick under
 * it out, a tap on a removed spot brings it back. The removal is a declared record, the heights' own shape and pick rule
 * (core/bricks/height-records.js): P.brickSettings.removals = [{ id, kind, pick: 'points', points }], re-matched on every lay, so
 * a setting change, Generate (a new seed), Undo and a reload honour it. The removed spot carves as bare ground (no piece is drawn
 * there) and its element's joint keeps the hole, as a Delete left it (data-grout-removed on the grout node). A record whose point
 * meets no brick any more is DETECTED (a note), never dropped or moved. Real engine + real lay (tests/brick-remove-boards.js);
 * the panel over the real lay too.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));

import { splitRemoved, toggleRemoval, staleRemovals, removalPoint, matchRemovalPoint, REMOVAL_KINDS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/height-records.js';
import {
  runBricks, removableAt, removedBrickPolygons, removedBrickMatches, elementGroutWidth, setBrickRemovalsSource, forceRegenerateOwnedBrickElements, brushExclusions, GROUT_REMOVED_ATTR,
  frameBandsOf, repaintGrout,
} from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { commitEdit } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js';
import { MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { BRICK_POINT_FIELDS, SVG_DATA_SCALES } from '../bspline-frame-builder/b-spline-gen/html/core/board-scale.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { layBoard, canonSvg, fakeEditor, RECT, PIN_BOARDS } from './brick-remove-boards.js';
import * as panel from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';

const sq = (x0, y0, s) => [{ x: x0, y: y0 }, { x: x0 + s, y: y0 }, { x: x0 + s, y: y0 + s }, { x: x0, y: y0 + s }];
const polyOf = (n) => n.getAttribute('points').trim().split(/\s+/).map((p) => { const [x, y] = p.split(',').map(Number); return { x, y }; });
const q = (ed, sel) => [...ed._sketchLayer.node.querySelectorAll(sel)];
const piecesAt = (ed, kind, pt) => q(ed, `[data-brick-gen="1"][data-brick="${kind}"]`).filter((n) => pointInPolygon(pt.x, pt.y, polyOf(n)));
/** The middle laid brick of `kind` and its record point (its centroid). */
function middleBrick(ed, kind) {
  const ns = q(ed, `[data-brick-gen="1"][data-brick="${kind}"]`);
  const poly = polyOf(ns[Math.floor(ns.length / 2)]);
  return { poly, pt: removalPoint(poly, poly[0]) };
}
let nid = 0;
const newId = () => `r${++nid}`;
const frameOf = (settings) => ({ primitives: RECT, bands: frameBandsOf(settings) });
/** The drawn geometry: the canonical SVG without the element records' settings snapshots (a snapshot carries the settings it was
 *  laid with, removals included, as it carries the heights). */
const canonGeom = (ed) => canonSvg(ed).replace(/ data-brick-settings="[^"]*"/g, '');
/** A grout path's loops as a sorted list (the faces' order in the path is not its shape). */
const loopsOf = (d) => d.split('M').filter(Boolean).sort();
afterEach(() => setBrickRemovalsSource(null));

describe('the records (core/bricks/height-records.js): the heights\' shape and pick rule, per element kind', () => {
  const bricks = [0, 1, 2].map((i) => ({ polygon: sq(i * 1.1, 0, 1) }));
  it('splitRemoved takes out the brick under each point of its own kind only; no record = the same array back', () => {
    const recs = [{ id: 'a', kind: 'wall', pick: 'points', points: [{ x: 1.6, y: 0.5 }] }, { id: 'b', kind: 'frame', pick: 'points', points: [{ x: 0.5, y: 0.5 }] }];
    const { kept, removed } = splitRemoved(bricks, recs, 'wall');
    expect(removed).toEqual([bricks[1]]);
    expect(kept).toEqual([bricks[0], bricks[2]]);
    expect(splitRemoved(bricks, [], 'wall').kept).toBe(bricks);
    expect(splitRemoved(bricks, undefined, 'wall').kept).toBe(bricks);
    expect(splitRemoved(bricks, recs, 'brush').kept).toBe(bricks);
    expect(REMOVAL_KINDS).toEqual(['wall', 'frame', 'brush']);
  });
  it('a tap on a brick appends one record at its centroid; a tap on its removed spot drops it (toggle)', () => {
    const hit = { kind: 'wall', polygon: bricks[2].polygon, removed: false };
    const recs = toggleRemoval([], { x: 2.3, y: 0.1 }, hit, newId);
    expect(recs).toEqual([{ id: expect.any(String), kind: 'wall', pick: 'points', points: [{ x: 2.7, y: 0.5 }] }]);
    expect(toggleRemoval(recs, { x: 2.9, y: 0.9 }, { ...hit, removed: true }, newId)).toEqual([]);
    // a removed spot of ANOTHER kind keeps the record; nothing hit = the same array
    expect(toggleRemoval(recs, { x: 2.9, y: 0.9 }, { ...hit, kind: 'frame', removed: true }, newId)).toBe(recs);
    expect(toggleRemoval(recs, { x: 9, y: 9 }, null, newId)).toBe(recs);
  });
  it('staleRemovals: the records whose point is in no removed brick of their kind (detection only: a new array, the input kept)', () => {
    const recs = [{ id: 'a', kind: 'wall', pick: 'points', points: [{ x: 0.5, y: 0.5 }] }, { id: 'b', kind: 'frame', pick: 'points', points: [{ x: 0.5, y: 0.5 }] }];
    expect(staleRemovals(recs, { wall: [sq(0, 0, 1)], frame: [] }).map((r) => r.id)).toEqual(['b']);
    expect(recs).toHaveLength(2);
  });
});

describe('a real lay honours the records', () => {
  it('a record takes out exactly the brick under its point; the joint keeps the hole; the spot carves as bare ground', async () => {
    const { ed: plain } = layBoard('wallFrame');
    const { poly, pt } = middleBrick(plain, 'wall');
    const rec = { id: 'r1', kind: 'wall', pick: 'points', points: [pt] };
    const { ed } = layBoard('wallFrame', { removals: [rec] });
    expect(piecesAt(ed, 'wall', pt)).toHaveLength(0);
    expect(q(ed, '[data-brick="wall"]')).toHaveLength(q(plain, '[data-brick="wall"]').length - 1);
    expect(q(ed, '[data-brick="frame"]').length).toBe(q(plain, '[data-brick="frame"]').length); // the Frame untouched
    // the wall's grout node holds the removed polygon, and its path keeps the hole (Delete's result: the grout unchanged)
    const g = q(ed, '[data-brick="grout"][data-brick-grout-of="wall"]')[0];
    expect(JSON.parse(g.getAttribute(GROUT_REMOVED_ATTR))).toEqual([poly.map((p) => ({ x: +p.x.toFixed(4), y: +p.y.toFixed(4) }))]);
    const plainD = () => q(plain, '[data-brick="grout"][data-brick-grout-of="wall"]')[0].getAttribute('d');
    expect(loopsOf(g.getAttribute('d'))).toEqual(loopsOf(plainD()));
    // a paint change (a repaint from the node) keeps the hole too
    repaintGrout(ed, { ...P.brickSettings, groutPaint: { color: '#cfc6b4', paintInsetIn: 0.02 } });
    repaintGrout(plain, { ...P.brickSettings, groutPaint: { color: '#cfc6b4', paintInsetIn: 0.02 } });
    expect(loopsOf(g.getAttribute('d'))).toEqual(loopsOf(plainD()));
    // 3D: the cell at the record point carries no brick body (bare ground), as Delete measured 0.632 -> 0.537 in there
    const layerId = q(ed, '[data-brick="wall"]')[0].getAttribute('data-layer');
    const nx = 71, nz = 91, i = Math.round(pt.x / 7 * (nx - 1)), j = Math.round((1 - pt.y / 9) * (nz - 1));
    const m0 = await rasterizeBrickHeightMask(plain, { id: layerId }, nx, nz, 7, 9);
    const m1 = await rasterizeBrickHeightMask(ed, { id: layerId }, nx, nz, 7, 9);
    expect(m0.body[j * nx + i]).toBeGreaterThan(0);
    expect(m1.body[j * nx + i]).toBe(0);
  });

  it('it survives a setting change (a re-lay) and Generate (a new seed): the brick under the point is out each time', () => {
    const { ed: plain, settings } = layBoard('wallFrame');
    const { pt } = middleBrick(plain, 'wall');
    const removals = [{ id: 'r1', kind: 'wall', pick: 'points', points: [pt] }];
    const ed = plain;
    const lay = (extra) => { const s = { ...settings, removals, ...extra }; runBricks(ed, s, frameOf(s), { kinds: ['wall', 'frame'] }); };
    lay({});
    expect(piecesAt(ed, 'wall', pt)).toHaveLength(0);
    lay({ grout: { ...settings.grout, widthIn: 0.06 } }); // a layout setting: the wall re-lays
    expect(piecesAt(ed, 'wall', pt)).toHaveLength(0);
    expect(removedBrickPolygons(ed).wall).toHaveLength(1);
    lay({ seed: 98765 }); // Generate: a new seed, every joint moves -- the brick now under the point goes
    expect(piecesAt(ed, 'wall', pt)).toHaveLength(0);
    const removed = removedBrickPolygons(ed);
    expect(removed.wall).toHaveLength(1);
    expect(pointInPolygon(pt.x, pt.y, removed.wall[0])).toBe(true);
    expect(staleRemovals(removals, removed)).toEqual([]);
  });

  it('toggle back: a tap on the removed spot drops the record, and the re-lay is the record-less lay byte for byte', () => {
    const { ed: plain, settings } = layBoard('wallFrame');
    let removals = [];
    const lay = () => { const s = { ...settings, removals }; runBricks(plain, s, frameOf(s), { kinds: ['wall', 'frame'] }); };
    lay();
    const before = canonGeom(plain);
    const { pt } = middleBrick(plain, 'wall');
    const hitBrick = removableAt(plain, pt);
    expect(hitBrick).toMatchObject({ kind: 'wall', removed: false });
    removals = toggleRemoval([], pt, hitBrick, newId);
    lay();
    const hitSpot = removableAt(plain, pt);
    expect(hitSpot).toMatchObject({ kind: 'wall', removed: true });
    removals = toggleRemoval(removals, pt, hitSpot, newId);
    expect(removals).toEqual([]);
    lay();
    expect(piecesAt(plain, 'wall', pt)).toHaveLength(1);
    expect(canonGeom(plain)).toBe(before);
  });

  it('no records, an empty list, or another element\'s records = the identical lay (re-laid on the same board)', () => {
    for (const id of ['wallFrame', 'arch', 'wallOnly']) {
      const { ed, settings } = layBoard(id);
      const relay = (extra) => { const s = { ...settings, ...extra }; runBricks(ed, s, PIN_BOARDS[id].frame ? frameOf(s) : null, { kinds: PIN_BOARDS[id].frame ? ['wall', 'frame'] : ['wall'] }); return canonGeom(ed); };
      const a = relay({}); // a re-lay keeps the records where they are: compare re-lay with re-lay
      expect(relay({ removals: [] }), id).toBe(a);
      expect(relay({ removals: [{ id: 'x', kind: 'brush', pick: 'points', points: [{ x: 3, y: 4 }] }] }), id).toBe(a);
    }
  });

  it('a Frame brick and a Strokes brick: taken out the same way; a removed stroke brick still keeps the wall out (bare ground)', () => {
    // the frame
    const { ed: plain } = layBoard('wallFrame');
    const f = middleBrick(plain, 'frame');
    const { ed } = layBoard('wallFrame', { removals: [{ id: 'f1', kind: 'frame', pick: 'points', points: [f.pt] }] });
    expect(piecesAt(ed, 'frame', f.pt)).toHaveLength(0);
    expect(removedBrickPolygons(ed).frame).toHaveLength(1);
    // a stroke: its bricks read the board's records through the panel's source
    const { ed: st } = layBoard('strokes');
    const ns = q(st, '[data-brick="brush"][data-brick-owner^="st1:"]');
    const poly = polyOf(ns[1]); // near the stroke's start, clear of the crossing
    const pt = removalPoint(poly, poly[0]);
    const removals = [{ id: 's1', kind: 'brush', pick: 'points', points: [pt] }];
    const before = q(st, '[data-brick="brush"]').length;
    const exclusionsBefore = brushExclusions(st).length;
    setBrickRemovalsSource(() => removals);
    forceRegenerateOwnedBrickElements(st);
    expect(piecesAt(st, 'brush', pt)).toHaveLength(0);
    expect(q(st, '[data-brick="brush"]')).toHaveLength(before - 1);
    expect(brushExclusions(st)).toHaveLength(exclusionsBefore); // the removed brick is still a wall exclusion
    const s = { ...P.brickSettings, ...PIN_BOARDS.strokes.settings, removals };
    runBricks(st, s, null, { kinds: ['wall'] });
    expect(piecesAt(st, 'wall', pt)).toHaveLength(0); // the wall did not fill the spot
    expect(removedBrickPolygons(st).brush).toHaveLength(1);
  });
});

describe('the layout changed under a record: detected, never dropped or moved', () => {
  it('a Frame record with the frame off, and a point farther than one joint from every brick: stale, the records kept', () => {
    const { ed: plain, settings } = layBoard('wallFrame');
    const f = middleBrick(plain, 'frame');
    const frameRec = { id: 'f1', kind: 'frame', pick: 'points', points: [f.pt] };
    const off = { ...settings, frameBandPreset: 'none', removals: [frameRec] };
    runBricks(plain, off, frameOf(off), { kinds: ['wall', 'frame'] });
    expect(staleRemovals(off.removals, removedBrickPolygons(plain)).map((r) => r.id)).toEqual(['f1']);
    expect(off.removals).toEqual([frameRec]);
    // a point farther than one joint width from every brick: stale (the nearest-brick match stops at one joint)
    const far = { id: 'w9', kind: 'wall', pick: 'points', points: [{ x: 0.05, y: 0.05 }] };
    expect(staleRemovals([far], { wall: [sq(0.1, 0.1, 1)] }, { wall: [] }).map((r) => r.id)).toEqual(['w9']);
    expect(matchRemovalPoint(far.points[0], [{ polygon: sq(0.1, 0.1, 1) }], 0.034)).toBe(-1);
  });
});

describe('a record whose point lands in a joint takes out the nearest brick within one joint width (Fred 2026-12-28)', () => {
  it('the match: inside a brick = that brick; in a joint = the nearest within snapIn; farther, or snapIn 0 = none', () => {
    const bricks = [{ polygon: sq(0, 0, 1) }, { polygon: sq(1.04, 0, 1) }]; // a 0.04 joint between them
    expect(matchRemovalPoint({ x: 0.5, y: 0.5 }, bricks, 0.04)).toBe(0);
    expect(matchRemovalPoint({ x: 1.03, y: 0.5 }, bricks, 0.04)).toBe(1); // nearer the right brick
    expect(matchRemovalPoint({ x: 1.01, y: 0.5 }, bricks, 0.04)).toBe(0);
    expect(matchRemovalPoint({ x: 1.01, y: 0.5 }, bricks, 0)).toBe(-1);
    expect(matchRemovalPoint({ x: 2.2, y: 0.5 }, bricks, 0.04)).toBe(-1); // 0.16 past the last brick
    const recs = [{ id: 'a', kind: 'wall', pick: 'points', points: [{ x: 1.03, y: 0.5 }] }];
    const split = splitRemoved(bricks, recs, 'wall', 0.04);
    expect(split.removed).toEqual([bricks[1]]);
    expect(split.by).toEqual([[{ x: 1.03, y: 0.5 }]]);
    expect(recs[0].points).toEqual([{ x: 1.03, y: 0.5 }]); // the stored point never moves
    expect(staleRemovals(recs, { wall: [bricks[1].polygon] }, { wall: split.by.flat() })).toEqual([]);
    // a tap on that removed spot puts it back (its record point is in `by`, not inside the brick)
    expect(toggleRemoval(recs, { x: 1.5, y: 0.5 }, { kind: 'wall', polygon: bricks[1].polygon, removed: true, by: split.by[0] }, newId)).toEqual([]);
  });

  it('brick size 0.8: three records, one of them now in a joint -- 3 of 3 match (none stale); the old size finds the original bricks again', () => {
    const { ed, settings: ws } = layBoard('wallFrame');
    const at = (size) => ({ ...ws, brickLengthIn: size, sizeByElement: { ...(ws.sizeByElement || {}), wall: size } });
    const lay = (s) => runBricks(ed, s, frameOf(s), { kinds: ['wall', 'frame'] });
    const wallPolys = () => q(ed, '[data-brick-gen="1"][data-brick="wall"]').map(polyOf);
    const before = wallPolys();
    const pts = before.map((poly) => removalPoint(poly, poly[0]));
    // the 0.8 lay without records: which stored points fall in a joint there
    lay(at(0.8));
    const inJoint = pts.map((pt, k) => [pt, k]).filter(([pt]) => !piecesAt(ed, 'wall', pt).length).map(([, k]) => k);
    expect(inJoint.length).toBeGreaterThan(0); // the case exists on this board
    const ks = [inJoint[0], ...[5, 25, 45].filter((k) => k !== inJoint[0])].slice(0, 3);
    const removals = ks.map((k, i) => ({ id: `w${i}`, kind: 'wall', pick: 'points', points: [pts[k]] }));
    const stored = JSON.parse(JSON.stringify(removals));
    const s08 = { ...at(0.8), removals };
    lay(s08);
    expect(removedBrickPolygons(ed).wall).toHaveLength(3);
    expect(staleRemovals(removals, removedBrickPolygons(ed), removedBrickMatches(ed))).toEqual([]);
    expect(removals).toEqual(stored); // matched at lay time: nothing written back
    // the joint point's brick is the nearest one within one joint width of it
    const jp = pts[inJoint[0]];
    expect(removableAt(ed, jp)).toBeNull(); // a joint: no brick and no removed spot under the point itself
    expect(removedBrickMatches(ed).wall).toContainEqual({ x: +jp.x.toFixed(4), y: +jp.y.toFixed(4) }); // it took out its nearest brick
    // back to the first size: the three original bricks are out again
    lay({ ...ws, removals });
    const out = removedBrickPolygons(ed).wall.map((poly) => JSON.stringify(poly.map((p) => [+p.x.toFixed(3), +p.y.toFixed(3)]))).sort();
    const orig = ks.map((k) => JSON.stringify(before[k].map((p) => [+p.x.toFixed(3), +p.y.toFixed(3)]))).sort();
    expect(out).toEqual(orig);
    expect(staleRemovals(removals, removedBrickPolygons(ed), removedBrickMatches(ed))).toEqual([]);
    expect(elementGroutWidth(s08, 'wall')).toBeGreaterThan(0);
  });

  it('a tap on a snapped brick\'s removed spot puts it back (one record dropped)', () => {
    const { ed, settings: ws } = layBoard('wallFrame');
    const at = (size) => ({ ...ws, brickLengthIn: size, sizeByElement: { ...(ws.sizeByElement || {}), wall: size } });
    const lay = (s) => runBricks(ed, s, frameOf(s), { kinds: ['wall', 'frame'] });
    const pts = q(ed, '[data-brick-gen="1"][data-brick="wall"]').map(polyOf).map((poly) => removalPoint(poly, poly[0]));
    lay(at(0.8));
    const jp = pts.find((pt) => !piecesAt(ed, 'wall', pt).length);
    const removals = [{ id: 'j', kind: 'wall', pick: 'points', points: [jp] }];
    lay({ ...at(0.8), removals });
    const [spot] = removedBrickPolygons(ed).wall;
    const c = removalPoint(spot, spot[0]);
    const hit = removableAt(ed, c);
    expect(hit).toMatchObject({ kind: 'wall', removed: true });
    expect(toggleRemoval(removals, c, hit, newId)).toEqual([]);
  });
});

describe('declared: the state default, the load migration, the board-size scaling', () => {
  it('a new board has no removals; a board saved before gets [] on load (lays as before); a resize maps the points and the polygons', () => {
    expect(P.brickSettings.removals).toEqual([]);
    const m = MIGRATIONS.find((x) => x.id === 'brick-removals');
    const saved = { brickSettings: { pattern: 'stretcher' } };
    expect(m.when(saved)).toBe(true);
    m.apply(saved);
    expect(saved.brickSettings.removals).toEqual([]);
    expect(m.when(saved)).toBe(false);
    expect(BRICK_POINT_FIELDS).toContain('removals');
    expect(SVG_DATA_SCALES[GROUT_REMOVED_ATTR]).toBe('points');
    expect(SVG_DATA_SCALES['data-grout-removed-by']).toBe('points'); // the record points that took each one out
  });
});

/* ---- the panel: the Remove tool over the real lay ---- */
describe('the panel: the Remove tool', () => {
  const { initBrickPanel, selectBrickRegion, BRICK_SUB_TOOLS, removeState, clearRemovals } = panel;
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const settle = async () => { for (let i = 0; i < 6; i++) await tick(); };
  const $ = (id) => document.getElementById(id);
  let root;
  async function setup() {
    root = document.createElement('div');
    root.innerHTML = `
      <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
      <button id="editorTabBrick">Brick</button><div id="editorToolbarBrick"></div>
      <input id="brickSeed"><button id="brickBtnRandomSeed"></button>
      <div id="brickWallSection"><div id="brickRemoveRow" style="display:none;"></div><div id="brickElementLabel_wall"></div></div><div id="brickPatternList"></div>
      <div id="brickFrameSection"><div id="brickElementLabel_frame"></div></div><div id="brickFramePresetList"></div>
      <div data-brick-lay-warnings></div>`;
    document.body.appendChild(root);
    const ed = fakeEditor();
    ed.modes = [];
    ed.setMode = (mode) => ed.modes.push(mode);
    ed._undoStack = [];
    ed._highlightLayer = null;
    window.svgEditor = ed;
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    P.brickSettings.pattern = 'stretcher';
    P.brickSettings.frameBandPreset = 'none';
    P.brickSettings.seed = 3;
    P.brickSettings.removals = [];
    initBrickPanel();
    selectBrickRegion('wall'); $('brickGenerate').click();
    await settle();
    commitEdit.mockClear();
    return ed;
  }
  afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); P.brickSettings.removals = []; });

  it('is declared once: a Remove tool on the Wall, the Brick frame and the Strokes; picking it arms the tap mode', async () => {
    const ed = await setup();
    expect(BRICK_SUB_TOOLS.remove).toMatchObject({ label: 'Remove', mode: 'brickRemove' });
    const shown = () => [...$('editorToolbarBrick').querySelectorAll('.ui-tab')].filter((b) => b.style.display !== 'none').map((b) => b.id);
    for (const region of ['wall', 'frame', 'strokes']) { selectBrickRegion(region); expect(shown(), region).toContain('brickTool_remove'); }
    selectBrickRegion('wall');
    $('brickTool_remove').click();
    expect(ed.modes.at(-1)).toBe('brickRemove');
    expect($('brickRemoveRow').style.display).not.toBe('none');
    await settle();
    expect($('brickRemoveCount').textContent).toBe('0 removed bricks');
  });

  it('a tap removes one brick (one record, one undo step), the count says so; a tap on the spot puts it back', async () => {
    const ed = await setup();
    $('brickTool_remove').click();
    const n0 = q(ed, '[data-brick="wall"]').length;
    const { pt } = middleBrick(ed, 'wall');
    ed._brickRemoveTap({ x: pt.x + 0.05, y: pt.y });
    await settle();
    expect(P.brickSettings.removals).toEqual([{ id: expect.any(String), kind: 'wall', pick: 'points', points: [pt] }]);
    expect(q(ed, '[data-brick="wall"]')).toHaveLength(n0 - 1);
    expect(piecesAt(ed, 'wall', pt)).toHaveLength(0);
    expect(commitEdit).toHaveBeenCalledTimes(1); // one undo step
    expect($('brickRemoveCount').textContent).toBe('1 removed brick');
    expect(removeState()).toMatchObject({ removed: 1, stale: 0 });
    ed._brickRemoveTap(pt);
    await settle();
    expect(P.brickSettings.removals).toEqual([]);
    expect(q(ed, '[data-brick="wall"]')).toHaveLength(n0);
    expect(commitEdit).toHaveBeenCalledTimes(2);
    expect($('brickRemoveCount').textContent).toBe('0 removed bricks');
  });

  it('the record survives a setting change and a Generate; three taps = "3 removed bricks"', async () => {
    const ed = await setup();
    $('brickTool_remove').click();
    const ns = q(ed, '[data-brick="wall"]');
    const pts = [5, 25, 45].map((k) => { const poly = polyOf(ns[k]); return removalPoint(poly, poly[0]); });
    for (const pt of pts) { ed._brickRemoveTap(pt); await settle(); }
    expect($('brickRemoveCount').textContent).toBe('3 removed bricks');
    P.brickSettings.grout = { ...P.brickSettings.grout, widthIn: 0.05 };
    panel.commitBrickSetting('generate');
    await settle();
    for (const pt of pts) expect(piecesAt(ed, 'wall', pt)).toHaveLength(0);
    $('brickGenerate').click(); // a new seed
    await settle();
    for (const pt of pts) expect(piecesAt(ed, 'wall', pt)).toHaveLength(0);
    expect(P.brickSettings.removals).toHaveLength(3);
  });

  it('records the layout no longer matches: the note with its count, and Clear removals empties them (one step)', async () => {
    const ed = await setup();
    $('brickTool_remove').click();
    const { pt } = middleBrick(ed, 'wall');
    ed._brickRemoveTap(pt);
    await settle();
    P.brickSettings.removals = [...P.brickSettings.removals, { id: 'gone', kind: 'frame', pick: 'points', points: [{ x: 0.1, y: 0.1 }] }]; // a Frame that is not laid
    panel.renderRemoveRow();
    expect($('brickRemoveStale').textContent).toBe('1 removed brick no longer matches the layout.');
    expect(document.querySelector('[data-brick-lay-warnings]').textContent).toBe('');
    panel.commitBrickSetting('generate'); await settle(); // the live lay note says it too
    expect(document.querySelector('[data-brick-lay-warnings]').textContent).toMatch(/^1 removed brick no longer matches the layout/);
    commitEdit.mockClear();
    $('brickRemoveClear').click();
    await settle();
    expect(P.brickSettings.removals).toEqual([]);
    expect(piecesAt(ed, 'wall', pt)).toHaveLength(1);
    expect(commitEdit).toHaveBeenCalledTimes(1);
    expect($('brickRemoveStale')).toBeNull();
    expect(clearRemovals()).toBe(false);
  });
});
