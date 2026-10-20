/**
 * FRED APPROVED THE LAYOUT CHANGE (2026-10-20): the checkbox sits NEXT TO its label on one line, for ALL THREE rows
 * (Haptic feedback and Job timeline used to show the checkbox above a centred label); changed once, in the renderer. Their
 * storage keys, defaults and behaviour are unchanged and pinned below.
 *
 * core/device-settings.js (Fred 2026-10-20: "the new row is not the same style as the other right above"): the Settings
 * panel's per-device switches are DECLARED ONCE and painted by ONE renderer -- Haptic feedback, Job timeline and the new
 * "Send centrelines to Fusion". Their storage keys and defaults are PINNED here: a device that saved either before
 * keeps its value. The Send side (main/export-flow.js _fusionLayerPlainSvg): a lattice layer that earns a [constrained]
 * sketch no longer also sends its leftover plain art unless the switch is ON (default OFF).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  DEVICE_SETTINGS, readDeviceSetting, writeDeviceSetting, renderDeviceSettings, isSendCentrelinesEnabled,
} from '../bspline-frame-builder/b-spline-gen/html/core/device-settings.js';
import { isHapticEnabled, setHapticEnabled } from '../bspline-frame-builder/b-spline-gen/html/core/haptics.js';
import { isJobTimelineEnabled, setJobTimelineEnabled } from '../bspline-frame-builder/b-spline-gen/html/core/job-timeline-enabled.js';
import { _fusionLayerPlainSvg } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';

const PALETTE = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const HEADER = readFileSync('bspline-frame-builder/b-spline-gen/html/main/header-controls.js', 'utf8');

beforeEach(() => localStorage.clear());

describe('the declared table: ids, keys and defaults are pinned', () => {
  it('three rows, in this order, with the storage keys the devices already hold', () => {
    expect(DEVICE_SETTINGS.map((s) => [s.id, s.key, s.label])).toEqual([
      ['hapticEnabled', 'bspline.editor.hapticEnabled', 'Haptic feedback'],
      ['jobTimelineEnabled', 'bspline.jobTimeline.enabled', 'Job timeline'],
      ['sendCentrelines', 'bspline.sendCentrelines', 'Send centrelines to Fusion'],
    ]);
  });
  it('defaults: job timeline OFF, send centrelines OFF, haptics ON only on a touch device', () => {
    expect(readDeviceSetting('jobTimelineEnabled')).toBe(false);
    expect(readDeviceSetting('sendCentrelines')).toBe(false);
    window.matchMedia = (q) => ({ matches: q === '(pointer: coarse)' });
    expect(readDeviceSetting('hapticEnabled')).toBe(true);
    window.matchMedia = () => ({ matches: false });
    expect(readDeviceSetting('hapticEnabled')).toBe(false);
  });
  it('a stored value wins over the default and is written as 1 / 0 (the format already on devices)', () => {
    writeDeviceSetting('jobTimelineEnabled', true);
    expect(localStorage.getItem('bspline.jobTimeline.enabled')).toBe('1');
    writeDeviceSetting('jobTimelineEnabled', false);
    expect(localStorage.getItem('bspline.jobTimeline.enabled')).toBe('0');
    localStorage.setItem('bspline.editor.hapticEnabled', '1');
    window.matchMedia = () => ({ matches: false });
    expect(readDeviceSetting('hapticEnabled')).toBe(true);
  });
  it('storage unavailable: the in-memory value still works this session', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('private mode'); });
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('private mode'); });
    writeDeviceSetting('sendCentrelines', true);
    expect(readDeviceSetting('sendCentrelines')).toBe(true);
    spy.mockRestore(); get.mockRestore();
    writeDeviceSetting('sendCentrelines', false);
  });
  it('the old exports keep working as thin readers of the table', () => {
    setJobTimelineEnabled(true);
    expect(isJobTimelineEnabled()).toBe(true);
    expect(localStorage.getItem('bspline.jobTimeline.enabled')).toBe('1');
    setHapticEnabled(false);
    expect(isHapticEnabled()).toBe(false);
    expect(localStorage.getItem('bspline.editor.hapticEnabled')).toBe('0');
    expect(isSendCentrelinesEnabled()).toBe(false);
  });
});

describe('ONE renderer: every row has exactly the markup the hand-written Haptic / Job timeline rows had', () => {
  const paint = (opts) => { const c = document.createElement('div'); renderDeviceSettings(c, opts); return c; };
  const STYLE = 'display:flex; align-items:center; gap:8px; min-height:32px; cursor:pointer;';
  const ROW = (id, label) => `<div class="cad-panel-section"><label class="cad-label cad-label-inline" style="${STYLE}"><input type="checkbox" id="${id}"><span>${label}</span></label></div>`;
  it('Haptic feedback and Job timeline: the NEW one-line markup, identical apart from id and label', () => {
    window.matchMedia = () => ({ matches: false });
    const rows = [...paint().children].map((r) => r.outerHTML);
    expect(rows[0]).toBe(ROW('hapticEnabled', 'Haptic feedback'));
    expect(rows[1]).toBe(ROW('jobTimelineEnabled', 'Job timeline'));
  });
  it('the new row is the same markup too, plus only a tooltip on the label (no paragraph, no extra block)', () => {
    const row = paint().children[2];
    expect(row.className).toBe('cad-panel-section');
    expect(row.children.length).toBe(1);
    const label = row.firstElementChild;
    expect(label.className).toBe('cad-label cad-label-inline');
    expect(label.getAttribute('style')).toBe(STYLE);
    expect([...label.children].map((c) => c.tagName)).toEqual(['INPUT', 'SPAN']);
    expect(label.querySelector('span').textContent).toBe('Send centrelines to Fusion');
    expect(label.title).toMatch(/only that sketch/);
    expect(label.title).toMatch(/This device only; your project is not changed/);
    expect(row.outerHTML.replace(/ title="[^"]*"/, '')).toBe(ROW('sendCentrelines', 'Send centrelines to Fusion'));
  });
  it('the checkboxes mirror the stored value, write on change, and a named handler runs for its row only', () => {
    localStorage.setItem('bspline.sendCentrelines', '1');
    const handler = vi.fn();
    const c = paint({ onChange: { jobTimelineEnabled: handler } });
    expect(c.querySelector('#sendCentrelines').checked).toBe(true);
    const jt = c.querySelector('#jobTimelineEnabled');
    jt.checked = true; jt.dispatchEvent(new Event('change'));
    expect(localStorage.getItem('bspline.jobTimeline.enabled')).toBe('1');
    expect(handler).toHaveBeenCalledWith(true);
    const sc = c.querySelector('#sendCentrelines');
    sc.checked = false; sc.dispatchEvent(new Event('change'));
    expect(localStorage.getItem('bspline.sendCentrelines')).toBe('0');
    expect(handler).toHaveBeenCalledTimes(1);
  });
});

describe('the palette and the header controls use the table, not hand-written rows', () => {
  it('the Settings panel holds one #deviceSettings container and no hand-written switch rows', () => {
    expect(PALETTE).toContain('<div id="deviceSettings"></div>');
    expect(PALETTE).not.toMatch(/<input type="checkbox" id="(hapticEnabled|jobTimelineEnabled|sendCentrelines)"/);
  });
  it('header-controls renders it once and the Job timeline strip re-renders on its change', () => {
    expect(HEADER).toMatch(/renderDeviceSettings\(deviceSettings, \{ onChange: \{ jobTimelineEnabled: \(\) => renderJobStrips\(\) \} \}\)/);
    expect(HEADER).not.toMatch(/getElementById\('(hapticEnabled|jobTimelineEnabled)'\)/);
  });
});

describe('Send: a layer with a [constrained] sketch sends its leftover plain art only when the switch is ON', () => {
  // a MIXED layer exactly as the editor holds it: one lattice-owned rail (data-lattice-gen) + one hand-drawn / detached piece
  const editor = () => ({
    _draw: {}, _mW: 7, _mH: 9, _activeLayer: null, _layers: [{ id: '0', fusionGeometry: 'centerline' }],
    _sketchLayer: { node: { innerHTML:
      '<line data-layer="0" data-lattice-gen="lat1" x1="0" y1="0" x2="1" y2="0" stroke-width="0.1"/>'
      + '<line data-layer="0" data-lattice="tie" x1="2" y1="0" x2="2" y2="1" stroke-width="0.1"/>' } },
  });
  const layer = { id: '0', svg: '<svg/>' };
  const manifest = { kind: 'ties' };
  const pattern = { shape: { source: 'generated' }, extent: {}, boundary: {} };

  it('OFF (the default): the layer sends NO plain svg beside its manifest', async () => {
    const r = await _fusionLayerPlainSvg(editor(), layer, manifest, { pattern }, false);
    expect(r).toEqual({ svg: '', declined: 0, declinedKinds: [] });
  });
  it('ON: as before this change -- the leftover (the detached tie) goes out, the owned rail stays out', async () => {
    const r = await _fusionLayerPlainSvg(editor(), layer, manifest, { pattern }, true);
    expect(r.svg).toContain('x1="2"');
    expect(r.svg).not.toContain('data-lattice-gen');
  });
  it('a layer WITHOUT a manifest (a plain art layer, L5) sends its art whatever the switch says', async () => {
    const off = await _fusionLayerPlainSvg(editor(), layer, null, undefined, false);
    const on = await _fusionLayerPlainSvg(editor(), layer, null, undefined, true);
    expect(off.svg).toBeTruthy();
    expect(off).toEqual(on);
    expect(off.svg).toContain('data-lattice-gen');          // untouched: nothing is stripped without a manifest
  });
});

describe('a saved project does not carry the setting', () => {
  it('no device-settings key or id appears in the project serialisation (core/state.js / project files)', () => {
    const files = ['core/state.js', 'core/project-io.js'].map((f) => { try { return readFileSync(`bspline-frame-builder/b-spline-gen/html/${f}`, 'utf8'); } catch (_) { return ''; } });
    for (const s of DEVICE_SETTINGS) for (const f of files) { expect(f).not.toContain(s.key); expect(f).not.toContain(`'${s.id}'`); }
  });
});
