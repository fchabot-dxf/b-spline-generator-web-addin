/**
 * core/device-settings.js: the Settings panel's per-device switches are DECLARED ONCE and painted by ONE renderer --
 * Haptic feedback, Job timeline and the new "Send centrelines to Fusion" (Fred 2026-10-20: "I never use centerlines").
 * Storage keys and defaults are PINNED: a device that saved either before keeps its value. Send side
 * (main/export-flow.js _fusionLayerPlainSvg): a layer that earns a [constrained] sketch no longer also sends its leftover
 * plain art unless the switch is ON (default OFF).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  DEVICE_SETTINGS, readDeviceSetting, writeDeviceSetting, renderDeviceSettings, isSendCentrelinesEnabled,
} from '../bspline-frame-builder/b-spline-gen/html/core/device-settings.js';
import { isHapticEnabled, setHapticEnabled } from '../bspline-frame-builder/b-spline-gen/html/core/haptics.js';
import { isJobTimelineEnabled, setJobTimelineEnabled } from '../bspline-frame-builder/b-spline-gen/html/core/job-timeline-enabled.js';
import { _fusionLayerPlainSvg } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { SETTINGS_TABS, mountSettingsTabs, rowShown } from '../bspline-frame-builder/b-spline-gen/html/main/settings-tabs.js';

const PALETTE = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const HEADER = readFileSync('bspline-frame-builder/b-spline-gen/html/main/header-controls.js', 'utf8');
const BODY = PALETTE.slice(PALETTE.indexOf('<body'), PALETTE.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const MODAL = BODY.slice(BODY.indexOf('<div id="settings-panel-overlay"'), BODY.indexOf('<!-- SVG Editor Modal'));

beforeEach(() => { localStorage.clear(); document.body.className = ''; });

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
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('private mode'); });
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('private mode'); });
    writeDeviceSetting('sendCentrelines', true);
    expect(readDeviceSetting('sendCentrelines')).toBe(true);
    set.mockRestore(); get.mockRestore();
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

describe('ONE renderer paints every declared row into its shell in the real Settings modal', () => {
  const paint = (opts) => { document.body.innerHTML = MODAL; renderDeviceSettings(document, opts); };
  it('each shell in the palette holds one checkbox-first flex label with the declared label', () => {
    window.matchMedia = () => ({ matches: false });
    paint();
    for (const s of DEVICE_SETTINGS) {
      const box = document.getElementById(s.id);
      expect(box, s.id).not.toBeNull();
      expect(box.parentElement.firstElementChild).toBe(box);
      expect(box.parentElement.getAttribute('style')).toBe('display:flex; align-items:center; gap:8px;');
      expect(box.parentElement.querySelector('span').textContent).toBe(s.label);
      expect(box.closest('.cad-panel-section').dataset.deviceSetting).toBe(s.id);
    }
    expect(document.getElementById('sendCentrelines').parentElement.title).toMatch(/This device only; your project is not changed/);
  });
  it('the checkboxes mirror the stored value, write on change, and a named handler runs for its row only', () => {
    localStorage.setItem('bspline.sendCentrelines', '1');
    const handler = vi.fn();
    paint({ onChange: { jobTimelineEnabled: handler } });
    expect(document.getElementById('sendCentrelines').checked).toBe(true);
    const jt = document.getElementById('jobTimelineEnabled');
    jt.checked = true; jt.dispatchEvent(new Event('change'));
    expect(localStorage.getItem('bspline.jobTimeline.enabled')).toBe('1');
    expect(handler).toHaveBeenCalledWith(true);
    const sc = document.getElementById('sendCentrelines');
    sc.checked = false; sc.dispatchEvent(new Event('change'));
    expect(localStorage.getItem('bspline.sendCentrelines')).toBe('0');
    expect(handler).toHaveBeenCalledTimes(1);
  });
  it('the new row sits in the Fusion tab of the Settings modal', () => {
    expect(SETTINGS_TABS.find((t) => t.id === 'fusion').rows).toContain('settingsSendCentrelinesRow');
    paint();
    mountSettingsTabs(document);
    expect(document.getElementById('sendCentrelines').closest('[data-settings-pane]').dataset.settingsPane).toBe('fusion');
  });
  it('the row is Fusion-mode only: shown in Fusion mode, hidden on the website', () => {
    paint();
    const row = document.getElementById('settingsSendCentrelinesRow');
    expect(row.classList.contains('fusion-only')).toBe(true);
    expect(rowShown(row, false)).toBe(false);
    expect(rowShown(row, true)).toBe(true);
  });
  it('header-controls renders the table once; no hand-written switch wiring is left', () => {
    expect(HEADER).toMatch(/renderDeviceSettings\(document, \{ onChange: \{ jobTimelineEnabled: \(\) => renderJobStrips\(\) \} \}\)/);
    expect(HEADER).not.toMatch(/getElementById\('(hapticEnabled|jobTimelineEnabled)'\)/);
    expect(PALETTE).not.toMatch(/<input type="checkbox" id="(hapticEnabled|jobTimelineEnabled|sendCentrelines)"/);
  });
});

describe('Send: a layer with a [constrained] sketch sends its leftover plain art only when the switch is ON', () => {
  // a MIXED layer as the editor holds it: one lattice-owned rail (data-lattice-gen) + one detached piece
  const editor = () => ({
    _draw: {}, _mW: 7, _mH: 9, _activeLayer: null, _layers: [{ id: '0', fusionGeometry: 'centerline' }],
    _sketchLayer: { node: { innerHTML:
      '<line data-layer="0" data-lattice-gen="lat1" x1="0" y1="0" x2="1" y2="0" stroke-width="0.1"/>'
      + '<line data-layer="0" data-lattice="tie" x1="2" y1="0" x2="2" y2="1" stroke-width="0.1"/>' } },
  });
  const layer = { id: '0', svg: '<svg/>' };
  const manifest = { kind: 'ties' };

  it('OFF (the default): the layer sends NO plain svg beside its manifest', async () => {
    const r = await _fusionLayerPlainSvg(editor(), layer, manifest);
    expect(r).toEqual({ svg: '', declined: 0, declinedKinds: [] });
    expect(await _fusionLayerPlainSvg(editor(), layer, manifest, false)).toEqual(r);
  });
  it('ON: as before -- the leftover (the detached tie) goes out', async () => {
    const r = await _fusionLayerPlainSvg(editor(), layer, manifest, true);
    expect(r.svg).toContain('x1="2"');
  });
  it('a layer WITHOUT a manifest (a plain art layer) sends its art whatever the switch says', async () => {
    const off = await _fusionLayerPlainSvg(editor(), layer, null, false);
    const on = await _fusionLayerPlainSvg(editor(), layer, null, true);
    expect(off.svg).toBeTruthy();
    expect(off).toEqual(on);
  });
  it('the real send path asks the device setting (default OFF)', () => {
    const src = readFileSync('bspline-frame-builder/b-spline-gen/html/main/export-flow.js', 'utf8');
    expect(src).toMatch(/_fusionLayerPlainSvg\(editor, l, manifests\[i\], isSendCentrelinesEnabled\(\)\)/);
  });
});

describe('a saved project does not carry the setting', () => {
  it('no device-settings key or id appears in the project serialisation', () => {
    const files = ['core/state.js', 'core/project-io.js'].map((f) => { try { return readFileSync(`bspline-frame-builder/b-spline-gen/html/${f}`, 'utf8'); } catch (_) { return ''; } });
    for (const s of DEVICE_SETTINGS) for (const f of files) { expect(f).not.toContain(s.key); expect(f).not.toContain(`'${s.id}'`); }
  });
});
