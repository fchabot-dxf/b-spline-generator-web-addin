/**
 * F35 item 56 (seat E): the SVG DOWNLOAD -- ONE file, top-level groups frame / art (per layer) / bricks (per element) /
 * grout (per element), each named for Illustrator / Inkscape (id + inkscape:label + groupmode layer), stacked as the
 * Layers panel is (advisor: frame at the bottom, then each layer's art, bricks, grout, bottom to top); bricks as FLAT
 * vector GREYS (Fred 2026-10-08, "Yes, grey only": each a path filled with the grey of its face height -- its layer's
 * cached mask faces, core/bricks/height-grey.js -- its face inset by its element's Edge), piece ids kept; no fill points
 * at a pattern the file lacks (seat C's measurement: 151 fills -> 0 embedded patterns).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
}));

import { runBricks, repaintGrout, frameBandsOf, brickRecordNode } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { saveSvgDownload } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-io.js';
import { SVG_BRICK_EXPORT, SVG_EXPORT_GROUPS, svgDownloadGroups, INKSCAPE_NS } from '../bspline-frame-builder/b-spline-gen/html/editor/svg-export.js';
import { BRICK_SETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { greyOfHeight, greyLevel, HEIGHT_GREY_RAMP, NEUTRAL_BRICK_GREY, NEUTRAL_GROUT_GREY } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/height-grey.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { FRAME_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';

function fakeEditor() {
  const node = document.createElement('div');
  const wrap = (el) => {
    const api = {
      node: el, type: el.tagName.toLowerCase(),
      fill: (v) => { if (typeof v === 'string') el.setAttribute('fill', v); return api; },
      stroke: () => api,
      attr: (k, v) => { if (v === undefined) return el.getAttribute(k); el.setAttribute(k, String(v)); return api; },
      addClass: (c) => { el.classList.add(c); return api; },
      removeClass: (c) => { el.classList.remove(c); return api; },
      remove: () => { el.remove(); return api; },
    };
    return api;
  };
  const make = (tag) => () => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); node.appendChild(el); return wrap(el); };
  return {
    _draw: {}, _mW: 7, _mH: 9, _activeLayer: '0',
    _layers: [{ id: '0', name: 'Layer 1', visible: true }, { id: '9', name: 'Hidden art', visible: false }],
    _sketchLayer: {
      node,
      polygon: (pts) => { const w = make('polygon')(); w.node.setAttribute('points', pts); return w; },
      path: (d) => { const w = make('path')(); w.node.setAttribute('d', d); return w; },
      rect: () => make('rect')(),
      group: make('g'),
      children: () => { const arr = [...node.children].map(wrap); return { toArray: () => arr, forEach: (f) => arr.forEach(f), map: (f) => arr.map(f) }; },
    },
  };
}
const RECT = [[0, 0, 7, 0], [7, 0, 7, 9], [7, 9, 0, 9], [0, 9, 0, 0]].map(([a, b, c, d]) => ({ type: 'line', p0: { x: a, y: b }, p1: { x: c, y: d } }));
function laidBoard(paint = { color: '#cfc6b4' }) {
  // the Height look (a saved board's; Fred 2026-10-15: a NEW board opens in Colour, pinned in brick-palette.test.js) --
  // the download's greys below are that look's
  P.brickSettings.lookMode = 'height';
  const ed = fakeEditor();
  const settings = { ...P.brickSettings, seed: 3, groutPaint: paint };
  runBricks(ed, settings, { primitives: RECT, bands: frameBandsOf(P.brickSettings) });
  repaintGrout(ed, settings);
  // art on the active layer and on a HIDDEN layer
  const r = ed._sketchLayer.rect(); r.attr('data-layer', '0').attr('x', 1).attr('y', 1).attr('width', 1).attr('height', 1).attr('fill', '#123456');
  const h = ed._sketchLayer.rect(); h.attr('data-layer', '9').attr('x', 2).attr('y', 2).attr('width', 1).attr('height', 1).attr('fill', '#654321');
  return ed;
}
const parse = (svg) => new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
// jsdom's XML parser does not bind attribute namespaces (namespaceURI null, measured): read the qualified name here;
// the live probe reads getAttributeNS(INKSCAPE_NS, ...) in Chrome, whose parser does
const label = (g) => g.getAttribute('inkscape:label');
const bbox = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; };

describe('declared: the styles and the groups', () => {
  it('grey is the default and the only style exposed; the set-colour style is gone; textured is declared, not built', () => {
    expect(SVG_BRICK_EXPORT.default).toBe('grey');
    expect(SVG_BRICK_EXPORT.exposed).toEqual(['grey']);
    expect(Object.keys(SVG_BRICK_EXPORT.styles).sort()).toEqual(['grey', 'outline', 'textured']);
    expect(() => svgDownloadGroups(fakeEditor(), 'textured')).toThrow(/not available/);
  });
  it('no brick set declares a face colour any more (grey only: nothing reads one)', () => {
    for (const s of BRICK_SETS) expect(s.faceColor).toBeUndefined();
  });
});

describe('a cutter imports it as drawn (seat D 2026-10-08: stdlib-XML cutter rules over live downloads, T1 / T18 / no frame, 7x9 + 9x12)', () => {
  it('real size in INCHES (a bare px width read at 72 dpi came in 1.33x too big); 1 viewBox unit = 1 in', async () => {
    const ed = laidBoard();
    const root = parse(await saveSvgDownload(ed));
    expect(root.getAttribute('width')).toBe(`${ed._mW}in`);
    expect(root.getAttribute('height')).toBe(`${ed._mH}in`);
    expect(root.getAttribute('viewBox')).toBe(`0 0 ${ed._mW} ${ed._mH}`);
  });
  it('every top group a named layer; every brick + grout path closed and non-degenerate; bricks flat greys, no stroke; grout even-odd; ids unique; nothing embedded', async () => {
    const svg = await saveSvgDownload(laidBoard());
    const root = parse(svg);
    const tops = [...root.children].filter((c) => c.tagName === 'g');
    for (const g of tops) { expect(g.getAttribute('inkscape:groupmode'), g.id).toBe('layer'); expect(g.getAttribute('inkscape:label'), g.id).toBeTruthy(); }
    const area = (pts) => Math.abs(pts.reduce((t, p, i) => { const q = pts[(i + 1) % pts.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    const paths = [...root.querySelectorAll('g[id^="bricks:"] path, g[id^="grout:"] path')];
    expect(paths.length).toBeGreaterThan(10);
    for (const p of paths) {
      const subs = p.getAttribute('d').split('M').filter(Boolean);
      for (const sub of subs) {
        expect(sub.trim().endsWith('Z'), `${p.id}: closed`).toBe(true);
        const pts = sub.replace(/Z/g, '').split('L').map((q) => q.split(',').map(Number));
        expect(pts.length, `${p.id}: points`).toBeGreaterThanOrEqual(3);
        expect(area(pts), `${p.id}: area`).toBeGreaterThan(1e-6);
      }
    }
    for (const p of root.querySelectorAll('g[id^="bricks:"] path')) {
      expect(p.getAttribute('fill'), p.id).toMatch(/^#([0-9a-f]{2})\1\1$/i);
      expect(p.getAttribute('stroke'), p.id).toBeNull();
    }
    for (const p of root.querySelectorAll('g[id^="grout:"] path')) expect(p.getAttribute('fill-rule')).toBe('evenodd');
    const ids = [...root.querySelectorAll('[id]')].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(svg).not.toMatch(/url\(#|<pattern|<image/);
  });
});

describe('the download: one file, named groups, flat bricks', () => {
  it('top-level groups stack as the Layers panel: each layer’s art, then its elements’ bricks + grout; each a named Inkscape layer', async () => {
    const ed = laidBoard();
    const root = parse(await saveSvgDownload(ed));
    expect(root.querySelector('parsererror')).toBeNull();
    const top = [...root.children].filter((c) => c.tagName === 'g');
    const rec = (k) => brickRecordNode(ed, k).getAttribute('data-brick-element');
    // roster bottom -> top: Layer 1, then the Wall and Frame kind layers (item 64); no frame template here. 'Hidden art' is
    // hidden by its eye: not in the download (owner 2026-12-24, "Hidden layers shouldn't be carved")
    expect(top.map((g) => g.id)).toEqual(['art:0', `bricks:${rec('wall')}`, `grout:${rec('wall')}`, `bricks:${rec('frame')}`, `grout:${rec('frame')}`]);
    expect(top.map(label)).toEqual(['Layer 1', 'Wall', 'Wall grout', FRAME_LABELS.brick, `${FRAME_LABELS.brick} grout`]);
    expect(SVG_EXPORT_GROUPS.map((g) => [g.id, g.place])).toEqual([['frame', 'bottom'], ['art', 'layer'], ['bricks', 'layer'], ['grout', 'layer']]);
    for (const g of top) expect(g.getAttribute('inkscape:groupmode')).toBe('layer');
    expect(root.getAttribute('xmlns:inkscape')).toBe(INKSCAPE_NS);
  });

  it('the user’s roster order wins: the Wall layer moved to the bottom puts its bricks under the art', async () => {
    const ed = laidBoard();
    const wall = ed._layers.find((l) => l.brickKind === 'wall');
    ed._layers = [wall, ...ed._layers.filter((l) => l !== wall)];
    const top = [...parse(await saveSvgDownload(ed)).children].filter((c) => c.tagName === 'g').map((g) => g.id);
    expect(top.indexOf(`bricks:${brickRecordNode(ed, 'wall').getAttribute('data-brick-element')}`)).toBeLessThan(top.indexOf('art:0'));
  });

  it('every laid brick is ONE path in its element’s group, neutral grey before any mask; ids kept and unique; no url(#...) anywhere', async () => {
    const ed = laidBoard();
    const svg = await saveSvgDownload(ed);
    expect(svg).not.toContain('url(#');
    const root = parse(svg);
    const laid = [...ed._sketchLayer.node.querySelectorAll('[data-brick="wall"], [data-brick="frame"]')];
    const paths = [...root.querySelectorAll('g[id^="bricks:"] path')];
    expect(paths).toHaveLength(laid.length);
    const ids = paths.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(paths.every((p) => p.getAttribute('fill') === NEUTRAL_BRICK_GREY)).toBe(true);
    const wallRec = brickRecordNode(ed, 'wall').getAttribute('data-brick-element');
    const wall0 = laid.find((n) => n.getAttribute('data-brick') === 'wall');
    expect(ids).toContain(`${wallRec}:${wall0.getAttribute('data-brick-id')}`);
  });

  it('each brick is the grey of its face height (its layer’s cached mask faces): higher = lighter; Carved flips the sign; a grout url never leaks', async () => {
    const ed = laidBoard();
    const walls = [...ed._sketchLayer.node.querySelectorAll('[data-brick="wall"]')];
    const key = (n) => `${n.getAttribute('data-brick-owner') || 'wall'}:${n.getAttribute('data-brick-id')}`;
    const faces = Object.fromEntries(walls.map((n, i) => [key(n), i === 0 ? 0.19 : 0.12]));
    const wallLayer = ed._layers.find((l) => l.brickKind === 'wall');
    wallLayer._brickMask = { faces };
    wallLayer._brickDepth = 0.125;
    for (const g of ed._sketchLayer.node.querySelectorAll('[data-brick="grout"]')) g.setAttribute('fill', 'url(#brick-height-grey-x)');
    const svg = await saveSvgDownload(ed);
    expect(svg).not.toContain('url(#');
    const fillOf = (n) => [...parse(svg).querySelectorAll('path')].find((p) => p.id === key(n)).getAttribute('fill');
    expect(fillOf(walls[0])).toBe(greyOfHeight(0.19));
    expect(fillOf(walls[1])).toBe(greyOfHeight(0.12));
    expect(parseInt(fillOf(walls[0]).slice(1, 3), 16)).toBeGreaterThan(parseInt(fillOf(walls[1]).slice(1, 3), 16));
    wallLayer._brickDepth = -0.125; // Carved: the face is cut DOWN
    expect([...parse(await saveSvgDownload(ed)).querySelectorAll('path')].find((p) => p.id === key(walls[0])).getAttribute('fill')).toBe(greyOfHeight(-0.19));
  });

  it('Edge is retired (Fred 2027-01-01): a saved paintInsetIn is ignored, the faces are the brick outlines and the grout node carries no inset', async () => {
    const ed = laidBoard({ color: '#cfc6b4', paintInsetIn: 0.03 });
    const root = parse(await saveSvgDownload(ed));
    const wall0 = ed._sketchLayer.node.querySelector('[data-brick="wall"]');
    const owner = wall0.getAttribute('data-brick-owner'), bid = wall0.getAttribute('data-brick-id');
    const path = [...root.querySelectorAll('path')].find((p) => p.id === `${owner}:${bid}`);
    const out = path.getAttribute('d').replace(/[MZ]/g, '').split('L').map((q) => q.split(',').map(Number));
    const src = wall0.getAttribute('points').trim().split(/\s+/).map((q) => q.split(',').map(Number));
    expect(bbox(out).w).toBeCloseTo(bbox(src).w, 3);
    expect(bbox(out).h).toBeCloseTo(bbox(src).h, 3);
    expect(ed._sketchLayer.node.querySelector('[data-brick="grout"]').hasAttribute('data-grout-inset')).toBe(false);
  });

  it('the palette has no grout Edge control', () => {
    const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
    expect(html).not.toContain('id="brickGroutEdge"');
  });

  it('grout: one group per element, the path `<element>:grout` with its colour; None = the grey of its joints (Fred: different greys for grout and brick)', async () => {
    const ed = laidBoard();
    const root = parse(await saveSvgDownload(ed));
    const grout = [...root.querySelectorAll('g[id^="grout:"] path')];
    expect(grout.map((p) => p.id).sort()).toEqual(['frame', 'wall'].map((k) => `${brickRecordNode(ed, k).getAttribute('data-brick-element')}:grout`).sort());
    expect(grout.every((p) => p.getAttribute('fill') === '#cfc6b4' && p.getAttribute('fill-rule') === 'evenodd')).toBe(true);
    const noneEd = laidBoard({ color: null });
    const groutFills = async () => [...parse(await saveSvgDownload(noneEd)).querySelectorAll('g[id^="grout:"] path')].map((p) => p.getAttribute('fill'));
    expect((await groutFills()).every((f) => f === NEUTRAL_GROUT_GREY)).toBe(true); // no mask yet: the ramp's low end
    for (const l of noneEd._layers) { l._brickMask = { faces: {}, jointIn: -0.05 }; l._brickDepth = 0.125; }
    expect((await groutFills()).every((f) => f === greyOfHeight(-0.05))).toBe(true); // a recess 0.05 in deep
    expect(greyLevel(-0.05)).toBeLessThan(greyLevel(HEIGHT_GREY_RAMP.neutralIn)); // darker than a plain brick
  });

  it('art: one group per layer holding art, a hidden one left out (owner 2026-12-24); no brick, no record in it', async () => {
    const root = parse(await saveSvgDownload(laidBoard()));
    const art = [...root.querySelectorAll('g[id^="art:"]')];
    expect(art.map(label)).toEqual(['Layer 1']);
    expect(art.flatMap((g) => [...g.querySelectorAll('rect')])).toHaveLength(1);
    expect(art.some((g) => g.querySelector('[data-brick-gen], [data-brick-record]'))).toBe(false);
  });
});

describe('the Colour look (seat A 2026-10-15, brick palettes: paint only)', () => {
  it('each brick path takes its role’s palette colour; the Height look keeps the greys', async () => {
    const { paletteOf } = await import('../bspline-frame-builder/b-spline-gen/html/core/bricks/palette.js');
    const ed = laidBoard();
    const fills = () => [...parse(`<svg xmlns="http://www.w3.org/2000/svg">${svgDownloadGroups(ed)}</svg>`)
      .querySelectorAll('g[id^="bricks:"] path')].map((p) => p.getAttribute('fill'));
    const grey = fills();
    const before = P.brickSettings.lookMode;
    try {
      P.brickSettings.lookMode = 'colour';
      const colour = fills();
      const field = new Set([paletteOf(P.brickSettings, 'wall').field, paletteOf(P.brickSettings, 'frame').field]);
      expect(colour.length).toBe(grey.length);
      expect(colour.every((f) => field.has(f) || Object.values(paletteOf(P.brickSettings, 'frame')).includes(f))).toBe(true);
      expect(colour.some((f) => grey.includes(f))).toBe(false);
    } finally {
      if (before === undefined) delete P.brickSettings.lookMode; else P.brickSettings.lookMode = before;
    }
    expect(fills()).toEqual(grey);
  });
});
