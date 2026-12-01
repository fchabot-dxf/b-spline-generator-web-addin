/**
 * Fred 2026-11-30, in Fusion's palette, after a Send failed: "can't dismiss the error, also what is the error? can't
 * copy logs". The status line (#fusion-status, core/fusion-bridge.js setFusionStatus) showed the add-in's
 * import_failed message with no way to close it, and Settings > Save log could not copy inside Fusion (the palette's
 * web view refuses navigator.clipboard and drops a page download). Now:
 *   - a 'warn' line carries a ✕ (dismiss) and a "Copy log" link -- declared per kind (FUSION_STATUS_KINDS);
 *   - the next successful Send replaces it ('ok', cleared after 3 s);
 *   - Copy log inside Fusion asks the add-in ('copy_log'), which copies to the Windows clipboard and saves a file;
 *     its reply ('log_copied') says so, or where the file is when the clipboard refused;
 *   - on the website it copies with navigator.clipboard, and opens the log box when that throws.
 * Drives the real handshake (main.js handleFusionHandshake) and the real setFusionStatus on a real element.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { handleFusionHandshake } from '../bspline-frame-builder/b-spline-gen/html/main/main.js';
import { setIsFusionMode } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const DIRECT = 'This Fusion document has design history turned off (Direct modeling). Turn it on: right-click the top '
  + 'component in the Browser > Capture Design History, then Send again.'; // = send_errors.py DIRECT_MODELING_MSG

const handshake = (action, data) => handleFusionHandshake({ detail: { action, data: JSON.stringify(data) } });
const banner = () => document.getElementById('fusion-status');
const closeBtn = () => banner().querySelector('[data-action="close"]');
const copyLink = () => banner().querySelector('[data-action="copyLog"]');
const flush = () => new Promise((r) => setTimeout(r, 0));

let savedAdsk, savedClipboard;
beforeEach(() => {
  document.body.innerHTML = '<div id="fusion-status" class="fusion-status" hidden role="status" aria-live="polite"></div>';
  savedAdsk = globalThis.adsk;
  savedClipboard = Object.getOwnPropertyDescriptor(globalThis.navigator, 'clipboard');
  globalThis.saveAs = vi.fn(); // FileSaver stand-in: no anchor download in the test DOM
  setIsFusionMode(false);
});
afterEach(() => {
  vi.useRealTimers();
  if (savedAdsk === undefined) delete globalThis.adsk; else globalThis.adsk = savedAdsk;
  if (savedClipboard) Object.defineProperty(globalThis.navigator, 'clipboard', savedClipboard);
  delete globalThis.saveAs;
  setIsFusionMode(false);
  document.querySelectorAll('.pm-prompt-overlay').forEach((n) => n.remove());
});

function stubClipboard(writeText) {
  Object.defineProperty(globalThis.navigator, 'clipboard', { value: { writeText }, configurable: true });
}

describe('the Send-failed status line', () => {
  it("shows the add-in's own message, with a ✕ and a Copy log link", () => {
    handshake('import_failed', { msg: DIRECT });
    expect(banner().hidden).toBe(false);
    expect(banner().dataset.kind).toBe('warn');
    expect(banner().textContent).toBe(DIRECT); // the labels are drawn by CSS: the line's text stays the message
    expect(closeBtn()).toBeTruthy();
    expect(closeBtn().getAttribute('aria-label')).toBe('Dismiss');
    expect(copyLink()).toBeTruthy();
    expect(copyLink().getAttribute('aria-label')).toBe('Copy log');
  });

  it('the ✕ closes it', () => {
    handshake('import_failed', { msg: DIRECT });
    closeBtn().click();
    expect(banner().hidden).toBe(true);
  });

  it('the next successful Send replaces it and clears itself', () => {
    vi.useFakeTimers();
    handshake('import_failed', { msg: DIRECT });
    expect(closeBtn()).toBeTruthy();
    handshake('import_success', {});
    expect(banner().textContent).toBe('Imported into Fusion ✓');
    expect(banner().dataset.kind).toBe('ok');
    expect(closeBtn()).toBeNull();
    expect(copyLink()).toBeNull();
    vi.advanceTimersByTime(3000);
    expect(banner().hidden).toBe(true);
  });

  it('sits under the header, never over it (Settings > Save log and Send stay reachable)', () => {
    const header = document.createElement('header');
    header.className = 'cad-navbar';
    header.getBoundingClientRect = () => ({ top: 0, bottom: 52, left: 0, right: 390, width: 390, height: 52 });
    document.body.prepend(header);
    handshake('import_failed', { msg: DIRECT });
    expect(banner().style.top).toBe('52px');
  });

  it('a busy line has no ✕ (a Send is running)', () => {
    handshake('import_progress', { msg: 'Preparing Geometry...' });
    expect(banner().hidden).toBe(false);
    expect(closeBtn()).toBeNull();
  });

  it('its buttons are 28 px touch targets', () => {
    const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
    const rule = html.slice(html.indexOf('.fusion-status-btn {'), html.indexOf('}', html.indexOf('.fusion-status-btn {')));
    expect(rule).toMatch(/min-width:\s*28px/);
    expect(rule).toMatch(/min-height:\s*28px/);
  });
});

describe("the banner's Copy log", () => {
  it('on the website: copies the log JSON with the clipboard API', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    handshake('import_failed', { msg: DIRECT });
    copyLink().click();
    await flush();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(JSON.parse(writeText.mock.calls[0][0]).app).toBe('b-spline frame builder');
    expect(document.querySelector('.pm-prompt-overlay')).toBeNull();
  });

  it('on the website, when the clipboard throws: the log opens in a box', async () => {
    stubClipboard(vi.fn(() => Promise.reject(new Error('NotAllowedError'))));
    handshake('import_failed', { msg: DIRECT });
    copyLink().click();
    await flush();
    const box = document.querySelector('.pm-prompt-overlay textarea');
    expect(box).toBeTruthy();
    expect(JSON.parse(box.value).app).toBe('b-spline frame builder');
  });

  it('inside Fusion: the add-in copies (copy_log), never the page clipboard', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const fusionSendData = vi.fn();
    globalThis.adsk = { fusionSendData };
    setIsFusionMode(true);
    handshake('import_failed', { msg: DIRECT });
    copyLink().click();
    await flush();
    const calls = fusionSendData.mock.calls.filter(([a]) => a === 'copy_log');
    expect(calls).toHaveLength(1);
    expect(JSON.parse(JSON.parse(calls[0][1]).report).app).toBe('b-spline frame builder');
    expect(writeText).not.toHaveBeenCalled();
    expect(globalThis.saveAs).not.toHaveBeenCalled(); // a page download goes nowhere in the palette
  });

  it("inside Fusion, the add-in's reply: copied, or where the log was saved", () => {
    handshake('import_failed', { msg: DIRECT });
    handshake('log_copied', { copied: false, path: 'C:\\AddIns\\b-spline-gen\\bspline-log-copy.txt', kb: 12 });
    expect(banner().hidden).toBe(false);
    expect(banner().textContent).toContain('C:\\AddIns\\b-spline-gen\\bspline-log-copy.txt');
  });
});
