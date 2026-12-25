/**
 * Brick polish (the claude 72 audit, .evidence/brick-diag/brick-polish-sheet.png; Fred / advisor 2026-12-25): the REAL
 * palette body (no scripts), only the engine mocked. One describe per item.
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));

import { initBrickPanel, setWallPattern } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { runBricks } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { showToast } from '../bspline-frame-builder/b-spline-gen/html/core/toast.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const shown = (el) => !!el && el.style.display !== 'none';

beforeAll(() => {
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = null;
  setPaintScheduler((cb) => cb()); // a staged lay runs at once
  initBrickPanel();
});

/** A board whose Wall is on the canvas (its record + pieces); runBricks draws `n` wall bricks whose x positions follow
 *  the seed only when `seeded` (a fieldstone-like layout) -- a bond wall lays the same bricks for any seed. */
function boardWithWall({ seeded }) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const rec = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  rec.setAttribute('data-brick-record', 'wall-full');
  node.appendChild(rec);
  window.svgEditor = { setMode: () => {}, _layers: [{ id: 'b', name: 'Bricks', holdsBricks: true }], _sketchLayer: { node } };
  runBricks.mockImplementation((ed, s) => {
    ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"]').forEach((n) => n.remove());
    for (let i = 0; i < 4; i++) {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      const x = i + (seeded ? (s.seed % 97) / 100 : 0);
      el.setAttribute('data-brick-gen', '1'); el.setAttribute('data-brick', 'wall');
      el.setAttribute('points', `${x},0 ${x + 0.8},0 ${x + 0.8},0.3 ${x},0.3`);
      ed._sketchLayer.node.appendChild(el);
    }
    return { wallCount: 4, frameCount: 0 };
  });
  runBricks(window.svgEditor, P.brickSettings); // what is on the board before Generate
}

describe('item 1: Wall Pattern None says the wall is off', () => {
  it('the editor Wall section and the sidebar Bricks card show the note while the pattern is None, and only then', () => {
    setWallPattern('stretcher');
    expect(shown($('brickWallOffNote'))).toBe(false);
    expect($('brickLayWarnings').textContent).not.toMatch(/Wall is off/);
    setWallPattern('none');
    expect(shown($('brickWallOffNote'))).toBe(true);
    expect($('brickWallOffNote').textContent).toBe('Wall is off (Pattern: None) \u2014 pick a pattern to lay it.');
    expect(shown($('brickLayWarnings'))).toBe(true); // the sidebar Bricks card's note (#brickPanelBody)
    expect($('brickLayWarnings').textContent).toContain('Wall is off (Pattern: None)');
    expect($('brickLayWarnings').closest('#brickPanelBody')).not.toBeNull();
    expect($('brickWallOffNote').closest('#brickWallSection')).not.toBeNull();
    // detection only: the wall's controls stay usable
    expect($('brickPattern_stretcher').disabled).toBe(false);
    setWallPattern('stretcher');
    expect(shown($('brickWallOffNote'))).toBe(false);
    expect(shown($('brickLayWarnings'))).toBe(false);
  });
  it('a board loaded with Pattern None says it without any lay', () => {
    P.brickSettings.pattern = 'none';
    document.dispatchEvent(new CustomEvent('brickSettingsRestored')); // a restored board: the panel re-syncs, no lay
    expect(shown($('brickWallOffNote'))).toBe(true);
    P.brickSettings.pattern = 'stretcher';
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect(shown($('brickWallOffNote'))).toBe(false);
  });
});

describe('item 5: Generate on a pattern that lays the same says so', () => {
  const SAME = 'This pattern lays the same every time \u2014 nothing to re-roll.';
  it('a bond wall: Generate re-lays identical bricks -> a short note; Generate itself stays', () => {
    boardWithWall({ seeded: false });
    showToast.mockClear();
    $('brickGenerate').click();
    expect(runBricks).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(SAME, 'info');
    expect($('brickGenerate').disabled).toBe(false);
    window.svgEditor = null;
  });
  it('a seeded layout: Generate changes the bricks -> no note; an ordinary re-lay (a setting change) never says it', () => {
    boardWithWall({ seeded: true });
    showToast.mockClear();
    const before = P.brickSettings.seed;
    $('brickGenerate').click();
    expect(P.brickSettings.seed % 97).not.toBe(before % 97); // (the seeded board really changed)
    expect(showToast).not.toHaveBeenCalledWith(SAME, expect.anything());
    boardWithWall({ seeded: false });
    showToast.mockClear();
    setWallPattern('stack'); // a re-lay that is not a Generate
    expect(runBricks).toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalledWith(SAME, expect.anything());
    setWallPattern('stretcher');
    window.svgEditor = null;
  });
});

describe('items 7 + 8: the Brush bar', () => {
  it('item 7: a greyed Orientation says why ON the row (touch users never see the tooltip); gone on Continuous', () => {
    $('brickBtnProfileStripped').click(); // the Striped profile: Orientation does nothing
    expect($('brickBtnOrientationStretcher').disabled).toBe(true);
    const note = $('brickBrushOrientationNote');
    expect(note.closest('#brickBrushOrientationRow')).not.toBeNull();
    expect(shown(note)).toBe(true);
    expect(note.textContent).toBe('Continuous profile only');
    $('brickBtnProfileContinuous').click();
    expect($('brickBtnOrientationStretcher').disabled).toBe(false);
    expect(shown(note)).toBe(false);
    $('brickBtnProfileStripped').click();
  });
  it('item 8: "Striped" (the code value stays "bricks"), and no repeated "Brush:" prefix in the bar rows', () => {
    expect($('brickBtnProfileStripped').textContent.trim()).toBe('Striped');
    $('brickBtnProfileStripped').click();
    expect(P.brickSettings.profile).toBe('bricks');
    for (const id of ['brickBrushProfileRow', 'brickBrushOrientationRow', 'brickBrushPresetRow']) {
      expect($(id).querySelector('.cad-label').textContent, id).not.toMatch(/Brush:/);
    }
    expect([...document.querySelectorAll('#brickBrushSection .cad-label')].map((l) => l.textContent)).not.toContain('Stripped');
  });
});

describe('items 9 + 10: the accent rows', () => {
  const restore = () => document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
  it('item 9: "Pick bricks" (not "Click bricks"), shown only while the Wall\'s Accent relief is Custom', () => {
    const pick = $('brickAccentClick');
    expect(pick.textContent.trim()).toBe('Pick bricks');
    P.brickSettings.accent = { preset: 'none', levelIn: 0.0625, clicks: [] };
    restore();
    expect(shown(pick)).toBe(false); // Accent None: nothing to pick
    P.brickSettings.accent = { preset: 'custom', levelIn: 0.0625, clicks: [] };
    restore();
    expect(shown(pick)).toBe(true); // Custom (picked bricks)
    P.brickSettings.accent = { preset: 'tile', levelIn: 0.0625, clicks: [], tile: { rows: 2, cols: 2, cells: [[0, 1], [1, 0]], unit: 1, base: 'stretcher' } };
    restore();
    expect(shown(pick)).toBe(true); // Custom (the builder's tile)
    P.brickSettings.accent = { preset: 'none', levelIn: 0.0625, clicks: [] };
    restore();
    expect(shown(pick)).toBe(false);
  });
  it('item 10: the Brush\'s Accent row = the Pattern row\'s picker: a drawn None tile + its name, no bare "Click" / "None None"', () => {
    P.brickSettings.brushAccent = { preset: 'none', levelIn: 0.0625, clicks: [] };
    restore();
    const row = $('brickBrushAccentRow');
    const chip = $('brickAccentTrigger_brush');
    expect(chip.querySelector('svg')).not.toBeNull(); // the None tile drawn (the Wall's plain wall icon), not the word
    expect($('brickAccentTriggerName_brush').textContent).toBe('None');
    expect(row.textContent).not.toMatch(/Accent/); // the section title says it ('Accent relief')
    expect($('brickAccentClick_brush').textContent).toBe('Pick bricks');
    expect($('brickAccentTriggerWrap_brush').style.flex).toBe('1 1 100%'); // chip + name on one line
    // a Frame band's row keeps its word (it sits beside the band's pattern picker)
    const band = document.querySelector('[data-accent-for="band0"]');
    if (band) expect(band.textContent).toMatch(/Accent/);
  });
});

// Fred 2026-12-25, verbatim: "These fields are redundant, keep one with steppers"
describe('item 11: Brick size is ONE stepper (no dropdown, no slider) in the editor and the sidebar card', () => {
  const controls = (el) => [...el.querySelectorAll('input, select')].map((c) => (c.tagName === 'SELECT' ? 'select' : c.type));
  it('editor Size & joint: only the number box (the stepper wraps it); sidebar quick row: only the number box', () => {
    expect(controls($('brickSizeBlock'))).toEqual(['number']);
    expect($('brickSize').closest('.cad-stepper')).not.toBeNull();
    expect(controls($('brickQuickRow_size'))).toEqual(['number']);
    expect($('brickSizeSelect')).toBeNull();
    expect($('brickSizeSlider')).toBeNull();
    expect($('brickQuickSelect_size')).toBeNull();
    // the stepper's range / step, unchanged
    for (const id of ['brickSize', 'brickQuickSize']) expect([$(id).min, $(id).max, $(id).step], id).toEqual(['0.375', '8', '0.025']);
  });
});

describe('item 12: the Set rows and the quick Wall-pattern tooltip', () => {
  it('"Red brick" / "Grey brick" in sentence case, in the app\'s segmented toggle (editor Set row + sidebar quick Set)', () => {
    const labels = (root) => [...root.querySelectorAll('button')].map((b) => b.textContent.trim());
    expect(labels($('brickSetRow'))).toContain('Red brick');
    expect(labels($('brickSetRow'))).toContain('Grey brick');
    expect(labels($('brickQuickRow_set'))).toEqual(expect.arrayContaining(['Red brick', 'Grey brick']));
    expect(document.body.textContent).not.toContain('Red Brick');
    expect($('brickSetRow').classList.contains('relief-toggle')).toBe(true);
    for (const b of $('brickSetRow').querySelectorAll('button')) expect(b.className).toMatch(/\brelief-toggle-btn\b/);
    const quick = $('brickQuickRow_set').querySelector('.relief-toggle');
    expect(quick).not.toBeNull();
    for (const b of quick.querySelectorAll('button')) expect(b.className).toMatch(/\brelief-toggle-btn\b/);
  });
  it('the sidebar quick Wall-pattern chip\'s tooltip follows the real value after the greying lifts (no stale "Stretcher")', () => {
    const chip = () => $('brickQuickRow_pattern').querySelector('.icon-select-button');
    const savedSvg = P.editorSvg;
    P.editorSvg = '';
    setWallPattern('stretcher');
    document.dispatchEvent(new CustomEvent('brickSettingsRestored')); // no bricks laid: the quick rows are greyed (the reason as tooltip)
    expect(chip().disabled).toBe(true);
    setWallPattern('none'); // the chip now names None
    P.editorSvg = '<g data-brick="wall" data-brick-gen="1"></g>'; // bricks laid: the greying lifts
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect(chip().disabled).toBe(false);
    expect(chip().title).toBe('Wall pattern: None');
    P.editorSvg = savedSvg;
    setWallPattern('stretcher');
  });
});
