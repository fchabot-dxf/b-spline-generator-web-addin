/**
 * STL-PANEL worker P (Fred 2026-11-22: "STL params are too many for the panel; can each STL collapse its settings"): only the
 * open card holds the settings (the ONE #stlActive block, moved, never duplicated); the settings fold in the declared STL_GROUPS
 * (Place open by default). Since 2026-12-24 every STL is a ROW of the sidebar list (name, stock warning, eye) and the selected
 * row's card sits under the list (one card at a time; its head folds it).
 * The real panel on the real palette shell, real binary STLs, the real stock report and the real history call (counted).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { scheduleUndoSnapshot } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { setStlStockReport } from '../bspline-frame-builder/b-spline-gen/html/core/stl/stock.js';
import { ghostState } from '../bspline-frame-builder/b-spline-gen/html/core/stl/ghost.js';
import {
  STL_CONTROLS, STL_ACTIONS, STL_GROUPS, renderStlPanel, bindStlPanel, syncStlPanel, addStlFromBuffer, setStlField,
  pickStlLayer, activeStlLayer, _resetStlPanelForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';
import { mountLayerStack } from './helpers/layer-stack-mount.js'; // the STL cards are the layer stack's (main/layer-stack.js)

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));

const tri = (a, b, c) => [...a, ...b, ...c];
function pyramid() {
  const A = [-5, -5, 0], B = [5, -5, 0], C = [5, 5, 0], D = [-5, 5, 0], T = [0, 0, 4];
  return Float32Array.from([tri(A, B, T), tri(B, C, T), tri(C, D, T), tri(D, A, T), tri(A, C, B), tri(A, D, C)].flat());
}
function binaryStl(soup) {
  const n = soup.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) dv.setFloat32(84 + t * 50 + 12 + k * 4, soup[t * 9 + k], true);
  return buf;
}
const $ = (id) => document.getElementById(id);
// since 2026-12-24 (owner: the sidebar takes the 2D editor's list): each STL is a ROW of the sidebar list; the selected one's
// settings are the ONE card under the list (#layerStackCard, carrying the STL panel's hooks: data-stl-card, .stl-card-body)
const row = (id) => document.querySelector(`#layerStackList [data-stack-key="stl:${id}"]`);
const pick = (id) => row(id).querySelector('[data-ed-select]').click();
const card = (id) => document.querySelector(`#layerStackCard [data-stl-card="${id}"]`);
const body = (id) => card(id)?.querySelector('.stl-card-body');
const foldCard = () => $('layerStackCardHead').click();
const group = (g) => document.querySelector(`[data-stl-group="${g}"]`);
const saved = {};

beforeEach(() => {
  Object.assign(saved, { stl: P.stlLayers, w: P.widthIn, h: P.heightIn });
  P.widthIn = 7; P.heightIn = 9; delete P.stlLayers;
  document.body.innerHTML = '<div id="stlLayerBody"></div>';
  _resetStlPanelForTests();
  setStlStockReport({});
  ghostState.visible = true;
  scheduleUndoSnapshot.mockClear();
  renderStlPanel($('stlLayerBody'));
  bindStlPanel({}); mountLayerStack();
});
afterEach(() => {
  if (saved.stl === undefined) delete P.stlLayers; else P.stlLayers = saved.stl;
  P.widthIn = saved.w; P.heightIn = saved.h;
});
const two = () => {
  const a = addStlFromBuffer(binaryStl(pyramid()), 'a.stl');
  const b = addStlFromBuffer(binaryStl(pyramid()), 'b.stl');
  return [a, b];
};

describe('rows in the list, ONE card under it: the selected STL\'s', () => {
  it('two STLs are two rows; the just-added one is selected, its card open; picking the other selects it and makes it active', () => {
    const [a, b] = two();
    expect(document.querySelectorAll('#layerStackList [data-stack-type="stl"]')).toHaveLength(2);
    expect(document.querySelectorAll('[data-stl-card]')).toHaveLength(1); // one card: the selected row's
    expect(card(b.id).classList.contains('stl-card-open')).toBe(true);
    expect(row(b.id).classList.contains('is-selected')).toBe(true);
    pick(a.id);
    expect(card(a.id).classList.contains('stl-card-open')).toBe(true);
    expect(card(b.id)).toBeNull();
    expect(row(a.id).classList.contains('is-selected') && !row(b.id).classList.contains('is-selected')).toBe(true);
    expect(activeStlLayer().id).toBe(a.id);
    setStlField('scale', 2);
    expect(P.stlLayers.find((l) => l.id === a.id).scale).toBe(2);
    expect(P.stlLayers.find((l) => l.id === b.id).scale).not.toBe(2);
  });
  it('tapping the open card\'s head folds it (no STL card open)', () => {
    const [, b] = two();
    foldCard();
    expect(document.querySelectorAll('.stl-card-open')).toHaveLength(0);
    expect(card(b.id).classList.contains('collapsed')).toBe(true);
  });
  it('a folded card stays folded through a sync', () => {
    const [, b] = two();
    foldCard();
    syncStlPanel();
    expect(card(b.id).classList.contains('stl-card-open')).toBe(false);
  });
});

describe('every control exists once, inside the OPEN card', () => {
  it('each STL_CONTROLS / STL_ACTIONS element is in the document once and sits in the open card body', () => {
    const [a] = two();
    pick(a.id);
    const ids = [];
    for (const c of STL_CONTROLS.filter((x) => x.host !== 'sandbox')) ids.push(...(c.kind === 'slider' ? [`stl_${c.id}Slider`, `stl_${c.id}`] : [`stl_${c.id}`])); // MESH-SANDBOX: tilt is edited in Edit base model
    ids.push(...STL_ACTIONS.map((x) => x.id), 'stlSnap', 'stlCentre', 'stlDetail', 'stlDetailSlider', 'stlReimport', 'stlRemove', 'stlStock', 'stlSource', 'stlStored', 'stlHealth');
    for (const id of ids) {
      expect(document.querySelectorAll(`[id="${id}"]`), id).toHaveLength(1);
      expect(body(a.id).contains($(id)), `${id} in the open card`).toBe(true);
    }
    expect($('stlActive').closest('.stl-card')).toBe(card(a.id));
  });
  it('with the card folded the settings are parked hidden outside every card', () => {
    two();
    foldCard();
    expect($('stlActive').hidden).toBe(true);
    expect($('stlActive').closest('.stl-card')).toBeNull();
    expect($('stl_scale')).toBeTruthy();
  });
});

describe('the settings fold in the declared groups', () => {
  // Crop joined after Detail with Fred's crop + edge-falloff feature (2026-11-22)
  it('the declared order is Place, Size, Rotate, Stamp, Detail, Crop; Place, Size and Rotate are open by default (Depth, Fit and Lay flat are the everyday controls), the rest closed', () => {
    expect(STL_GROUPS.map((g) => g.id)).toEqual(['place', 'size', 'rotate', 'stamp', 'detail', 'crop']);
    two();
    for (const g of ['place', 'size', 'rotate']) expect(group(g).classList.contains('collapsed'), g).toBe(false);
    for (const g of ['stamp', 'detail', 'crop']) expect(group(g).classList.contains('collapsed'), g).toBe(true);
    expect(group('rotate').contains($('stl_rotZSlider'))).toBe(true); // MESH-SANDBOX: Around Z stays; tilt + Reset moved to Edit base model
    expect(group('detail').contains($('stlDetailSlider'))).toBe(true);
    expect(group('size').contains($('stlStock'))).toBe(true);
  });
  it('opening Stamp survives syncStlPanel and a full renderStlPanel', () => {
    two();
    group('stamp').querySelector('.panel-header').click();
    expect(group('stamp').classList.contains('collapsed')).toBe(false);
    syncStlPanel();
    expect(group('stamp').classList.contains('collapsed')).toBe(false);
    renderStlPanel($('stlLayerBody')); bindStlPanel({}); mountLayerStack();
    expect(group('stamp').classList.contains('collapsed')).toBe(false);
    group('place').querySelector('.panel-header').click(); // and closing Place sticks too
    syncStlPanel();
    expect(group('place').classList.contains('collapsed')).toBe(true);
  });
});

describe('remove and warning', () => {
  // no trash on a sidebar row since 2026-12-24 (rename / add / delete live in the editor; a Mesh has none): its card's Remove
  it('the card\'s Remove removes that STL in ONE undo step', () => {
    const [a, b] = two();
    pick(a.id);
    expect(row(a.id).querySelector('[data-stl-del], .layer-card-del')).toBeNull();
    scheduleUndoSnapshot.mockClear();
    $('stlRemove').click();
    expect(P.stlLayers.map((l) => l.id)).toEqual([b.id]);
    expect(scheduleUndoSnapshot).toHaveBeenCalledTimes(1);
    expect(row(a.id)).toBeNull();
  });
  it('removing the selected STL: the list selects its default row (here the other STL), whose card shows', () => {
    const [a, b] = two();
    $('stlRemove').click();
    expect(P.stlLayers.some((l) => l.id === b.id)).toBe(false);
    expect(document.querySelectorAll('[data-stl-card]')).toHaveLength(1);
    expect(row(a.id).classList.contains('is-selected')).toBe(true);
    expect(card(a.id).classList.contains('stl-card-open')).toBe(true);
  });
  it('the warning icon shows on the row of the STL whose stock report is set, with the message as its title', () => {
    const [a, b] = two();
    expect(row(a.id).querySelector('[data-stl-warn]').hidden).toBe(true);
    setStlStockReport({ [a.id]: { count: 3, maxOver: 0.5, maxUnder: 0, carveZ: 1 } });
    const w = row(a.id).querySelector('[data-stl-warn]');
    expect(w.hidden).toBe(false);
    expect(w.title).toMatch(/rises 0\.50 in above the stock top/);
    expect(row(b.id).querySelector('[data-stl-warn]').hidden).toBe(true);
  });
});

describe('pickStlLayer (the 3D gizmo)', () => {
  it('selects that STL\'s row, opens its card and scrolls the card into view', () => {
    const [a, b] = two();
    const spy = vi.fn();
    Element.prototype.scrollIntoView = spy; // the card is rebuilt by the sync: spy on the prototype
    expect(card(a.id)).toBeNull();
    expect(pickStlLayer(a.id)).toBe(true);
    expect(card(a.id).classList.contains('stl-card-open')).toBe(true);
    expect(row(a.id).classList.contains('is-selected') && !row(b.id).classList.contains('is-selected')).toBe(true);
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.contexts[0]).toBe(card(a.id));
    delete Element.prototype.scrollIntoView;
  });
});
