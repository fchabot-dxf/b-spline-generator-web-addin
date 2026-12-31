/**
 * CONTROL HELP (Fred 2026-11-30: "i think we should add tooltips for some of the sliders, for example explaining relative to
 * what they are"): main/control-help.js CONTROL_HELP (the palette's controls) + the `help` field of the JS-built tables
 * (main/layer-stack.js FEATURE_CARD_ROWS, main/height-panel.js HEIGHT_CONTROLS / HEIGHT_TOOL_CONTROLS, main/stl-panel.js
 * STL_CONTROLS), attached by ONE mechanism (attachControlHelp): the sentence is the title of the label and its controls
 * (desktop hover) and a '?' after the label toggles it inline (touch; one open at a time, a tap elsewhere closes it).
 *
 * INVENTORY: every height / depth / z / offset control (inches, or a factor / % of one) found in the app, each read against
 * the engine code that uses it (the advisor's report carries the file:line per entry). Every one must carry a sentence.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setSectionReadOnly } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';
import { FEATURE_CARD_ROWS, initLayerStack, openLayerStackItem, cardRowId, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { HEIGHT_CONTROLS, HEIGHT_TOOL_CONTROLS, initHeightPanel, _resetHeightPanelForTests } from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { STL_CONTROLS, renderStlPanel, bindStlPanel, _resetStlPanelForTests } from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';

const HELP = '../bspline-frame-builder/b-spline-gen/html/main/control-help.js';
const help = () => import(/* @vite-ignore */ HELP); // loaded per test: a missing module fails these tests, not the file

const PALETTE = 'bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html';
const bodyOf = (html) => html.slice(html.indexOf('<body'), html.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const BODY = bodyOf(readFileSync(PALETTE, 'utf8'));
const $ = (id) => document.getElementById(id);

/** The palette's height / depth / z / offset controls (the number box's id) -> the label the help must sit on. */
const PALETTE_INVENTORY = Object.freeze({
  carveZ: 'Carve Depth (Z)',
  thickenOffset: 'Offset (Thickness, in)',
  flatBaseDropIn: 'Base below 0 (in)',
  thickenYellowOffset: 'Thicken Analysis',
  frameThickness: 'Frame thickness (in)',
  editorFrameThickness: 'Thickness (in)',
  frameBottomZ: 'Frame bottom (z)',
  frameTrimOffset: 'Trim offset (in)',
  framePanelLip: 'Panel lip (in)',
  surfaceHeightIn: 'Surface height (in)',
  symOffsetX: 'Offset X (fraction)',
  symOffsetY: 'Offset Y (fraction)',
  textureStrength: 'Texture Strength',
  bandHeightIn: 'Flat height (in)',
  bandWidthIn: 'Flat width (in)',
  bandInnerFeatherIn: 'Feather in (in)',
  bandOuterFeatherIn: 'Feather out (in)',
  bandStrength: 'Strength',
  sculptTopHardness: 'Strength / Hardness',
  sculptBotHardness: 'Strength / Hardness',
  brickReliefHeight: 'Height (in)', // the layer-card redesign vocabulary (core/frame-labels.js UI_LABELS)
  brickGroutDepth: 'Joint depth (in)', // owner 2026-12-28: the one joint setting, 0 = flush (was the regroup's 'Grout depth (in)')
  brickLevel_wall: 'Wall lift (in)', // retired 2026-12-28: a saved board's only
  brickLevel_frame: 'Frame lift (in)', // owner 2026-12-28 (naming)
  brickAccentLift: 'Accent lift (in)', // settings-overlap: the ONE Accent lift (General), replacing the Wall's level box
  brickRaisedLevel: 'Stroke lift (in)', // brick regions: Raised is a Brush setting (its Lift since 2026-12-26; 'Stroke lift', owner 2026-12-28)
  brickFrameOffsetDistance: 'Offset from frame (in)',
  stampHeight: 'Height (in)',
  stampSurfaceFlat: 'Organic ↔ Flat (%)', // Fred 2026-12-27: replaced Surface + "Smooth the terrain under it"
  stampSurfaceTexture: 'Texture (%)',
  stampEdgeFilletRadius: 'Edge Fillet (in)',
  stampTx: 'Offset X (in)',
  stampTy: 'Offset Y (in)',
});
/** The JS-built ones, per declared table. */
const CARD_INVENTORY = ['relief', 'strength', 'zOffset', 'soften', 'ground'];
const HEIGHT_INVENTORY = ['amountIn', 'targetIn', 'zOffset', 'imageWhiteIn', 'imageDarkIn', 'gradStartIn', 'gradEndIn', 'fillHeightIn'];
const STL_INVENTORY = ['posZ', 'zScale', 'softness'];
const SHORT = (t) => typeof t === 'string' && t.length >= 20 && t.length <= 125;

const words = (label) => [...label.childNodes].filter((n) => n.nodeType === 3 || (n.nodeType === 1 && n.tagName === 'SPAN' && !n.classList.contains('control-help-note')))
  .map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
const qBtn = (key) => document.querySelector(`[data-control-help="${key}"]`);
const notes = () => [...document.querySelectorAll('#controlHelpNote')];

describe('the declared table and the inventory', () => {
  it('every CONTROL_HELP id is a control in the palette; every palette inventory control has a short sentence', async () => {
    const { CONTROL_HELP } = await help();
    document.body.innerHTML = BODY;
    for (const id of Object.keys(CONTROL_HELP)) expect($(id), id).not.toBeNull();
    for (const id of Object.keys(PALETTE_INVENTORY)) expect(SHORT(CONTROL_HELP[id]), id).toBe(true);
    document.body.innerHTML = '';
  });
  it('the JS-built controls carry it in their own tables (a `help` field), never in CONTROL_HELP', async () => {
    const { CONTROL_HELP } = await help();
    for (const id of CARD_INVENTORY) expect(SHORT(FEATURE_CARD_ROWS.find((r) => r.id === id).help), `card ${id}`).toBe(true);
    const height = [...HEIGHT_CONTROLS, ...HEIGHT_TOOL_CONTROLS];
    for (const id of HEIGHT_INVENTORY) expect(SHORT(height.find((c) => c.id === id).help), `height ${id}`).toBe(true);
    for (const id of STL_INVENTORY) expect(SHORT(STL_CONTROLS.find((c) => c.id === id).help), `stl ${id}`).toBe(true);
    for (const id of [...CARD_INVENTORY, ...HEIGHT_INVENTORY, ...STL_INVENTORY]) expect(CONTROL_HELP, id).not.toHaveProperty(id);
  });
});

describe('the palette: desktop hover text and the touch "?"', () => {
  beforeEach(() => { document.body.innerHTML = BODY; });
  afterEach(async () => { (await help()).closeControlHelp(); document.body.innerHTML = ''; });

  it('mountControlHelp: each control\'s OWN label gets the sentence as its title, and so do its number box and its slider', async () => {
    const { CONTROL_HELP, mountControlHelp } = await help();
    expect(mountControlHelp(document)).toBe(Object.keys(CONTROL_HELP).length);
    for (const [id, label] of Object.entries(PALETTE_INVENTORY)) {
      const btn = qBtn(id);
      expect(btn, id).not.toBeNull();
      const lab = btn.closest('label');
      expect(words(lab), id).toBe(label);
      expect(lab.title, id).toBe(CONTROL_HELP[id]);
      expect($(id).title, id).toBe(CONTROL_HELP[id]);
      if ($(`${id}Slider`)) expect($(`${id}Slider`).title, `${id}Slider`).toBe(CONTROL_HELP[id]);
      expect(btn.type).toBe('button');
    }
    // idempotent: a second mount adds no second '?'
    mountControlHelp(document);
    expect(document.querySelectorAll('[data-control-help="carveZ"]').length).toBe(1);
    // the label's words are untouched (the '?' draws its glyph in CSS, the label's text stays the label's)
    expect(qBtn('carveZ').textContent).toBe('');
  });
  it('the "?" toggles the sentence inline under its label; one open at a time; a tap elsewhere closes it', async () => {
    const { CONTROL_HELP, mountControlHelp } = await help();
    mountControlHelp(document);
    qBtn('carveZ').click();
    expect(notes().length).toBe(1);
    expect(notes()[0].textContent).toBe(CONTROL_HELP.carveZ);
    expect(qBtn('carveZ').closest('label').contains(notes()[0])).toBe(true);
    expect(qBtn('carveZ').getAttribute('aria-expanded')).toBe('true');
    // another '?': the first closes (the tap's pointerdown), the second opens
    qBtn('surfaceHeightIn').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    qBtn('surfaceHeightIn').click();
    expect(notes().length).toBe(1);
    expect(notes()[0].textContent).toBe(CONTROL_HELP.surfaceHeightIn);
    expect(qBtn('surfaceHeightIn').closest('label').contains(notes()[0])).toBe(true);
    expect(qBtn('carveZ').getAttribute('aria-expanded')).toBe('false');
    // a tap anywhere else closes it
    $('carveZ').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(notes().length).toBe(0);
    // the same '?' twice: open, then closed
    qBtn('stampHeight').click(); expect(notes().length).toBe(1);
    qBtn('stampHeight').click(); expect(notes().length).toBe(0);
  });
  it('a job-locked section keeps its "?" usable (it edits nothing); its controls are still locked', async () => {
    const { mountControlHelp } = await help();
    mountControlHelp(document);
    setSectionReadOnly('stock', true);
    expect($('carveZ').disabled).toBe(true);
    expect(qBtn('carveZ').disabled).toBe(false);
    setSectionReadOnly('stock', false);
  });
});

describe('the JS-built controls get the same help through their own tables', () => {
  const DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddRow"><div id="layerStackAddGrid"></div></div><div id="layerStackList"></div><div id="layerStackCard"></div>'
    + '<span id="layerStackSummary"></span><div id="layerStackPark" hidden></div><div id="thickenSettingsPark" hidden><div id="thickenSettings"></div></div><div id="stlLayerBody"></div>';
  const KEYS = ['stlLayers', 'heightLayers', 'layerOrder', 'widthIn', 'heightIn'];
  const saved = {};
  beforeEach(() => { for (const k of KEYS) saved[k] = P[k]; });
  afterEach(async () => {
    (await help()).closeControlHelp();
    for (const k of KEYS) P[k] = saved[k];
    window.svgEditor = null; _resetLayerStackForTests(); document.body.innerHTML = '';
  });

  it('a feature card\'s rows: the label, slider and number carry the row\'s help; its "?" opens it', async () => {
    document.body.innerHTML = DOM;
    window.svgEditor = { _layers: [{ id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90, blur: 0, suppression: 0.15, smoothing: 15 }],
      _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn() };
    Object.assign(P, { widthIn: 7, heightIn: 9, layerOrder: null, stlLayers: [], heightLayers: [] });
    _resetStlPanelForTests(); _resetLayerStackForTests();
    renderStlPanel($('stlLayerBody')); bindStlPanel(); initLayerStack();
    openLayerStackItem('layer:0');
    for (const row of FEATURE_CARD_ROWS) {
      if (!document.querySelector(`#layerStackCard [data-card-row-wrap="${row.id}"]`) && ['ground', 'strength', 'plotShow', 'plotSteep'].includes(row.id)) continue; // the Bricks' / Mesh's only; a several-layer Vector's (Overall %); a Plot's
      const btn = document.querySelector(`#layerStackCard [data-card-row-wrap="${row.id}"] [data-control-help]`);
      expect(btn, row.id).not.toBeNull();
      expect(btn.closest('label').title, row.id).toBe(row.help);
      expect($(cardRowId(row.id, 'layer:0')).title, row.id).toBe(row.help);
      if (row.kind === 'slider') expect($(cardRowId(row.id, 'layer:0', 'number')).title, row.id).toBe(row.help);
    }
    const z = document.querySelector('#layerStackCard [data-card-row-wrap="zOffset"] [data-control-help]');
    z.click();
    expect(notes().length).toBe(1);
    expect(notes()[0].textContent).toBe(FEATURE_CARD_ROWS.find((r) => r.id === 'zOffset').help);
  });
  it('the Pixel panel and the Mesh panel: each inventory control\'s label + slider + number carry its help', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      P.widthIn = 2; P.heightIn = 2; P.heightLayers = DEFAULT.heightLayers;
      document.body.innerHTML = '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div>';
      _resetHeightPanelForTests();
      window.svgEditor = { _undoStack: [], _currentMode: 'select', setMode(m) { this._currentMode = m; }, pushState() { this._undoStack.push({}); }, _notifyChange() {} };
      initHeightPanel({});
      const height = [...HEIGHT_CONTROLS, ...HEIGHT_TOOL_CONTROLS];
      for (const id of ['amountIn', 'targetIn', 'zOffset', 'imageWhiteIn', 'imageDarkIn']) {
        const c = height.find((x) => x.id === id);
        const n = $(`height_${id}`);
        expect(n, id).not.toBeNull();
        expect(n.title, id).toBe(c.help);
        expect($(`height_${id}Slider`).title, id).toBe(c.help);
        expect(document.querySelector(`[data-control-help="height:${id}"]`).closest('label').title, id).toBe(c.help);
      }
    } finally {
      delete window.svgEditor; setEditorTab('artwork'); vi.useRealTimers();
    }
    document.body.innerHTML = '<div id="stlLayerBody"></div>';
    _resetStlPanelForTests();
    renderStlPanel($('stlLayerBody'));
    for (const id of STL_INVENTORY) {
      const c = STL_CONTROLS.find((x) => x.id === id);
      expect($(`stl_${id}`).title, id).toBe(c.help);
      expect($(`stl_${id}Slider`).title, id).toBe(c.help);
      expect(document.querySelector(`[data-control-help="stl:${id}"]`).closest('label').title, id).toBe(c.help);
    }
  });
});
