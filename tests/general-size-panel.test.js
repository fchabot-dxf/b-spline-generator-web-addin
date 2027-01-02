/**
 * GENERAL SIZE (Fred 2027-01-01, "I dont want to decide per element"): the brick size, the grout width, the joint depth, the
 * grout colour and Uneven lengths are ONE board-wide setting each, shown once in the Brick tab's General (the feature block,
 * "applies to all brick layers") -- no layer card (Wall, Brick frame, Strokes) shows any of them. A board saved with a value per
 * element loads showing one value (the Wall's, else the Brick frame's, else the default) and nothing is rewritten; the
 * per-element fields go only when the user edits the general row.
 * The REAL palette markup, the REAL brick panel and the REAL layer stack cards (the lay stubbed). FAILS on batch-0101d 2de0e290:
 * size / joint / grout colour are each layer's rows (Grout is a layer section), three Uneven lengths rows, per-element writes.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (orig) => ({ ...(await orig()),
  runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-color.js', async (orig) => ({ ...(await orig()), openColorMosaic: vi.fn((a, onPick) => onPick('#123456')) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js', async (orig) => ({ ...(await orig()),
  withLoadingStageShownFirst: vi.fn((id, fn) => Promise.resolve(fn())) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (orig) => ({ ...(await orig()), frameContext: vi.fn(() => ({})) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (orig) => ({ ...(await orig()), frameContourSilhouette: vi.fn(() => ({ primitives: [] })) }));

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as BP from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_TAB_SECTIONS, sectionDomId, applyBrickTabSections } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { elementSettings, groutPaintOf, unevenLengthsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { initLayerStack, openLayerStackItem, selectSidebarRow, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const clone = (o) => JSON.parse(JSON.stringify(o));
const fire = (id, value, type) => { const e = $(id); e.value = String(value); e.dispatchEvent(new Event(type, { bubbles: true })); };
const LAYERS = ['wall', 'frame', 'brush'];
/** The five general rows and their labels (one of each on the page). */
const GENERAL_ROWS = { brickSizeBlock: 'Brick size', brickGroutWidthRow: 'Grout width', brickGroutDepthRow: 'Joint depth', brickGroutPaintRow: null, brickUnevenRow: 'Uneven lengths' };
const rowsOf = (tab) => BRICK_TAB_SECTIONS[tab].sections.flatMap((s) => s.rows);
const KINDS = ['wall', 'frame', 'brush'];

function mount(settings) {
  P.brickSettings = settings;
  localStorage.clear();
  document.body.innerHTML = BODY;
  const sketch = document.createElement('div');
  sketch.innerHTML = '<svg><polygon data-brick-gen="1" data-brick="wall" data-layer="3" points="0,0 1,0 1,0.5 0,0.5"></polygon></svg>';
  window.svgEditor = { setMode: () => {}, _layers: [{ id: '3', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.125 },
    { id: '4', name: 'Brick frame', brickKind: 'frame', visible: true, carve: true, depth: 0.125 }],
  _activeLayer: '3', _sketchLayer: { node: sketch.firstChild, children: () => Object.assign([], { toArray: () => [] }) }, _undoStack: [], pushState: vi.fn(), _notifyChange: vi.fn() };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  BP.initBrickPanel();
  _resetLayerStackForTests();
  initLayerStack();
}

describe('General holds ONE Brick size, Grout width, Joint depth, Grout colour and Uneven lengths; no layer shows them', () => {
  let saved;
  beforeAll(() => { saved = P.brickSettings; mount(clone(DEFAULT.brickSettings)); });
  afterAll(() => { P.brickSettings = saved; window.svgEditor = null; vi.unstubAllGlobals(); _resetLayerStackForTests(); });

  it('the table: each row is General\'s alone (size and Uneven lengths in Bricks, the joint and its colour in a Grout section; no More: one-more-toggle)', () => {
    const general = BRICK_TAB_SECTIONS.general.sections;
    const sectionOf = (row) => general.find((s) => s.rows.includes(row))?.id;
    expect(sectionOf('brickSizeBlock')).toBe('bricks');
    for (const row of ['brickGroutWidthRow', 'brickGroutDepthRow', 'brickGroutPaintRow']) expect(sectionOf(row), row).toBe('grout');
    expect(sectionOf('brickUnevenRow')).toBe('bricks');
    for (const tab of LAYERS) {
      for (const row of Object.keys(GENERAL_ROWS)) expect(rowsOf(tab), `${tab} ${row}`).not.toContain(row);
      expect(rowsOf(tab).filter((r) => /^brickRusticRow_/.test(r)), tab).toEqual([]);
      expect(BRICK_TAB_SECTIONS[tab].sections.map((s) => s.id), tab).not.toContain('grout');
    }
  });
  it('the page: one of each row and label, inside General\'s sections; the per-layer Uneven lengths rows are gone', () => {
    applyBrickTabSections('general');
    for (const [row, label] of Object.entries(GENERAL_ROWS)) {
      expect(document.querySelectorAll(`#${row}`), row).toHaveLength(1);
      expect($(row).closest('[id^="brickSec_general_"]'), row).not.toBeNull();
      if (label) expect([...document.querySelectorAll('label')].filter((l) => l.textContent.trim().startsWith(label)), label).toHaveLength(1);
    }
    for (const kind of KINDS) expect($(`brickRusticRow_${kind}`), kind).toBeNull();
  });
  it('a layer\'s sections hold none of them (the editor\'s Wall / Brick frame / Strokes blocks)', () => {
    for (const tab of LAYERS) {
      applyBrickTabSections(tab);
      const host = $(BRICK_TAB_SECTIONS[tab].host);
      for (const row of Object.keys(GENERAL_ROWS)) expect(host.contains($(row)), `${tab} ${row}`).toBe(false);
      for (const s of BRICK_TAB_SECTIONS[tab].sections) {
        const sec = $(sectionDomId(tab, s.id));
        if (sec) for (const row of Object.keys(GENERAL_ROWS)) expect(sec.contains($(row)), `${tab}/${s.id} ${row}`).toBe(false);
      }
    }
  });
  it('the main app\'s cards: the rows sit in the feature block (General, on top of every brick card), never in a layer\'s section', async () => {
    const card = () => document.querySelector('#layerStackCard [data-card-key="bricks"]');
    openLayerStackItem('bricks');
    for (const row of Object.keys(GENERAL_ROWS)) expect(card().querySelector('.layer-card-feature').contains($(row)), `bricks ${row}`).toBe(true);
    for (const sub of ['3', '4']) {
      await selectSidebarRow('bricks', sub);
      const layer = card().querySelector('.layer-card-layer');
      expect(layer, sub).not.toBeNull();
      for (const row of Object.keys(GENERAL_ROWS)) expect(layer.contains($(row)), `layer ${sub} ${row}`).toBe(false);
      expect([...layer.querySelectorAll('.layer-card-group-title')].map((t) => t.textContent), sub).not.toContain('Grout');
    }
    await selectSidebarRow('bricks', null);
  });
  it('an edit in General reaches every element: size, joint width and depth, Uneven lengths, grout colour', () => {
    BP.selectBrickRegion(null);
    fire('brickSize', 2, 'input'); fire('brickSize', 2, 'change');
    fire('brickGroutWidth', 0.05, 'input'); fire('brickGroutWidth', 0.05, 'change');
    fire('brickGroutDepth', 0.03, 'input'); fire('brickGroutDepth', 0.03, 'change');
    fire('brickUneven', 0.4, 'change');
    $('brickGroutColorSwatch').click();
    const s = P.brickSettings;
    expect(s).toMatchObject({ brickSizeIn: 2, groutWidthIn: 0.05, groutDepthIn: 0.03, unevenLengths: 0.4, groutPaint: { color: '#123456' } });
    for (const kind of KINDS) {
      expect(elementSettings(s, kind).brickLengthIn, kind).toBe(2);
      expect(elementSettings(s, kind).grout, kind).toMatchObject({ widthIn: 0.05, depthIn: 0.03, profile: 'recessed' });
      expect(groutPaintOf(s, kind).color, kind).toBe('#123456');
    }
    expect(unevenLengthsOf(s)).toBe(0.4);
    for (const key of ['sizeByElement', 'groutByElement', 'groutDepthByElement', 'groutProfileByElement', 'groutPaintByElement', 'rusticByElement']) expect(s[key], key).toBeUndefined();
  });
});

describe('a board saved with a value per element', () => {
  let saved;
  const SAVED = () => {
    const b = clone(DEFAULT.brickSettings);
    for (const k of ['brickSizeIn', 'groutWidthIn', 'groutDepthIn', 'unevenLengths']) delete b[k];
    return { ...b, sizeByElement: { wall: 0.75, frame: 1.5, brush: 1 }, groutByElement: { wall: 0.02, frame: 0.06, brush: null },
      groutDepthByElement: { wall: null, frame: 0.04, brush: null }, groutProfileByElement: { wall: 'flush', frame: null, brush: null },
      groutPaint: { color: null }, groutPaintByElement: { wall: { color: '#aabbcc' }, frame: { color: '#112233' }, brush: null }, rusticByElement: { wall: 0.3, frame: 0.6, brush: 0.2 } };
  };
  beforeAll(() => { saved = P.brickSettings; });
  afterAll(() => { P.brickSettings = saved; window.svgEditor = null; vi.unstubAllGlobals(); _resetLayerStackForTests(); });

  it('loads without an error and shows one value each: the Wall\'s (it lays), as it laid -- nothing rewritten', () => {
    mount(clone(DEFAULT.brickSettings));
    const board = SAVED(), before = clone(board);
    P.brickSettings = board;
    expect(() => document.dispatchEvent(new CustomEvent('brickSettingsRestored'))).not.toThrow();
    openLayerStackItem('bricks');
    openLayerStackItem('layer:4');
    openLayerStackItem('bricks');
    expect(Number($('brickSize').value)).toBe(0.75); // the Wall's
    expect(Number($('brickGroutWidth').value)).toBe(0.02); // the Wall's
    expect(Number($('brickGroutDepth').value)).toBe(0); // the Wall's Flush
    expect(Number($('brickUneven').value)).toBe(0.3); // the Wall's
    expect($('brickGroutColorSwatch').getAttribute('aria-label')).toMatch(/#aabbcc/i); // the Wall's
    expect(P.brickSettings).toEqual(before);
    for (const kind of KINDS) expect(elementSettings(P.brickSettings, kind).brickLengthIn, kind).toBe(0.75);
  });
  it('the user\'s edit of the General size drops the per-element sizes (and only them)', () => {
    fire('brickSize', 1, 'input'); fire('brickSize', 1, 'change');
    expect(P.brickSettings.brickSizeIn).toBe(1);
    expect(P.brickSettings.sizeByElement).toBeUndefined();
    expect(P.brickSettings.groutByElement).toEqual({ wall: 0.02, frame: 0.06, brush: null });
    expect(P.brickSettings.rusticByElement).toEqual({ wall: 0.3, frame: 0.6, brush: 0.2 });
  });
});
