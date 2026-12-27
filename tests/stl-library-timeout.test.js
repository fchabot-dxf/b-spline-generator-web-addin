/**
 * LIBRARY-TIMEOUT: a library that never answers (api.smk.dk down, an iPad whose own fetch timeout is minutes) must show an error
 * line after LIBRARY_SEARCH_TIMEOUT_MS, and must not hold back the other libraries of an All search. Fake fetch that never
 * resolves, fake timers. NO network.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { SMK_SOURCE } from '../bspline-frame-builder/b-spline-gen/html/core/stl/smk.js';
import { SMITHSONIAN_SOURCE } from '../bspline-frame-builder/b-spline-gen/html/core/stl/smithsonian.js';
import { STL_LIBRARIES, LIBRARY_SEARCH_TIMEOUT_MS, fetchLibraryPage } from '../bspline-frame-builder/b-spline-gen/html/core/stl/libraries.js';
import { openStlLibrarySheet } from '../bspline-frame-builder/b-spline-gen/html/main/stl-library-sheet.js';

const SI = (name) => JSON.parse(readFileSync(`tests/fixtures/smithsonian/${name}.json`, 'utf8'));
const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
const MSG = "SMK isn't answering right now. Try again later or pick another library.";
const never = () => new Promise(() => {});

afterEach(() => {
  for (const o of document.querySelectorAll('.cad-modal-overlay')) o.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('library search timeout', () => {
  it('a search that never answers rejects with the readable message after the timeout, and not before', async () => {
    vi.useFakeTimers();
    const p = fetchLibraryPage(SMK_SOURCE, { q: '' }, 0, never);
    const seen = p.then(() => 'ok', (e) => e.message);
    await vi.advanceTimersByTimeAsync(LIBRARY_SEARCH_TIMEOUT_MS - 1);
    let settled = false;
    seen.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(await seen).toBe(MSG);
  });

  it('an All search: SMK silent, Smithsonian answers: its tiles show, SMK gets the error line', async () => {
    vi.useFakeTimers();
    const f = vi.fn((url) => (String(url).startsWith(SMK_SOURCE.api) ? never() : Promise.resolve(json(SI('search-all-p1')))));
    openStlLibrarySheet({ libraries: STL_LIBRARIES, fetchImpl: f, onPick: vi.fn() });
    await vi.advanceTimersByTimeAsync(LIBRARY_SEARCH_TIMEOUT_MS + 100);
    expect(f.mock.calls.some(([u]) => String(u).startsWith(SMITHSONIAN_SOURCE.api))).toBe(true);
    expect(document.querySelectorAll('.stl-lib-tile[data-library="smithsonian"]').length).toBeGreaterThan(0);
    expect(document.getElementById('stlLibNotes').textContent).toBe(MSG); // named once, not "SMK: SMK isn't..."
  });

  it('the error line stays when the next page of the other library loads (endless scroll)', async () => {
    vi.useFakeTimers();
    const cbs = [];
    vi.stubGlobal('IntersectionObserver', class { constructor(cb) { cbs.push(cb); } observe() {} disconnect() {} unobserve() {} });
    const f = vi.fn((url) => (String(url).startsWith(SMK_SOURCE.api) ? never() : Promise.resolve(json(SI('search-all-p1')))));
    openStlLibrarySheet({ libraries: STL_LIBRARIES, fetchImpl: f, onPick: vi.fn() });
    await vi.advanceTimersByTimeAsync(LIBRARY_SEARCH_TIMEOUT_MS + 100);
    const calls = f.mock.calls.length;
    for (const cb of cbs) cb([{ isIntersecting: true }]);
    await vi.advanceTimersByTimeAsync(50);
    expect(f.mock.calls.length).toBeGreaterThan(calls); // the next page was asked for
    expect(document.getElementById('stlLibNotes').textContent).toContain(MSG);
    vi.unstubAllGlobals();
  });
});
