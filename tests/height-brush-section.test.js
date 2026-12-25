/**
 * HEIGHT-PAINTER slice 3c (Fred 2026-11-22: "I'd rather not have presets like that, we just pick square or round and pick
 * separately a falloff profile"). The Brush section of the Height panel, top to bottom: the MODE row (raise / lower / set /
 * smooth; not for the Eraser), the TIP row (Round | Square | Chisel, each with a drawn footprint), the FALLOFF row (the
 * BRUSH_FALLOFFS profiles, each with a drawn profile; Custom opens the curve widget), then size, hardness, opacity, flow,
 * spacing, amount / set-to-height, Build up (a checkbox, default ON = the slice-1 build-up), and the tip extras (roundness,
 * angle, turn with the stroke) only for Square / Chisel. No presets: a bevel is Square + Linear, picked by hand.
 * Kept from slice 3b: ONE Brush tool + the Eraser on the rail, Alt flips raise <-> lower, the active tool's section first.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as BRUSH from '../bspline-frame-builder/b-spline-gen/html/core/height/brush.js';
import { decodedRaster, f16Round } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  initHeightPanel, newHeightPatch, activeHeightLayer, _resetHeightPanelForTests, setHeightField, heightBrush, paintHeightStroke, HEIGHT_TOOLS,
  setHeightTool, fillHeight, whenHeightIdle,
} from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { heightBrushHandler } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-height-tool.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';

const { BRUSH_DEFAULTS, BRUSH_FALLOFFS, BRUSH_TIPS, createStroke } = BRUSH;

describe('buildUp (core/height/brush.js)', () => {
  // slice 3b, measured: with build-up (slice 1) a chisel stroke's sides saturate; buildUp false keeps the cross-section
  const stroke = (buildUp) => {
    const raster = { cols: 101, rows: 41, data: new Float32Array(101 * 41) };
    const b = { ...BRUSH_DEFAULTS, mode: 'set', targetIn: 1, sizeIn: 0.6, falloff: 'linear', hardness: 0, buildUp };
    const s = createStroke(raster, b, { pxPerInX: 100, pxPerInY: 100 });
    s.addPoint(20, 20); s.addPoint(80, 20);
    return (c, r) => raster.data[r * 101 + c];
  };
  it('false: a pixel holds the highest single dab (the profile survives the stroke); absent / true: dabs build up', () => {
    const keep = stroke(false), build = stroke(undefined);
    expect(keep(50, 30)).toBeCloseTo(1 - 0.1 / 0.3, 5);
    expect(build(50, 30)).toBeGreaterThan(keep(50, 30) + 0.2);
    expect(keep(50, 20)).toBeCloseTo(1, 5);
  });
});

const saved = {};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  Object.assign(saved, { hl: P.heightLayers, w: P.widthIn, h: P.heightIn });
  P.widthIn = 2; P.heightIn = 2; P.heightLayers = DEFAULT.heightLayers;
  document.body.innerHTML = '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div>';
  _resetHeightPanelForTests();
  window.svgEditor = { _undoStack: [], _currentMode: 'select', setMode(m) { this._currentMode = m; }, pushState() { this._undoStack.push({}); }, _notifyChange() {} };
  initHeightPanel({});
});
afterEach(() => { P.heightLayers = saved.hl; P.widthIn = saved.w; P.heightIn = saved.h; delete window.svgEditor; setEditorTab('artwork'); vi.useRealTimers(); });

const hidden = (el) => { for (let n = el; n; n = n.parentElement) if (n.hidden) return true; return false; };
const controlsIn = (groupId) => [...document.querySelectorAll(`#${groupId} [data-height-control]`)].map((w) => w.getAttribute('data-height-control'));
const choice = (id, key) => document.querySelector(`[data-height-choice="${id}:${key}"]`);

describe('the Brush section: no presets, Tip and Falloff picked separately', () => {
  it('no preset table, no picker, no Modified note (Fred 2026-11-22: no presets)', () => {
    expect(BRUSH.BRUSH_PRESETS).toBeUndefined();
    expect(BRUSH.brushPresetOf).toBeUndefined();
    expect(document.querySelector('[data-height-brush-preset]')).toBeNull();
    expect(document.querySelector('#heightGroup_brush .icon-grid-picker')).toBeNull();
    expect(document.getElementById('heightBrushPresetNote')).toBeNull();
  });
  it('top to bottom: Mode, Tip, Falloff (+ its curve), size, hardness, opacity, flow, spacing, amount / set, ..., Build up', () => {
    const ids = controlsIn('heightGroup_brush');
    // Fred 2026-11-23 (slice 5): the Invert toggle heads the section
    expect(ids[0]).toBe('invert');
    // the context bar (owner 2026-11-27): this group is the bar's (its row and '⋯'); the visual choices and the sliders the
    // bar has no room for are the brush's own side-panel section, in the declared order
    expect(ids.slice(1, 5)).toEqual(['mode', 'sizeIn', 'opacity', 'spacing']);
    expect(controlsIn('heightGroup_brushShape')).toEqual(['tip', 'falloff', 'customCurve', 'hardness', 'flow', 'amountIn', 'targetIn']);
    expect(ids).toContain('buildUp');
    expect(ids.indexOf('buildUp')).toBeGreaterThan(ids.indexOf('spacing'));
    // the tip extras: their own group right after, each shown only for a square / chisel tip (the context bar's brush '⋯'
    // hosts them one by one, so each carries the rule: owner 2026-11-27)
    expect(controlsIn('heightGroup_tip')).toEqual(['roundness', 'angle', 'followStroke']);
    const extras = () => ['roundness', 'angle', 'followStroke'].map((id) => document.querySelector(`[data-height-control="${id}"]`).hidden);
    expect(extras()).toEqual([true, true, true]);
    for (const t of ['square', 'chisel']) { choice('tip', t).click(); expect(extras(), t).toEqual([false, false, false]); }
    choice('tip', 'round').click();
    expect(extras()).toEqual([true, true, true]);
  });
  it('each Tip and each Falloff option shows a drawn icon (with its name)', () => {
    for (const k of Object.keys(BRUSH_TIPS).filter((x) => BRUSH_TIPS[x].brush)) { const b = choice('tip', k); expect(b.querySelector('svg'), k).toBeTruthy(); expect(b.textContent).toMatch(BRUSH_TIPS[k].label); }
    for (const k of Object.keys(BRUSH_FALLOFFS)) { const b = choice('falloff', k); expect(b.querySelector('svg'), k).toBeTruthy(); expect(b.textContent).toMatch(BRUSH_FALLOFFS[k].label); }
  });
  it('Build up: a checkbox, ON by default (slice 1), never switched by a tip or falloff choice', () => {
    expect(BRUSH_DEFAULTS.buildUp).toBe(true);
    expect(document.getElementById('height_buildUp').checked).toBe(true);
    choice('tip', 'chisel').click(); choice('falloff', 'linear').click();
    expect(heightBrush().buildUp).toBe(true);
    expect(document.getElementById('height_buildUp').checked).toBe(true);
  });
  it('a bevel by hand: Square + Linear, hardness 0.3 -- a dab is a chamfer in the stored raster', async () => {
    choice('tip', 'square').click(); choice('falloff', 'linear').click(); setHeightField('hardness', 0.3);
    await newHeightPatch(); // 200 x 200
    await paintHeightStroke([[0, 0]], { mode: 'set', targetIn: 0.2, sizeIn: 0.6 });
    const d = decodedRaster(activeHeightLayer().raster), px = (c, r) => d[r * 200 + c];
    expect(px(99, 99)).toBe(f16Round(0.2));
    expect(px(120, 99)).toBe(px(120, 120));
    expect(px(120, 99)).toBeGreaterThan(0.05); expect(px(120, 99)).toBeLessThan(0.15);
  });
  it('a Chisel stroke with Turn with the stroke and Build up off: a thin straight-sided ridge along the drag', async () => {
    await newHeightPatch();
    choice('tip', 'chisel').click(); choice('falloff', 'linear').click();
    setHeightField('hardness', 0); setHeightField('followStroke', true); setHeightField('buildUp', false); setHeightField('sizeIn', 0.6);
    await paintHeightStroke([[-0.5, 0], [0.5, 0]], { mode: 'raise', amountIn: 0.1 });
    const d = decodedRaster(activeHeightLayer().raster), at = (c, r) => d[r * 200 + c];
    expect(at(100, 99)).toBeGreaterThan(0.05);
    expect(at(100, 130)).toBe(0);
    expect(at(100, 99) - at(100, 96)).toBeGreaterThan(0);
  });
});

describe('kept from slice 3b', () => {
  it('ONE Brush tool + the Eraser on the rail; the mode row is raise / lower / set (owner 2026-12-24: smooth is the Blur tool); the Eraser hides it', () => {
    const rail = document.getElementById('editorToolbarHeight');
    expect([...rail.querySelectorAll('[data-height-tool]')].map((b) => b.getAttribute('data-height-tool'))).toEqual(HEIGHT_TOOLS.map((t) => t.id));
    expect(rail.querySelectorAll('[data-height-choice]').length).toBe(0);
    expect([...document.querySelectorAll('#heightGroup_brush [data-height-choice^="mode:"]')].map((b) => b.getAttribute('data-height-choice')))
      .toEqual(['mode:raise', 'mode:lower', 'mode:set']);
    setHeightTool('eraser');
    expect(document.querySelector('[data-height-control="mode"]').hidden).toBe(true); // its own showWhen: not for the Eraser
    expect(document.querySelector('[data-height-control="tip"]').hidden).toBe(false);
  });
  // owner 2026-11-23: the panel is a collapse tree -- the active tool's section is the first group of its branch, the first branch.
  // The context bar (owner 2026-11-27): the brush, gradient and fill settings are the tool's row of the bar -- not panel sections
  it('the active tool\'s section comes first (its leads, in the armed tool\'s branch); a tool whose settings are all in the bar has no card', async () => {
    const armed = () => [...document.querySelectorAll('#heightDrawerTree > .drawer-branch')].find((b) => b.classList.contains('armed') && b.style.display !== 'none');
    const first = () => armed()?.querySelector(':scope > .drawer-branch-body > [id^="heightGroup_"]:not([hidden])')?.id || null;
    await newHeightPatch();
    for (const [tool, group] of [['brush', 'heightGroup_brushShape'], ['eraser', 'heightGroup_brushShape'], ['move', 'heightGroup_move'], ['eyedropper', 'heightGroup_eyedropper'],
      ['gradient', 'heightGroup_gradientCurve'], ['marquee', 'heightGroup_feather'], ['wand', 'heightGroup_feather']]) {
      setHeightTool(tool);
      expect(first(), tool).toBe(group);
    }
    setHeightTool('fill'); expect(armed()).toBeUndefined(); // all its settings are in the context bar
  });
  const at = (c, r) => decodedRaster(activeHeightLayer().raster)[r * 200 + c];
  const drag = async (e) => {
    const ed = window.svgEditor;
    heightBrushHandler.start(ed, { x: 0.5, y: 1 }, e);
    heightBrushHandler.update(ed, { x: 1.5, y: 1 }, e);
    await heightBrushHandler.finish(ed);
    await whenHeightIdle();
  };
  it('the Eraser with a Chisel tip erases a thin line to 0 and leaves the rest', async () => {
    await newHeightPatch();
    await fillHeight({ heightIn: 0.2 });
    setEditorTab('height');
    setHeightTool('eraser');
    choice('tip', 'chisel').click();
    setHeightField('followStroke', true); setHeightField('sizeIn', 0.6); setHeightField('hardness', 1);
    await drag({ pointerType: 'mouse' });
    expect(at(100, 99)).toBe(0);
    expect(at(100, 130)).toBe(f16Round(0.2));
    expect(at(10, 99)).toBe(f16Round(0.2));
  });
  it('Alt while painting with the Brush flips Raise to Lower for that stroke only', async () => {
    await newHeightPatch();
    setEditorTab('height');
    setHeightTool('brush');
    setHeightField('mode', 'raise'); setHeightField('amountIn', 0.1); setHeightField('hardness', 1);
    await drag({ pointerType: 'mouse', altKey: true });
    expect(at(100, 99)).toBeLessThan(-0.05);
    expect(heightBrush().mode).toBe('raise');
    await drag({ pointerType: 'mouse' });
    expect(at(100, 99)).toBeCloseTo(0, 2);
  });
});

describe('the selection controls live in a contextual bar row, not a side-panel section', () => {
  // the page the other tests mount has no options bar: give it one (the palette's context bar, #editorToolBar) and render into it.
  // The context bar (owner 2026-11-27: at most six items a row): each selection tool's OWN row holds the selection's settings and
  // buttons (one node each, hosted), the most used on the bar, the rest in its '⋯'; another tool's row shows none of them
  const rowOf = (tool) => document.querySelector(`#editorToolBar [data-height-bar-tool="${tool}"]`);
  const holdsSelection = (tool) => !!rowOf(tool) && rowOf(tool).style.display !== 'none' && rowOf(tool).contains(document.getElementById('heightSelClear'));
  const mountBar = async () => {
    document.body.innerHTML = '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div><div id="editorToolBarGroup"><div id="editorToolBar"></div></div><div id="editorCanvasContainer"></div>';
    _resetHeightPanelForTests();
    initHeightPanel({});
    setEditorTab('height');
  };
  it('each selection tool\'s row holds the selection controls; the brush\'s does not; Invert and Clear work', async () => {
    await mountBar();
    const { selectHeightRect, heightSelection } = await import('../bspline-frame-builder/b-spline-gen/html/main/height-panel.js');
    await newHeightPatch();
    setHeightTool('brush');
    expect(holdsSelection('brush')).toBe(false);
    expect(document.getElementById('heightBranch_selection')).toBeNull(); // and no side-panel Selection section at all
    for (const tool of ['marquee', 'selectLasso', 'wand', 'move']) { setHeightTool(tool); expect(holdsSelection(tool), tool).toBe(true); }
    setHeightTool('marquee');
    expect(rowOf('marquee').querySelectorAll('[data-height-choice^="selCombine:"]').length).toBe(3);
    expect(rowOf('marquee').querySelector('[data-height-bar="featherIn"]')).toBeTruthy();
    selectHeightRect([-0.5, -0.5], [0, 0]);
    const before = Array.from(heightSelection().mask);
    document.getElementById('heightSelInvert').click();
    expect(Array.from(heightSelection().mask)).not.toEqual(before);
    expect(heightSelection().mask[0]).toBe(1 - before[0]);
    document.getElementById('heightSelClear').click();
    expect(heightSelection()).toBeNull();
    setHeightTool('eraser');
    expect(holdsSelection('eraser')).toBe(false);
  });
  it('the buttons are 28 px or more on a coarse pointer (the touch floor var), the row scrolls sideways rather than covering the canvas', async () => {
    await mountBar();
    await newHeightPatch();
    setHeightTool('marquee');
    for (const id of ['heightSelFeather', 'heightSelInvert', 'heightSelClear', 'heightSelAll', 'heightSelFromShape']) expect(document.getElementById(id).style.minHeight, id).toContain('--touch-target-min');
  });
});
