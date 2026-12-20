/**
 * Get Fusion edits (Fred 2026-12-20): ONE label, and the three buttons greyed together when the add-in says there is
 * nothing to get. Unknown (no reply yet, an old add-in) = enabled. Asks are debounced.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PULL_BUTTON, PULL_BUTTON_IDS, PULL_ASK_DEBOUNCE_MS, onPullAvailability, requestPullAvailability, initPullAvailability, resetPullAvailability, applyPullAvailability } from '../bspline-frame-builder/b-spline-gen/html/main/pull-availability.js';
import { PM_TOOLBAR, renderPmToolbar } from '../bspline-frame-builder/b-spline-gen/html/main/pm-toolbar.js';
import { setIsFusionMode, P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');

function mount() {
  document.body.innerHTML = `
    <button id="btnPullFromFusion"><span class="ui-icon" data-ui-icon="sync"></span></button>
    <button id="btnMainLayersPullFusion"><span data-pull-label>x</span> 🔄</button>
    <div id="fmToolbarActions"></div>`;
  renderPmToolbar(document.getElementById('fmToolbarActions'), 'top');
}
const btns = () => PULL_BUTTON_IDS.map((id) => document.getElementById(id));
const reply = (o) => onPullAvailability(JSON.stringify(o));

beforeEach(() => { vi.useFakeTimers(); resetPullAvailability(); mount(); });
afterEach(() => { vi.useRealTimers(); delete globalThis.adsk; setIsFusionMode(false); });

describe('the label is declared once', () => {
  it('all three buttons read it, and the static page text matches the constant', () => {
    initPullAvailability();
    expect(PULL_BUTTON.label).toBe('Get Fusion edits');
    expect(PM_TOOLBAR.find((b) => b.id === 'fmBtnPullFromFusion').label).toBe(PULL_BUTTON.label);
    const header = document.getElementById('btnPullFromFusion'); // icon-only (Fred): the name is aria-label + title
    expect(header.getAttribute('aria-label')).toBe(PULL_BUTTON.label);
    expect(header.textContent.trim()).toBe(''); // the icon is an svg (core/icons.js UI_ICONS sync), no ligature word
    expect(document.getElementById('btnMainLayersPullFusion').textContent).toContain(PULL_BUTTON.label);
    expect(document.getElementById('fmBtnPullFromFusion').textContent).toContain(PULL_BUTTON.label);
    for (const b of btns()) expect(b.title).toBe(PULL_BUTTON.title);
    expect(HTML).toContain(`data-pull-label>${PULL_BUTTON.label}<`);
    expect(HTML).toMatch(/id="btnPullFromFusion"[^>]*>\s*<span class="ui-icon"[^>]*data-ui-icon="sync"><\/span>/);
    expect(HTML).not.toContain('Pull Fusion 🔄');
  });
});

describe('availability on the three buttons', () => {
  it('unknown (no reply yet) is enabled', () => {
    applyPullAvailability();
    for (const b of btns()) expect(b.disabled).toBe(false);
  });
  it.each([
    ['no_sketch', 'Nothing to get: no sketch for this board in the open Fusion design (Send it, or draw one)'],
    ['unchanged', 'Nothing to get: nothing changed in Fusion since your last Send'],
    ['no_design', 'Nothing to get: no Fusion design is open'],
  ])('available:false (%s) disables all three and puts the reason in the title', (reason, title) => {
    reply({ available: false, reason, sketchName: null, scope: 'root' });
    for (const b of btns()) { expect(b.disabled).toBe(true); expect(b.title).toBe(title); }
  });
  it('a later available:true enables them again with the normal title', () => {
    reply({ available: false, reason: 'no_sketch' });
    reply({ available: true, sketchName: 'Lattice A', reason: null, scope: 'board' });
    for (const b of btns()) { expect(b.disabled).toBe(false); expect(b.title).toBe(PULL_BUTTON.title); }
  });
  it('a reply of a wrong shape changes nothing', () => {
    onPullAvailability('not json'); onPullAvailability('{}');
    for (const b of btns()) expect(b.disabled).toBe(false);
  });
  it('the Projects twin rendered AFTER a reply starts greyed', () => {
    reply({ available: false, reason: 'no_design' });
    document.getElementById('fmToolbarActions').innerHTML = '';
    renderPmToolbar(document.getElementById('fmToolbarActions'), 'top');
    expect(document.getElementById('fmBtnPullFromFusion').disabled).toBe(true);
  });
});

describe('asking the add-in', () => {
  it('a burst of focus events asks once, with the project board id', () => {
    const send = vi.fn(); globalThis.adsk = { fusionSendData: send };
    setIsFusionMode(true); P.boardId = 'bRoseid';
    initPullAvailability();
    window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('focus')); requestPullAvailability();
    vi.advanceTimersByTime(PULL_ASK_DEBOUNCE_MS + 1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBe('pull_sketch_available');
    expect(JSON.parse(send.mock.calls[0][1])).toEqual({ board: { id: 'bRoseid' } });
  });
  it('visibilitychange to visible asks', () => {
    const send = vi.fn(); globalThis.adsk = { fusionSendData: send };
    setIsFusionMode(true);
    initPullAvailability();
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(PULL_ASK_DEBOUNCE_MS + 1);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('outside Fusion nothing is sent', () => {
    const send = vi.fn(); globalThis.adsk = { fusionSendData: send };
    setIsFusionMode(false);
    requestPullAvailability(); vi.advanceTimersByTime(1000);
    expect(send).not.toHaveBeenCalled();
  });
});
