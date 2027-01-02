/**
 * PLOT as its own FEATURE TYPE in the layer stack (Draw on relief, 2026-12-30; the advisor's brief): main/layer-stack.js
 * FEATURE_TYPES.plot over P.plotLayers -- keyed rows 'plot:<id>', drawn last (top-only detail), NEVER in the stamp order
 * (P.layerOrder never holds a Plot key) and never below the Thicken line (STACK_DROP_RULES 'plotAboveThicken'); its pen layers
 * (one per colour) are its fold-open rows with an eye each; its card holds Preview + Steep spots (no Stamp box: never carved);
 * '+ Add feature' > Plot opens the file picker and each file is a NEW Plot. Real shapes: the real palette-free stack harness of
 * tests/layer-stack.test.js, real Plot records (core/plot/plot-place.js withDrawing over a parsed plot SVG).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { defaultStackKeys } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/order.js';
import {
  FEATURE_TYPES, FEATURE_ADD_TYPES, CARD_SCOPES, STACK_DROP_RULES, THICKEN_LINE_KEY, BACK_LINE_KEY, EDITOR_ROW_EYE, stackItems, applyStackDrop,
  initLayerStack, openLayerStackItem, stackSequence, rowSubject, rowMenuItems, cardRowId, addStackFeature, _resetLayerStackForTests, PROPS_EXTRA, selectSidebarRow,
} from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { SECTION_THEMES } from '../bspline-frame-builder/b-spline-gen/html/main/section-themes.js';
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import { parsePlotSvg } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';
import { newPlotFeature, withDrawing } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import { setActivePlot, activePlot, activePen } from '../bspline-frame-builder/b-spline-gen/html/main/plot-controller.js';

const $ = (id) => document.getElementById(id);
const SVG = `<svg width="300mm" height="400mm" viewBox="0 0 300 400">
<g data-pen-name="Blue" stroke="#1f4fd8" stroke-width="0.5" fill="none"><polyline points="100,150 200,150 200,250"/></g>
<g data-pen-name="Green" stroke="#1a9a3a" stroke-width="0.8" fill="none"><polyline points="100,250 150,200"/></g>
</svg>`;
const plot = (id, name) => ({ ...withDrawing(newPlotFeature([]), parsePlotSvg(SVG), `${name}.svg`), id, name });

const STACK_DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddRow"><div id="layerStackAddGrid"></div></div><div id="layerStackList"></div><div id="layerStackCard"></div>'
  + '<span id="layerStackSummary"></span><div id="thickenSettingsPark" hidden><div id="thickenSettings" data-job-lock="back"><input type="checkbox" id="thickenEnabled"></div></div>'
  + '<div id="layerStackPark" hidden><div id="fusionStockBlock"></div></div>'
  + '<div id="editorPlotBody"><div id="plotPenSettings"></div></div>'; // the pen settings' home (the editor's Plot tab)
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder', 'plotLayers', 'thickenEnabled'];
const saved = {};
let onChange;
function mount(plots = [plot('p1', 'Plot 1'), plot('p2', 'Plot 2')]) {
  document.body.innerHTML = STACK_DOM;
  window.svgEditor = { _layers: [{ id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 }], _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn() };
  P.stlLayers = [{ id: 's1', name: 'Lion', placement: 'withSurface' }];
  P.heightLayers = [];
  P.plotLayers = plots;
  onChange = vi.fn();
  initLayerStack({ onChange });
}
const cards = () => [...$('layerStackList').children];
const card = (key) => cards().find((c) => c.dataset.stackKey === key);
beforeEach(() => { for (const k of KEYS) saved[k] = P[k]; Object.assign(P, { layerOrder: null, thickenEnabled: true }); setActivePlot(null); });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _resetLayerStackForTests();
  document.body.innerHTML = '';
});

describe('declared', () => {
  it('a feature type of its own: label, theme hue, the Add menu, its card scope; no Stamp switch (never carved)', () => {
    const T = FEATURE_TYPES.plot;
    expect(T).toMatchObject({ label: UI_LABELS.plotType, theme: 'plot', editorTab: 'plot', stackTab: 'plot' });
    expect(T.enabled).toBeUndefined();
    expect(T.placement({})).toBe('afterBack');
    expect(SECTION_THEMES.plot.hue).toBe(232);
    expect(FEATURE_ADD_TYPES.at(-1)).toBe('plot');
    expect(CARD_SCOPES.plot).toEqual({ feature: 'Plot', all: 'applies to all its pens' });
    expect(STACK_DROP_RULES.map((r) => r.id)).toEqual(['lineOrder', 'plotAboveThicken', 'backTypes']);
    expect(Object.keys(EDITOR_ROW_EYE)).toContain('pen');
  });
});

describe('its rows in the stack', () => {
  it('each Plot is a row, drawn on top (above the Thicken line), in P.plotLayers order -- never in the stamp order', () => {
    mount();
    expect(stackItems().slice(-2).map((i) => [i.key, i.type])).toEqual([['plot:p1', 'plot'], ['plot:p2', 'plot']]);
    expect(stackSequence()).toEqual([BACK_LINE_KEY, 'layer:0', 'stl:s1', THICKEN_LINE_KEY, 'plot:p1', 'plot:p2']);
    expect(defaultStackKeys(window.svgEditor._layers, P.stlLayers, P.heightLayers)).toEqual(['layer:0', 'stl:s1']);
    expect(P.layerOrder).toBeNull(); // nothing written by showing it
    expect(card('plot:p2').dataset.stackType).toBe('plot');
  });

  it('a Plot row dropped below the Thicken line is refused with its reason; nothing is written', async () => {
    mount();
    const r = await applyStackDrop([BACK_LINE_KEY, 'layer:0', 'plot:p1', 'stl:s1', THICKEN_LINE_KEY, 'plot:p2']);
    expect(r.refused).toBe('plotAboveThicken');
    expect(STACK_DROP_RULES.find((x) => x.id === 'plotAboveThicken').reason).toBe('A Plot is drawn on the finished top: it stays above the Thicken line');
    expect(P.layerOrder).toBeNull();
    expect(P.plotLayers.map((x) => x.id)).toEqual(['p1', 'p2']);
  });

  it('a reorder with Plots in the list writes a stamp order WITHOUT them; Plots swapped among themselves reorder P.plotLayers', async () => {
    mount();
    const r = await applyStackDrop([BACK_LINE_KEY, 'stl:s1', 'layer:0', THICKEN_LINE_KEY, 'plot:p2', 'plot:p1']);
    expect(r.order).toBe(true);
    expect(P.layerOrder).toEqual(['stl:s1', 'layer:0']);
    expect(P.plotLayers.map((x) => x.id)).toEqual(['p2', 'p1']);
    expect(stackSequence()).toEqual([BACK_LINE_KEY, 'stl:s1', 'layer:0', THICKEN_LINE_KEY, 'plot:p2', 'plot:p1']);
  });

  it('its pen layers are its fold-open rows (one per colour, top first), each with its own eye', async () => {
    mount();
    const item = stackItems().find((i) => i.key === 'plot:p1');
    expect(FEATURE_TYPES.plot.subRows(item).map((s) => [s.id, s.name, s.chip])).toEqual([['pen2', 'Green', 'pen'], ['pen1', 'Blue', 'pen']]);
    const s = rowSubject(item, 'pen1');
    expect(s).toEqual({ kind: 'pen', plot: 'p1', id: 'pen1' });
    expect(EDITOR_ROW_EYE.pen.get(s)).toBe(true);
    EDITOR_ROW_EYE.pen.set(s, false);
    expect(P.plotLayers[0].pens.find((p) => p.id === 'pen1').visible).toBe(false);
    expect(P.plotLayers[1].pens.every((p) => p.visible)).toBe(true); // the other Plot's pens untouched
  });

  it('the menus: a Plot row renames / deletes; a pen row renames, moves within its Plot and deletes (never its last pen)', async () => {
    mount();
    const item = stackItems().find((i) => i.key === 'plot:p1');
    expect(rowMenuItems(rowSubject(item)).map((m) => m.id)).toEqual(['rename', 'delete']);
    expect(rowMenuItems(rowSubject(item, 'pen1')).map((m) => m.id)).toEqual(['rename', 'penWidth', 'up', 'delete']);
    expect(rowMenuItems(rowSubject(item, 'pen2')).map((m) => m.id)).toEqual(['rename', 'penWidth', 'down', 'delete']);
    await rowMenuItems(rowSubject(item, 'pen1')).find((m) => m.id === 'delete').run(rowSubject(item, 'pen1'));
    expect(P.plotLayers[0].pens.map((p) => p.id)).toEqual(['pen2']);
    const last = stackItems().find((i) => i.key === 'plot:p1');
    expect(rowMenuItems(rowSubject(last, 'pen2')).map((m) => m.id)).toEqual(['rename', 'penWidth']); // its last pen: the Plot row's Delete
    await rowMenuItems(rowSubject(item)).find((m) => m.id === 'delete').run(rowSubject(item));
    expect(P.plotLayers.map((x) => x.id)).toEqual(['p2']);
  });
});

describe('Show pen width on the pen row', () => {
  it("a toggle beside the pen row's eye (Fred: \"on the layer line\"), in the column the pen row has free; a tap = one step, its icon follows", async () => {
    mount();
    await vi.waitFor(() => expect($('layerCardEye_plot_p1__pen1')).not.toBe(null));
    const tog = $('layerCardEye_plot_p1__pen1_penWidth');
    expect(tog).not.toBe(null);
    expect(tog.dataset.rowEntry).toBe('penWidth');
    const row = tog.closest('.ed-stack-sub');
    const ctrls = [...row.querySelectorAll('[data-ed-eye], [data-row-entry], .ed-stack-tog-none')];
    expect(ctrls.indexOf(tog)).toBeGreaterThan(ctrls.findIndex((c) => c.hasAttribute('data-ed-eye'))); // after the eye
    expect(tog.getAttribute('aria-pressed')).toBe('true');
    expect(tog.title).toBe(UI_LABELS.plotShowWidthOn);
    // a Vector layer row has no such toggle (its own Colour in that column)
    expect(document.querySelector('[data-ed-key="layer:0"][data-row-entry="penWidth"]')).toBe(null);
    tog.click();
    await vi.waitFor(() => expect(P.plotLayers[0].pens.find((p) => p.id === 'pen1').showWidth).toBe(false));
    await vi.waitFor(() => expect($('layerCardEye_plot_p1__pen1_penWidth').getAttribute('aria-pressed')).toBe('false'));
    expect($('layerCardEye_plot_p1__pen1_penWidth').title).toBe(UI_LABELS.plotShowWidthOff);
    expect(P.plotLayers[0].pens.find((p) => p.id === 'pen2').showWidth).toBeUndefined(); // only that pen
  });
});

describe('Add a pen', () => {
  it("the Properties' Add layer on a Plot or pen row adds a pen on top of THAT Plot, its row then picked (the pen its settings edit)", async () => {
    mount();
    const item = stackItems().find((i) => i.key === 'plot:p1');
    const add = PROPS_EXTRA.find((m) => m.id === 'addLayer');
    expect(add.applies(rowSubject(item))).toBe(true);
    expect(add.applies(rowSubject(item, 'pen1'))).toBe(true);
    expect(add.label(rowSubject(item, 'pen1'))).toBe('Add a pen');
    await add.run(rowSubject(item, 'pen1'));
    expect(P.plotLayers[0].pens.map((p) => p.id)).toEqual(['pen1', 'pen2', 'pen3']);
    expect(P.plotLayers[1].pens.length).toBe(2); // the other Plot untouched
    expect(activePen('p1').id).toBe('pen3');
  });
});

describe('its card', () => {
  it("a pen row picked: the card's layer section holds that pen's settings (main/plot-pen-panel.js), parked back on the Plot row", async () => {
    mount();
    await selectSidebarRow('plot:p1', 'pen1');
    await vi.waitFor(() => expect($('layerStackCard').querySelector('.layer-card-layer #plotPenSettings')).not.toBe(null));
    expect(activePen('p1').id).toBe('pen1');
    await selectSidebarRow('plot:p1');
    await vi.waitFor(() => expect($('editorPlotBody').contains($('plotPenSettings'))).toBe(true));
  });

  it("the stock read from Fusion sits in a Plot's card, with the pen G-code, and nowhere else (Fred 2027-01-02: not in the board size)", async () => {
    mount();
    await selectSidebarRow('plot:p1');
    await vi.waitFor(() => expect($('layerStackCard').contains($('fusionStockBlock'))).toBe(true));
    await selectSidebarRow('stl:s1');
    await vi.waitFor(() => expect($('layerStackPark').contains($('fusionStockBlock'))).toBe(true));
  });

  it('a Plot row picked: the editor box edits it; its card holds Preview and Steep spots, no Stamp box', () => {
    mount();
    card('plot:p1').querySelector('.layer-card-name').click();
    return vi.waitFor(() => {
      expect(activePlot().id).toBe('p1');
      const c = $('layerStackCard');
      expect([...c.querySelectorAll('[data-card-row-wrap]')].map((r) => r.dataset.cardRowWrap)).toEqual(['plotShow']); // its steep spots: the 3D view's pill
      expect(c.querySelector('#layerStackCardStamp')).toBe(null);
      expect(c.textContent).toContain('2 pens · 2 lines');
    });
  });

  it('Preview Off: the Plot\'s own switch, written to its record', async () => {
    mount();
    openLayerStackItem('plot:p2');
    $(cardRowId('plotShow', 'plot:p2') + '_off').click();
    await vi.waitFor(() => expect(P.plotLayers[1].show).toBe(false));
    expect(P.plotLayers[0]).toMatchObject({ show: true });
  });
});

describe("'+ Add feature' > Plot", () => {
  it('opens the file picker inside the tap; each picked file is a NEW Plot, selected once it arrives', async () => {
    mount([]);
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    expect(await addStackFeature('plot')).toBe(null); // the Plot arrives with the file
    const input = $('plotFileInput');
    expect(click).toHaveBeenCalled();
    Object.defineProperty(input, 'files', { configurable: true, value: [{ name: 'rose.svg', text: async () => SVG }] });
    await input.onchange();
    expect(P.plotLayers.map((x) => [x.id, x.pens.length])).toEqual([['p1', 2]]);
    await vi.waitFor(() => expect(card('plot:p1').classList.contains('is-selected')).toBe(true));
    await addStackFeature('plot');
    await input.onchange();
    expect(P.plotLayers.map((x) => x.id)).toEqual(['p1', 'p2']);
    click.mockRestore();
  });
});
