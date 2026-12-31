/**
 * Board-scale AUDIT -> fix (Fred 2026-12-30): the sculpt follows Scale to fit as everything else on the board does --
 * uniform s about the board centre -- through the REAL size input (main/board-scale.js applyBoardSize behind the generic
 * binder). Measured live before (tools/repro/board_scale_audit.mjs case c, .evidence/board-scale-audit/fred_facts.json):
 * 7 x 9 -> 5 x 9 moved a bump at (-1.406, -2.25) to (-1.012, -2.25); a uniform fit puts it at (-1.004, -1.607). The sculpt
 * was no scale type: the only thing that moved it was the grid resample (core/engine/rebuild.js reconcileSculptDeltas),
 * a stretch to the new board. Keep sizes is untouched (that stretch stays Keep's: Fred's call, pending).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  updateStampMasks: vi.fn(async () => true),
  refreshAllStampMasks: vi.fn(async () => {}),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/app-init.js', () => ({
  runMigrations: vi.fn(),
  editorRestoreSvg: vi.fn(() => ''),
  refreshDrape: vi.fn(async () => {}),
  announceBrickSettingsRestored: vi.fn(),
  resyncEditorToBoardNow: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import * as MBS from '../bspline-frame-builder/b-spline-gen/html/main/board-scale.js';
import * as CBS from '../bspline-frame-builder/b-spline-gen/html/core/board-scale.js';
const { applyBoardSize, bindBoardScale } = MBS;
import * as S from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { bind } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';
import { startHistoryAt, unifiedUndo } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';

const { P } = S;
const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const SPACING = 0.03;

const dims = (W, H) => ({ ...resolveGrid(W, H, SPACING), W, H });
/** a grid point's board position (centre origin; grid row j runs across the height, its sign irrelevant to a centred map) */
const at = (g, i, j) => ({ x: -g.W / 2 + (i * g.W) / (g.nx - 1), y: -g.H / 2 + (j * g.H) / (g.nz - 1) });
function bump(g, cx, cy, r) {
  const d = new Float32Array(g.nx * g.nz);
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) { const p = at(g, i, j); d[j * g.nx + i] = 0.08 * Math.exp(-((p.x - cx) ** 2 + (p.y - cy) ** 2) / (r * r)); }
  return d;
}
function centre(g, d) {
  let m = 0; for (const v of d) m = Math.max(m, v);
  let sx = 0, sy = 0, sw = 0;
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) { const v = d[j * g.nx + i]; if (v < m / 2) continue; const p = at(g, i, j); sx += v * p.x; sy += v * p.y; sw += v; }
  return { x: +(sx / sw).toFixed(2), y: +(sy / sw).toFixed(2) };
}
function setup(mode) {
  vi.useFakeTimers();
  document.body.innerHTML = BODY;
  window.svgEditor = null;
  Object.assign(P, { widthIn: 7, heightIn: 9, spacing: SPACING, boardResizeMode: mode, boardScaleRef: null, editorSvg: null, stlLayers: [], heightLayers: [] });
  const g = dims(7, 9);
  S.setPreDelta(bump(g, -1.4, -2.25, 0.4));
  S.setPostDelta(new Float32Array(g.nx * g.nz));
  S.setLastGridSize(g.nx, g.nz); // the last rebuild's grid
  startHistoryAt('Loaded project');
  for (const id of ['widthIn', 'heightIn']) bind(id, 'number', (v) => applyBoardSize(id, v));
  bindBoardScale({});
  return g;
}
const type = (id, v) => { const el = document.getElementById(id); el.value = String(v); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); };

describe('the sculpt and Scale to fit', () => {
  const saved = { ...P };
  afterEach(() => {
    vi.useRealTimers(); for (const k of Object.keys(P)) delete P[k]; Object.assign(P, saved);
    S.setPreDelta(null); S.setPostDelta(null); S.setLastGridSize(0, 0); document.body.innerHTML = '';
  });

  it('7 x 9 -> 5 x 9 (s = 5/7, the width limits): a sculpt bump at (-1.4, -2.25) sits at (-1.0, -1.607), on the new grid', () => {
    setup('fit');
    type('widthIn', 5);
    vi.advanceTimersByTime(1000);
    const g = dims(5, 9);
    // sized for the grid the next rebuild lays, so reconcileSculptDeltas takes it as it is (no stretch)
    expect(S.preDelta.length).toBe(g.nx * g.nz);
    // main: (-1.0, -2.25) -- stretched to the new board, not scaled
    expect(centre(g, S.preDelta)).toEqual({ x: +(-1.4 * 5 / 7).toFixed(2), y: +(-2.25 * 5 / 7).toFixed(2) });
  });

  it('one Undo puts the sculpt back as it was', async () => {
    const g0 = setup('fit');
    const before = new Float32Array(S.preDelta);
    type('widthIn', 5);
    vi.advanceTimersByTime(1000);
    let pending = null;
    unifiedUndo((snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); });
    await pending;
    expect(P.widthIn).toBe(7);
    expect(S.preDelta.length).toBe(g0.nx * g0.nz);
    expect(Array.from(S.preDelta)).toEqual(Array.from(before));
  });

  it('every declared board grid (core BOARD_GRID_TYPES) has its live state (main BOARD_GRID_STATE)', () => {
    const types = (CBS.BOARD_GRID_TYPES || []).map((t) => t.key);
    expect(types.length).toBeGreaterThan(0);
    expect(types.filter((k) => !(MBS.BOARD_GRID_STATE || {})[k])).toEqual([]);
  });

  it('Keep sizes leaves the sculpt to the grid resample as always (applyBoardSize does not touch it)', () => {
    setup('keep');
    const d = S.preDelta;
    type('widthIn', 5);
    vi.advanceTimersByTime(1000);
    expect(S.preDelta).toBe(d);
  });
});
