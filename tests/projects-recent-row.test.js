/**
 * Fred 2026-12-26: the floating "saved N min ago on another device" notice is gone; the Projects modal's FIRST row is
 * the newest save (any device) -- name, device icon, "saved N min ago on <device>", Load, and Load & Send in Fusion.
 * Real module, the real list shape ({ names, items:[{ name, savedAt }] }), fetch stubbed.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bindProjectManager } from '../bspline-frame-builder/b-spline-gen/html/main/cloud-project-manager.js';
import { setIsFusionMode } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const API = 'https://w.test';
const NOW = 10_000_000_000;
let items;
const modalHtml = `<button id="btnQuickSave"></button><button id="btnOpenProjectManager"></button>
  <div id="projectManagerModal" style="display:none"><div id="fmToolbarActions"></div><div id="fmSelbarActions"></div>
  <div id="fmBreadcrumb"></div><div id="fmSelbarInfo"></div><div id="fmProjectList"></div><span id="fmProjectStatus"></span></div>`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
  vi.setSystemTime(NOW);
  document.body.innerHTML = modalHtml;
  localStorage.clear();
  window.BSPLINE_PRESETS_API_URL = API;
  items = [
    { name: 'Old one', savedAt: NOW - 5 * 86400000 },
    { name: 'Maman 4x6', savedAt: NOW - 22 * 60000 },
    { name: 'cam-profile::x', savedAt: NOW - 60000 },
  ];
  globalThis.fetch = vi.fn(async (url) => {
    if (String(url).startsWith(`${API}/projects?`)) return new Response(JSON.stringify({ names: items.map((i) => i.name), items }), { status: 200 });
    return new Response('{}', { status: 404 });
  });
});
afterEach(() => { vi.useRealTimers(); setIsFusionMode(false); delete window.BSPLINE_PRESETS_API_URL; });

async function openPanel() {
  bindProjectManager({});
  document.getElementById('btnOpenProjectManager').click();
  await vi.advanceTimersByTimeAsync(200);
  return document.getElementById('fmProjectList');
}

describe('the newest save: no floating notice, the Projects modal opens with it', () => {
  it('no notice appears after a newer remote save (boot + 3 s)', async () => {
    bindProjectManager({});
    await vi.advanceTimersByTimeAsync(3000);
    expect(document.getElementById('continueBanner')).toBeNull();
    expect(document.body.textContent).not.toContain('on another device');
  });

  it('the modal\'s first child is the Recent row: name, "saved 22 min ago on another device", Load', async () => {
    const list = await openPanel();
    const row = list.firstElementChild;
    expect(row.classList.contains('pm-recent')).toBe(true);
    expect(row.dataset.recent).toBe('Maman 4x6');
    expect(row.textContent).toContain('Maman 4x6');
    expect(row.textContent).toContain('saved 22 min ago on another device');
    expect([...row.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Load']);
    expect(list.querySelector('.pm-tile-grid')).not.toBeNull(); // the usual list follows
    expect(row.nextElementSibling.classList.contains('pm-tile-grid')).toBe(true);
  });

  it('Fusion palette: Load & Send beside Load', async () => {
    setIsFusionMode(true);
    const row = (await openPanel()).firstElementChild;
    expect([...row.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Load', 'Load & Send']);
  });

  it('the open project, already saved from this device: still first, marked "open"', async () => {
    localStorage.setItem('bspline.pm.knownSavedAt', JSON.stringify({ 'Maman 4x6': NOW - 22 * 60000 }));
    localStorage.setItem('splineGenProjectMgrCurrentFile', 'Maman 4x6');
    const row = (await openPanel()).firstElementChild;
    expect(row.dataset.recent).toBe('Maman 4x6');
    expect(row.querySelector('.pm-recent-open')?.textContent).toBe('open');
    expect(row.textContent).not.toContain('another device');
  });
});
