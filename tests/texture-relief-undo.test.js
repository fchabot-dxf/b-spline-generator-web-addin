/**
 * TERRAIN TEXTURE > Relief (Fred 2026-11-30, core/texture-relief.js): a pick is one global undo step, and the main screen's
 * Undo / Redo put the value AND the marked button back (main/snapshot-manager.js applySnapshot re-syncs the panel).
 * applySnapshot's heavy siblings are mocked exactly as tests/snapshot-manager.test.js does (its wiring is under test, not
 * theirs); state.js, history.js, ui-utils.js and main/terrain-shape-flat.js stay real, on the palette's own markup.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  updateStampMasks: vi.fn(async () => true),
  refreshAllStampMasks: vi.fn(async () => {}),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/terrain.js', () => ({ resolveGrid: vi.fn(() => ({ nx: 10, nz: 10 })) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/app-init.js', () => ({
  runMigrations: vi.fn(),
  editorRestoreSvg: vi.fn(() => ''),
  refreshDrape: vi.fn(async () => {}),
  announceBrickSettingsRestored: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { P, updateP } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { startHistoryAt, takeSnapshot, unifiedUndo, unifiedRedo, globalHistoryLog } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const FLAT_UI = '../bspline-frame-builder/b-spline-gen/html/main/terrain-shape-flat.js';

describe('Relief: Undo / Redo', () => {
  const saved = { ...P };
  afterEach(() => { for (const k of Object.keys(P)) delete P[k]; Object.assign(P, saved); document.body.innerHTML = ''; window.svgEditor = null; });

  it('Carved, Undo -> Raised (P and the marked button), Redo -> Carved again', async () => {
    document.body.innerHTML = BODY;
    window.svgEditor = null;
    const { bindShapeFlat } = await import(/* @vite-ignore */ FLAT_UI);
    Object.assign(P, { shapeFlat: true, textureRelief: 'raised' });
    startHistoryAt('Loaded project');
    bindShapeFlat(document, { applyParam: (k, v) => updateP(k, v), snapshot: (id, label) => takeSnapshot(label) });
    const btn = (v) => document.querySelector(`#textureReliefGroup > button[data-value="${v}"]`);
    btn('carved').click();
    expect(P.textureRelief).toBe('carved');
    expect(globalHistoryLog.length).toBe(2);
    let pending = null;
    const undo = (snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); };
    unifiedUndo(undo); await pending;
    expect(P.textureRelief).toBe('raised');
    expect(btn('raised').classList.contains('active')).toBe(true);
    expect(btn('carved').classList.contains('active')).toBe(false);
    unifiedRedo(undo); await pending;
    expect(P.textureRelief).toBe('carved');
    expect(btn('carved').classList.contains('active')).toBe(true);
    expect(btn('carved').getAttribute('aria-pressed')).toBe('true');
  });
});
